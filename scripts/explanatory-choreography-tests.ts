/** Run: bun scripts/explanatory-choreography-tests.ts */

import { isDeepStrictEqual } from 'node:util';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { narrator } from '../src/lib/audio/narration';
import { documentarySeconds, seekTimeline } from '../src/lib/narrative/timeline';
import * as choreography from '../src/lib/narrative/choreography';
import * as captions from '../src/lib/ui/useSyncedCaption';
import { baseCase, run } from '../src/lib/engine';
import { REFERENCE_LAYOUT } from '../src/lib/flowsheet/layout';
import { makeReferenceNarrative } from '../src/lib/narrative/reference';
import { validateNarrative } from '../src/lib/narrative/validate';
import { expandExplanation, SUPPORTED_PRESETS } from '../src/lib/narrative/visuals/presets';
import type { DomainPreset, ExplanationInstruction } from '../src/lib/narrative/visuals/types';

let passed = 0;
let failed = 0;

function check(name: string, condition: boolean) {
  if (condition) {
    passed++;
    console.log(`  OK ${name}`);
  } else {
    failed++;
    console.log(`  FAIL ${name}`);
  }
}

const beats = [{ estimatedSeconds: 60 }, { estimatedSeconds: 40 }, { estimatedSeconds: 80 }];

check('documentary seconds includes preceding beats',
  documentarySeconds(beats, { beatIndex: 1, secondsIntoBeat: 12 }) === 72);
check('forward ten seconds stays in beat',
  isDeepStrictEqual(seekTimeline(beats, { beatIndex: 1, secondsIntoBeat: 12 }, 10),
    { beatIndex: 1, secondsIntoBeat: 22, beatProgress: 0.55 }));
check('forward overflow carries into next beat',
  isDeepStrictEqual(seekTimeline(beats, { beatIndex: 1, secondsIntoBeat: 35 }, 10),
    { beatIndex: 2, secondsIntoBeat: 5, beatProgress: 0.0625 }));
check('backward overflow carries into previous beat',
  isDeepStrictEqual(seekTimeline(beats, { beatIndex: 1, secondsIntoBeat: 4 }, -10),
    { beatIndex: 0, secondsIntoBeat: 54, beatProgress: 0.9 }));
check('documentary start clamps to zero',
  isDeepStrictEqual(seekTimeline(beats, { beatIndex: 0, secondsIntoBeat: 2 }, -10),
    { beatIndex: 0, secondsIntoBeat: 0, beatProgress: 0 }));
check('documentary end clamps to final beat at progress one',
  isDeepStrictEqual(seekTimeline(beats, { beatIndex: 2, secondsIntoBeat: 79 }, 10),
    { beatIndex: 2, secondsIntoBeat: 80, beatProgress: 1 }));
check('seeking has no playback or paused-state dependency',
  isDeepStrictEqual(seekTimeline(beats, { beatIndex: 1, secondsIntoBeat: 12 }, -10),
    { beatIndex: 1, secondsIntoBeat: 2, beatProgress: 0.05 }));
check('zero-duration beats retain a seekable minimum',
  isDeepStrictEqual(seekTimeline([{ estimatedSeconds: 0 }, { estimatedSeconds: 1 }],
    { beatIndex: 0, secondsIntoBeat: 0 }, 0.001),
    { beatIndex: 1, secondsIntoBeat: 0, beatProgress: 0 }));

check('narrator reports no timing without audio',
  narrator.currentSeconds() === null && narrator.durationSeconds() === null);
check('narrator refuses a seek without audio', narrator.seekToSeconds(2) === false);

const source = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');
const directorSource = source('src/lib/ui/tourDirector.ts');
const captionSource = source('src/lib/ui/useSyncedCaption.ts');
const cinemaSource = source('src/components/learn/CinemaBar.tsx');
check('director exposes a single seek command', /seekBy/.test(directorSource));
check('seeking is limited to documentary tours', /tour\.mode !== 'documentary'/.test(directorSource));
check('director seeks live audio in seconds', /narrator\.seekToSeconds/.test(directorSource));
check('director retains pending seeks while audio loads', /pendingAudioSeekRef/.test(directorSource));
check('cue progress comes from the beat clock', /cueProgress/.test(directorSource));
check('old independent choreography interval stays absent', !/setInterval/.test(directorSource));
check('captions consume director progress', /useSyncedCaption\(\s*stop,\s*director\.beatProgress/.test(cinemaSource));
check('caption hook has no private animation clock', !/requestAnimationFrame/.test(captionSource));
check('fallback completion uses terminal beat progress', /beatProgress !== 1/.test(directorSource));
check('one completion guard owns terminal signals', /completionArmedRef/.test(directorSource));
check('J and L seek ten seconds in the documentary',
  /e\.key\.toLowerCase\(\) === 'j'/.test(directorSource) && /e\.key\.toLowerCase\(\) === 'l'/.test(directorSource));
check('arrows retain whole-beat chapter navigation',
  /e\.key === 'ArrowRight'[\s\S]*?next\(\)/.test(directorSource) &&
    /e\.key === 'ArrowLeft'[\s\S]*?prev\(\)/.test(directorSource));
check('keyboard navigation ignores editable focus',
  /tagName === 'INPUT'[\s\S]*?tagName === 'TEXTAREA'[\s\S]*?isContentEditable/.test(directorSource));

const resolveCue = (choreography as typeof choreography & {
  resolveActiveCue?: (beat: Parameters<typeof choreography.activeNarrativeCue>[0], progress: number) =>
    { cue: { id: string; start: number; end: number }; cueProgress: number } | null;
}).resolveActiveCue;
const sampleBeat = {
  title: 'Title',
  cues: [
    { id: 'a', text: 'one two', focus: [], camera: 'hold' },
    { id: 'b', text: 'three four', focus: [], camera: 'hold' },
  ],
} as unknown as Parameters<typeof choreography.activeNarrativeCue>[0];
const timeline = choreography.buildCueTimeline(sampleBeat);
const middle = (timeline[1].start + timeline[1].end) / 2;
check('cue resolver returns cue-relative midpoint', resolveCue?.(sampleBeat, middle)?.cue.id === 'b' &&
  Math.abs((resolveCue?.(sampleBeat, middle)?.cueProgress ?? -1) - 0.5) < 1e-9);
check('cue resolver clamps terminal progress', resolveCue?.(sampleBeat, 2)?.cueProgress === 1);

const captionWords = (captions as typeof captions & {
  captionWordCountAtProgress?: (title: string, text: string, progress: number) => number;
}).captionWordCountAtProgress;
check('title occupies the spoken lead-in before caption words',
  captionWords?.('Title', 'V-103 flows', 0) === 0);
check('caption reveal follows spoken expansion and seeks backward',
  captionWords?.('Title', 'V-103 flows', 0.5) === 1 &&
  captionWords?.('Title', 'V-103 flows', 0.1) === 0);

const audio = { currentTime: 4, duration: 10 };
const currentTime = () => audio.currentTime;
const liveNarrator = narrator as unknown as { audio: HTMLAudioElement | null };
liveNarrator.audio = audio as HTMLAudioElement;
try {
  check('narrator exposes live timing',
    narrator.currentSeconds() === 4 && narrator.durationSeconds() === 10);
  check('narrator refuses a seek when not speaking',
    narrator.seekToSeconds(8) === false && currentTime() === 4);
  narrator.state = 'speaking';
  check('narrator seeks within the live audio without changing state',
    narrator.seekToSeconds(8) && currentTime() === 8 && narrator.state === 'speaking');
  check('narrator clamps seeks to audio bounds',
    narrator.seekToSeconds(-5) && currentTime() === 0 &&
    narrator.seekToSeconds(20) && currentTime() === 10);
  audio.duration = Infinity;
  check('narrator refuses unknown duration',
    narrator.durationSeconds() === null && !narrator.seekToSeconds(2) && currentTime() === 10);
  audio.duration = 0;
  check('narrator refuses zero duration',
    narrator.durationSeconds() === null && !narrator.seekToSeconds(2) && currentTime() === 10);
} finally {
  narrator.state = 'idle';
  liveNarrator.audio = null;
}

const flashInstruction: ExplanationInstruction = {
  preset: 'phase-separation',
  anchor: { type: 'unit', id: 'DRUM' },
  refs: [{ type: 'stream', id: 'S03' }, { type: 'stream', id: 'S04' }],
  species: ['LIGHT', 'HEAVY'],
};
const flashScene = expandExplanation(flashInstruction);
check('flash fixture uses the shared registry',
  flashScene.primitives.some((primitive) => primitive.kind === 'phase-change'));
check('flash fixture retains caller-supplied refs and species',
  isDeepStrictEqual(flashScene, {
    anchor: { type: 'unit', id: 'DRUM' },
    primitives: [
      { kind: 'phase-change', anchor: { type: 'unit', id: 'DRUM' }, refs: flashInstruction.refs, species: ['LIGHT', 'HEAVY'] },
      { kind: 'particle-flow', refs: flashInstruction.refs, direction: 'forward', species: ['LIGHT', 'HEAVY'] },
    ],
  }));

const expectedPrimitives: Record<DomainPreset, string[]> = {
  'process-overview': ['particle-flow', 'metric', 'metric'],
  'mixing-ratio': ['particle-flow', 'metric', 'metric'],
  'heated-reaction': ['heat', 'reaction', 'particle-flow'],
  'selective-removal': ['particle-flow', 'capture'],
  compression: ['pressure', 'metric', 'metric'],
  'catalyst-beds': ['reaction', 'heat', 'metric', 'metric'],
  'phase-separation': ['phase-change', 'particle-flow'],
  'recycle-purge': ['loop', 'particle-flow', 'metric', 'metric'],
  'metric-payoff': ['metric', 'metric'],
};
check('registry supports all nine visual presets',
  isDeepStrictEqual([...SUPPORTED_PRESETS].sort(), Object.keys(expectedPrimitives).sort()));
for (const preset of SUPPORTED_PRESETS) {
  const scene = expandExplanation({ ...flashInstruction, preset, metricIds: ['yield', 'purity'], intensity: 2, direction: 'reverse' });
  check(`${preset} expands to its required primitives`,
    isDeepStrictEqual(scene.primitives.map((primitive) => primitive.kind), expectedPrimitives[preset]));
  check(`${preset} keeps primitive intensity within bounds`,
    scene.primitives.every((primitive) => !('intensity' in primitive) || primitive.intensity === 1));
}
check('expansion defaults optional values',
  isDeepStrictEqual(expandExplanation({ preset: 'heated-reaction', anchor: flashInstruction.anchor }).primitives, [
    { kind: 'heat', anchor: flashInstruction.anchor, direction: 'in', intensity: 1 },
    { kind: 'reaction', anchor: flashInstruction.anchor, species: [], intensity: 1 },
    { kind: 'particle-flow', refs: [], direction: 'forward', species: [] },
  ]));
check('metric payoff emits no placeholder without metric IDs',
  expandExplanation({ preset: 'metric-payoff', anchor: flashInstruction.anchor }).primitives.length === 0);

const genericSources = [
  source('src/lib/narrative/visuals/types.ts'),
  source('src/lib/narrative/visuals/presets.ts'),
];
check('generic visual files contain no ammonia IDs',
  !genericSources.some((item) => /\b(M1|R6|S23|S24|ammonia|NH3)\b/i.test(item)));
check('generic visual files contain no beat IDs or reference-layout logic',
  !genericSources.some((item) => /\b(reference-layout|REFERENCE_LAYOUT|beatId|makeReferenceNarrative)\b/i.test(item)));

const plantResult = run(baseCase());
const flashNarrative = makeReferenceNarrative(plantResult);
flashNarrative.steps[0].cues[0].explanation = flashInstruction;
const flashLayout = {
  ...REFERENCE_LAYOUT,
  units: [...REFERENCE_LAYOUT.units, { ...REFERENCE_LAYOUT.units[0], id: 'DRUM' }],
};
check('flash explanation validates against its supplied layout',
  validateNarrative(flashNarrative, plantResult, flashLayout).ok);
check('flash anchor is rejected when absent from the supplied layout',
  validateNarrative(flashNarrative, plantResult, REFERENCE_LAYOUT).issues.some((issue) => issue.code === 'unknown-visual-reference'));

const invalidVisual = structuredClone(flashNarrative);
invalidVisual.steps[0].cues[0].explanation!.preset = 'unlisted-preset' as DomainPreset;
check('unknown visual preset is rejected',
  validateNarrative(invalidVisual, plantResult, flashLayout).issues.some((issue) => issue.code === 'unknown-visual-preset'));
invalidVisual.steps[0].cues[0].explanation = {
  ...flashInstruction,
  refs: [{ type: 'stream', id: 'MISSING_STREAM' }],
  metricIds: ['missingMetric'],
  intensity: Infinity,
};
const invalidIssues = validateNarrative(invalidVisual, plantResult, flashLayout).issues;
check('unknown visual ref is rejected', invalidIssues.some((issue) => issue.code === 'unknown-visual-reference'));
check('visual metrics must be declared on the same beat',
  invalidIssues.some((issue) => issue.code === 'unknown-visual-metric'));
check('visual intensity must be finite and in range',
  invalidIssues.some((issue) => issue.code === 'invalid-visual-intensity'));

console.log(`\nChoreography gate: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
