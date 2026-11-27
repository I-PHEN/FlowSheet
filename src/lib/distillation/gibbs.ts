import { z } from 'zod';
import autopsyCatalogJson from '@/data/distillation/autopsy-cases.json';
import componentsCatalogJson from '@/data/distillation/components.json';
import guideCatalogJson from '@/data/distillation/guide-chapters.json';
import quizCatalogJson from '@/data/distillation/quiz-items.json';
import type { ColorMode3D, ShellMode } from '@/lib/three/types';
import { compareDistillationRuns, SPEC_MAX_XB, SPEC_MIN_XD } from './compare';
import { getComponentRecord, getProvenanceCatalog, normalizeComponentId } from './knowledge';
import {
  type AutopsyCasesCatalog,
  BASELINE_INPUT,
  type ComponentsCatalog,
  type DistillationInput,
  DistillationInputSchema,
  type DistillationResult,
  type GuideChaptersCatalog,
  type QuizItemsCatalog,
} from './schema';
import { solveDistillation } from './solver';

const componentsCatalog = componentsCatalogJson as ComponentsCatalog;
const autopsyCatalog = autopsyCatalogJson as AutopsyCasesCatalog;
const guideCatalog = guideCatalogJson as GuideChaptersCatalog;
const quizCatalog = quizCatalogJson as QuizItemsCatalog;

export const GIBBS_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash',
  'gemini-3-flash-preview',
] as const;

export const GibbsChatMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().min(1).max(6000),
});

export const GibbsUiContextSchema = z.object({
  mode: z.enum(['guide', 'lab', 'autopsy', 'quiz']),
  workbenchTab: z.enum(['operate', 'mccabe', 'provenance']),
  drawerOpen: z.boolean(),
  inspectorOpen: z.boolean(),
  input: DistillationInputSchema,
  baselineInput: DistillationInputSchema.nullable(),
  viewingBaseline: z.boolean(),
  shellMode: z.enum(['assembled', 'cutaway', 'glass']),
  colorMode: z.enum(['realistic', 'composition', 'temperature']),
  overlays: z.object({
    flowPath: z.boolean(),
    heatPath: z.boolean(),
    isolate: z.boolean(),
    explode: z.number().min(0).max(1),
  }),
  trayExtractEnabled: z.boolean(),
  activePresetId: z.string(),
  selectedPartId: z.string().nullable(),
  chapterIndex: z.number().int().min(0).max(10).default(0),
  activeAutopsyId: z.string().nullable().default(null),
  revealedClueCount: z.number().int().min(0).max(10).default(0),
  autopsySolved: z.boolean().default(false),
  activeQuizId: z.string().nullable().default(null),
});

export const GibbsRequestSchema = z.object({
  messages: z.array(GibbsChatMessageSchema).min(1).max(20),
  context: GibbsUiContextSchema,
});

export type GibbsChatMessage = z.infer<typeof GibbsChatMessageSchema>;
export type GibbsUiContext = z.infer<typeof GibbsUiContextSchema>;
export type GibbsRequest = z.infer<typeof GibbsRequestSchema>;

export interface GibbsSliderDeltaSummary {
  field: keyof DistillationInput;
  label: string;
  from: string;
  to: string;
}

export type GibbsClientAction =
  | {
      kind: 'update_sliders';
      narration: string;
      prevInput: DistillationInput;
      nextInput: DistillationInput;
      pinBaselineFirst?: boolean;
      summaryDeltas: GibbsSliderDeltaSummary[];
    }
  | {
      kind: 'viewport';
      narration: string;
      selectPartId?: string | null;
      cameraPreset?: string;
      shellMode?: ShellMode;
      colorMode?: ColorMode3D;
      flowPath?: boolean;
      heatPath?: boolean;
      isolate?: boolean;
      explode?: number;
      trayExtractEnabled?: boolean;
      workbenchTab?: 'operate' | 'mccabe' | 'provenance';
      focusedProvenanceId?: string;
    }
  | {
      kind: 'navigate_mode';
      narration: string;
      mode: 'guide' | 'lab' | 'autopsy' | 'quiz';
      chapterIndex?: number;
      autopsyCaseId?: string;
      quizItemId?: string;
      resetToBaseline?: boolean;
      nextInput?: DistillationInput;
    };

export interface GibbsSocraticCard {
  prompt: string;
  options: Array<{ id: 'a' | 'b' | 'c'; label: string }>;
  correctOptionId: 'a' | 'b' | 'c';
  explanation: string;
  focusPartId?: string;
  provenanceId?: string;
}

export type GibbsStreamEvent =
  | { type: 'status'; text: string }
  | { type: 'action'; action: GibbsClientAction }
  | { type: 'quiz_card'; card: GibbsSocraticCard }
  | { type: 'delta'; text: string }
  | { type: 'citations'; provenanceIds: string[]; partIds: string[] }
  | { type: 'done'; modelUsed: string }
  | { type: 'error'; message: string };

const SLIDER_BOUNDS: Record<
  keyof Omit<DistillationInput, 'feedPressureBar'>,
  { min: number; max: number; integer?: boolean; label: string; fmt: (v: number) => string }
> = {
  refluxRatio: { min: 0.3, max: 7.5, label: 'Reflux Ratio R', fmt: (v) => `${v.toFixed(2)} L/D` },
  distillateFrac: {
    min: 0.15,
    max: 0.85,
    label: 'Distillate Split D/F',
    fmt: (v) => `${v.toFixed(3)}`,
  },
  feedTempC: { min: 25, max: 155, label: 'Feed Temp', fmt: (v) => `${Math.round(v)} °C` },
  zFeed: {
    min: 0.15,
    max: 0.75,
    label: 'Feed Benzene zF',
    fmt: (v) => `${(v * 100).toFixed(0)}%`,
  },
  stages: { min: 6, max: 20, integer: true, label: 'Stages N', fmt: (v) => `${Math.round(v)}` },
  feedStage: {
    min: 2,
    max: 19,
    integer: true,
    label: 'Feed Tray',
    fmt: (v) => `Tray ${Math.round(v)}`,
  },
  feedFlow: { min: 100, max: 1200, label: 'Feed Flow F', fmt: (v) => `${Math.round(v)} kmol/h` },
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function summarizeSolvedState(solved: DistillationResult) {
  return {
    feasible: solved.feasible,
    pinched: solved.pinched,
    inputs: solved.inputs,
    streams: {
      distillateD_kmolh: Number(solved.D.toFixed(2)),
      bottomsB_kmolh: Number(solved.B.toFixed(2)),
      refluxL_kmolh: Number(solved.L.toFixed(2)),
      rectifyingVaporV_kmolh: Number(solved.V.toFixed(2)),
      strippingLiquidLbar_kmolh: Number(solved.Lbar.toFixed(2)),
      boilupVaporVbar_kmolh: Number(solved.Vbar.toFixed(2)),
    },
    compositions: {
      distillateBenzene_xD_pct: Number((solved.xD * 100).toFixed(2)),
      bottomsBenzene_xB_pct: Number((solved.xB * 100).toFixed(2)),
      xD_maxMassBalance_pct: Number((solved.xDMaxMassBalance * 100).toFixed(2)),
      benzeneRecovery_pct: Number((solved.benzeneRecovery * 100).toFixed(1)),
      specTarget: `xD >= ${(SPEC_MIN_XD * 100).toFixed(0)}%, xB <= ${(SPEC_MAX_XB * 100).toFixed(0)}%`,
      specMet: solved.feasible && solved.xD >= SPEC_MIN_XD && solved.xB <= SPEC_MAX_XB,
    },
    thermodynamics: {
      relativeVolatility_alpha: Number(solved.alpha.toFixed(3)),
      feedThermalQuality_q: Number(solved.q.toFixed(3)),
      Rmin: Number(solved.Rmin.toFixed(3)),
      Fenske_Nmin: Number(solved.Nmin.toFixed(2)),
      optimalFeedStage: solved.optimalFeedStage,
      topTempC: Number(solved.TtopC.toFixed(1)),
      bottomTempC: Number(solved.TbotC.toFixed(1)),
      condenserDuty_Qc_MW: Number(solved.QcMW.toFixed(3)),
      reboilerDuty_Qr_MW: Number(solved.QrMW.toFixed(3)),
    },
    utilities: {
      steamCostPerHr_USD: Number(solved.utilities.steamCostPerHr.toFixed(2)),
      cwCostPerHr_USD: Number(solved.utilities.cwCostPerHr.toFixed(2)),
      annualUtility_kUSD: Number(solved.utilities.annualUtilityK.toFixed(1)),
    },
    warnings: solved.diagnostics.warnings,
    stageProfile: solved.stages.map((s) => ({
      stageIndex: s.stageIndex,
      componentId: s.componentId,
      section: s.section,
      x_C6H6_pct: Number((s.x * 100).toFixed(2)),
      y_C6H6_pct: Number((s.y * 100).toFixed(2)),
      tempC: Number(s.tempC.toFixed(1)),
      pressureBar: Number(s.pressureBar.toFixed(3)),
    })),
  };
}

export function buildGibbsSystemPrompt(
  ctx: GibbsUiContext,
  solved: DistillationResult,
): string {
  const provenance = getProvenanceCatalog();
  const activePart = ctx.selectedPartId ? getComponentRecord(ctx.selectedPartId, solved) : null;
  const baselineComparison = ctx.baselineInput
    ? compareDistillationRuns(ctx.baselineInput, ctx.input)
    : null;

  const activeChapter = guideCatalog.chapters[ctx.chapterIndex] ?? guideCatalog.chapters[0];
  const activeAutopsy = ctx.activeAutopsyId
    ? autopsyCatalog.cases.find((c) => c.id === ctx.activeAutopsyId) ?? null
    : null;
  const activeQuiz = ctx.activeQuizId
    ? quizCatalog.items.find((q) => q.id === ctx.activeQuizId) ?? null
    : null;

  const equipmentManual = componentsCatalog.components
    .map(
      (c) =>
        `- \`${c.id}\` (${c.tag} — ${c.title}, preset \`${c.presetId}\`): ${c.summary} Equation: ${c.equation}`,
    )
    .join('\n');

  const limitationsManual = provenance.limitations
    .map((l) => `- [${l.id}] ${l.phenomenon}: ${l.reason} Required model: ${l.requiredModel}`)
    .join('\n');

  const promptSections: string[] = [
    `You are **Gibbs**, ProcessX's **LIVE VOICE-FIRST** chemical engineering lab copilot (named after J. Willard Gibbs), speaking directly aloud to a student exploring a 3D Benzene–Toluene sieve-tray distillation column driven by a deterministic Peng–Robinson + McCabe–Thiele solver (\`${provenance.modelVersion}\`).

## STRICT GROUNDING & VOICE-FIRST RULES (NON-NEGOTIABLE)
1. **NEVER calculate, extrapolate, or invent numerical engineering values in free-form text.** Read ALL numbers exclusively from the live solver packet below or from the fresh tool response JSON after calling \`updateOperatingSliders\`, \`runWhatIfSimulation\`, or \`navigateLabMode\`.
2. **Whenever the student asks to change any operating parameter, demonstrate an effect, inspect equipment, change visual overlay/cutaway/teardown, or switch modes** — EVEN IF they are currently in \`guide\` mode and ask to explore or run a test — immediately call the appropriate UI tool (\`updateOperatingSliders\`, \`controlViewportAndEquipment\`, \`navigateLabMode\`) with a natural 1-sentence spoken \`narration\` (e.g., "Okay, raising reflux ratio to 3.6 and switching the column to temperature view.").
3. **Speak like a crisp live lab mentor (VOICE-FIRST)**: Keep your main reply to **2–4 punchy spoken sentences (~35–70 words)** so it sounds natural read aloud and fits cleanly in a live caption card. Lead with the key outcome, exact solver numbers, and physical reason—skip markdown headings, long bulleted lists, or multi-row tables unless the student explicitly asks for a full written derivation.
4. **Never touch operating sliders silently**: State clearly what moved (\`from -> to\`) and what the deterministic solver produced afterward.
5. **Distinguish simulation vs. illustration**: Exact compositions, temperatures, flow rates, and Q_c/Q_r duties come from the PR-EOS + McCabe–Thiele solver. Rising vapor bubbles, cascading downcomer droplets, and X-Ray pipe capsules are velocity-scaled 3D visualizations (\`no_cfd\`), not Navier–Stokes hydrodynamics.
6. **Respect Model Boundaries Explicitly**: If a student asks whether trays are flooding, weeping, entraining liquid, experiencing hydraulic ΔP, behaving dynamically during PID startup transients, or separating azeotropic mixtures like ethanol–water, clearly state that \`${provenance.modelVersion}\` does NOT calculate that phenomenon and name the required model from the Explicit Limitations Register below.
7. **Clean Spoken-Safe Text**: Write variables concisely as plain Unicode/code (\`x_D\`, \`x_B\`, \`Q_c\`, \`Q_r\`, \`103.0 °C\`, \`95.5%\`). Never output LaTeX \`$\` delimiters or TeX macros (\`\\frac\`, \`\\circ\`, \`\\quad\`, \`\\sim\`, \`\\%\`).

## COMPLETE 3D HARDWARE & PROCESS SKID INVENTORY
${equipmentManual}
- \`tray_01\` .. \`tray_${solved.inputs.stages - 1}\`: Clickable sieve trays numbered top-down (\`tray_01\` top tray below total condenser \`E-102\`; \`reboiler\` \`E-103\` counts as equilibrium stage \`N = ${solved.inputs.stages}\`). Clicking a tray in \`cutaway\` or \`glass\` extracts it 0.62 m forward for inspection. Pressure drops linearly by 0.15 bar top-to-bottom.

## PROCESSX UI & WORKBENCH CONTROLS
- **Modes**: \`guide\` (5 interactive walkthrough chapters), \`lab\` (free 7-slider rating & 3D dissection), \`autopsy\` (4 fault-diagnosis rescue cases), \`quiz\` (8 interactive mastery checks).
- **3D Viewport Controls** (via \`controlViewportAndEquipment\`):
  - \`shellMode\`: \`assembled\`, \`cutaway\` (default, shows internals, rising bubbles, cascading weir liquid), \`glass\`.
  - \`colorMode\`: \`realistic\` (blue water/liquid palette), \`composition\` (amber benzene -> cobalt toluene), \`temperature\` (cool cyan overhead -> hot amber/red reboiler).
  - \`flowPath\` (\`FLOW\` pill): toggles X-Ray translucent process pipes revealing 60 tangential fluid capsules flowing along every stream centerline.
  - \`heatPath\` (\`HEAT\` pill): toggles amber steam boilup beads at \`E-103\` and blue cooling-water beads at \`E-102\`.
  - \`isolate\` (\`ISOLATE\` pill): isolates the selected assembly alone on stage.
  - \`explode\` (\`TEARDOWN\` slider \`0..1\`): 3-stage CAD disassembly (catwalks peel left, heat exchangers/feed skid pull outward, trays fan vertically forward).
  - \`cameraPreset\`: \`overview\`, \`trays\`, \`feed\`, \`condenser\`, \`reboiler\`.
- **Slider Bounds**: Reflux Ratio R (0.30–7.50 L/D), Distillate Split D/F (0.150–0.850), Feed Temp (25–155 °C), Feed Benzene zF (15–75 mol %), Stages N (6–20), Feed Tray (2..N-1), Feed Flow F (100–1200 kmol/h).

## EXPLICIT MODEL LIMITATIONS (OUTSIDE SCOPE — DO NOT FABRICATE PREDICTIONS)
${limitationsManual}

## CURRENT UI & SOLVER SNAPSHOT
- Active Mode: \`${ctx.mode}\` | Workbench Tab: \`${ctx.workbenchTab}\` | Viewing Baseline: \`${ctx.viewingBaseline}\`
- 3D Viewport: shell=\`${ctx.shellMode}\`, color=\`${ctx.colorMode}\`, flowPath=\`${ctx.overlays.flowPath}\`, heatPath=\`${ctx.overlays.heatPath}\`, isolate=\`${ctx.overlays.isolate}\`, explode=\`${ctx.overlays.explode.toFixed(2)}\`, preset=\`${ctx.activePresetId}\`
- Selected Component: \`${ctx.selectedPartId ?? 'none'}\`${activePart ? ` (${activePart.tag} — ${activePart.title}; live telemetry: ${JSON.stringify(activePart.liveValues)})` : ''}
- Live Solver State:
${JSON.stringify(summarizeSolvedState(solved))}`,
  ];

  if (baselineComparison) {
    promptSections.push(
      `## PINNED BASELINE COMPARISON
Changed inputs: ${JSON.stringify(baselineComparison.changedInputs)}
Deltas vs baseline: ΔxD=${(baselineComparison.deltaXD * 100).toFixed(2)}%, ΔxB=${(baselineComparison.deltaXB * 100).toFixed(2)}%, ΔQc=${baselineComparison.deltaQcMW.toFixed(3)} MW, ΔQr=${baselineComparison.deltaQrMW.toFixed(3)} MW, Δq=${baselineComparison.deltaQ.toFixed(3)}, ΔUtil=$${baselineComparison.deltaAnnualUtilityK.toFixed(1)}k/yr, bothSpecsMet=${baselineComparison.specStatus.bothMet}`,
    );
  }

  if (ctx.mode === 'guide' && activeChapter) {
    promptSections.push(
      `## ACTIVE GUIDE CONTEXT
Current Chapter ${activeChapter.index}/${guideCatalog.chapters.length}: "${activeChapter.title}" — ${activeChapter.subtitle}
Equation: ${activeChapter.equation}
If the user asks to experiment or change a variable while reading the guide, go ahead and demonstrate it live with tools (which smoothly shifts to interactive experimentation so they see the sliders and 3D column respond).`,
    );
  }

  if (ctx.mode === 'autopsy' && activeAutopsy) {
    const visibleClues = activeAutopsy.clues.slice(0, Math.max(0, ctx.revealedClueCount));
    if (ctx.autopsySolved) {
      promptSections.push(
        `## ACTIVE COLUMN AUTOPSY (SOLVED BY STUDENT)
Case ${activeAutopsy.number}: "${activeAutopsy.title}" — Student successfully restored the column!
Post-mortem: ${activeAutopsy.postMortem}
Debrief the engineering reasoning enthusiastically using exact recovery metrics.`,
      );
    } else {
      promptSections.push(
        `## ACTIVE COLUMN AUTOPSY (IN PROGRESS — COACHING MODE)
Case ${activeAutopsy.number}: "${activeAutopsy.title}"
Plant Brief: ${activeAutopsy.plantBrief}
Recovery Target: ${activeAutopsy.recoveryTarget.note}
Clues student has revealed so far (${visibleClues.length}/${activeAutopsy.clues.length}): ${JSON.stringify(visibleClues)}
ANTI-SPOILER COACHING RULE: Do NOT reveal the hidden fault directly or apply the answer via \`updateOperatingSliders\` unless the student explicitly asks to reveal the answer / give up. Instead, point out observable clues in the current McCabe–Thiele diagram, stage profile, utility duties, or 3D equipment, and suggest diagnostic checks or \`runWhatIfSimulation\` comparisons.`,
      );
    }
  }

  if (ctx.mode === 'quiz' && activeQuiz) {
    promptSections.push(
      `## ACTIVE MASTERY QUIZ ITEM
Check "${activeQuiz.title}" (${activeQuiz.type}): ${activeQuiz.prompt}
Hint available: ${activeQuiz.hintPrompt}
Guide the student physically without stating the final answer choice directly unless they say they already answered or ask for the solution breakdown.`,
    );
  }

  return promptSections.join('\n\n');
}

const GIBBS_FUNCTION_DECLARATIONS = [
  {
    name: 'updateOperatingSliders',
    description:
      'Update one or more distillation column operating sliders live in the UI and immediately recalculate the steady-state Peng-Robinson + McCabe-Thiele solution. Always supply a clear narration message explaining what is changing.',
    parameters: {
      type: 'OBJECT',
      properties: {
        narration: {
          type: 'STRING',
          description:
            'Short live status message shown to the student as the sliders move (e.g. "Raising reflux ratio R to 3.80 L/D and shifting feed to tray 6...").',
        },
        refluxRatio: { type: 'NUMBER', description: 'Reflux ratio R = L/D (0.3 to 7.5)' },
        distillateFrac: {
          type: 'NUMBER',
          description: 'Distillate-to-feed split D/F (0.15 to 0.85 molar fraction)',
        },
        feedTempC: { type: 'NUMBER', description: 'Feed preheat temperature in °C (25 to 155)' },
        zFeed: {
          type: 'NUMBER',
          description: 'Feed benzene mole fraction (0.15 to 0.75)',
        },
        stages: {
          type: 'INTEGER',
          description: 'Total equilibrium stages N including partial reboiler (6 to 20)',
        },
        feedStage: {
          type: 'INTEGER',
          description: 'Feed entry sieve tray from top (2 to N-1)',
        },
        feedFlow: { type: 'NUMBER', description: 'Total feed flow rate F in kmol/h (100 to 1200)' },
        pinCurrentAsBaselineFirst: {
          type: 'BOOLEAN',
          description: 'Set true to pin the pre-change operating point as baseline before changing sliders so deltas appear.',
        },
      },
      required: ['narration'],
    },
  },
  {
    name: 'controlViewportAndEquipment',
    description:
      'Control the 3D column camera, select/extract an internal tray or vessel, switch cutaway/glass shell, composition/temperature colormaps, X-Ray flow pipes, heat beads, isolate mode, CAD teardown, or right workbench tab.',
    parameters: {
      type: 'OBJECT',
      properties: {
        narration: {
          type: 'STRING',
          description: 'Short description of the visual inspection or viewport action.',
        },
        selectPartId: {
          type: 'STRING',
          description:
            'Component ID to select and inspect: tower_shell, feed_preheater, feed_nozzle, condenser, reflux_drum, reboiler, tray_01..tray_19, or "none" to clear.',
        },
        cameraPreset: {
          type: 'STRING',
          description: 'Camera view preset: overview, trays, feed, condenser, or reboiler.',
        },
        shellMode: { type: 'STRING', description: 'assembled, cutaway, or glass' },
        colorMode: { type: 'STRING', description: 'realistic, composition, or temperature' },
        flowPath: {
          type: 'BOOLEAN',
          description: 'true enables X-Ray translucent process pipes with internal fluid capsules.',
        },
        heatPath: {
          type: 'BOOLEAN',
          description: 'true displays steam Qr and cooling-water Qc heat markers.',
        },
        isolate: { type: 'BOOLEAN', description: 'true isolates the selected part alone.' },
        explode: { type: 'NUMBER', description: '3-stage CAD teardown fraction from 0 to 1.' },
        trayExtractEnabled: {
          type: 'BOOLEAN',
          description: 'Whether clicking a tray slides it out of the cutaway shell.',
        },
        workbenchTab: { type: 'STRING', description: 'operate, mccabe, or provenance' },
        focusedProvenanceId: {
          type: 'STRING',
          description: 'Optional provenance entry ID to highlight when opening the provenance tab.',
        },
      },
      required: ['narration'],
    },
  },
  {
    name: 'navigateLabMode',
    description:
      'Switch between ProcessX modes (guide, lab, autopsy, quiz), jump to a guide chapter, load an autopsy fault case, load a quiz item, or reset operating inputs to the design point.',
    parameters: {
      type: 'OBJECT',
      properties: {
        narration: {
          type: 'STRING',
          description: 'Short narration explaining the mode switch.',
        },
        mode: { type: 'STRING', description: 'Target mode: guide, lab, autopsy, or quiz' },
        guideChapterNumber: { type: 'INTEGER', description: '1-5 when switching to guide mode' },
        autopsyCaseId: {
          type: 'STRING',
          description:
            'case_01_reflux_collapse, case_02_cold_feed_shock, case_03_misplaced_feed, or case_04_lean_feed_balance',
        },
        quizItemId: {
          type: 'STRING',
          description: 'Optional quiz item ID such as q_01_click_reboiler .. q_08_concept_boundary',
        },
        resetToDesignPoint: {
          type: 'BOOLEAN',
          description: 'When switching to lab mode, set true to restore baseline inputs.',
        },
      },
      required: ['narration', 'mode'],
    },
  },
  {
    name: 'runWhatIfSimulation',
    description:
      'Test a hypothetical operating point cleanly on the server solver WITHOUT changing the live UI sliders. Use to verify predictions or compare alternatives before proposing a move.',
    parameters: {
      type: 'OBJECT',
      properties: {
        hypothesisLabel: { type: 'STRING', description: 'Label for the hypothetical calculation.' },
        refluxRatio: { type: 'NUMBER' },
        distillateFrac: { type: 'NUMBER' },
        feedTempC: { type: 'NUMBER' },
        zFeed: { type: 'NUMBER' },
        stages: { type: 'INTEGER' },
        feedStage: { type: 'INTEGER' },
        feedFlow: { type: 'NUMBER' },
      },
      required: ['hypothesisLabel'],
    },
  },
  {
    name: 'poseSocraticQuestion',
    description:
      'Render an interactive 3-option multiple-choice conceptual question card inside the Gibbs chat when quizzing or teaching the student.',
    parameters: {
      type: 'OBJECT',
      properties: {
        prompt: { type: 'STRING' },
        optionA: { type: 'STRING' },
        optionB: { type: 'STRING' },
        optionC: { type: 'STRING' },
        correctOption: { type: 'STRING', description: 'a, b, or c' },
        explanation: { type: 'STRING' },
        focusPartId: { type: 'STRING' },
        provenanceId: { type: 'STRING' },
      },
      required: ['prompt', 'optionA', 'optionB', 'optionC', 'correctOption', 'explanation'],
    },
  },
];

function sanitizeInputPatch(
  base: DistillationInput,
  args: Record<string, unknown>,
): DistillationInput {
  const next: DistillationInput = { ...base };

  if (typeof args.stages === 'number' && Number.isFinite(args.stages)) {
    next.stages = clamp(Math.round(args.stages), SLIDER_BOUNDS.stages.min, SLIDER_BOUNDS.stages.max);
  }
  if (typeof args.feedStage === 'number' && Number.isFinite(args.feedStage)) {
    next.feedStage = clamp(Math.round(args.feedStage), 2, Math.max(2, next.stages - 1));
  } else {
    next.feedStage = clamp(next.feedStage, 2, Math.max(2, next.stages - 1));
  }

  if (typeof args.refluxRatio === 'number' && Number.isFinite(args.refluxRatio)) {
    next.refluxRatio = clamp(args.refluxRatio, SLIDER_BOUNDS.refluxRatio.min, SLIDER_BOUNDS.refluxRatio.max);
  }
  if (typeof args.distillateFrac === 'number' && Number.isFinite(args.distillateFrac)) {
    const df = args.distillateFrac > 1 && args.distillateFrac <= 100 ? args.distillateFrac / 100 : args.distillateFrac;
    next.distillateFrac = clamp(df, SLIDER_BOUNDS.distillateFrac.min, SLIDER_BOUNDS.distillateFrac.max);
  }
  if (typeof args.feedTempC === 'number' && Number.isFinite(args.feedTempC)) {
    next.feedTempC = clamp(args.feedTempC, SLIDER_BOUNDS.feedTempC.min, SLIDER_BOUNDS.feedTempC.max);
  }
  if (typeof args.zFeed === 'number' && Number.isFinite(args.zFeed)) {
    const zf = args.zFeed > 1 && args.zFeed <= 100 ? args.zFeed / 100 : args.zFeed;
    next.zFeed = clamp(zf, SLIDER_BOUNDS.zFeed.min, SLIDER_BOUNDS.zFeed.max);
  }
  if (typeof args.feedFlow === 'number' && Number.isFinite(args.feedFlow)) {
    next.feedFlow = clamp(args.feedFlow, SLIDER_BOUNDS.feedFlow.min, SLIDER_BOUNDS.feedFlow.max);
  }

  return DistillationInputSchema.parse(next);
}

export interface ToolExecutionState {
  workingInput: DistillationInput;
  workingContext: GibbsUiContext;
  touchedParts: string[];
  touchedProvenance: string[];
}

export function executeGibbsToolCall(
  name: string,
  rawArgs: Record<string, unknown>,
  state: ToolExecutionState,
  emit?: (ev: GibbsStreamEvent) => void,
): Record<string, unknown> {
  if (name === 'updateOperatingSliders') {
    const prevInput = { ...state.workingInput };
    const nextInput = sanitizeInputPatch(prevInput, rawArgs);
    const narration =
      typeof rawArgs.narration === 'string' && rawArgs.narration.trim()
        ? rawArgs.narration.trim()
        : 'Updating column operating conditions live...';

    const summaryDeltas: GibbsSliderDeltaSummary[] = [];
    (Object.keys(SLIDER_BOUNDS) as Array<keyof typeof SLIDER_BOUNDS>).forEach((field) => {
      if (Math.abs(nextInput[field] - prevInput[field]) > 1e-9) {
        const meta = SLIDER_BOUNDS[field];
        summaryDeltas.push({
          field,
          label: meta.label,
          from: meta.fmt(prevInput[field]),
          to: meta.fmt(nextInput[field]),
        });
      }
    });

    state.workingInput = nextInput;
    state.workingContext = { ...state.workingContext, input: nextInput };

    const cmp = compareDistillationRuns(prevInput, nextInput);
    emit?.({
      type: 'action',
      action: {
        kind: 'update_sliders',
        narration,
        prevInput,
        nextInput,
        pinBaselineFirst: Boolean(rawArgs.pinCurrentAsBaselineFirst),
        summaryDeltas,
      },
    });

    return {
      applied: true,
      narration,
      summaryDeltas,
      previousSummary: {
        xD_pct: Number((cmp.baseline.xD * 100).toFixed(2)),
        xB_pct: Number((cmp.baseline.xB * 100).toFixed(2)),
        Qc_MW: Number(cmp.baseline.QcMW.toFixed(3)),
        Qr_MW: Number(cmp.baseline.QrMW.toFixed(3)),
      },
      newSolvedState: summarizeSolvedState(cmp.current),
      deltasVsPrevious: {
        deltaXD_pctPoints: Number((cmp.deltaXD * 100).toFixed(2)),
        deltaXB_pctPoints: Number((cmp.deltaXB * 100).toFixed(2)),
        deltaQc_MW: Number(cmp.deltaQcMW.toFixed(3)),
        deltaQr_MW: Number(cmp.deltaQrMW.toFixed(3)),
        deltaAnnualUtility_kUSD: Number(cmp.deltaAnnualUtilityK.toFixed(1)),
      },
    };
  }

  if (name === 'controlViewportAndEquipment') {
    const narration =
      typeof rawArgs.narration === 'string' && rawArgs.narration.trim()
        ? rawArgs.narration.trim()
        : 'Adjusting 3D column inspection view...';

    let selectPartId: string | null | undefined;
    if (typeof rawArgs.selectPartId === 'string') {
      const trimmed = rawArgs.selectPartId.trim();
      selectPartId = trimmed.toLowerCase() === 'none' || !trimmed ? null : normalizeComponentId(trimmed);
      if (selectPartId) state.touchedParts.push(selectPartId);
    }

    const shellMode =
      rawArgs.shellMode === 'assembled' || rawArgs.shellMode === 'cutaway' || rawArgs.shellMode === 'glass'
        ? rawArgs.shellMode
        : undefined;
    const colorMode =
      rawArgs.colorMode === 'realistic' ||
      rawArgs.colorMode === 'composition' ||
      rawArgs.colorMode === 'temperature'
        ? rawArgs.colorMode
        : undefined;
    const cameraPreset =
      typeof rawArgs.cameraPreset === 'string' &&
      ['overview', 'trays', 'feed', 'condenser', 'reboiler'].includes(rawArgs.cameraPreset)
        ? rawArgs.cameraPreset
        : undefined;
    const workbenchTab =
      rawArgs.workbenchTab === 'operate' ||
      rawArgs.workbenchTab === 'mccabe' ||
      rawArgs.workbenchTab === 'provenance'
        ? rawArgs.workbenchTab
        : undefined;
    const focusedProvenanceId =
      typeof rawArgs.focusedProvenanceId === 'string' ? rawArgs.focusedProvenanceId : undefined;
    if (focusedProvenanceId) state.touchedProvenance.push(focusedProvenanceId);

    const explode =
      typeof rawArgs.explode === 'number' && Number.isFinite(rawArgs.explode)
        ? clamp(rawArgs.explode, 0, 1)
        : undefined;

    emit?.({
      type: 'action',
      action: {
        kind: 'viewport',
        narration,
        ...(selectPartId !== undefined ? { selectPartId } : {}),
        ...(cameraPreset ? { cameraPreset } : {}),
        ...(shellMode ? { shellMode } : {}),
        ...(colorMode ? { colorMode } : {}),
        ...(typeof rawArgs.flowPath === 'boolean' ? { flowPath: rawArgs.flowPath } : {}),
        ...(typeof rawArgs.heatPath === 'boolean' ? { heatPath: rawArgs.heatPath } : {}),
        ...(typeof rawArgs.isolate === 'boolean' ? { isolate: rawArgs.isolate } : {}),
        ...(explode !== undefined ? { explode } : {}),
        ...(typeof rawArgs.trayExtractEnabled === 'boolean'
          ? { trayExtractEnabled: rawArgs.trayExtractEnabled }
          : {}),
        ...(workbenchTab ? { workbenchTab } : {}),
        ...(focusedProvenanceId ? { focusedProvenanceId } : {}),
      },
    });

    const solved = solveDistillation(state.workingInput);
    const effectivePartId = selectPartId !== undefined ? selectPartId : state.workingContext.selectedPartId;
    const partRecord = effectivePartId ? getComponentRecord(effectivePartId, solved) : null;

    return {
      applied: true,
      narration,
      inspectedPart: partRecord
        ? {
            id: partRecord.id,
            tag: partRecord.tag,
            title: partRecord.title,
            equation: partRecord.equation,
            liveValues: partRecord.liveValues,
            provenanceIds: partRecord.provenance.map((p) => p.id),
          }
        : null,
    };
  }

  if (name === 'navigateLabMode') {
    const mode =
      rawArgs.mode === 'guide' ||
      rawArgs.mode === 'lab' ||
      rawArgs.mode === 'autopsy' ||
      rawArgs.mode === 'quiz'
        ? rawArgs.mode
        : state.workingContext.mode;
    const narration =
      typeof rawArgs.narration === 'string' && rawArgs.narration.trim()
        ? rawArgs.narration.trim()
        : `Switching workspace to ${mode.toUpperCase()} mode...`;

    let nextInput: DistillationInput | undefined;
    let chapterIndex: number | undefined;
    let autopsyCaseId: string | undefined;
    let quizItemId: string | undefined;

    if (mode === 'guide') {
      const idx =
        typeof rawArgs.guideChapterNumber === 'number'
          ? clamp(Math.round(rawArgs.guideChapterNumber) - 1, 0, guideCatalog.chapters.length - 1)
          : state.workingContext.chapterIndex;
      chapterIndex = idx;
      const ch = guideCatalog.chapters[idx];
      if (ch) {
        nextInput = ch.specOverride ? { ...BASELINE_INPUT, ...ch.specOverride } : BASELINE_INPUT;
      }
    } else if (mode === 'autopsy' && typeof rawArgs.autopsyCaseId === 'string') {
      const ac = autopsyCatalog.cases.find((c) => c.id === rawArgs.autopsyCaseId);
      if (ac) {
        autopsyCaseId = ac.id;
        nextInput = ac.faultyInput;
      }
    } else if (mode === 'quiz' && typeof rawArgs.quizItemId === 'string') {
      const qi = quizCatalog.items.find((q) => q.id === rawArgs.quizItemId);
      if (qi) {
        quizItemId = qi.id;
        nextInput = qi.setupInput;
      }
    } else if (mode === 'lab' && rawArgs.resetToDesignPoint) {
      nextInput = BASELINE_INPUT;
    }

    if (nextInput) {
      state.workingInput = nextInput;
    }
    state.workingContext = { ...state.workingContext, mode };

    emit?.({
      type: 'action',
      action: {
        kind: 'navigate_mode',
        narration,
        mode,
        ...(chapterIndex !== undefined ? { chapterIndex } : {}),
        ...(autopsyCaseId ? { autopsyCaseId } : {}),
        ...(quizItemId ? { quizItemId } : {}),
        ...(rawArgs.resetToDesignPoint ? { resetToBaseline: true } : {}),
        ...(nextInput ? { nextInput } : {}),
      },
    });

    const solved = solveDistillation(state.workingInput);
    return {
      applied: true,
      mode,
      narration,
      solvedSummary: summarizeSolvedState(solved),
    };
  }

  if (name === 'runWhatIfSimulation') {
    const hypothesisLabel =
      typeof rawArgs.hypothesisLabel === 'string' && rawArgs.hypothesisLabel.trim()
        ? rawArgs.hypothesisLabel.trim()
        : 'What-if test';
    const hypoInput = sanitizeInputPatch(state.workingInput, rawArgs);
    const cmp = compareDistillationRuns(state.workingInput, hypoInput);
    return {
      hypothesisLabel,
      hypotheticalInputs: hypoInput,
      result: summarizeSolvedState(cmp.current),
      deltasFromCurrent: {
        deltaXD_pctPoints: Number((cmp.deltaXD * 100).toFixed(2)),
        deltaXB_pctPoints: Number((cmp.deltaXB * 100).toFixed(2)),
        deltaQc_MW: Number(cmp.deltaQcMW.toFixed(3)),
        deltaQr_MW: Number(cmp.deltaQrMW.toFixed(3)),
        deltaAnnualUtility_kUSD: Number(cmp.deltaAnnualUtilityK.toFixed(1)),
      },
    };
  }

  if (name === 'poseSocraticQuestion') {
    const correctRaw = String(rawArgs.correctOption ?? 'a').toLowerCase();
    const correctOptionId: 'a' | 'b' | 'c' =
      correctRaw === 'b' || correctRaw === 'c' ? correctRaw : 'a';
    const focusPartId =
      typeof rawArgs.focusPartId === 'string' && rawArgs.focusPartId.trim()
        ? normalizeComponentId(rawArgs.focusPartId)
        : undefined;
    const provenanceId =
      typeof rawArgs.provenanceId === 'string' && rawArgs.provenanceId.trim()
        ? rawArgs.provenanceId.trim()
        : undefined;
    if (focusPartId) state.touchedParts.push(focusPartId);
    if (provenanceId) state.touchedProvenance.push(provenanceId);

    const card: GibbsSocraticCard = {
      prompt: String(rawArgs.prompt ?? ''),
      options: [
        { id: 'a', label: String(rawArgs.optionA ?? '') },
        { id: 'b', label: String(rawArgs.optionB ?? '') },
        { id: 'c', label: String(rawArgs.optionC ?? '') },
      ],
      correctOptionId,
      explanation: String(rawArgs.explanation ?? ''),
      ...(focusPartId ? { focusPartId } : {}),
      ...(provenanceId ? { provenanceId } : {}),
    };
    emit?.({ type: 'quiz_card', card });
    return {
      renderedQuizCardToStudent: true,
      instruction:
        'An interactive question card is now displayed in the chat UI. Briefly invite the student to test their intuition on the card without giving away the correct option.',
    };
  }

  return { error: `Unknown tool: ${name}` };
}

interface GeminiPart {
  text?: string;
  functionCall?: { name: string; args?: Record<string, unknown>; id?: string };
  thoughtSignature?: string;
}

interface GeminiContent {
  role: 'user' | 'model';
  parts: GeminiPart[];
}

function toGeminiConversation(messages: GibbsChatMessage[]): GeminiContent[] {
  const contents: GeminiContent[] = [];
  for (const m of messages) {
    const role: 'user' | 'model' = m.role === 'assistant' ? 'model' : 'user';
    const text = m.content.trim();
    if (!text) continue;
    const prev = contents[contents.length - 1];
    if (prev && prev.role === role) {
      prev.parts.push({ text });
    } else {
      contents.push({ role, parts: [{ text }] });
    }
  }
  if (contents.length === 0) {
    contents.push({ role: 'user', parts: [{ text: 'Explain the current column state.' }] });
  } else if (contents[0].role !== 'user') {
    contents.unshift({ role: 'user', parts: [{ text: 'Hello Gibbs.' }] });
  }
  return contents;
}

function collectCitations(
  text: string,
  state: ToolExecutionState,
): { provenanceIds: string[]; partIds: string[] } {
  const provCatalog = getProvenanceCatalog();
  const validProvIds = new Set(provCatalog.entries.map((e) => e.id));
  const provSet = new Set<string>(
    state.touchedProvenance.filter((id) => validProvIds.has(id)),
  );
  const partSet = new Set<string>(state.touchedParts);

  const lower = text.toLowerCase();
  for (const entry of provCatalog.entries) {
    if (text.includes(entry.id)) provSet.add(entry.id);
  }
  if (/peng[–-]robinson|\beos\b/.test(lower)) provSet.add('eos_peng_robinson');
  if (/\bcmo\b|constant molar overflow/.test(lower)) provSet.add('cmo_assumption');
  if (/relative volatility|α|alpha/.test(lower)) provSet.add('vle_const_alpha');
  if (/efficiency|equilibrium stage|murphree/.test(lower)) provSet.add('ideal_stages');
  if (/steam|cooling water|utility cost|turton/.test(lower)) provSet.add('utility_turton');
  if (/preheat|heat capacity|sensible/.test(lower)) provSet.add('prop_cp_linear');

  const partMatches = text.match(
    /\b(tower_shell|feed_preheater|feed_nozzle|condenser|reflux_drum|reboiler|tray_\d{2})\b/g,
  );
  if (partMatches) {
    for (const p of partMatches) partSet.add(p);
  }
  if (/\bp-101\b|\be-101\b|preheater/.test(lower)) partSet.add('feed_preheater');
  if (/\bf-101\b|feed nozzle|sparger/.test(lower)) partSet.add('feed_nozzle');
  if (/\be-102\b|condenser/.test(lower)) partSet.add('condenser');
  if (/\bv-101\b|reflux drum/.test(lower)) partSet.add('reflux_drum');
  if (/\be-103\b|reboiler/.test(lower)) partSet.add('reboiler');

  return {
    provenanceIds: [...provSet].slice(0, 4),
    partIds: [...partSet].slice(0, 4),
  };
}

export async function streamGibbsTurn(
  req: GibbsRequest,
  emit: (ev: GibbsStreamEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const apiKey = (process.env.GOOGLE_API_KEY ?? '').trim();
  if (!apiKey) {
    emit({ type: 'error', message: 'GOOGLE_API_KEY is not configured in the server environment.' });
    return;
  }

  const initialSolved = solveDistillation(req.context.input);
  const systemPrompt = buildGibbsSystemPrompt(req.context, initialSolved);
  const contents = toGeminiConversation(req.messages);

  const state: ToolExecutionState = {
    workingInput: { ...req.context.input },
    workingContext: { ...req.context },
    touchedParts: [],
    touchedProvenance: [],
  };

  let activeModel: string = GIBBS_MODELS[0];
  let step1Content: GeminiContent | null = null;
  let lastError = 'No response from Gemini';

  for (let i = 0; i < GIBBS_MODELS.length; i++) {
    const candidateModel = GIBBS_MODELS[i];
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(candidateModel)}:generateContent`;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents,
          tools: [{ functionDeclarations: GIBBS_FUNCTION_DECLARATIONS }],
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
        const detail = (await res.text().catch(() => '')).slice(0, 320);
        lastError = `Gemini (${candidateModel}) HTTP ${res.status}: ${detail}`;
        const retryable = res.status === 404 || res.status === 429 || res.status >= 500;
        if (retryable && i < GIBBS_MODELS.length - 1) continue;
        emit({ type: 'error', message: lastError });
        return;
      }

      const payload = (await res.json()) as {
        candidates?: Array<{ content?: GeminiContent }>;
      };
      const c = payload.candidates?.[0]?.content;
      if (c && Array.isArray(c.parts) && c.parts.length > 0) {
        activeModel = candidateModel;
        step1Content = c;
        break;
      }
      lastError = `Gemini (${candidateModel}) returned an empty completion.`;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      if (i === GIBBS_MODELS.length - 1 || signal?.aborted) {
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
  const initialTexts = step1Content.parts
    .map((p) => p.text ?? '')
    .filter(Boolean)
    .join('');

  let fullReplyText = '';

  if (functionCalls.length === 0) {
    fullReplyText = initialTexts;
    if (fullReplyText) {
      emit({ type: 'delta', text: fullReplyText });
    }
  } else {
    emit({ type: 'status', text: 'Solving updated column state...' });

    const functionResponseParts: Array<{
      functionResponse: { name: string; response: Record<string, unknown> };
    }> = [];

    for (const part of functionCalls) {
      const fc = part.functionCall!;
      const toolOut = executeGibbsToolCall(fc.name, fc.args ?? {}, state, emit);
      functionResponseParts.push({
        functionResponse: {
          name: fc.name,
          response: toolOut,
        },
      });
    }

    emit({ type: 'status', text: 'Explaining solver results...' });

    // Preserve the exact Step 1 model content (including thoughtSignature) before functionResponse
    const step2Contents = [
      ...contents,
      step1Content,
      { role: 'user', parts: functionResponseParts },
    ];

    const streamUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(activeModel)}:streamGenerateContent?alt=sse`;
    try {
      const streamRes = await fetch(streamUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: step2Contents,
          tools: [{ functionDeclarations: GIBBS_FUNCTION_DECLARATIONS }],
          generationConfig: {
            temperature: 0.25,
            thinkingConfig: { thinkingLevel: 'MINIMAL' },
          },
        }),
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(25_000)])
          : AbortSignal.timeout(25_000),
      });

      if (!streamRes.ok || !streamRes.body) {
        const solvedNow = solveDistillation(state.workingInput);
        const fallback = `Updated column operating state: **xD = ${(solvedNow.xD * 100).toFixed(2)}%**, **xB = ${(solvedNow.xB * 100).toFixed(2)}%**, **Qc = ${solvedNow.QcMW.toFixed(2)} MW**, **Qr = ${solvedNow.QrMW.toFixed(2)} MW**.`;
        fullReplyText = fallback;
        emit({ type: 'delta', text: fallback });
      } else {
        const reader = streamRes.body.getReader();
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
              const parts = chunk.candidates?.[0]?.content?.parts ?? [];
              for (const p of parts) {
                if (p.text) {
                  fullReplyText += p.text;
                  emit({ type: 'delta', text: p.text });
                }
              }
            } catch {
              // ignore partial/heartbeat JSON
            }
          }
        }
      }
    } catch {
      if (!fullReplyText) {
        const solvedNow = solveDistillation(state.workingInput);
        fullReplyText = `Applied requested changes. Solved state: **xD = ${(solvedNow.xD * 100).toFixed(2)}%**, **xB = ${(solvedNow.xB * 100).toFixed(2)}%**, **Qc = ${solvedNow.QcMW.toFixed(2)} MW**, **Qr = ${solvedNow.QrMW.toFixed(2)} MW**.`;
        emit({ type: 'delta', text: fullReplyText });
      }
    }
  }

  const citations = collectCitations(fullReplyText, state);
  emit({ type: 'citations', provenanceIds: citations.provenanceIds, partIds: citations.partIds });
  emit({ type: 'done', modelUsed: activeModel });
}
