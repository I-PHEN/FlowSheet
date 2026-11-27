/**
 * WAVE 4 VERIFICATION GATE — deterministic, offline:
 *   1. Binary Distillation buildable family (validate, solve, PR-EOS purity/recovery, KPIs)
 *   2. Operate lever derivation (reflux, outletT, flow)
 *   3. Deterministic blueprint compiler + fuzzy port resolution + auto-repair +
 *      <=6-turn Engineer confirmation + parallel Critic & Docent execution
 */

import { executeGraph } from '../src/lib/engine/executor';
import { validateGraph } from '../src/lib/engine/validate';
import { deriveLevers } from '../src/lib/projects/operate';
import { DISTILLATION } from '../src/lib/families/distillation';
import { FAMILIES, getFamily, isFamilyId } from '../src/lib/families';
import { runAgentBuild } from '../src/lib/agent/orchestrator';
import { coerceStreamClass, resolvePortFuzzy } from '../src/lib/agent/workspace';
import type { Llm, LlmMessage } from '../src/lib/agent/llm';
import type { BuildEvent } from '../src/lib/agent/protocol';

let passed = 0;
let failed = 0;
const failures: string[] = [];

function check(name: string, cond: boolean, detail = '') {
  if (cond) {
    passed++;
    console.log(`  ok  ${name}`);
  } else {
    failed++;
    failures.push(`${name}${detail ? ` — ${detail}` : ''}`);
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

// ---------------------------------------------------------------------------
console.log('1. BINARY DISTILLATION FAMILY');
// ---------------------------------------------------------------------------
{
  check('distillation registered in FAMILIES', FAMILIES.some((f) => f.id === 'distillation'));
  check('isFamilyId("distillation") true', isFamilyId('distillation'));
  check('getFamily("distillation") matches DISTILLATION', getFamily('distillation').id === DISTILLATION.id);

  const g = DISTILLATION.referenceGraph();
  const issues = validateGraph(g);
  check('referenceGraph validates cleanly (0 issues)', issues.length === 0, JSON.stringify(issues));

  const res = executeGraph(g);
  const worstErr = res.balance.reduce((w, b) => Math.max(w, b.relErr), 0);
  check('solve ok & converged', res.ok && res.converged);
  check('element balance < 1e-12', worstErr < 1e-12, worstErr.toExponential(2));
  check(
    'distillate benzene purity ~97 mol%',
    Math.abs(res.kpis.productPurityMol - 0.97) < 0.005,
    `${(res.kpis.productPurityMol * 100).toFixed(2)}%`,
  );
  check(
    'benzene recovery ~93.5%',
    res.kpis.overallConv > 0.92 && res.kpis.overallConv < 0.95,
    `${(res.kpis.overallConv * 100).toFixed(2)}%`,
  );
  check(
    'familyKpis populated',
    Array.isArray(res.kpis.familyKpis) && res.kpis.familyKpis.length >= 5,
    String(res.kpis.familyKpis?.length),
  );
}

// ---------------------------------------------------------------------------
console.log('\n2. OPERATE LEVER DERIVATION');
// ---------------------------------------------------------------------------
{
  const levers = deriveLevers(DISTILLATION.referenceGraph());
  const keys = levers.map((l) => l.specKey);
  check('deriveLevers includes flow', keys.includes('flow'), JSON.stringify(keys));
  check('deriveLevers includes outletT', keys.includes('outletT'), JSON.stringify(keys));
  check('deriveLevers includes reflux', keys.includes('reflux'), JSON.stringify(keys));
}

// ---------------------------------------------------------------------------
console.log('\n3. FUZZY HELPERS');
// ---------------------------------------------------------------------------
{
  check('resolvePortFuzzy("column-feed", "out", "outlet") === "out"', resolvePortFuzzy('column-feed', 'out', 'outlet') === 'out');
  check('resolvePortFuzzy("distillation-column", "out", "overhead") === "distillate"', resolvePortFuzzy('distillation-column', 'out', 'overhead') === 'distillate');
  check('resolvePortFuzzy("distillation-column", "out", "bottom") === "bottoms"', resolvePortFuzzy('distillation-column', 'out', 'bottom') === 'bottoms');
  check('coerceStreamClass("overhead") === "product"', coerceStreamClass('overhead') === 'product');
  check('coerceStreamClass("condensate") === "water"', coerceStreamClass('condensate') === 'water');
}

// ---------------------------------------------------------------------------
console.log('\n4. COMPILED BLUEPRINT + AUTO-REPAIR + PARALLEL CRITIC/DOCENT');
// ---------------------------------------------------------------------------
{
  let inFlight = 0;
  let maxConcurrentCriticDocent = 0;
  let engineerCalls = 0;

  class CompiledScriptLlm implements Llm {
    async chat(_messages: LlmMessage[], label = 'llm'): Promise<string> {
      if (label === 'architect') {
        return JSON.stringify({
          approach: 'Standard benzene–toluene fractionator.',
          units: [
            { id: 'FEED', type: 'column-feed', role: 'feed source' },
            { id: 'HEATER', type: 'feed-heater', role: 'preheater' },
            { id: 'COLUMN', type: 'distillation-column', role: 'column' },
          ],
          // Deliberate fuzzy port alias ("FEED.outlet") and omitted COLUMN.bottoms stream!
          streams: [
            { id: 'S01', name: 'Raw feed', cls: 'feed', from: 'FEED.outlet', to: 'HEATER.inlet' },
            { id: 'S02', name: 'Preheated feed', cls: 'vapor', from: 'HEATER.exit', to: 'COLUMN.feed' },
            { id: 'S03', name: 'Benzene overhead', cls: 'overhead', from: 'COLUMN.overhead', to: null },
          ],
          specs: [
            { unit: 'COLUMN', key: 'reflux', value: 2.5 },
          ],
          controller: null,
          notes: ['Auto-repair will wire omitted bottoms sink'],
        });
      }

      if (label.startsWith('engineer:')) {
        engineerCalls++;
        return JSON.stringify({
          thinking: 'Compiled plant already validates, solves, and hits 97% benzene purity.',
          actions: [],
          done: true,
          doneReason: 'verified compiled blueprint',
        });
      }

      if (label === 'critic') {
        inFlight++;
        maxConcurrentCriticDocent = Math.max(maxConcurrentCriticDocent, inFlight);
        await new Promise((r) => setTimeout(r, 40));
        inFlight--;
        return JSON.stringify({
          verdict: 'pass',
          score: 96,
          summary: 'Clean 3-unit binary distillation separation at 97% purity.',
          strengths: ['converged cleanly', 'high benzene recovery'],
          issues: [],
          suggestions: [],
        });
      }

      if (label === 'docent') {
        inFlight++;
        maxConcurrentCriticDocent = Math.max(maxConcurrentCriticDocent, inFlight);
        await new Promise((r) => setTimeout(r, 40));
        inFlight--;
        return JSON.stringify({
          title: 'Benzene–Toluene Separation Tour',
          steps: [
            { unit: 'FEED', title: 'Binary Feed', text: 'Orion here — we start with five hundred kilomoles per hour of benzene and toluene liquid entering the battery limit.' },
            { unit: 'HEATER', title: 'Feed Preheater', text: 'This exchanger brings our mixture to boiling temperature so the trays receive a nearly saturated liquid feed.' },
            { unit: 'COLUMN', title: 'Sieve-Tray Tower', text: 'Across fourteen equilibrium stages, benzene rises overhead at ninety-seven percent purity while toluene exits as bottoms.' },
          ],
        });
      }

      throw new Error(`unexpected label: ${label}`);
    }
  }

  const events: BuildEvent[] = [];
  await runAgentBuild('Build a benzene–toluene distillation column at 97% purity.', {
    llm: new CompiledScriptLlm(),
    emit: (e) => events.push(e),
    compileBlueprint: true,
  });

  const phases = events
    .filter((e) => e.type === 'phase')
    .map((e) => (e as { phase: string }).phase);
  const done = events.find((e) => e.type === 'done') as Extract<BuildEvent, { type: 'done' }> | undefined;
  const verdict = events.find((e) => e.type === 'verdict');
  const tour = events.find((e) => e.type === 'tour');
  const fam = events.find((e) => e.type === 'family') as Extract<BuildEvent, { type: 'family' }> | undefined;

  check('fast route picked distillation family', fam?.family === 'distillation', fam?.family);
  check(
    'phases emit in exact canonical order',
    JSON.stringify(phases) === JSON.stringify(['architect', 'engineer', 'solver', 'critic', 'docent']),
    JSON.stringify(phases),
  );
  check('engineer finishes in 1 quick verification turn', engineerCalls === 1, String(engineerCalls));
  check('critic and docent executed concurrently', maxConcurrentCriticDocent === 2, String(maxConcurrentCriticDocent));
  check('done.success === true', done?.success === true);
  check('compiled + auto-repaired graph has 3 units & 4 streams', done?.unitCount === 3 && done?.streamCount === 4, `${done?.unitCount}/${done?.streamCount}`);
  check('verdict and docent tour emitted', Boolean(verdict && tour));
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) {
  console.log('\nFAILURES:');
  failures.forEach((f) => console.log(` - ${f}`));
  process.exit(1);
}
