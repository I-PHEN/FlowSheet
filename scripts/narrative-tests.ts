/**
 * NARRATIVE EXPERIENCE GATE
 *
 * Run: bun scripts/narrative-tests.ts
 */

import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { join } from 'path';
import { baseCase, run } from '../src/lib/engine';
import { REFERENCE_LAYOUT } from '../src/lib/flowsheet/layout';
import { DISTILLATION_LAYOUT } from '../src/lib/flowsheet/distillationLayout';
import { FLASH_LAYOUT } from '../src/lib/flowsheet/flashLayout';
import { makeReferenceNarrative } from '../src/lib/narrative/reference';
import { makeDistillationNarrative } from '../src/lib/narrative/distillation';
import { makeFlashNarrative } from '../src/lib/narrative/flash';
import { DISTILL_BASE, solveDistillation } from '../src/lib/plants/distillation';
import { FLASH_BASE, solveFlash } from '../src/lib/plants/flash';
import { assertValidNarrative, validateNarrative } from '../src/lib/narrative/validate';
import { buildQuestionContext, fallbackQuestionAnswer } from '../src/lib/narrative/questions';
import {
  activeNarrativeCue,
  activeSpotlights,
  buildCueTimeline,
  resolveActiveCue,
} from '../src/lib/narrative/choreography';
import { wavFromPcm } from '../src/lib/audio/tts';
import { GoogleTtsProvider, googleVoiceCacheKey, parseGoogleAudioResponse } from '../src/lib/audio/providers/google';
import { checkRateLimit, resetRateLimits } from '../src/lib/server/rateLimit';
import {
  buildCaptionCues,
  captionCueAtWord,
  captionTextAtWord,
} from '../src/lib/ui/captionTimeline';
import { shouldRunTourAudio } from '../src/lib/ui/tourDirector';
import { captionWordCountAtProgress } from '../src/lib/ui/useSyncedCaption';

let passed = 0;
let failed = 0;

function check(name: string, condition: boolean, detail = '') {
  if (condition) {
    passed++;
    console.log(`  OK ${name}`);
  } else {
    failed++;
    console.log(`  FAIL ${name}${detail ? `: ${detail}` : ''}`);
  }
}

const result = run(baseCase());
const narrative = makeReferenceNarrative(result);

console.log('\nA. STORY CONTRACT');
check('reference documentary has eight story beats', narrative.steps.length === 8);
check('the first beat opens wide', narrative.steps[0]?.framing === 'fit');
check('the last beat lands wide', narrative.steps.at(-1)?.framing === 'fit');
check('target duration is a focused 90 to 150 seconds', narrative.estimatedSeconds >= 90 && narrative.estimatedSeconds <= 150);
check('all beats have a distinct purpose', new Set(narrative.steps.map((b) => b.purpose)).size === 8);
check('all beats carry choreography', narrative.steps.every((b) => b.spotlights.length > 0 && b.music));
check('story stays concise enough for a first overview', narrative.wordCount >= 250 && narrative.wordCount <= 320, `got ${narrative.wordCount}`);
check('story remains compatible with Tour', narrative.steps.every((b) => b.ref && b.title && b.text));
const componentNames = [
  'feed mixer', 'primary reformer', 'secondary reformer', 'purification train',
  'syngas compressor', 'ammonia converter', 'separator', 'plant',
];
check('every beat names its active plant moment', narrative.steps.every((beat, index) =>
  beat.text.toLowerCase().includes(componentNames[index] ?? '')));
check('every beat uses a three-cut component story', narrative.steps.every((beat) => beat.cues.length === 3));
check('the ending invites optional unit depth', narrative.steps.at(-1)?.text.includes('select any unit') ?? false);

console.log('\nB. GROUNDING AND QUALITY');
const validation = validateNarrative(narrative, result, REFERENCE_LAYOUT);
check('reference documentary validates', validation.ok, validation.issues.join('; '));
check('every ammonia beat has a meaningful explanation',
  narrative.steps.every((beat) => beat.cues.some((cue) => cue.explanation)));
const missingExplanation = structuredClone(narrative);
missingExplanation.steps[2].cues.forEach((cue) => { delete cue.explanation; });
check('reference documentary requires an explanation in every beat',
  validateNarrative(missingExplanation, result, REFERENCE_LAYOUT).issues.some(
    (issue) => issue.code === 'missing-explanation' && issue.beatId === missingExplanation.steps[2].id,
  ));
const otherNarrative = structuredClone(missingExplanation);
otherNarrative.id = 'another-documentary';
check('other narratives may omit explanation instructions during migration',
  validateNarrative(otherNarrative, result, REFERENCE_LAYOUT).ok);
check('all declared metrics match the solved result', validation.issues.every((i) => i.code !== 'metric-mismatch'));
check(
  'production beat uses the solved production number',
  narrative.steps.some((b) => b.metrics?.some((m) => m.key === 'productionTpd' && m.raw === result.kpis.productionTpd)),
);

const distillResult = solveDistillation(DISTILL_BASE);
const distillNarrative = makeDistillationNarrative(distillResult);
const distillValidation = validateNarrative(distillNarrative, distillResult, DISTILLATION_LAYOUT);
check('distillation documentary validates', distillValidation.ok, distillValidation.issues.map((i) => i.message).join('; '));
check('distillation documentary duration is within 90 to 150 seconds', distillNarrative.estimatedSeconds >= 90 && distillNarrative.estimatedSeconds <= 150);
check('every distillation beat has a meaningful explanation', distillNarrative.steps.every((beat) => beat.cues.some((cue) => cue.explanation)));

const flashResult = solveFlash(FLASH_BASE);
const flashNarrative = makeFlashNarrative(flashResult);
const flashValidation = validateNarrative(flashNarrative, flashResult, FLASH_LAYOUT);
check('flash documentary validates', flashValidation.ok, flashValidation.issues.map((i) => i.message).join('; '));
check('flash documentary duration is within 90 to 150 seconds', flashNarrative.estimatedSeconds >= 90 && flashNarrative.estimatedSeconds <= 150);
check('every flash beat has a meaningful explanation', flashNarrative.steps.every((beat) => beat.cues.some((cue) => cue.explanation)));

const broken = structuredClone(narrative);
broken.steps[2].spotlights.push({ type: 'unit', id: 'NOT_A_UNIT' });
const brokenValidation = validateNarrative(broken, result, REFERENCE_LAYOUT);
check('unknown references fail validation', !brokenValidation.ok && brokenValidation.issues.some((i) => i.code === 'unknown-reference'));
let rejectedBrokenScript = false;
try {
  assertValidNarrative(broken, result, REFERENCE_LAYOUT);
} catch {
  rejectedBrokenScript = true;
}
check('invalid scripts are rejected before playback', rejectedBrokenScript);

const shortScript = structuredClone(narrative);
shortScript.steps.pop();
check('scripts with missing beats fail validation', !validateNarrative(shortScript, result, REFERENCE_LAYOUT).ok);
const falseDisplay = structuredClone(narrative);
falseDisplay.steps[0].metrics![0].display = '9999.0 t/d';
check(
  'visible metric claims must match solved values',
  validateNarrative(falseDisplay, result, REFERENCE_LAYOUT).issues.some((issue) => issue.code === 'metric-mismatch'),
);
for (const seconds of [NaN, Infinity, -Infinity, 0, -3]) {
  const invalid = structuredClone(narrative);
  invalid.steps[0].estimatedSeconds = seconds;
  check(`reject invalid beat duration ${String(seconds)}`,
    validateNarrative(invalid, result, REFERENCE_LAYOUT).issues.some((issue) => issue.code === 'invalid-beat-duration'));
}
for (const raw of [NaN, Infinity, -Infinity]) {
  const invalid = structuredClone(narrative);
  invalid.steps[0].metrics![0].raw = raw;
  check(`reject nonfinite metric ${String(raw)}`,
    validateNarrative(invalid, result, REFERENCE_LAYOUT).issues.some((issue) => issue.code === 'invalid-metric-value'));
}
const flashMetricScript = structuredClone(narrative);
flashMetricScript.steps[0].metrics!.push({ key: 'flashRecovery', label: 'FLASH RECOVERY',
  raw: 0.82, display: '82%', displayScale: 100 });
const flashMetricResult = { ...result, kpis: { ...result.kpis, flashRecovery: 0.82 } };
check('a plant-specific metric adapter validates without an ammonia key',
  validateNarrative(flashMetricScript, flashMetricResult, REFERENCE_LAYOUT).ok);

console.log('\nC. BEAT CHOREOGRAPHY');
const transformation = narrative.steps[2];
check('every reference beat has authored semantic cues', narrative.steps.every((beat) => beat.cues.length >= 3));
check(
  'cue narration reconstructs the spoken beat exactly',
  narrative.steps.every((beat) => beat.cues.map((cue) => cue.text).join(' ') === beat.text),
);
const cueTimeline = buildCueTimeline(transformation);
check('cue timeline starts at zero', cueTimeline[0]?.start === 0);
check('cue timeline ends at one', cueTimeline.at(-1)?.end === 1);
check(
  'cue timeline has no gaps',
  cueTimeline.every((cue, index) => index === 0 || Math.abs(cue.start - cueTimeline[index - 1].end) < 1e-9),
);
check('progress selects a single semantic cue', activeNarrativeCue(transformation, 0.52)?.id === cueTimeline.find((cue) => 0.52 >= cue.start && 0.52 < cue.end)?.id);
const cueMidpoint = (cueTimeline[1].start + cueTimeline[1].end) / 2;
check('cue-relative progress reaches midpoint within the active cue',
  Math.abs((resolveActiveCue(transformation, cueMidpoint)?.cueProgress ?? -1) - 0.5) < 1e-9);
check('cue selection and cue progress share one resolver',
  resolveActiveCue(transformation, cueMidpoint)?.cue.id === activeNarrativeCue(transformation, cueMidpoint)?.id);
check('cue progress drives the highlighted process path', activeSpotlights(transformation, 0.52).length > 0);
check('authored cue camera targets are real references', narrative.steps.every((beat) => beat.cues.every((cue) => cue.camera === 'fit' || cue.focus.length > 0)));

console.log('\nD. LIVE QUESTION CONTEXT');
const context = buildQuestionContext({
  question: 'Why do we recycle the gas?',
  beat: narrative.steps[6],
  selectedRef: { type: 'stream', id: 'S23' },
  result,
  learnerLevel: 'beginner',
});
check('context includes the learner question', context.includes('Why do we recycle the gas?'));
check('context includes the active story beat', context.includes(narrative.steps[6].title));
check('context includes the selected stream', context.includes('S23'));
check('context includes solved KPIs', context.includes(result.kpis.productionTpd.toFixed(1)));

const recycleFallback = fallbackQuestionAnswer({
  question: 'Why do we recycle the gas?',
  beat: narrative.steps[6],
  selectedRef: { type: 'stream', id: 'S23' },
  result,
  learnerLevel: 'beginner',
});
check('offline recycle answers focus the recycle stream', recycleFallback.focus?.id === 'S23');
check(
  'offline recycle answers use solved conversion values',
  recycleFallback.answer.includes((result.kpis.perPassConv * 100).toFixed(1)) &&
    recycleFallback.answer.includes((result.kpis.overallConv * 100).toFixed(1)),
);
const purgeFallback = fallbackQuestionAnswer({
  question: 'Why is there a purge?',
  beat: narrative.steps[6],
  selectedRef: null,
  result,
  learnerLevel: 'beginner',
});
check('offline purge answers focus the purge unit', purgeFallback.focus?.type === 'unit' && purgeFallback.focus.id === 'SP1');

console.log('\nE. GOOGLE PCM AUDIO');
const pcm = Buffer.from([0, 0, 1, 0, 255, 255, 2, 0]);
const wav = wavFromPcm(pcm, { sampleRate: 24000, channels: 1, bitsPerSample: 16 });
check('PCM is wrapped in a RIFF/WAVE header', wav.toString('ascii', 0, 4) === 'RIFF' && wav.toString('ascii', 8, 12) === 'WAVE');
check('WAV payload length is correct', wav.length === 44 + pcm.length);
const googlePayload = {
  candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;rate=24000', data: pcm.toString('base64') } }] } }],
};
const parsedGoogle = parseGoogleAudioResponse(googlePayload);
check('Google PCM responses become playable WAV', parsedGoogle.contentType === 'audio/wav' && parsedGoogle.audio.length === 44 + pcm.length);
let interactionAudioParses = false;
try {
  const parsedInteraction = parseGoogleAudioResponse({
    steps: [{ type: 'model_output', content: [{ type: 'audio', data: pcm.toString('base64') }] }],
  });
  interactionAudioParses = parsedInteraction.contentType === 'audio/wav' && parsedInteraction.audio.length === 44 + pcm.length;
} catch {
  interactionAudioParses = false;
}
check('Google interactions audio responses become playable WAV', interactionAudioParses);

let googleRequest: { url: string; body: Record<string, unknown> } | null = null;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  googleRequest = {
    url: String(url),
    body: JSON.parse(String(init?.body)),
  };
  return new Response(JSON.stringify(googlePayload), { status: 200 });
};
try {
  await new GoogleTtsProvider('test-key').synthesize({
    text: 'Only the narration belongs in this audio.',
    style: 'Speak warmly and calmly.',
  });
} finally {
  globalThis.fetch = realFetch;
}
function observedGoogleRequest() {
  return googleRequest;
}
const observedRequest = observedGoogleRequest();
const transcript = (observedRequest?.body.input as Array<{ content?: Array<{ text?: string }> }> | undefined)?.[0]?.content?.[0]?.text;
const speechStyle = (observedRequest?.body.input as Array<{ content?: Array<{ annotations?: Array<{ style?: string }> }> }> | undefined)?.[0]?.content?.[0]?.annotations?.[0]?.style;
check('Google TTS sends only the narration as its transcript', transcript === 'Only the narration belongs in this audio.');
check('Google TTS keeps delivery direction in speech metadata', speechStyle === 'Speak warmly and calmly.');
check('Google TTS uses the documented interactions endpoint', observedRequest?.url.endsWith('/v1beta/interactions') === true);
check(
  'voice cache keys include model and voice',
  googleVoiceCacheKey('hello', 'gemini-3.8-flash-tts', 'Kore') !==
    googleVoiceCacheKey('hello', 'gemini-3.8-flash-tts', 'Aoede'),
);
const legacyGoogleCacheKey = createHash('sha256')
  .update('google:gemini-3.8-flash-tts:Kore:1:Speak warmly:Only narration.')
  .digest('hex');
check(
  'the fixed Google provider never replays legacy directive audio',
  googleVoiceCacheKey('Only narration.', 'gemini-3.8-flash-tts', 'Kore', 'Speak warmly') !== legacyGoogleCacheKey,
);
const source = (...parts: string[]) => readFileSync(join(process.cwd(), 'src', ...parts), 'utf8');
const providerSource = source('lib', 'audio', 'providers', 'index.ts');
const narrationSource = source('lib', 'audio', 'narration.ts');
check(
  'Google Flash-Lite is the automatic fallback before legacy voice providers',
  /GOOGLE_TTS_FLASH_LITE_MODEL/.test(providerSource) && /new GoogleTtsProvider\(key, fallbackModel\)/.test(providerSource),
);
check(
  'a slow voice request yields to the silent documentary clock',
  /VOICE_READY_DEADLINE_MS/.test(narrationSource) && /Promise\.race/.test(narrationSource),
);

console.log('\nF. BILLABLE ENDPOINT GUARD');
resetRateLimits();
check('requests within the quota are allowed', checkRateLimit('test', 2, 1000, 100).allowed);
check('the final request inside the quota is allowed', checkRateLimit('test', 2, 1000, 101).allowed);
check('requests over quota are rejected', !checkRateLimit('test', 2, 1000, 102).allowed);

console.log('\nG. VIDEO-STYLE PLAYBACK');
check('paused tours silence the music bed', !shouldRunTourAudio(true, 'roam', false));
check('guided tours keep the music bed available', shouldRunTourAudio(true, 'guided', true));
const cues = buildCaptionCues('One two three. Four five six seven.');
check('captions become short replacing cues', cues.length === 2 && cues[0]?.text === 'One two three.' && cues[1]?.text === 'Four five six seven.');
check('the active caption is the current cue, not accumulated prose', captionCueAtWord(cues, 4)?.text === 'Four five six seven.');
check('captions clear when a beat finishes', captionCueAtWord(cues, 7) === null);
check('the current subtitle cue streams word by word', captionTextAtWord(cues, 1) === 'One');
check('a completed cue is replaced by the next cue', captionTextAtWord(cues, 4) === 'Four');
check('captions follow spoken word weights at a seek position',
  captionWordCountAtProgress('Title', 'V-103 flows', 0.5) === 1);

console.log(`\nNarrative gate: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
