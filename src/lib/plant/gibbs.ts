import { z } from 'zod';
import autopsyCatalogJson from '@/data/plant/autopsy-cases.json';
import { retrievePlantContext } from './rag';
import {
  type PlantAutopsyCasesCatalog,
  type PlantFocusId,
  type PlantInput,
  PlantInputSchema,
  type PlantResult,
} from './schema';
import { solvePlant } from './solver';

const autopsyCatalog = autopsyCatalogJson as PlantAutopsyCasesCatalog;

export const PLANT_GIBBS_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash',
  'gemini-3-flash-preview',
  'gemini-2.5-flash',
] as const;

export const PlantGibbsChatMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().min(1).max(6000),
});

export const PlantGibbsUiContextSchema = z.object({
  mode: z.enum(['guide', 'lab', 'autopsy', 'quiz']),
  workbenchTab: z.enum(['operate', 'streams', 'autopsy', 'sources']),
  focusedUnit: z.enum(['overview', 'r100', 'e100', 't101']),
  drawerOpen: z.boolean(),
  input: PlantInputSchema,
  baselineInput: PlantInputSchema.nullable(),
  viewingBaseline: z.boolean(),
  shellMode: z.enum(['assembled', 'cutaway', 'glass']),
  colorMode: z.enum(['realistic', 'composition', 'temperature', 'fouling', 'conversion']),
  overlays: z.object({
    flowPath: z.boolean(),
    heatPath: z.boolean(),
    isolate: z.boolean(),
    ghost: z.boolean().optional(),
    pidTags: z.boolean().optional(),
    explode: z.number().min(0).max(1),
  }),
  activePresetId: z.string(),
  activeAutopsyId: z.string().nullable().default(null),
  revealedClueCount: z.number().int().min(0).max(10).default(0),
  autopsySolved: z.boolean().default(false),
});

export const PlantGibbsRequestSchema = z.object({
  equipment: z.literal('plant'),
  messages: z.array(PlantGibbsChatMessageSchema).min(1).max(20),
  context: PlantGibbsUiContextSchema,
});

export type PlantGibbsUiContext = z.infer<typeof PlantGibbsUiContextSchema>;
export type PlantGibbsRequest = z.infer<typeof PlantGibbsRequestSchema>;

export type PlantGibbsClientAction =
  | {
      kind: 'focus_plant_unit';
      narration: string;
      focusedUnit: PlantFocusId;
      cameraPreset?: string;
      shellMode?: 'assembled' | 'cutaway' | 'glass';
      workbenchTab?: 'operate' | 'streams' | 'autopsy' | 'sources';
    }
  | {
      kind: 'update_plant_controls';
      narration: string;
      nextInput: PlantInput;
      pinBaselineFirst?: boolean;
      summaryText: string;
    }
  | {
      kind: 'compare_plant_baseline';
      narration: string;
      deltaSummary: string;
    };

export type PlantGibbsStreamEvent =
  | { type: 'status'; text: string }
  | { type: 'action'; action: PlantGibbsClientAction }
  | { type: 'delta'; text: string }
  | { type: 'citations'; provenanceIds: string[]; partIds: string[] }
  | { type: 'done'; modelUsed: string }
  | { type: 'error'; message: string };

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function summarizeSolvedPlant(solved: PlantResult) {
  return {
    overallStatus: solved.overallStatus,
    unitStatus: solved.unitStatus,
    warnings: solved.warnings,
    cascadeChain: solved.cascadeChain,
    pgProdKgH: Number(solved.pgProdKgH.toFixed(1)),
    pgPurityMassPct: Number((solved.pgPurityMassFrac * 100).toFixed(1)),
    streams: {
      s1: {
        T_C: Number(solved.streams.s1.tempC.toFixed(1)),
        massKgH: Number(solved.streams.s1.massFlowKgH.toFixed(0)),
      },
      s2: {
        T_C: Number(solved.streams.s2.tempC.toFixed(1)),
        P_bar: Number(solved.streams.s2.pressureBar.toFixed(2)),
        poKgH: Number((solved.streams.s2.speciesKmolH.po * 58.08).toFixed(1)),
      },
      s3: {
        T_C: Number(solved.streams.s3.tempC.toFixed(1)),
        q: Number(solved.streams.s3.q.toFixed(3)),
        vaporPct: Number((solved.streams.s3.vaporFrac * 100).toFixed(1)),
        T_bub_C: Number(solved.t101.bubblePointFeedC.toFixed(1)),
      },
      s4: {
        xD_Pct: Number((solved.t101.xD * 100).toFixed(1)),
        poSlipKgH: Number(solved.t101.poSlipOverheadKgH.toFixed(1)),
      },
      s5: {
        T_C: Number(solved.streams.s5.tempC.toFixed(1)),
        xB_Pct: Number((solved.t101.xB * 100).toFixed(2)),
        pgKgH: Number(solved.pgProdKgH.toFixed(1)),
      },
      sVent_KgH: Number(solved.streams.sVent.massFlowKgH.toFixed(1)),
    },
    r100: {
      T_C: Number(solved.r100.tempC.toFixed(1)),
      X_A_Pct: Number((solved.r100.conversion * 100).toFixed(1)),
      P_bar: Number(solved.r100.safety.vesselPressureBar.toFixed(2)),
      qJacketKW: Number(solved.r100.qJacketKW.toFixed(0)),
    },
    e100: {
      dutyKW: Number(solved.e100.dutyKW.toFixed(0)),
      uOverall: Number(solved.e100.uOverallWm2K.toFixed(0)),
      foulingPct: Number(solved.e100.resistances.foulingPct.toFixed(1)),
      arrangement: solved.e100.flowArrangement,
    },
    t101: {
      maxFloodPct: Number((solved.t101.maxFloodFrac * 100).toFixed(1)),
      rectFloodPct: Number((solved.t101.rectFloodFrac * 100).toFixed(1)),
      stripFloodPct: Number((solved.t101.stripFloodFrac * 100).toFixed(1)),
      regime: solved.t101.hydraulicRegime,
      qcKW: Number(solved.t101.qcKW.toFixed(0)),
      qrKW: Number(solved.t101.qrKW.toFixed(0)),
    },
    massBalanceErrRel: solved.massBalanceErrRel,
    energyBalanceErrRel: solved.energyBalanceErrRel,
  };
}

export function buildPlantGibbsSystemPrompt(
  ctx: PlantGibbsUiContext,
  solved: PlantResult,
  userQuery = '',
): string {
  const activeAutopsy = ctx.activeAutopsyId
    ? autopsyCatalog.cases.find((c) => c.id === ctx.activeAutopsyId) ?? null
    : null;

  const rag = retrievePlantContext({
    query: userQuery,
    focusedUnit: ctx.focusedUnit,
    activeWarnings: solved.warnings,
  });

  const sections: string[] = [
    `You are **Gibbs**, ProcessX's voice-first plant engineering copilot for the **Connected Propylene Glycol Plant** (S-1 Fresh Feed -> R-100 Exothermic CSTR -> S-2 -> E-100 Cooler -> S-3 -> T-101 Vacuum Product Recovery Column -> S-4 Distillate & S-5 PG Bottoms).

## NON-NEGOTIABLE RULES
1. NEVER calculate or invent numbers. Read every value strictly from Live Plant Telemetry or tool outputs.
2. When asked to inspect a unit ("zoom on E-100", "show T-101 flooding"), change unit controls, or compare against baseline, call the plant tools immediately with a brief 1-sentence \`narration\`.
3. Reply in **2–4 punchy spoken sentences (~35–70 words)** using plain Unicode (T_S3, X_A, q, Rf, 68.0 °C). Never use LaTeX \`$\` delimiters.`,

    `## LIVE CONNECTED PLANT SNAPSHOT
- Focused 3D Unit: ${ctx.focusedUnit}, Tab: ${ctx.workbenchTab}, Mode: ${ctx.mode}
- Solved Plant Telemetry: ${JSON.stringify(summarizeSolvedPlant(solved))}`,
  ];

  if (ctx.mode === 'autopsy' && activeAutopsy) {
    if (ctx.autopsySolved) {
      sections.push(
        `## PLANT AUTOPSY (SOLVED)
${activeAutopsy.caseNumber} "${activeAutopsy.title}" solved! Root cause: ${activeAutopsy.faultLabel}. ${activeAutopsy.faultDiagnosis}`,
      );
    } else {
      sections.push(
        `## PLANT AUTOPSY (ACTIVE — ANTI-SPOILER GUARD)
${activeAutopsy.caseNumber}: "${activeAutopsy.title}". Symptom: ${activeAutopsy.symptomSummary}. Clues seen: ${ctx.revealedClueCount}/${activeAutopsy.clues.length}. Guide upstream/downstream stream troubleshooting WITHOUT revealing the hidden fault label or exact recommended fix.`,
      );
    }
  }

  if (rag.formatted) {
    sections.push(`## RETRIEVED PLANT KNOWLEDGE\n${rag.formatted}`);
  }

  return sections.join('\n\n');
}

interface GeminiPart {
  text?: string;
  functionCall?: { name: string; args?: Record<string, unknown> };
  functionResponse?: { name: string; response: Record<string, unknown> };
  [k: string]: unknown;
}

interface GeminiContent {
  role: 'user' | 'model';
  parts: GeminiPart[];
}

const PLANT_FUNCTION_DECLARATIONS = [
  {
    name: 'focus_plant_unit',
    description:
      'Fly 3D Smart-LOD camera to focus R-100, E-100, T-101, or Full Plant overview and optionally open cutaway/glass view or switch workbench tab.',
    parameters: {
      type: 'OBJECT',
      properties: {
        narration: { type: 'STRING' },
        focusedUnit: { type: 'STRING', description: 'overview, r100, e100, or t101' },
        shellMode: { type: 'STRING', description: 'assembled, cutaway, or glass' },
        workbenchTab: { type: 'STRING', description: 'operate, streams, autopsy, or sources' },
      },
      required: ['narration', 'focusedUnit'],
    },
  },
  {
    name: 'update_plant_controls',
    description:
      'Adjust R-100, E-100, or T-101 plant operating parameters simultaneously in the connected train.',
    parameters: {
      type: 'OBJECT',
      properties: {
        narration: { type: 'STRING' },
        pinBaselineFirst: { type: 'BOOLEAN' },
        r100CoolantFlowKgS: { type: 'NUMBER' },
        r100FeedTempC: { type: 'NUMBER' },
        r100FeedConcMolM3: { type: 'NUMBER' },
        r100AgitatorRpm: { type: 'NUMBER' },
        r100BranchPreference: { type: 'STRING', description: 'ignited or extinguished' },
        e100ColdFlowKgS: { type: 'NUMBER' },
        e100ColdInletTempC: { type: 'NUMBER' },
        e100FoulingFactor: { type: 'NUMBER' },
        e100PluggedTubePct: { type: 'NUMBER' },
        e100FlowArrangement: { type: 'STRING', description: 'counter-current or co-current' },
        t101BoilupKmolH: { type: 'NUMBER' },
        t101TopPressureBar: { type: 'NUMBER' },
        t101ColumnDiameterM: { type: 'NUMBER' },
      },
      required: ['narration'],
    },
  },
  {
    name: 'compare_plant_baseline',
    description: 'Compare current plant KPIs against pinned baseline.',
    parameters: {
      type: 'OBJECT',
      properties: {
        narration: { type: 'STRING' },
      },
      required: ['narration'],
    },
  },
];

function executePlantToolCall(
  name: string,
  args: Record<string, unknown>,
  state: { ctx: PlantGibbsUiContext; workingInput: PlantInput },
  emit: (ev: PlantGibbsStreamEvent) => void,
): Record<string, unknown> {
  const narration =
    typeof args.narration === 'string' && args.narration.trim()
      ? args.narration.trim()
      : 'Updating connected PG plant view.';

  if (name === 'focus_plant_unit') {
    const rawUnit = String(args.focusedUnit ?? 'overview').toLowerCase();
    const focusedUnit: PlantFocusId =
      rawUnit === 'r100' || rawUnit === 'e100' || rawUnit === 't101'
        ? rawUnit
        : 'overview';
    const shell =
      args.shellMode === 'assembled' || args.shellMode === 'glass' || args.shellMode === 'cutaway'
        ? args.shellMode
        : undefined;
    const tab =
      args.workbenchTab === 'operate' ||
      args.workbenchTab === 'streams' ||
      args.workbenchTab === 'autopsy' ||
      args.workbenchTab === 'sources'
        ? args.workbenchTab
        : undefined;

    emit({
      type: 'action',
      action: {
        kind: 'focus_plant_unit',
        narration,
        focusedUnit,
        cameraPreset: focusedUnit,
        shellMode: shell,
        workbenchTab: tab,
      },
    });
    const solved = solvePlant(state.workingInput);
    return { focusedUnit, summary: summarizeSolvedPlant(solved) };
  }

  if (name === 'update_plant_controls') {
    const next: PlantInput = structuredClone(state.workingInput);
    if (typeof args.r100CoolantFlowKgS === 'number') {
      next.r100.coolantFlowKgS = clamp(args.r100CoolantFlowKgS, 0.05, 12);
    }
    if (typeof args.r100FeedTempC === 'number') {
      next.r100.feedTempC = clamp(args.r100FeedTempC, 10, 45);
    }
    if (typeof args.r100FeedConcMolM3 === 'number') {
      next.r100.feedConcMolM3 = clamp(args.r100FeedConcMolM3, 1500, 5500);
    }
    if (typeof args.r100AgitatorRpm === 'number') {
      next.r100.agitatorRpm = clamp(Math.round(args.r100AgitatorRpm), 0, 240);
    }
    if (args.r100BranchPreference === 'ignited' || args.r100BranchPreference === 'extinguished') {
      next.r100.branchPreference = args.r100BranchPreference;
    }
    if (typeof args.e100ColdFlowKgS === 'number') {
      next.e100.mColdKgS = clamp(args.e100ColdFlowKgS, 1.0, 15.0);
    }
    if (typeof args.e100ColdInletTempC === 'number') {
      next.e100.tColdInC = clamp(args.e100ColdInletTempC, 10, 36);
    }
    if (typeof args.e100FoulingFactor === 'number') {
      next.e100.foulingFactor = clamp(args.e100FoulingFactor, 0, 0.003);
    }
    if (typeof args.e100PluggedTubePct === 'number') {
      next.e100.pluggedTubePct = clamp(args.e100PluggedTubePct, 0, 60);
    }
    if (args.e100FlowArrangement === 'counter-current' || args.e100FlowArrangement === 'co-current') {
      next.e100.flowArrangement = args.e100FlowArrangement;
    }
    if (typeof args.t101BoilupKmolH === 'number') {
      next.t101.boilupKmolH = clamp(args.t101BoilupKmolH, 140, 520);
    }
    if (typeof args.t101TopPressureBar === 'number') {
      next.t101.topPressureBar = clamp(args.t101TopPressureBar, 0.3, 1.2);
    }
    if (typeof args.t101ColumnDiameterM === 'number') {
      next.t101.columnDiameterM = clamp(args.t101ColumnDiameterM, 1.0, 3.0);
    }

    state.workingInput = next;
    const solved = solvePlant(next);
    const summaryText = `S-2 ${solved.streams.s2.tempC.toFixed(1)}°C -> S-3 ${solved.streams.s3.tempC.toFixed(1)}°C -> T-101 ${(solved.t101.maxFloodFrac * 100).toFixed(0)}% flood`;

    emit({
      type: 'action',
      action: {
        kind: 'update_plant_controls',
        narration,
        nextInput: next,
        pinBaselineFirst: Boolean(args.pinBaselineFirst),
        summaryText,
      },
    });
    return summarizeSolvedPlant(solved);
  }

  const curr = solvePlant(state.workingInput);
  const base = state.ctx.baselineInput ? solvePlant(state.ctx.baselineInput) : null;
  const deltaSummary = base
    ? `ΔPG ${(curr.pgProdKgH - base.pgProdKgH).toFixed(0)} kg/h, ΔT_S3 ${(curr.streams.s3.tempC - base.streams.s3.tempC).toFixed(1)} °C, ΔFlood ${((curr.t101.maxFloodFrac - base.t101.maxFloodFrac) * 100).toFixed(1)}%`
    : `Current PG ${curr.pgProdKgH.toFixed(0)} kg/h, T_S3 ${curr.streams.s3.tempC.toFixed(1)} °C, T-101 ${(curr.t101.maxFloodFrac * 100).toFixed(0)}% flood`;

  emit({
    type: 'action',
    action: {
      kind: 'compare_plant_baseline',
      narration,
      deltaSummary,
    },
  });
  return { current: summarizeSolvedPlant(curr), deltaSummary };
}

export async function streamPlantGibbsTurn(
  req: PlantGibbsRequest,
  emit: (ev: PlantGibbsStreamEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const apiKey = (process.env.GOOGLE_API_KEY ?? '').trim();
  if (!apiKey) {
    emit({ type: 'error', message: 'GOOGLE_API_KEY is not configured' });
    return;
  }

  const solvedInitial = solvePlant(req.context.input);
  const state = {
    ctx: req.context,
    workingInput: structuredClone(req.context.input),
  };

  const lastUserMsg = [...req.messages].reverse().find((m) => m.role === 'user')?.content ?? '';
  const systemPrompt = buildPlantGibbsSystemPrompt(req.context, solvedInitial, lastUserMsg);

  const contents: GeminiContent[] = req.messages.slice(-8).map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  let activeModel: string = PLANT_GIBBS_MODELS[0];
  let step1Content: GeminiContent | null = null;
  let lastError = 'Gemini request failed';

  for (let i = 0; i < PLANT_GIBBS_MODELS.length; i++) {
    if (signal?.aborted) return;
    const candidate = PLANT_GIBBS_MODELS[i];
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(candidate)}:generateContent`;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents,
          tools: [{ functionDeclarations: PLANT_FUNCTION_DECLARATIONS }],
          generationConfig: {
            temperature: 0.25,
            thinkingConfig: { thinkingLevel: 'MINIMAL' },
          },
        }),
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(20_000)])
          : AbortSignal.timeout(20_000),
      });

      if (!res.ok) {
        const detail = (await res.text().catch(() => '')).slice(0, 280);
        lastError = `Gemini (${candidate}) HTTP ${res.status}: ${detail}`;
        if ((res.status === 404 || res.status === 429 || res.status >= 500) && i < PLANT_GIBBS_MODELS.length - 1) {
          continue;
        }
        emit({ type: 'error', message: lastError });
        return;
      }

      const payload = (await res.json()) as { candidates?: Array<{ content?: GeminiContent }> };
      const c = payload.candidates?.[0]?.content;
      if (c && Array.isArray(c.parts) && c.parts.length > 0) {
        activeModel = candidate;
        step1Content = c;
        break;
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      if (i === PLANT_GIBBS_MODELS.length - 1 || signal?.aborted) {
        emit({ type: 'error', message: lastError });
        return;
      }
    }
  }

  if (!step1Content) {
    emit({ type: 'error', message: lastError });
    return;
  }

  const functionCalls = step1Content.parts.filter((p) => Boolean(p.functionCall));
  const initialText = step1Content.parts.map((p) => p.text ?? '').join('');

  if (functionCalls.length === 0) {
    if (initialText) emit({ type: 'delta', text: initialText });
  } else {
    emit({ type: 'status', text: 'Solving coupled plant flowsheet...' });
    const functionResponseParts: Array<{
      functionResponse: { name: string; response: Record<string, unknown> };
    }> = [];
    for (const p of functionCalls) {
      const fc = p.functionCall!;
      const out = executePlantToolCall(fc.name, fc.args ?? {}, state, emit);
      functionResponseParts.push({
        functionResponse: { name: fc.name, response: out },
      });
    }

    const step2Contents = [
      ...contents,
      step1Content,
      { role: 'user', parts: functionResponseParts },
    ];
    const streamUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(activeModel)}:streamGenerateContent?alt=sse`;
    try {
      const sRes = await fetch(streamUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: step2Contents,
          tools: [{ functionDeclarations: PLANT_FUNCTION_DECLARATIONS }],
          generationConfig: {
            temperature: 0.25,
            thinkingConfig: { thinkingLevel: 'MINIMAL' },
          },
        }),
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(25_000)])
          : AbortSignal.timeout(25_000),
      });

      if (!sRes.ok || !sRes.body) {
        const s = solvePlant(state.workingInput);
        emit({
          type: 'delta',
          text: `Updated plant train: R-100 at ${s.r100.tempC.toFixed(1)} °C, S-3 exits E-100 at ${s.streams.s3.tempC.toFixed(1)} °C, T-101 at ${(s.t101.maxFloodFrac * 100).toFixed(0)}% flood.`,
        });
      } else {
        const reader = sRes.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';
          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith('data:')) continue;
            const jsonStr = line.slice(5).trim();
            if (!jsonStr || jsonStr === '[DONE]') continue;
            try {
              const chunk = JSON.parse(jsonStr) as {
                candidates?: Array<{ content?: { parts?: GeminiPart[] } }>;
              };
              for (const part of chunk.candidates?.[0]?.content?.parts ?? []) {
                if (part.text) emit({ type: 'delta', text: part.text });
              }
            } catch {
              // ignore partial SSE chunks
            }
          }
        }
      }
    } catch {
      const s = solvePlant(state.workingInput);
      emit({
        type: 'delta',
        text: `Updated plant train: R-100 ${s.r100.tempC.toFixed(1)} °C, S-3 ${s.streams.s3.tempC.toFixed(1)} °C, T-101 ${(s.t101.maxFloodFrac * 100).toFixed(0)}% flood.`,
      });
    }
  }

  emit({ type: 'citations', provenanceIds: [], partIds: [state.ctx.focusedUnit] });
  emit({ type: 'done', modelUsed: activeModel });
}
