/**
 * Build orchestrator — the deterministic multi-agent pipeline.
 *
 * Sequence (fixed; the LLM only ever proposes, code disposes):
 *   0. ROUTER     — one small role call: which plant family is this brief?
 *      (keyword fast-path first; LLM fallback; ammonia is the canonical
 *      default, general is the fallback for briefs no route describes.)
 *   1. ARCHITECT  — one role call, family-scoped: reads the brief, returns a
 *      JSON plan (guidance only — nothing is applied directly).
 *   2. ENGINEER   — agentic tool loop: each turn the model proposes a JSON
 *      action batch, the workspace executes deterministically, results
 *      (including validator messages) are fed back verbatim for
 *      self-correction. Graph snapshots are emitted after every mutation.
 *   3. SOLVER     — forced final validate + solve: the deterministic truth,
 *      regardless of what the engineer claimed.
 *   4. CRITIC     — one role call over measured facts + graph digest →
 *      verdict card.
 *   5. DOCENT     — if the plant solved: one role call that writes the
 *      narrated guided tour from the solved numbers; deterministically
 *      validated (refs must exist, lengths sane) before it is emitted.
 *   6. DONE       — success flag + final graph.
 *
 * Guardrails everywhere: turn/action budgets, clamps, plain-English
 * failures. The only throw path is the top-level catch → error event.
 */

import type { BuildEvent, CriticVerdict, SolveSummary } from './protocol';
import {
  AgentWorkspace,
  autoRepairActions,
  coerceStreamClass,
  resolvePortFuzzy,
} from './workspace';
import { graphDigest } from './catalog';
import type { Llm } from './llm';
import type { TokenMeter } from './llm';
import { chatJson } from './llm';
import {
  architectSystem,
  architectUser,
  criticSystem,
  criticUser,
  docentSystem,
  docentUser,
  engineerFinalNudge,
  engineerResults,
  engineerSystem,
  engineerUser,
  remixCriticSystem,
  remixCriticUser,
  remixSystem,
  remixUser,
  routerSystem,
  routerUser,
} from './prompts';
import type { LlmMessage } from './llm';
import { validateGraph } from '../engine/validate';
import { FAMILIES, getFamily, isFamilyId } from '../families';
import type { PlantFamily } from '../families/types';
import type { FlowGraph } from '../engine/graph';
import type { Tour, TourStep } from '../content/units';

const MAX_ENGINEER_TURNS = 32; // section-by-section builds: one LLM turn per section + fix turns
const MAX_GENERAL_TURNS = 34; // free-design builds need recovery room
const MAX_COMPILED_ENGINEER_TURNS = 6; // focused verification/tuning turns when blueprint compiled upfront
const MAX_ACTIONS_PER_TURN = 12;
const MAX_ACTIONS_TOTAL = 200;
const MAX_REMIX_TURNS = 8;

/** normalize one proposed action. LLMs sometimes flatten the args onto the
 * action itself ("{"tool":"remove_unit","id":"SP1"}" instead of
 * "{"tool":"remove_unit","args":{"id":"SP1"}}") — tolerate both;
 * properly-nested args win on key conflicts. */
function normalizeAction(a: Record<string, unknown>): { tool: string; args: Record<string, unknown> } {
  const tool = String(a.tool ?? '');
  const { tool: _t, args: nested, ...rest } = a;
  const merged: Record<string, unknown> =
    nested !== null && typeof nested === 'object' && !Array.isArray(nested)
      ? { ...rest, ...(nested as Record<string, unknown>) }
      : { ...rest };
  return { tool, args: merged };
}

interface OrchestratorOpts {
  llm: Llm;
  emit: (e: BuildEvent) => void;
  /** the run's token ledger — snapshotted into a `usage` event before done */
  meter?: TokenMeter;
  /** cooperative cancel — polled at phase/turn/action boundaries; a stop
   *  keeps everything built so far and lands an honest partial `done` */
  shouldStop?: () => boolean;
  /** deterministically compile Architect blueprint + auto-repair + <=6 Engineer tuning turns + fast keyword router */
  compileBlueprint?: boolean;
}

/** thrown internally on a user stop — caught at the top level, which emits
 *  the partial graph. Never escapes runAgentBuild/runAgentRemix. */
class StopRequested extends Error {}

/** per-tool pacing: after a MUTATING action the orchestrator pauses briefly
 *  so the client canvas assembles one piece at a time — the build is WATCHED,
 * not dumped. A turn's action batch is decided in one LLM call, but the plant
 * should still rise board by board (and a zero-token cached re-run replays
 * with the same rhythm instead of flashing in all at once). */
const PACE_MS: Record<string, number> = {
  add_unit: 320,
  connect: 240,
  remove_unit: 260,
  disconnect: 200,
  set_spec: 140,
  add_controller: 140,
  remove_controller: 140,
  declare_product: 120,
  relayout: 620, // let the redraw breathe before the next action lands
};
const COMPILED_PACE_MS = 65;

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

const SINK_DEST_RE = /^(null|sink|environment|env|atmosphere|air|none|out)$/i;

function parseRawEndpoint(raw: unknown): { unit: string; port: string } | null {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed || SINK_DEST_RE.test(trimmed)) return null;
    const dot = trimmed.indexOf('.');
    if (dot > 0) {
      return { unit: trimmed.slice(0, dot).trim(), port: trimmed.slice(dot + 1).trim() };
    }
    return { unit: trimmed, port: '' };
  }
  if (raw !== null && typeof raw === 'object') {
    const o = raw as Record<string, unknown>;
    const unit = typeof o.unit === 'string' ? o.unit.trim() : '';
    const port = typeof o.port === 'string' ? o.port.trim() : '';
    if (unit && !SINK_DEST_RE.test(unit)) return { unit, port };
  }
  return null;
}

export async function runAgentBuild(
  brief: string,
  { llm, emit, meter, shouldStop, compileBlueprint = false }: OrchestratorOpts,
): Promise<void> {
  const trimmedBrief = brief.trim().slice(0, 2000);
  if (trimmedBrief.length < 10) {
    emit({ type: 'error', message: 'The design brief is too short — describe the plant you want in a sentence or two.' });
    emit({ type: 'done', success: false, graph: null, unitCount: 0, streamCount: 0 });
    return;
  }

  let seq = 0;
  const ws = new AgentWorkspace();
  const tool = async (name: string, args: Record<string, unknown>) => {
    if (shouldStop?.()) throw new StopRequested(); // cancel lands mid-batch
    seq++;
    const res = ws.execute({ tool: name, args });
    emit({ type: 'tool', seq, name, args, ok: res.ok, summary: res.summary });
    if (ws.mutated) {
      emit({ type: 'graph', graph: ws.snapshot() });
      await sleep(compileBlueprint ? COMPILED_PACE_MS : (PACE_MS[name] ?? 120)); // the canvas assembles one piece at a time
    }
    if (name === 'solve' && res.ok) {
      const s = ws.solveSummary();
      if (s) emit({ type: 'solve', seq, solve: s });
    }
    return res;
  };

  try {
    // ------------------------------------------------ 0. router — the family
    const family = await routeFamily(trimmedBrief, llm, compileBlueprint);
    ws.graph.family = family.id; // every snapshot + the saved plant carry it
    emit({
      type: 'family',
      family: family.id,
      label: `${family.name} — ${family.route}`,
      reason: family.routerReason,
    });
    emit({
      type: 'message',
      role: 'system',
      text: `Router: this is a ${family.name.toUpperCase()} brief — loading the ${family.name.toLowerCase()} family (units, conventions${family.id === 'general' ? ', and the product-declaration KPI reader' : `, and the ${family.productSpecies} KPI reader`}).`,
    });

    // ---------------------------------------------------------- 1. architect
    emit({ type: 'phase', phase: 'architect', label: `Architect — planning the ${family.name.toLowerCase()} flowsheet` });
    const plan = await chatJson(llm, [
      { role: 'assistant', content: architectSystem(family) },
      { role: 'user', content: architectUser(trimmedBrief) },
    ], 'architect');
    const units = Array.isArray(plan.units) ? plan.units : [];
    if (units.length === 0) throw new Error('the architect produced no unit plan');
    const approach = typeof plan.approach === 'string' ? plan.approach : '';
    const notes = Array.isArray(plan.notes) ? plan.notes.map(String).filter(Boolean) : [];
    emit({
      type: 'message',
      role: 'architect',
      text: `${approach}\n${notes.length > 0 ? `\nNotes: ${notes.join(' · ')}` : ''}\n\nPlan: ${units.length} units, ${Array.isArray(plan.streams) ? plan.streams.length : 0} streams.`,
    });
    const planJson = JSON.stringify(plan);

    // ---------------------------------------------------------- 2. engineer
    emit({
      type: 'phase',
      phase: 'engineer',
      label: compileBlueprint
        ? 'Engineer — compiling blueprint & verifying operating specs'
        : 'Engineer — building the plant with tools',
    });

    let compileValSummary = '';
    if (compileBlueprint) {
      const unitTypeById = new Map<string, string>();
      for (const rawU of units) {
        if (!rawU || typeof rawU !== 'object') continue;
        const u = rawU as Record<string, unknown>;
        const id = typeof u.id === 'string' ? u.id.trim() : '';
        const type = typeof u.type === 'string' ? u.type.trim() : '';
        if (!id || !type) continue;
        const res = await tool('add_unit', { id, type });
        if (res.ok) unitTypeById.set(id, type);
      }

      const resolveEndpoint = (epRaw: unknown, dir: 'in' | 'out'): string | null => {
        const parsed = parseRawEndpoint(epRaw);
        if (!parsed) return null;
        const uType =
          unitTypeById.get(parsed.unit) ??
          ws.graph.units.find((x) => x.id === parsed.unit)?.type;
        if (uType) {
          const fuzzy = resolvePortFuzzy(uType, dir, parsed.port);
          if (fuzzy) return `${parsed.unit}.${fuzzy}`;
        }
        return parsed.port ? `${parsed.unit}.${parsed.port}` : parsed.unit;
      };

      const rawStreams = Array.isArray(plan.streams) ? plan.streams : [];
      for (const rawS of rawStreams) {
        if (!rawS || typeof rawS !== 'object') continue;
        const s = rawS as Record<string, unknown>;
        const id = typeof s.id === 'string' ? s.id.trim() : '';
        const name = typeof s.name === 'string' ? s.name.trim() : id;
        const from = resolveEndpoint(s.from, 'out');
        const to = resolveEndpoint(s.to, 'in');
        if (!id || !from) continue;
        await tool('connect', {
          id,
          name: name || id,
          cls: coerceStreamClass(s.cls),
          from,
          to,
          ...(s.implicit === true ? { implicit: true } : {}),
        });
      }

      const rawSpecs = Array.isArray(plan.specs) ? plan.specs : [];
      for (const rawSp of rawSpecs) {
        if (!rawSp || typeof rawSp !== 'object') continue;
        const sp = rawSp as Record<string, unknown>;
        const unit = typeof sp.unit === 'string' ? sp.unit.trim() : '';
        const key = typeof sp.key === 'string' ? sp.key.trim() : '';
        if (!unit || !key) continue;
        let value = sp.value;
        if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
          value = Number(value);
        }
        await tool('set_spec', { unit, key, value });
      }

      if (plan.controller && typeof plan.controller === 'object' && !Array.isArray(plan.controller)) {
        await tool('add_controller', plan.controller as Record<string, unknown>);
      }

      if (plan.product && typeof plan.product === 'object' && !Array.isArray(plan.product)) {
        const prod = plan.product as Record<string, unknown>;
        if (typeof prod.stream === 'string' && typeof prod.species === 'string') {
          await tool('declare_product', { stream: prod.stream.trim(), species: prod.species.trim() });
        }
      }

      // Auto-repair missing sinks / separator loops / general product declarations
      for (const repair of autoRepairActions(ws.graph)) {
        await tool(repair.tool, repair.args);
      }

      const valRes = await tool('validate', {});
      compileValSummary = valRes.summary;
      if (valRes.ok) {
        await tool('solve', {});
      }
    }

    // the engineer's catalog is abridged to the route's + plan's unit types
    // (the architect chose from the FULL catalog; the engineer only builds
    // what the plan carries) — several thousand tokens NOT re-sent every turn
    const planTypes = units
      .map((u) => (u as Record<string, unknown>).type)
      .filter((t): t is string => typeof t === 'string');
    const engineerInitialUser = compileBlueprint
      ? `DESIGN BRIEF:\n${trimmedBrief}\n\nCOMPILED FLOWSHEET ON CANVAS:\n${graphDigest(ws.graph)}\n\nVALIDATION:\n${compileValSummary}\n\nSOLVE STATUS:\n${solveFacts(ws.solveSummary())}\n\nReview the compiled plant against the design brief. If it validates, solves cleanly, and matches the brief's target capacity, purity, and features, reply immediately with {"thinking": "Compiled plant verified against brief.", "actions": [], "done": true, "doneReason": "blueprint compiled and verified"}. Otherwise propose targeted repairs or spec adjustments (set_spec, connect, validate, solve).`
      : engineerUser(trimmedBrief, planJson);
    const convo: LlmMessage[] = [
      { role: 'assistant', content: engineerSystem(family, planTypes) },
      { role: 'user', content: engineerInitialUser },
    ];

    let refusedDone = false;
    let refusedDoneCount = 0;
    /** system + brief/plan stay; the tail is trimmed so long builds do not
     *  grow each request into the API's token/minute quota */
    const trimmedConvo = (): LlmMessage[] => {
      if (convo.length <= 16) return convo;
      return [convo[0], convo[1], ...convo.slice(-12)];
    };
    // general builds compose from scratch — they are harder to wire than
    // a family route, so they get recovery room in the turn budget
    const maxTurns = compileBlueprint
      ? MAX_COMPILED_ENGINEER_TURNS
      : family.id === 'general'
        ? MAX_GENERAL_TURNS
        : MAX_ENGINEER_TURNS;
    for (let turn = 1; turn <= maxTurns; turn++) {
      if (shouldStop?.()) throw new StopRequested();
      const isLast = turn === maxTurns;
      let raw: Record<string, unknown>;
      try {
        raw = await chatJson(llm, trimmedConvo(), `engineer:${turn}`);
      } catch (turnErr) {
        const msg = (turnErr as Error).message ?? String(turnErr);
        // rate limits are per-minute quota windows — one patient pause
        // usually clears them (a classroom shares the quota); anything
        // else (or a second rate-limit) falls through to the honest stop
        if (/429|too many requests/i.test(msg) && !isLast) {
          emit({
            type: 'message',
            role: 'system',
            text: 'The API is rate-limiting the engineer — pausing for the quota window to clear before retrying.',
          });
          await sleep(30_000);
          if (shouldStop?.()) throw new StopRequested();
          try {
            raw = await chatJson(llm, trimmedConvo(), `engineer:${turn}`);
          } catch {
            emit({
              type: 'message',
              role: 'system',
              text: `Engineer session interrupted (${msg}) — verifying the plant as built so far.`,
            });
            break;
          }
        } else {
          // transient LLM failure (rate limit, outage): keep everything built
          // so far and fall through to the forced final solve — never throw
          // away built state because the model became unreachable
          emit({
            type: 'message',
            role: 'system',
            text: `Engineer session interrupted (${msg}) — verifying the plant as built so far.`,
          });
          break;
        }
      }
      const thinking = typeof raw.thinking === 'string' ? raw.thinking : '';
      let actions = Array.isArray(raw.actions) ? raw.actions : [];
      const wantsDone = raw.done === true;

      // sanitize + cap the action batch
      actions = actions
        .filter((a): a is Record<string, unknown> => a !== null && typeof a === 'object')
        .map(normalizeAction)
        .filter((a) => a.tool.length > 0)
        .slice(0, MAX_ACTIONS_PER_TURN);
      if (ws.actionCount + actions.length > MAX_ACTIONS_TOTAL) {
        actions = actions.slice(0, Math.max(0, MAX_ACTIONS_TOTAL - ws.actionCount));
      }
      if (thinking) emit({ type: 'message', role: 'engineer', text: thinking });

      // empty turn: demand progress; premature done: refuse (empty canvas OR never solved)
      const solvedYet = ws.lastResult !== null;
      if (wantsDone && !solvedYet && !refusedDone && refusedDoneCount < 2) {
        refusedDone = true;
        refusedDoneCount++;
        convo.push({ role: 'assistant', content: JSON.stringify(raw).slice(0, 4000) });
        const unwired = ws.graph.units.length > ws.graph.streams.length;
        convo.push({
          role: 'user',
          content:
            ws.graph.units.length < 3
              ? 'REJECTED: you marked the build done with an empty or nearly-empty canvas. Continue building — place the units and streams from the plan, then validate and solve before declaring done.'
              : unwired
                ? `REJECTED: you marked the build done with ${ws.graph.units.length} units but only ${ws.graph.streams.length} streams — the plant is not wired. Continue: connect ALL the streams from the plan, then validate, then solve. Only after a successful solve may you declare done.`
                : 'REJECTED: you declared the build done, but the plant has never solved successfully — run validate, fix every issue it reports, then solve, then read the product stream against the brief. Only then declare done.',
        });
        continue;
      }

      const results: { tool: string; ok: boolean; summary: string }[] = [];
      for (const a of actions) {
        const res = await tool(a.tool, a.args);
        results.push({ tool: a.tool, ok: res.ok, summary: res.summary });
      }

      if (wantsDone || actions.length === 0 || isLast) {
        if (isLast && !wantsDone) {
          const state = { units: ws.graph.units.length, streams: ws.graph.streams.length, controllers: ws.graph.controllers.length, solved: ws.lastResult !== null };
          const issues = validateGraph(ws.graph).map((i) => i.message);
          convo.push({ role: 'assistant', content: JSON.stringify(raw).slice(0, 4000) });
          let final: Record<string, unknown>;
          try {
            final = await chatJson(llm, [...convo, { role: 'user', content: engineerFinalNudge(state, issues) }], 'engineer:final');
          } catch {
            final = {};
          }
          if (final.done === true && typeof final.doneReason === 'string') {
            emit({ type: 'message', role: 'engineer', text: `Done: ${final.doneReason}` });
          } else if (Array.isArray(final.actions) && final.actions.length > 0) {
            for (const a of final.actions.slice(0, MAX_ACTIONS_PER_TURN)) {
              const call = a as Record<string, unknown>;
              const { tool: t, args } = normalizeAction(call);
              if (!t) continue;
              const res = await tool(t, args);
              results.push({ tool: t, ok: res.ok, summary: res.summary });
            }
          }
          break;
        }
        if (wantsDone) {
          const reason = typeof raw.doneReason === 'string' ? raw.doneReason : '';
          emit({ type: 'message', role: 'engineer', text: reason ? `Done: ${reason}` : 'Done.' });
          break;
        }
        // empty turn without done: nudge
        convo.push({ role: 'assistant', content: JSON.stringify(raw).slice(0, 4000) });
        convo.push({
          role: 'user',
          content:
            'Your last turn proposed no actions. Either propose tool actions (units, streams, specs, validate, solve) or set "done": true with a doneReason. Reply with the JSON turn now.',
        });
        continue;
      }

      convo.push({ role: 'assistant', content: JSON.stringify(raw).slice(0, 4000) });
      convo.push({
        role: 'user',
        content: engineerResults(results, {
          units: ws.graph.units.length,
          streams: ws.graph.streams.length,
          controllers: ws.graph.controllers.length,
          solved: ws.lastResult !== null,
        }),
      });
    }

    // ------------------------------------------------ 3. solver — the truth
    if (shouldStop?.()) throw new StopRequested();
    emit({ type: 'phase', phase: 'solver', label: 'Solver — final validation and simulation' });
    const finalValidate = await tool('validate', {});
    let solvedOk = false;
    let solveSummary: SolveSummary | null = null;
    if (finalValidate.ok) {
      const finalSolve = await tool('solve', {});
      solvedOk = finalSolve.ok;
      solveSummary = ws.solveSummary();
    } else if (ws.lastResult) {
      // validation regressed after the last successful solve (e.g. a late
      // mutation) — report the stale solve honestly
      solveSummary = ws.solveSummary();
      emit({ type: 'message', role: 'system', text: 'Note: the graph changed after its last successful solve — reported numbers are from the previous state.' });
    }

    // -------------------------------------------- 4 & 5. parallel critic + docent
    if (shouldStop?.()) throw new StopRequested();
    emit({ type: 'phase', phase: 'critic', label: 'Critic — reviewing the plant against the brief' });
    const facts = solveFacts(solveSummary);
    const digestText = graphDigest(ws.graph);

    const criticTask = chatJson(
      llm,
      [
        { role: 'assistant', content: criticSystem(family) },
        { role: 'user', content: criticUser(trimmedBrief, facts, digestText) },
      ],
      'critic',
    )
      .then((raw) => ({ ok: true as const, raw }))
      .catch((err) => ({ ok: false as const, err: err as Error }));

    const docentTask =
      solvedOk && finalValidate.ok
        ? chatJson(
            llm,
            [
              { role: 'assistant', content: docentSystem(family) },
              {
                role: 'user',
                content: docentUser(
                  `A plant built by the agents from the brief: "${trimmedBrief}"`,
                  facts,
                  digestText,
                  family.name,
                ),
              },
            ],
            'docent',
          )
            .then((raw) => ({ ok: true as const, raw }))
            .catch((err) => ({ ok: false as const, err: err as Error }))
        : null;

    const [criticOutcome, docentOutcome] = await Promise.all([
      criticTask,
      docentTask ?? Promise.resolve(null),
    ]);

    let verdict: CriticVerdict;
    if (criticOutcome.ok) {
      verdict = sanitizeVerdict(criticOutcome.raw, solvedOk);
    } else {
      emit({
        type: 'message',
        role: 'system',
        text: `Critic call unavailable (${criticOutcome.err.message}) — verdict computed from solver facts only.`,
      });
      verdict = factsVerdict(solvedOk, solveSummary);
    }
    emit({ type: 'verdict', verdict });

    if (solvedOk && finalValidate.ok && verdict.verdict !== 'fail' && docentOutcome) {
      if (shouldStop?.()) throw new StopRequested();
      emit({ type: 'phase', phase: 'docent', label: 'Docent — writing the guided tour' });
      if (docentOutcome.ok) {
        const tour = sanitizeTour(docentOutcome.raw, ws.graph, family);
        if (tour) {
          emit({
            type: 'message',
            role: 'docent',
            text: `Tour written: “${tour.title}” — ${tour.steps.length} stops, ready to play with voice and music once you save the plant.`,
          });
          emit({ type: 'tour', tour });
        } else {
          emit({
            type: 'message',
            role: 'docent',
            text: 'The docent could not produce a valid tour — the automatic tour will be used instead.',
          });
        }
      } else {
        emit({
          type: 'message',
          role: 'system',
          text: `Docent unavailable (${docentOutcome.err.message}) — the automatic tour will be used instead.`,
        });
      }
    }

    // ---------------------------------------------------------- 6. done
    const success = solvedOk && finalValidate.ok && verdict.verdict !== 'fail';
    if (meter) emit({ type: 'usage', usage: meter.snapshot() });
    emit({
      type: 'done',
      success,
      graph: ws.snapshot(),
      unitCount: ws.graph.units.length,
      streamCount: ws.graph.streams.length,
    });
  } catch (e) {
    if (e instanceof StopRequested) {
      emit({
        type: 'message',
        role: 'system',
        text: 'Stopped at your request — the plant as built so far stays on the canvas.',
      });
    } else {
      emit({ type: 'error', message: (e as Error).message || 'unexpected agent failure' });
    }
    if (meter) emit({ type: 'usage', usage: meter.snapshot() });
    emit({ type: 'done', success: false, graph: ws.snapshot(), unitCount: ws.graph.units.length, streamCount: ws.graph.streams.length });
  }
}

// ---------------------------------------------------------------------------
// REMIX — the same pipeline, minus the architect: a working plant is on the
// canvas and the student asks for a change. The engineer edits it with the
// same tools (remove_unit included), the solver re-runs the whole plant, a
// remix-aware critic judges the EDIT against the request (not the textbook
// route), and the docent rewrites the tour for the remixed plant.
// ---------------------------------------------------------------------------

export async function runAgentRemix(
  initialGraph: FlowGraph,
  instruction: string,
  { llm, emit, meter, shouldStop }: OrchestratorOpts,
): Promise<void> {
  const trimmed = instruction.trim().slice(0, 1000);
  if (trimmed.length < 3) {
    emit({ type: 'error', message: 'The remix instruction is too short — describe the change you want in a sentence.' });
    emit({ type: 'done', success: false, graph: null, unitCount: 0, streamCount: 0 });
    return;
  }
  // the meter (if any) reports even a failed remix — tokens spent are tokens spent

  let seq = 0;
  const ws = new AgentWorkspace(initialGraph); // seeded with the working plant
  const family = getFamily(ws.graph.family && isFamilyId(ws.graph.family) ? ws.graph.family : 'ammonia');
  const changeLog: string[] = [];
  const tool = async (name: string, args: Record<string, unknown>) => {
    if (shouldStop?.()) throw new StopRequested(); // cancel lands mid-batch
    seq++;
    const res = ws.execute({ tool: name, args });
    emit({ type: 'tool', seq, name, args, ok: res.ok, summary: res.summary });
    if (ws.mutated) {
      changeLog.push(`${name}: ${res.summary}`);
      emit({ type: 'graph', graph: ws.snapshot() });
      await sleep(PACE_MS[name] ?? 120); // the canvas assembles one piece at a time
    }
    if (name === 'solve' && res.ok) {
      const s = ws.solveSummary();
      if (s) emit({ type: 'solve', seq, solve: s });
    }
    return res;
  };

  try {
    // ---------------------------------------- 0. baseline — solve as loaded
    // the remix critic diffs against this; also proves the seed is live
    emit({ type: 'phase', phase: 'engineer', label: 'Engineer — remixing your plant' });
    const baselineOk = await tool('solve', {});
    let baselineFacts = 'baseline: the loaded plant did not solve (the remix must also repair it)';
    if (!baselineOk.ok && ws.lastResult) baselineFacts = 'baseline: loaded plant solved earlier but the last solve failed';
    if (baselineOk.ok && ws.solveSummary()) baselineFacts = solveFacts(ws.solveSummary());

    // ------------------------------------------ 1. engineer — the edit loop
    // remixes keep the FULL catalog in scope — a student may ask for any unit
    const convo: LlmMessage[] = [
      { role: 'assistant', content: remixSystem(family) },
      { role: 'user', content: remixUser(trimmed, graphDigest(ws.graph), baselineFacts) },
    ];
    const trimmedConvo = (): LlmMessage[] => {
      if (convo.length <= 14) return convo;
      return [convo[0], convo[1], ...convo.slice(-10)];
    };

    for (let turn = 1; turn <= MAX_REMIX_TURNS; turn++) {
      if (shouldStop?.()) throw new StopRequested();
      const isLast = turn === MAX_REMIX_TURNS;
      let raw: Record<string, unknown>;
      try {
        raw = await chatJson(llm, trimmedConvo(), `remix:${turn}`);
      } catch (turnErr) {
        const msg = (turnErr as Error).message ?? String(turnErr);
        // one patient pass for per-minute quota windows, then the honest stop
        if (/429|too many requests/i.test(msg) && !isLast) {
          emit({
            type: 'message',
            role: 'system',
            text: 'The API is rate-limiting the engineer — pausing for the quota window to clear before retrying.',
          });
          await sleep(30_000);
          if (shouldStop?.()) throw new StopRequested();
          try {
            raw = await chatJson(llm, trimmedConvo(), `remix:${turn}`);
          } catch {
            emit({
              type: 'message',
              role: 'system',
              text: `Engineer session interrupted (${msg}) — verifying the plant as edited so far.`,
            });
            break;
          }
        } else {
          emit({
            type: 'message',
            role: 'system',
            text: `Engineer session interrupted (${msg}) — verifying the plant as edited so far.`,
          });
          break;
        }
      }
      const thinking = typeof raw.thinking === 'string' ? raw.thinking : '';
      let actions = Array.isArray(raw.actions) ? raw.actions : [];
      const wantsDone = raw.done === true;

      actions = actions
        .filter((a): a is Record<string, unknown> => a !== null && typeof a === 'object')
        .map(normalizeAction)
        .filter((a) => a.tool.length > 0)
        .slice(0, MAX_ACTIONS_PER_TURN);
      if (thinking) emit({ type: 'message', role: 'engineer', text: thinking });

      // done is only meaningful from a solved plant (the baseline usually is —
      // a no-op done is legitimate when the request is impossible; say why)
      if (actions.length === 0 && !wantsDone && !isLast) {
        convo.push({ role: 'assistant', content: JSON.stringify(raw).slice(0, 4000) });
        convo.push({
          role: 'user',
          content:
            'Your last turn proposed no actions. Either propose tool actions that make the requested change, or set "done": true with a doneReason (you may say the request is impossible on this plant). Reply with the JSON turn now.',
        });
        continue;
      }

      const results: { tool: string; ok: boolean; summary: string }[] = [];
      for (const a of actions) {
        const res = await tool(a.tool, a.args);
        results.push({ tool: a.tool, ok: res.ok, summary: res.summary });
      }

      if (wantsDone || isLast) {
        if (wantsDone && typeof raw.doneReason === 'string' && raw.doneReason.trim()) {
          emit({ type: 'message', role: 'engineer', text: `Done: ${raw.doneReason.trim()}` });
        } else if (isLast) {
          const issues = validateGraph(ws.graph).map((i) => i.message);
          convo.push({ role: 'assistant', content: JSON.stringify(raw).slice(0, 4000) });
          try {
            const final = await chatJson(llm, [...convo, { role: 'user', content: engineerFinalNudge(
              { units: ws.graph.units.length, streams: ws.graph.streams.length, controllers: ws.graph.controllers.length, solved: ws.lastResult !== null },
              issues,
            ) }], 'remix:final');
            if (final.done === true && typeof final.doneReason === 'string') {
              emit({ type: 'message', role: 'engineer', text: `Done: ${final.doneReason}` });
            } else if (Array.isArray(final.actions)) {
              for (const a of final.actions.slice(0, MAX_ACTIONS_PER_TURN)) {
                if (a === null || typeof a !== 'object') continue;
                const { tool: t, args } = normalizeAction(a as Record<string, unknown>);
                if (!t) continue;
                const res = await tool(t, args);
                results.push({ tool: t, ok: res.ok, summary: res.summary });
              }
            }
          } catch {
            // final nudge unavailable — the forced solve below still runs
          }
        }
        break;
      }

      convo.push({ role: 'assistant', content: JSON.stringify(raw).slice(0, 4000) });
      convo.push({
        role: 'user',
        content: engineerResults(results, {
          units: ws.graph.units.length,
          streams: ws.graph.streams.length,
          controllers: ws.graph.controllers.length,
          solved: ws.lastResult !== null,
        }),
      });
    }

    // ------------------------------------ 2. solver — the truth, re-run
    if (shouldStop?.()) throw new StopRequested();
    emit({ type: 'phase', phase: 'solver', label: 'Solver — re-running the remixed plant' });
    const finalValidate = await tool('validate', {});
    let solvedOk = false;
    let solveSummary: SolveSummary | null = null;
    if (finalValidate.ok) {
      const finalSolve = await tool('solve', {});
      solvedOk = finalSolve.ok;
      solveSummary = ws.solveSummary();
    } else if (ws.lastResult) {
      solveSummary = ws.solveSummary();
      emit({ type: 'message', role: 'system', text: 'Note: the graph changed after its last successful solve — reported numbers are from the previous state.' });
    }

    // -------------------- 3 & 4. parallel remix critic + docent
    if (shouldStop?.()) throw new StopRequested();
    emit({ type: 'phase', phase: 'critic', label: 'Critic — reviewing the remix' });
    const newFacts = solveFacts(solveSummary);
    const digestText = graphDigest(ws.graph);

    const criticTask = chatJson(
      llm,
      [
        { role: 'assistant', content: remixCriticSystem(family) },
        { role: 'user', content: remixCriticUser(trimmed, baselineFacts, newFacts, digestText, changeLog) },
      ],
      'remix-critic',
    )
      .then((raw) => ({ ok: true as const, raw }))
      .catch((err) => ({ ok: false as const, err: err as Error }));

    const docentTask =
      solvedOk && finalValidate.ok
        ? chatJson(
            llm,
            [
              { role: 'assistant', content: docentSystem(family) },
              {
                role: 'user',
                content: docentUser(
                  `A remixed ${family.name.toLowerCase()} plant — the student asked: "${trimmed}"`,
                  newFacts,
                  digestText,
                  family.name,
                ),
              },
            ],
            'remix-docent',
          )
            .then((raw) => ({ ok: true as const, raw }))
            .catch((err) => ({ ok: false as const, err: err as Error }))
        : null;

    const [criticOutcome, docentOutcome] = await Promise.all([
      criticTask,
      docentTask ?? Promise.resolve(null),
    ]);

    let verdict: CriticVerdict;
    if (criticOutcome.ok) {
      verdict = sanitizeVerdict(criticOutcome.raw, solvedOk);
    } else {
      emit({
        type: 'message',
        role: 'system',
        text: `Critic call unavailable (${criticOutcome.err.message}) — verdict computed from solver facts only.`,
      });
      verdict = factsVerdict(solvedOk, solveSummary);
    }
    emit({ type: 'verdict', verdict });

    if (solvedOk && finalValidate.ok && verdict.verdict !== 'fail' && docentOutcome) {
      if (shouldStop?.()) throw new StopRequested();
      emit({ type: 'phase', phase: 'docent', label: 'Docent — writing the remixed plant tour' });
      if (docentOutcome.ok) {
        const tour = sanitizeTour(docentOutcome.raw, ws.graph, family);
        if (tour) {
          emit({
            type: 'message',
            role: 'docent',
            text: `Tour written: “${tour.title}” — ${tour.steps.length} stops, ready to play with voice and music once you save the plant.`,
          });
          emit({ type: 'tour', tour });
        } else {
          emit({
            type: 'message',
            role: 'docent',
            text: 'The docent could not produce a valid tour — the automatic tour will be used instead.',
          });
        }
      } else {
        emit({
          type: 'message',
          role: 'system',
          text: `Docent unavailable (${docentOutcome.err.message}) — the automatic tour will be used instead.`,
        });
      }
    }

    // ---------------------------------------------------------- 5. done
    const success = solvedOk && finalValidate.ok && verdict.verdict !== 'fail';
    if (meter) emit({ type: 'usage', usage: meter.snapshot() });
    emit({
      type: 'done',
      success,
      graph: ws.snapshot(),
      unitCount: ws.graph.units.length,
      streamCount: ws.graph.streams.length,
    });
  } catch (e) {
    if (e instanceof StopRequested) {
      emit({
        type: 'message',
        role: 'system',
        text: 'Stopped at your request — the plant as edited so far stays on the canvas.',
      });
    } else {
      emit({ type: 'error', message: (e as Error).message || 'unexpected agent failure' });
    }
    if (meter) emit({ type: 'usage', usage: meter.snapshot() });
    emit({ type: 'done', success: false, graph: ws.snapshot(), unitCount: ws.graph.units.length, streamCount: ws.graph.streams.length });
  }
}

// ---------------------------------------------------------------------------
// family routing
// ---------------------------------------------------------------------------

/** high-confidence keyword fast path — zero LLM cost for obvious briefs */
const FAMILY_KEYWORDS: Array<{ family: string; words: string[] }> = [
  // sulphur first: "sulphur treatment plant" must never leak to hydrogen
  {
    family: 'sulphur',
    words: [
      'sulphur recovery',
      'sulfur recovery',
      'sulphur treatment',
      'sulfur treatment',
      'sulphur plant',
      'sulfur plant',
      'sulphur unit',
      'sulfur unit',
      'claus',
      'acid gas',
      'sru',
      'h2s removal',
      'sulphur production',
      'sulfur production',
      'liquid sulphur',
      'liquid sulfur',
    ],
  },
  {
    family: 'distillation',
    words: [
      'distillation',
      'fractionator',
      'benzene',
      'toluene',
      'mccabe',
      'tray column',
      'rectifying',
      'stripping',
    ],
  },
  { family: 'methanol', words: ['methanol', 'ch3oh', 'wood alcohol', 'wood-alcohol'] },
  { family: 'hydrogen', words: ['hydrogen plant', 'h2 plant', 'psa', 'fuel-cell hydrogen', 'green hydrogen', 'blue hydrogen', 'hydrogen production'] },
  { family: 'ammonia', words: ['ammonia', 'haber', 'haber-bosch', 'nh3', 'nitrogen fixation', 'urea feed'] },
];

const HYBRID_BRIEF_RE = /\b(without|guard bed|hybrid|extra|third|custom|no recycle|no loop)\b/i;

async function routeFamily(
  brief: string,
  llm: Llm,
  fastRoute = false,
): Promise<PlantFamily & { routerReason: string }> {
  const lower = brief.toLowerCase();

  // 0. Unambiguous single-family keyword fast route (0 ms, 0 tokens)
  if (fastRoute && !HYBRID_BRIEF_RE.test(brief)) {
    const matched = FAMILY_KEYWORDS
      .map(({ family, words }) => ({ family, word: words.find((w) => lower.includes(w)) }))
      .filter((m): m is { family: string; word: string } => Boolean(m.word));
    if (matched.length === 1) {
      return Object.assign(Object.create(getFamily(matched[0].family)), {
        routerReason: `brief specifies "${matched[0].word}" (fast route)`,
      });
    }
  }

  // 1. LLM classification — resolves hybrids & ambiguous multi-topic briefs
  try {
    const raw = await chatJson(llm, [
      { role: 'assistant', content: routerSystem(FAMILIES) },
      { role: 'user', content: routerUser(brief) },
    ], 'router');
    const id = typeof raw.family === 'string' ? raw.family : '';
    const reason = typeof raw.reason === 'string' ? raw.reason : '';
    if (isFamilyId(id)) return Object.assign(Object.create(getFamily(id)), { routerReason: reason || 'classified by the router' });
  } catch {
    // router unavailable — fall through to the keyword path
  }
  // 2. keyword fallback (first family with a hit wins)
  for (const { family, words } of FAMILY_KEYWORDS) {
    const hit = words.find((w) => lower.includes(w));
    if (hit) {
      return Object.assign(Object.create(getFamily(family)), { routerReason: `brief says "${hit}" (keyword fallback)` });
    }
  }
  // 3. no LLM, no keywords: a general attempt is the honest default
  return Object.assign(Object.create(getFamily('general')), { routerReason: 'router unavailable — building from the physics basics' });
}

// ---------------------------------------------------------------------------
// verdicts, facts, tours — deterministic sanitation of LLM output
// ---------------------------------------------------------------------------

/** the deterministic solve facts, family-aware (used by critic + docent).
 *  Deliberately wall-clock-free: identical plants produce identical facts,
 *  which is what makes the reply cache able to replay a whole build. */
function solveFacts(s: SolveSummary | null): string {
  if (!s) return 'solved: NO — the flowsheet did not pass validation or failed to solve';
  const lines = [
    `solved: yes (converged: ${s.converged}, ${s.iterations} loop iterations)`,
  ];
  if (s.kpis.familyKpis && s.kpis.familyKpis.length > 0) {
    for (const k of s.kpis.familyKpis) lines.push(`${k.label.toLowerCase()}: ${k.value}`);
  } else {
    lines.push(
      `production: ${s.kpis.productionTpd.toFixed(1)} t/d`,
      `product purity: ${(s.kpis.productPurityWt * 100).toFixed(2)} wt %`,
    );
  }
  lines.push(
    `overall conversion: ${(s.kpis.overallConv * 100).toFixed(1)} %`,
    `worst element-balance error: ${s.balanceWorstRelErr.toExponential(2)}`,
    s.warnings.length > 0 ? `warnings: ${s.warnings.join('; ')}` : 'warnings: none',
  );
  return lines.join('\n');
}

function sanitizeVerdict(raw: Record<string, unknown>, solved: boolean): CriticVerdict {
  const v = raw.verdict === 'pass' || raw.verdict === 'revise' || raw.verdict === 'fail' ? raw.verdict : solved ? 'revise' : 'fail';
  const scoreRaw = typeof raw.score === 'number' && Number.isFinite(raw.score) ? raw.score : v === 'pass' ? 80 : v === 'revise' ? 55 : 25;
  return {
    verdict: v,
    score: Math.max(0, Math.min(100, Math.round(scoreRaw))),
    summary: typeof raw.summary === 'string' && raw.summary.trim() ? raw.summary.trim() : 'No summary provided.',
    strengths: Array.isArray(raw.strengths) ? raw.strengths.map(String).filter((x) => x.trim()).slice(0, 6) : [],
    issues: Array.isArray(raw.issues) ? raw.issues.map(String).filter((x) => x.trim()).slice(0, 6) : [],
    suggestions: Array.isArray(raw.suggestions) ? raw.suggestions.map(String).filter((x) => x.trim()).slice(0, 6) : [],
  };
}

/** deterministic verdict when the critic LLM is unavailable — solver facts only */
function factsVerdict(solved: boolean, s: SolveSummary | null): CriticVerdict {
  if (!solved || !s) {
    return {
      verdict: 'fail',
      score: 20,
      summary: 'The flowsheet did not solve (or failed validation). No numeric results to certify.',
      strengths: [],
      issues: ['plant did not produce a solved result'],
      suggestions: ['fix the validation issues shown in the log, then rebuild'],
    };
  }
  const clean = s.converged && s.balanceWorstRelErr < 1e-4 && s.warnings.length === 0;
  return {
    verdict: clean ? 'pass' : 'revise',
    score: clean ? 85 : 55,
    summary: clean
      ? `Solver-certified: converged in ${s.iterations} iterations, element balance closed to ${s.balanceWorstRelErr.toExponential(1)}, production ${s.kpis.productionTpd.toFixed(1)} t/d at ${(s.kpis.productPurityWt * 100).toFixed(1)} wt % purity.`
      : `Solver-certified numbers exist, but the run is not clean (converged: ${s.converged}${s.warnings.length > 0 ? `; warnings: ${s.warnings.slice(0, 2).join('; ')}` : ''}).`,
    strengths: clean ? ['converged and element-balanced', `production ${s.kpis.productionTpd.toFixed(1)} t/d`] : ['produces a solvable flowsheet'],
    issues: clean ? [] : [s.converged ? `warnings: ${s.warnings.slice(0, 2).join('; ')}` : 'synthesis loop did not converge'],
    suggestions: [],
  };
}

// ---------------------------------------------------------------------------
// docent output sanitization — the LLM writes prose, CODE validates structure
// ---------------------------------------------------------------------------

const T = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** validate the docent's tour: refs must exist on the graph, texts sane
 *  lengths, 3-9 steps. Returns null when the output is unusable. */
function sanitizeTour(raw: Record<string, unknown>, graph: FlowGraph, family: PlantFamily): Tour | null {
  const unitIds = new Set(graph.units.map((u) => u.id));
  const stepsRaw = Array.isArray(raw.steps) ? raw.steps : [];
  const steps: TourStep[] = [];
  for (const sr of stepsRaw) {
    if (sr === null || typeof sr !== 'object') continue;
    const o = sr as Record<string, unknown>;
    const unitId = T(o.unit);
    const title = T(o.title);
    const text = T(o.text);
    if (!unitId || !unitIds.has(unitId)) continue;
    if (title.length < 2 || title.length > 80) continue;
    if (text.length < 40 || text.length > 700) continue;
    steps.push({ ref: { type: 'unit', id: unitId }, title, text });
  }
  if (steps.length < 3 || steps.length > 9) return null;
  const title = T(raw.title) || `The ${family.name} plant`;
  return { id: `docent-${Date.now().toString(36)}`, chip: 'Walk my plant', title: title.slice(0, 120), steps };
}
