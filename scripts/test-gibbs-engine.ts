/**
 * Offline checks for the shared Gibbs engine: the number check, the learner prompt and a full
 * tool-calling turn against a fake Gemini. Run with `bun scripts/test-gibbs-engine.ts`.
 */
import { checkReplyNumbers, runGibbsTurn } from '../src/lib/gibbs/engine';
import { composeGibbsSystemPrompt, LearnerProfileSchema } from '../src/lib/gibbs/learner';

let failures = 0;
function expect(label: string, ok: boolean, detail?: unknown) {
  if (ok) {
    console.log(`  ok   ${label}`);
  } else {
    failures += 1;
    console.log(`  FAIL ${label}`, detail ?? '');
  }
}

console.log('number check');
const telemetry = 'Solver: {"tempC":74.62,"conversion":0.8761,"pressureBar":1.84,"qJacketKW":412.3}';
expect('rounded values pass', checkReplyNumbers('R-100 sits at 74.6 °C with X_A 87.6%.', telemetry).length === 0);
expect('fractions as percent pass', checkReplyNumbers('Conversion is 88% now.', telemetry).length === 0);
expect('tags and small counts ignored', checkReplyNumbers('Look at PSV-100 and the 2 baffles on R-100.', telemetry).length === 0);
const bad = checkReplyNumbers('Pressure would reach 3.9 bar and duty 980 kW.', telemetry);
expect('invented numbers caught', bad.includes('3.9') && bad.includes('980'), bad);
expect('kelvin conversion passes', checkReplyNumbers('That is about 347.8 K.', telemetry).length === 0);

console.log('learner prompt');
const learner = LearnerProfileSchema.parse({
  name: 'Ama',
  labsVisited: ['cstr', 'distillation'],
  recentQuestions: ['why does the column flood'],
  missedChecks: ['What sets the reflux ratio?'],
  turns: 7,
});
const prompt = composeGibbsSystemPrompt('BASE', learner);
expect('includes name', prompt.includes('Ama'));
expect('includes missed check', prompt.includes('reflux ratio'));
expect('includes teaching style', prompt.includes('HOW YOU TEACH'));
expect('empty learner adds no block', !composeGibbsSystemPrompt('BASE', null).includes('STUDENT'));
expect('bad learner rejected', !LearnerProfileSchema.safeParse({ name: 'x'.repeat(80) }).success);

console.log('turn with tools and a rewrite');
const replies = [
  { parts: [{ functionCall: { name: 'setCoolant', args: { kgS: 2 } } }] },
  { parts: [{ text: 'Coolant is now 2 kg/s, so R-100 cools to 61.2 °C and pressure is 5.5 bar.' }] },
  { parts: [{ text: 'Coolant is now 2 kg/s, so R-100 cools to 61.2 °C and pressure falls.' }] },
];
let call = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = (async () =>
  new Response(JSON.stringify({ candidates: [{ content: { role: 'model', ...replies[call++] } }] }), {
    status: 200,
  })) as typeof fetch;
const toolCalls: string[] = [];
const turn = await runGibbsTurn({
  apiKey: 'test',
  models: ['fake-model'],
  systemPrompt: telemetry,
  contents: [{ role: 'user', parts: [{ text: 'Drop coolant to 2 kg/s' }] }],
  functionDeclarations: [],
  executeTool: (name, args) => {
    toolCalls.push(name);
    return { coolantKgS: args.kgS, tempC: 61.2 };
  },
  groundingText: 'Drop coolant to 2 kg/s',
});
globalThis.fetch = realFetch;
if ('error' in turn) {
  expect('turn succeeded', false, turn.error);
} else {
  expect('tool executed', toolCalls.join() === 'setCoolant');
  expect('rewrite removed the invented pressure', !turn.text.includes('5.5'), turn.text);
  expect('final reply verified', turn.verified, turn.unmatched);
  expect('three model calls (tools, answer, rewrite)', call === 3, call);
}

if (failures > 0) {
  console.log(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nall Gibbs engine checks passed');
