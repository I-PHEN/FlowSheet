import assert from 'node:assert/strict';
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
  type GuideChaptersCatalog,
  type ProvenanceCatalog,
  type QuizItemsCatalog,
} from '../src/lib/distillation/schema';
import { solveDistillation } from '../src/lib/distillation/solver';
import {
  buildGibbsSystemPrompt,
  GibbsRequestSchema,
  type GibbsUiContext,
} from '../src/lib/distillation/gibbs';
import {
  assertCatalogIntegrity,
  assertDistillationResultInvariants,
} from '../src/lib/distillation/invariants';

function expectToFail(name: string, fn: () => void): void {
  let caught = false;
  try {
    fn();
  } catch {
    caught = true;
  }
  assert(caught, `POISON LEAK: "${name}" unexpectedly passed instead of failing!`);
  console.log(`✓ Poison caught red: ${name}`);
}

const baseline = solveDistillation(BASELINE_INPUT);
// Ensure clean baseline first
assertDistillationResultInvariants(baseline, 'clean-baseline');

// Poison 1: Corrupted overall mass balance (D + B !== F)
expectToFail('corrupted overall mass balance (D + B !== F)', () => {
  const poisoned = structuredClone(baseline);
  poisoned.D += 5.0;
  assertDistillationResultInvariants(poisoned, 'poison-mass');
});

// Poison 2: Corrupted component mass balance (D*xD + B*xB !== F*zF)
expectToFail('corrupted component balance (D*xD + B*xB !== F*zF)', () => {
  const poisoned = structuredClone(baseline);
  poisoned.xD = Math.min(0.99, poisoned.xD + 0.03);
  assertDistillationResultInvariants(poisoned, 'poison-component');
});

// Poison 3a: Invalid relative volatility (alpha <= 1.0)
expectToFail('invalid relative volatility (alpha <= 1.0)', () => {
  const poisoned = structuredClone(baseline);
  poisoned.alpha = 0.95;
  assertDistillationResultInvariants(poisoned, 'poison-alpha');
});

// Poison 3b: Inverted product compositions (xD < xB)
expectToFail('inverted compositions (xD < xB)', () => {
  const poisoned = structuredClone(baseline);
  const tmp = poisoned.xD;
  poisoned.xD = poisoned.xB;
  poisoned.xB = tmp;
  assertDistillationResultInvariants(poisoned, 'poison-inverted-x');
});

// Poison 4: Missing provenance reference
expectToFail('missing provenanceId reference in catalog', () => {
  const poisonedComponents = structuredClone(componentsJson) as ComponentsCatalog;
  poisonedComponents.components[0].provenanceIds.push('nonexistent_ref');
  assertCatalogIntegrity({
    provenance: provenanceJson as ProvenanceCatalog,
    components: poisonedComponents,
    autopsy: autopsyJson as AutopsyCasesCatalog,
    guide: guideJson as GuideChaptersCatalog,
    quiz: quizJson as QuizItemsCatalog,
  });
});

// Poison 5: Invalid API inputs rejected by Zod schema
{
  const badZ = DistillationInputSchema.safeParse({ ...BASELINE_INPUT, zFeed: 1.5 });
  assert(!badZ.success, 'POISON LEAK: zFeed=1.5 was accepted by DistillationInputSchema!');
  console.log('✓ Poison caught red: invalid API input zFeed=1.5 rejected by Zod');

  const badStage = DistillationInputSchema.safeParse({
    ...BASELINE_INPUT,
    stages: 10,
    feedStage: 12,
  });
  assert(!badStage.success, 'POISON LEAK: feedStage > stages was accepted by DistillationInputSchema!');
  console.log('✓ Poison caught red: invalid API input feedStage > stages rejected by Zod');
}

// Poison 6: Invalid /api/tutor request & unsolved autopsy spoiler guard
{
  const badTutor = GibbsRequestSchema.safeParse({
    messages: [],
    context: {},
  });
  assert(!badTutor.success, 'POISON LEAK: empty messages accepted by GibbsRequestSchema!');
  console.log('✓ Poison caught red: empty tutor request rejected by GibbsRequestSchema');

  const ac = autopsyJson.cases[0];
  const ctx: GibbsUiContext = {
    mode: 'autopsy',
    workbenchTab: 'operate',
    drawerOpen: true,
    inspectorOpen: true,
    input: ac.faultyInput,
    baselineInput: BASELINE_INPUT,
    viewingBaseline: false,
    shellMode: 'cutaway',
    colorMode: 'composition',
    overlays: { flowPath: false, heatPath: false, isolate: false, explode: 0 },
    trayExtractEnabled: true,
    activePresetId: 'overview',
    selectedPartId: null,
    chapterIndex: 0,
    activeAutopsyId: ac.id,
    revealedClueCount: 0,
    autopsySolved: false,
    activeQuizId: null,
  };
  const prompt = buildGibbsSystemPrompt(ctx, solveDistillation(ac.faultyInput));
  assert(!prompt.includes(ac.faultLabel), 'POISON LEAK: unsolved autopsy prompt exposed faultLabel!');
  console.log('✓ Poison caught red: unsolved autopsy prompt withholds hidden fault spoiler');
}

console.log('All 6 poison tests caught red as required.');
