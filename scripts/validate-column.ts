import assert from 'node:assert/strict';
import { toSpoken } from '../src/lib/audio/spoken';
import provenanceJson from '../src/data/distillation/provenance.json';
import componentsJson from '../src/data/distillation/components.json';
import autopsyJson from '../src/data/distillation/autopsy-cases.json';
import guideJson from '../src/data/distillation/guide-chapters.json';
import quizJson from '../src/data/distillation/quiz-items.json';
import {
  BASELINE_INPUT,
  DistillationInputSchema,
  type AutopsyCasesCatalog,
  type ComponentsCatalog,
  type DistillationInput,
  type GuideChaptersCatalog,
  type ProvenanceCatalog,
  type QuizItemsCatalog,
} from '../src/lib/distillation/schema';
import { solveDistillation } from '../src/lib/distillation/solver';
import { compareDistillationRuns } from '../src/lib/distillation/compare';
import {
  buildGibbsSystemPrompt,
  executeGibbsToolCall,
  type GibbsStreamEvent,
  type GibbsUiContext,
} from '../src/lib/distillation/gibbs';
import {
  assertCatalogIntegrity,
  assertDistillationResultInvariants,
} from '../src/lib/distillation/invariants';

const provenance = provenanceJson as ProvenanceCatalog;
const components = componentsJson as ComponentsCatalog;
const autopsy = autopsyJson as AutopsyCasesCatalog;
const guide = guideJson as GuideChaptersCatalog;
const quiz = quizJson as QuizItemsCatalog;

// 1. Validate JSON catalog schemas & cross-references
assertCatalogIntegrity({ provenance, components, autopsy, guide, quiz });
console.log('✓ Data catalogs & provenance cross-references verified');

// 2. Validate Baseline Design Point
const base = solveDistillation(BASELINE_INPUT);
assertDistillationResultInvariants(base, 'baseline');
assert(base.feasible, 'Baseline must be feasible');
assert(base.xD >= 0.95, `Baseline xD=${base.xD} must be >= 0.95`);
assert(base.xB <= 0.05, `Baseline xB=${base.xB} must be <= 0.05`);
assert.equal(base.optimalFeedStage, 7, 'Baseline optimalFeedStage should be 7');
assert(base.alpha > 2.1 && base.alpha < 2.6, `Unexpected alpha=${base.alpha}`);
console.log(
  `✓ Baseline passed: xD=${(base.xD * 100).toFixed(2)}%, xB=${(base.xB * 100).toFixed(2)}%, α=${base.alpha.toFixed(3)}, q=${base.q.toFixed(3)}, Qc=${base.QcMW.toFixed(2)} MW, Qr=${base.QrMW.toFixed(2)} MW`,
);

// 3. Swept Operating Grid (540 states)
let swept = 0;
let feasibleCount = 0;
let maxOverallErr = 0;
let maxCompErr = 0;
let maxEnergyErr = 0;
let maxStageErr = 0;

const zFeeds = [0.25, 0.45, 0.65];
const dFracs = [0.25, 0.45, 0.65];
const refluxes = [0.7, 1.5, 2.5, 5.0];
const feedTemps = [30, 103, 145];
const stageConfigs: Array<[number, number]> = [
  [8, 4],
  [14, 7],
  [20, 10],
];
const pressures = [1.1, 1.5];

for (const zFeed of zFeeds) {
  for (const distillateFrac of dFracs) {
    for (const refluxRatio of refluxes) {
      for (const feedTempC of feedTemps) {
        for (const [stages, feedStage] of stageConfigs) {
          for (const feedPressureBar of pressures) {
            const candidate: DistillationInput = {
              feedFlow: 500,
              zFeed,
              feedTempC,
              feedPressureBar,
              distillateFrac,
              refluxRatio,
              stages,
              feedStage,
            };
            assert(DistillationInputSchema.safeParse(candidate).success, 'Sweep input invalid');
            const res = solveDistillation(candidate);
            assertDistillationResultInvariants(
              res,
              `sweep(z=${zFeed},df=${distillateFrac},R=${refluxRatio},T=${feedTempC},N=${stages},P=${feedPressureBar})`,
            );
            swept++;
            if (res.feasible) {
              feasibleCount++;
              maxOverallErr = Math.max(maxOverallErr, res.diagnostics.overallBalanceError);
              maxCompErr = Math.max(maxCompErr, res.diagnostics.componentBalanceError);
              maxEnergyErr = Math.max(maxEnergyErr, res.diagnostics.energyBalanceError);
              maxStageErr = Math.max(maxStageErr, res.diagnostics.maxStageBalanceError);
            }
          }
        }
      }
    }
  }
}

assert(swept >= 500, `Expected >= 500 swept cases, got ${swept}`);
console.log(
  `✓ Grid sweep (${swept} cases, ${feasibleCount} feasible) passed | max errors: overall=${maxOverallErr.toExponential(2)}, comp=${maxCompErr.toExponential(2)}, energy=${maxEnergyErr.toExponential(2)}, stage=${maxStageErr.toExponential(2)}`,
);

// 4. Physical Monotonicity Laws
{
  const rVals = [0.8, 1.5, 2.5, 4.0, 6.0];
  let prevXD = 0;
  let prevXB = 1;
  let prevQr = 0;
  for (const r of rVals) {
    const sol = solveDistillation({ ...BASELINE_INPUT, refluxRatio: r });
    assert(sol.xD > prevXD, `Expected xD strictly increasing with R (R=${r})`);
    assert(sol.xB < prevXB, `Expected xB strictly decreasing with R (R=${r})`);
    assert(sol.QrMW > prevQr, `Expected Qr increasing with R (R=${r})`);
    prevXD = sol.xD;
    prevXB = sol.xB;
    prevQr = sol.QrMW;
  }

  const nConfigs: Array<[number, number]> = [
    [8, 4],
    [12, 6],
    [16, 8],
    [20, 10],
  ];
  let prevN_xD = 0;
  for (const [stages, feedStage] of nConfigs) {
    const sol = solveDistillation({ ...BASELINE_INPUT, stages, feedStage });
    assert(sol.xD > prevN_xD, `Expected xD increasing with stages N=${stages}`);
    prevN_xD = sol.xD;
  }

  const hot = solveDistillation({ ...BASELINE_INPUT, feedTempC: 103 });
  const cold = solveDistillation({ ...BASELINE_INPUT, feedTempC: 30 });
  assert(cold.q > hot.q, 'Expected colder feed to raise thermal quality q');
  assert(cold.QrMW > hot.QrMW + 1.5, 'Expected colder feed to substantially raise Qr');
}
console.log('✓ Monotonicity checks (reflux R, stage count N, feed temperature q/Qr) passed');

// 5. Verify all 4 Autopsy Cases & Recoveries
for (const ac of autopsy.cases) {
  const fault = solveDistillation(ac.faultyInput);
  assertDistillationResultInvariants(fault, `autopsy:${ac.id}:fault`);

  const restoredInput: DistillationInput = { ...ac.faultyInput, ...ac.recommendedFix };
  const diff = compareDistillationRuns(ac.faultyInput, restoredInput);
  assertDistillationResultInvariants(diff.current, `autopsy:${ac.id}:restored`);

  if (ac.id === 'case_01_reflux_collapse') {
    assert(fault.xD < 0.90, `Case 01 fault xD should drop sharply (got ${fault.xD})`);
  } else if (ac.id === 'case_02_cold_feed_shock') {
    assert(fault.q > 1.15, `Case 02 fault q should be > 1.15 (got ${fault.q})`);
    assert(fault.QrMW > 7.8, `Case 02 fault Qr should spike > 7.8 MW (got ${fault.QrMW})`);
  } else if (ac.id === 'case_03_misplaced_feed') {
    assert(fault.xD < 0.90, `Case 03 fault xD should collapse (got ${fault.xD})`);
    assert.equal(fault.optimalFeedStage, 7, 'Case 03 should diagnose stage 7 as optimal');
  } else if (ac.id === 'case_04_lean_feed_balance') {
    const hopelessHighReflux = solveDistillation({ ...ac.faultyInput, refluxRatio: 8.0 });
    assert(
      hopelessHighReflux.xD < 0.72,
      `Case 04 mass-balance ceiling must block even R=8.0 (got ${hopelessHighReflux.xD})`,
    );
  }

  assert(
    diff.current.xD >= ac.recoveryTarget.minXD,
    `Autopsy ${ac.id} recovery xD=${diff.current.xD} < ${ac.recoveryTarget.minXD}`,
  );
  assert(
    diff.current.xB <= ac.recoveryTarget.maxXB,
    `Autopsy ${ac.id} recovery xB=${diff.current.xB} > ${ac.recoveryTarget.maxXB}`,
  );
  if (ac.recoveryTarget.maxQrMW !== undefined) {
    assert(
      diff.current.QrMW <= ac.recoveryTarget.maxQrMW,
      `Autopsy ${ac.id} recovery Qr=${diff.current.QrMW} > ${ac.recoveryTarget.maxQrMW}`,
    );
  }
}
console.log(`✓ All ${autopsy.cases.length} Column Autopsy fault + recovery scenarios verified`);

// 6. Verify Quiz setup/test simulations
for (const qItem of quiz.items) {
  const setupRes = solveDistillation(qItem.setupInput);
  assertDistillationResultInvariants(setupRes, `quiz:${qItem.id}:setup`);
  if (qItem.testInput) {
    const testRes = solveDistillation(qItem.testInput);
    assertDistillationResultInvariants(testRes, `quiz:${qItem.id}:test`);
  }
}
console.log(`✓ All ${quiz.items.length} interactive Quiz scenarios verified`);

// 7. Verify Gibbs Tooling, Grounding Inventory & Anti-Spoiler Prompt
{
  const defaultCtx: GibbsUiContext = {
    mode: 'autopsy',
    workbenchTab: 'operate',
    drawerOpen: true,
    inspectorOpen: true,
    input: autopsy.cases[0].faultyInput,
    baselineInput: BASELINE_INPUT,
    viewingBaseline: false,
    shellMode: 'cutaway',
    colorMode: 'composition',
    overlays: { flowPath: false, heatPath: false, isolate: false, explode: 0 },
    trayExtractEnabled: true,
    activePresetId: 'overview',
    selectedPartId: 'feed_preheater',
    chapterIndex: 0,
    activeAutopsyId: autopsy.cases[0].id,
    revealedClueCount: 1,
    autopsySolved: false,
    activeQuizId: null,
  };

  const faultSolved = solveDistillation(defaultCtx.input);
  const promptText = buildGibbsSystemPrompt(defaultCtx, faultSolved);
  for (const cid of components.components.map((c) => c.id)) {
    assert(promptText.includes(cid), `Gibbs system prompt missing component id ${cid}`);
  }
  for (const lim of provenance.limitations.map((l) => l.id)) {
    assert(promptText.includes(lim), `Gibbs system prompt missing limitation id ${lim}`);
  }
  assert(
    !promptText.includes(autopsy.cases[0].faultDiagnosis),
    'Anti-spoiler failure: active unsolved autopsy prompt leaked faultDiagnosis!',
  );

  const emitted: GibbsStreamEvent[] = [];
  const toolState = {
    workingInput: { ...BASELINE_INPUT },
    workingContext: { ...defaultCtx, mode: 'lab' as const, input: BASELINE_INPUT },
    touchedParts: [] as string[],
    touchedProvenance: [] as string[],
  };
  const sliderRes = executeGibbsToolCall(
    'updateOperatingSliders',
    {
      narration: 'Testing zFeed 50% conversion and reflux 3.4',
      zFeed: 50,
      refluxRatio: 3.4,
      pinCurrentAsBaselineFirst: true,
    },
    toolState,
    (ev) => emitted.push(ev),
  );
  assert.equal(toolState.workingInput.zFeed, 0.5, 'Expected percent zFeed=50 normalized to 0.50');
  assert.equal(toolState.workingInput.refluxRatio, 3.4);
  assert.equal(emitted[0]?.type, 'action');
  assert.equal(
    (sliderRes.newSolvedState as { inputs: { refluxRatio: number } }).inputs.refluxRatio,
    3.4,
  );

  executeGibbsToolCall(
    'controlViewportAndEquipment',
    { narration: 'Inspecting reboiler', selectPartId: 'reboiler', flowPath: true },
    toolState,
    (ev) => emitted.push(ev),
  );
  executeGibbsToolCall(
    'navigateLabMode',
    { narration: 'Jumping to Quiz 1', mode: 'quiz', quizItemId: 'q_01_click_reboiler' },
    toolState,
    (ev) => emitted.push(ev),
  );
  const whatIf = executeGibbsToolCall(
    'runWhatIfSimulation',
    { hypothesisLabel: 'Cold feed check', feedTempC: 35 },
    toolState,
  );
  assert(
    (whatIf.result as { thermodynamics: { feedThermalQuality_q: number } }).thermodynamics
      .feedThermalQuality_q > 1.1,
    'What-if cold feed simulation should increase q > 1.1',
  );

  const spoken = toSpoken(
    '**T-101** separates `C6H6` at 100 kmol/h and 95 °C ($x_D = 99%$, Q_r 2.5 MW).',
  );
  assert(spoken.includes('T one oh one'), `Expected T-101 spoken expansion, got: ${spoken}`);
  assert(spoken.includes('benzene'), `Expected C6H6 spoken expansion, got: ${spoken}`);
  assert(spoken.includes('kilomoles per hour'), `Expected kmol/h spoken expansion, got: ${spoken}`);
  assert(spoken.includes('degrees Celsius'), `Expected °C spoken expansion, got: ${spoken}`);
  assert(spoken.includes('megawatts'), `Expected MW spoken expansion, got: ${spoken}`);
  assert(!spoken.includes('$') && !spoken.includes('**'), `Expected clean spoken text, got: ${spoken}`);

  console.log('✓ Phase 3 Gibbs grounding prompt, tool execution, spoken-form, and anti-spoiler checks passed');
}
