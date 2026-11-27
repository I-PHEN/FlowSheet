/** Run: bun scripts/explanatory-choreography-tests.ts */

import { isDeepStrictEqual } from 'node:util';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import React, { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import TestRenderer, { act } from 'react-test-renderer';
import { narrator } from '../src/lib/audio/narration';
import { documentarySeconds, seekTimeline } from '../src/lib/narrative/timeline';
import * as choreography from '../src/lib/narrative/choreography';
import * as captions from '../src/lib/ui/useSyncedCaption';
import { baseCase, executeGraph, run } from '../src/lib/engine';
import { REFERENCE_LAYOUT } from '../src/lib/flowsheet/layout';
import { FLASH_LAYOUT } from '../src/lib/flowsheet/flashLayout';
import { compileGraphToPlantLayout } from '../src/lib/flowsheet/graphLayout';
import { openSide, resolveAnchorBox, resolveStreamPath } from '../src/lib/flowsheet/explanationGeometry';
import { ExplanationLayer } from '../src/components/learn/explanations/ExplanationLayer';
import { ExplanationBoundary } from '../src/components/learn/explanations/ExplanationBoundary';
import * as canvasCamera from '../src/components/flowsheet/Canvas';
import { formatMetricAtProgress } from '../src/components/learn/explanations/MetricCallout';
import { makeReferenceNarrative } from '../src/lib/narrative/reference';
import { makeFlashNarrative } from '../src/lib/narrative/flash';
import { compilePlantDocumentary } from '../src/lib/narrative/generalize';
import { FAMILIES } from '../src/lib/families';
import { PLANT_SCHEMA_VERSION, type PlantRecord } from '../src/lib/projects/record';
import { FLASH_BASE, solveFlash } from '../src/lib/plants/flash';
import { validateNarrative } from '../src/lib/narrative/validate';
import { expandExplanation, SUPPORTED_PRESETS } from '../src/lib/narrative/visuals/presets';
import type { DomainPreset, ExplanationInstruction } from '../src/lib/narrative/visuals/types';
import type { NarrativeMetric } from '../src/lib/narrative/types';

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
const resolvedBeats = [{ estimatedSeconds: 60 }, { estimatedSeconds: 40 }, { estimatedSeconds: 80 }];
check('cross-beat rewind uses a previously resolved media duration',
  isDeepStrictEqual(seekTimeline(resolvedBeats, { beatIndex: 1, secondsIntoBeat: 4 }, -10),
    { beatIndex: 0, secondsIntoBeat: 54, beatProgress: 0.9 }));
const cameraBeat = { title: 'Camera', cues: [
  { id: 'wide', text: 'one two', focus: [], camera: 'fit' },
  { id: 'near', text: 'three four', focus: [{ type: 'unit', id: 'DRUM' }], camera: 'focus' },
  { id: 'hold', text: 'five six', focus: [], camera: 'hold' },
] } as unknown as Parameters<typeof choreography.activeNarrativeCue>[0];
check('paused seek into hold resolves the preceding camera edit',
  isDeepStrictEqual(choreography.cameraAtProgress(cameraBeat, 0.95),
    { kind: 'fly', ref: { type: 'unit', id: 'DRUM' } }));
check('chapter opening resolves its first camera edit',
  isDeepStrictEqual(choreography.cameraAtProgress(cameraBeat, 0), { kind: 'fit' }));

check('narrator reports no timing without audio',
  narrator.currentSeconds() === null && narrator.durationSeconds() === null);
check('narrator refuses a seek without audio', narrator.seekToSeconds(2) === false);

const source = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');
const directorSource = source('src/lib/ui/tourDirector.ts');
const canvasSource = source('src/components/flowsheet/Canvas.tsx');
const flowSource = source('src/components/flowsheet/FlowLayer.tsx');
const tourAudioSource = source('src/lib/audio/tourAudio.ts');
const workspaceSource = source('src/components/workspace/Workspace.tsx');
const flashWorkspaceSource = source('src/components/flash/FlashWorkspace.tsx');
const distillationWorkspaceSource = source('src/components/distillation/DistillationWorkspace.tsx');
const captionSource = source('src/lib/ui/useSyncedCaption.ts');
const cinemaSource = source('src/components/learn/CinemaBar.tsx');
check('director exposes a single seek command', /seekBy/.test(directorSource));
check('seeking is limited to documentary tours', /tour\.mode !== 'documentary'/.test(directorSource));
check('director seeks live audio in seconds', /narrator\.seekToSeconds/.test(directorSource));
check('director retains pending seeks while audio loads', /pendingAudioSeekRef/.test(directorSource));
check('director remembers media lengths by beat identity', /resolvedDurationRef/.test(directorSource));
check('same chapter jump explicitly restarts its position', /c === idx[\s\S]*?setPosition\(0,/.test(directorSource));
check('silent-to-voice transition seeks to the current second', /audio\.prefs\.voice[\s\S]*?pendingAudioSeekRef/.test(directorSource));
check('roam resume position carries beat identity', /resumePositionRef = useRef<\{ beatId: string/.test(directorSource));
check('paused seek emits its resolved camera cue', /aimDocumentary\(beats\[target\.beatIndex\], target\.beatProgress, !playing\)/.test(directorSource));
check('cue progress comes from the beat clock', /cueProgress/.test(directorSource));
check('director exposes active explanation from the active cue',
  /const activeExplanation = useMemo\([\s\S]*?expandExplanation\(activeCue\.explanation\)[\s\S]*?\[currentBeat, activeCue\?\.id, activeCue\?\.explanation\]/.test(directorSource) &&
  /\bactiveExplanation,\s*\n\s*explanationProgress: cueProgress/.test(directorSource));
check('director exposes synchronized cue progress and beat metrics',
  /explanationProgress:\s*cueProgress/.test(directorSource) &&
  /activeMetrics:\s*currentBeat\?\.metrics\s*\?\?\s*\[\]/.test(directorSource));
check('canvas explanation props are optional for every flowsheet workspace',
  /explanation\?:\s*ExplanationScene\s*\|\s*null/.test(canvasSource) &&
  /explanationProgress\?:\s*number/.test(canvasSource) &&
  /explanationMetrics\?:\s*NarrativeMetric\[\]/.test(canvasSource) &&
  [workspaceSource, flashWorkspaceSource, distillationWorkspaceSource].every((item) => /<FlowsheetCanvas\b/.test(item)));
check('explanation layer follows the flow layer and shares its view',
  /<FlowLayer[\s\S]*?\/>\s*(?:\{\/\*[\s\S]*?\*\/\}\s*)?<ExplanationLayer[\s\S]*?view=\{view\}/.test(canvasSource));
check('canvas passes measured viewport size and active layout',
  /viewportPx=\{viewportPx\}/.test(canvasSource) && /layout=\{L\}/.test(canvasSource));
check('canvas observes size and reduced motion with cleanup',
  /new ResizeObserver/.test(canvasSource) && /observer\.disconnect\(\)/.test(canvasSource) &&
  /addEventListener\('change',/.test(canvasSource) && /removeEventListener\('change',/.test(canvasSource));
check('reference passes synchronized explanation state',
  /explanation=\{director\.activeExplanation\}/.test(workspaceSource) &&
  /explanationProgress=\{director\.explanationProgress\}/.test(workspaceSource) &&
  /explanationMetrics=\{director\.activeMetrics\}/.test(workspaceSource));
check('reference canvas consumes cue spotlights for focus and flow',
  /spotlights=\{director\.spotlights\}/.test(workspaceSource) &&
  /documentarySeconds=\{director\.documentarySeconds\}/.test(workspaceSource));
check('reduced motion makes focus camera immediate',
  /opts\?\.immediate \|\| reducedMotion/.test(canvasSource));
check('background flow reads documentary seconds rather than advancing its own time',
  /documentarySeconds/.test(flowSource) && /documentarySecondsRef\.current \?\?/.test(flowSource));
check('reduced-motion background flow paints fixed directional markers',
  /reducedMotion/.test(flowSource) && /flow-direction/.test(flowSource));
check('music start uses cue-scaled listener level',
  /tourMusic\.setLevel\(levelRef\.current\)/.test(tourAudioSource) &&
  /levelRef\.current = prefs\.musicLevel \* Math\.max\(0, Math\.min\(1, musicIntensity\)\)/.test(tourAudioSource));
check('reference walkthrough launches the authored documentary',
  /makeReferenceNarrative\(result\)/.test(workspaceSource) &&
  /director\.start\(t\.id === 'walkthrough' \? documentary : t\)/.test(workspaceSource));
check('flash walkthrough launches the authored documentary',
  /makeFlashNarrative\(result\)/.test(flashWorkspaceSource) &&
  /director\.start\(t\.id === 'flash-walkthrough' \? documentary : t\)/.test(flashWorkspaceSource));
check('flash passes synchronized explanation state',
  /explanation=\{director\.activeExplanation\}/.test(flashWorkspaceSource) &&
  /explanationProgress=\{director\.explanationProgress\}/.test(flashWorkspaceSource) &&
  /explanationMetrics=\{director\.activeMetrics\}/.test(flashWorkspaceSource) &&
  /documentarySeconds=\{director\.documentarySeconds\}/.test(flashWorkspaceSource));

const buildCanvasSource = source('src/components/builder/BuildCanvas.tsx');
const projectPageSource = source('src/app/plant/p/[id]/page.tsx');
check('BuildCanvas shares Diagram, FlowLayer, and ExplanationLayer on viewBox effView',
  /<Diagram\b[\s\S]*?\/>/.test(buildCanvasSource) &&
  /<FlowLayer[\s\S]*?view=\{effView\}/.test(buildCanvasSource) &&
  /<ExplanationLayer[\s\S]*?view=\{effView\}/.test(buildCanvasSource));
check('saved plants compile generalized documentaries and synchronize explanations',
  /compilePlantDocumentary\(/.test(projectPageSource) &&
  /explanation=\{director\.activeExplanation\}/.test(projectPageSource) &&
  /explanationProgress=\{director\.explanationProgress\}/.test(projectPageSource) &&
  /explanationMetrics=\{director\.activeMetrics\}/.test(projectPageSource) &&
  /documentarySeconds=\{director\.documentarySeconds\}/.test(projectPageSource));
check('distillation walkthrough launches the authored documentary',
  /makeDistillationNarrative\(result\)/.test(distillationWorkspaceSource) &&
  /director\.start\(t\.id === 'distillation-walkthrough' \? documentary : t\)/.test(distillationWorkspaceSource));
check('distillation passes synchronized explanation state',
  /explanation=\{director\.activeExplanation\}/.test(distillationWorkspaceSource) &&
  /explanationProgress=\{director\.explanationProgress\}/.test(distillationWorkspaceSource) &&
  /explanationMetrics=\{director\.activeMetrics\}/.test(distillationWorkspaceSource) &&
  /documentarySeconds=\{director\.documentarySeconds\}/.test(distillationWorkspaceSource));
check('canvas flow preference is separate from reduced-motion updates',
  /const \[flowOn, setFlowOn\]/.test(canvasSource) &&
  /const \[reducedMotion, setReducedMotion\]/.test(canvasSource) &&
  !/setFlowOn\(.*matches/.test(canvasSource));
check('old independent choreography interval stays absent', !/setInterval/.test(directorSource));
check('captions consume director progress', /useSyncedCaption\(\s*stop,\s*director\.beatProgress/.test(cinemaSource));
check('caption hook has no private animation clock', !/requestAnimationFrame/.test(captionSource));
check('fallback completion uses terminal beat progress', /beatProgress !== 1/.test(directorSource));
check('one completion guard owns terminal signals', /completionArmedRef/.test(directorSource));
check('J and L are documentary seek keys',
  /e\.key\.toLowerCase\(\) === 'j'/.test(directorSource) && /=== 'l'/.test(directorSource));
check('arrow keys retain whole-beat chapter navigation',
  /e\.key === 'ArrowRight'[\s\S]*?next\(\)/.test(directorSource) &&
  /e\.key === 'ArrowLeft'[\s\S]*?prev\(\)/.test(directorSource));
check('keyboard seek ignores editable focus',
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
const flashBound = expandExplanation({ ...flashInstruction, metricIds: ['flashRecovery'] });
check('flash fixture binds a plant-specific metric through generic primitives',
  flashBound.primitives.some((primitive) => primitive.kind === 'metric' && primitive.metricId === 'flashRecovery'));
check('flash fixture retains caller-supplied refs and species',
  isDeepStrictEqual(flashScene, {
    anchor: { type: 'unit', id: 'DRUM' },
    primitives: [
      { kind: 'phase-change', anchor: { type: 'unit', id: 'DRUM' }, refs: flashInstruction.refs, species: ['LIGHT', 'HEAVY'] },
      { kind: 'particle-flow', refs: flashInstruction.refs, direction: 'forward', species: ['LIGHT', 'HEAVY'] },
    ],
  }));
const visualReaction = renderToStaticMarkup(createElement(ExplanationLayer, {
  view: { x: 0, y: 0, w: 1200, h: 620 }, viewportPx: { width: 1200, height: 620 },
  layout: FLASH_LAYOUT, scene: expandExplanation({ preset: 'heated-reaction', anchor: { type: 'unit', id: 'DRUM' },
    species: ['A', 'B', 'C'], products: ['D'] }), metrics: [], progress: 0.8, reducedMotion: false,
}));
check('reaction shows authored products and moving transformation', visualReaction.includes('D') && !visualReaction.includes('products'));
check('cutaway masks crossing diagram lines while keeping its borderless form',
  /data-explanation-cutaway=""[^>]*><rect[^>]*fill="var\(--fs-canvas\)"/.test(visualReaction));
const earlyReaction = renderToStaticMarkup(createElement(ExplanationLayer, {
  view: { x: 0, y: 0, w: 1200, h: 620 }, viewportPx: { width: 1200, height: 620 },
  layout: FLASH_LAYOUT, scene: expandExplanation({ preset: 'heated-reaction', anchor: { type: 'unit', id: 'DRUM' },
    species: ['A', 'B'], products: ['D'] }), metrics: [], progress: 0.2, reducedMotion: false,
}));
check('reaction visual changes its reactant and product state over cue time', earlyReaction !== visualReaction);
const pressureScene = expandExplanation({ preset: 'compression', anchor: { type: 'unit', id: 'DRUM' }, label: '150 bar' });
const pressureMarkup = (progress: number) => renderToStaticMarkup(createElement(ExplanationLayer, {
  view: { x: 0, y: 0, w: 1200, h: 620 }, viewportPx: { width: 1200, height: 620 },
  layout: FLASH_LAYOUT, scene: pressureScene, metrics: [], progress, reducedMotion: false,
}));
check('pressure cutaway shows an authored gauge and changing density',
  pressureMarkup(0.1).includes('150 bar') && pressureMarkup(0.1) !== pressureMarkup(0.9));
const bedsMarkup = renderToStaticMarkup(createElement(ExplanationLayer, {
  view: { x: 0, y: 0, w: 1200, h: 620 }, viewportPx: { width: 1200, height: 620 },
  layout: FLASH_LAYOUT, scene: expandExplanation({ preset: 'catalyst-beds', anchor: { type: 'unit', id: 'DRUM' },
    species: ['A', 'B'], products: ['D'] }), metrics: [], progress: 0.7, reducedMotion: false,
}));
check('catalyst cutaway depicts three beds and inter-bed cooling',
  bedsMarkup.includes('BED 1') && bedsMarkup.includes('BED 2') && bedsMarkup.includes('BED 3') && bedsMarkup.includes('COOL'));
const purgeScene = expandExplanation({ preset: 'recycle-purge', anchor: { type: 'unit', id: 'DRUM' },
  refs: [{ type: 'stream', id: 'S03' }], purgeRef: { type: 'stream', id: 'S04' }, label: 'RECYCLE / PURGE' });
const purgeMarkup = renderToStaticMarkup(createElement(ExplanationLayer, {
  view: { x: 0, y: 0, w: 1200, h: 620 }, viewportPx: { width: 1200, height: 620 },
  layout: FLASH_LAYOUT, scene: purgeScene, metrics: [], progress: 0.5, reducedMotion: false,
}));
check('purge path is labeled and separated from recycle', purgeMarkup.includes('PURGE') && purgeMarkup.includes('RECYCLE'));

const expectedPrimitives: Record<DomainPreset, string[]> = {
  'process-overview': ['particle-flow', 'metric', 'metric'],
  'mixing-ratio': ['particle-flow', 'metric', 'metric'],
  'heated-reaction': ['heat', 'reaction', 'particle-flow'],
  'selective-removal': ['particle-flow', 'capture'],
  compression: ['pressure', 'metric', 'metric'],
  'catalyst-beds': ['catalyst-beds', 'heat', 'metric', 'metric'],
  'phase-separation': ['phase-change', 'particle-flow', 'metric', 'metric'],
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
check('nonfinite preset intensity normalizes before clamping',
  [NaN, Infinity, -Infinity].every((intensity) => expandExplanation({
    ...flashInstruction, preset: 'compression', intensity,
  }).primitives.every((primitive) => !('intensity' in primitive) || Number.isFinite(primitive.intensity))));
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
const expectedBeatScenes: Record<string, Array<[number, DomainPreset]>> = {
  promise: [[1, 'process-overview'], [3, 'process-overview']],
  'feed-contract': [[1, 'mixing-ratio'], [2, 'heated-reaction'], [3, 'process-overview']],
  'make-hydrogen': [[1, 'heated-reaction'], [2, 'metric-payoff'], [3, 'process-overview']],
  'protect-the-catalyst': [[1, 'selective-removal'], [2, 'selective-removal'], [3, 'selective-removal']],
  'buy-pressure': [[2, 'compression'], [3, 'process-overview']],
  'equilibrium-bargain': [[1, 'catalyst-beds'], [3, 'catalyst-beds']],
  'patience-made-visible': [[1, 'phase-separation'], [2, 'recycle-purge'], [3, 'recycle-purge']],
  payoff: [[1, 'metric-payoff'], [2, 'metric-payoff'], [3, 'process-overview']],
};
check('all eight reference beats have the intended explanation sequence',
  flashNarrative.steps.every((beat) => isDeepStrictEqual(
    beat.cues.flatMap((cue, index) => cue.explanation ? [[index + 1, cue.explanation.preset]] : []),
    expectedBeatScenes[beat.id],
  )));
check('reference explanation metrics are bound to the beat that speaks them',
  flashNarrative.steps.every((beat) => isDeepStrictEqual(
    [...new Set(beat.cues.flatMap((cue) => cue.explanation?.metricIds ?? []))].sort(),
    (beat.metrics ?? []).map((metric) => metric.key).sort(),
  )));
check('every reference explanation validates against the actual layout and solved metrics',
  validateNarrative(flashNarrative, plantResult, REFERENCE_LAYOUT).ok);
const airStream = Object.values(plantResult.streams).find((stream) => stream.name === 'Process air');
const secondaryBeat = flashNarrative.steps.find((beat) => beat.purpose === 'transformation');
const airCues = secondaryBeat?.cues.filter((cue) => cue.explanation?.refs?.some(
  (ref) => ref.type === 'stream' && ref.id === airStream?.id,
)) ?? [];
check('process air path appears in the secondary-reformer cue that names it',
  Boolean(airStream && secondaryBeat && airCues.length === 1 &&
    airCues[0] === secondaryBeat.cues[0] && /process air/i.test(airCues[0].text)));
const purificationBeat = flashNarrative.steps.find((beat) => beat.purpose === 'purification');
check('focused purification uses three representative cleanup stages',
  isDeepStrictEqual(
    purificationBeat?.cues.flatMap((cue) => cue.explanation?.anchor.type === 'unit'
      ? [cue.explanation.anchor.id] : []),
    ['R3', 'A1', 'R5'],
  ));
check('focused purification narration states its job and next handoff',
  Boolean(purificationBeat && /removes carbon oxides/i.test(purificationBeat.text) && /syngas compressor/i.test(purificationBeat.text)));
const phaseCue = flashNarrative.steps.find((beat) => beat.purpose === 'recycle')?.cues.find(
  (cue) => cue.explanation?.preset === 'phase-separation');
const phaseSvg = renderToStaticMarkup(createElement(ExplanationLayer, {
  view: { x: 0, y: 0, w: 1800, h: 880 }, viewportPx: { width: 1800, height: 880 },
  layout: REFERENCE_LAYOUT, scene: phaseCue?.explanation ? expandExplanation(phaseCue.explanation) : null,
  metrics: [], progress: 1, reducedMotion: true,
}));
const phaseLabels = phaseSvg.match(/PHASE SPLIT[\s\S]*?<text x="59" y="17"[^>]*>([^<]*)<\/text>[\s\S]*?<text x="59" y="29"[^>]*>([^<]*)<\/text>/);
check('separator cutaway shows hydrogen and nitrogen vapor above liquid ammonia',
  phaseLabels?.[1] === 'H2 + N2' && phaseLabels?.[2] === 'NH3');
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

check('unit anchor resolves from any layout',
  isDeepStrictEqual(resolveAnchorBox(FLASH_LAYOUT, { type: 'unit', id: 'DRUM' }),
    { x: 664, y: 200, w: 84, h: 132 }));
check('stream path resolves from any layout',
  resolveStreamPath(FLASH_LAYOUT, { type: 'stream', id: 'S04' })?.length === 3);
check('stream anchor uses the distance midpoint',
  isDeepStrictEqual(resolveAnchorBox(FLASH_LAYOUT, { type: 'stream', id: 'S04' }),
    { x: 794, y: 432, w: 32, h: 32 }));
check('unknown anchors and non-stream paths resolve to null',
  resolveAnchorBox(FLASH_LAYOUT, { type: 'unit', id: 'MISSING' }) === null &&
  resolveStreamPath(FLASH_LAYOUT, { type: 'stream', id: 'MISSING' }) === null &&
  resolveStreamPath(FLASH_LAYOUT, { type: 'unit', id: 'DRUM' }) === null);
check('open side uses available canvas space',
  openSide(FLASH_LAYOUT, { x: 664, y: 200, w: 84, h: 132 }) === 'left' &&
  openSide(FLASH_LAYOUT, { x: 20, y: 200, w: 40, h: 40 }) === 'right' &&
  openSide({ ...FLASH_LAYOUT, canvas: { w: 300, h: 620 } }, { x: 130, y: 200, w: 40, h: 40 }) === 'above');

check('metric formatting preserves displayed scale, units, sign, and precision',
  formatMetricAtProgress('17%', 1) === '17%' &&
  formatMetricAtProgress('17%', 0.5) === '15%' &&
  formatMetricAtProgress('~150 bar', 0.5) === '~131 bar' &&
  formatMetricAtProgress('-2.50 MW', 0.5) === '-2.19 MW' &&
  formatMetricAtProgress('1,200.0 t/day', 1) === '1,200.0 t/day');
check('non-numeric metric waits for reveal and progress clamps',
  formatMetricAtProgress('pending', 0.5) === '' &&
  formatMetricAtProgress('pending', 1) === 'pending' &&
  formatMetricAtProgress('17%', -1) === '0%' &&
  formatMetricAtProgress('17%', 2) === '17%');

const renderExplanation = (progress: number, reducedMotion = false, scene = flashScene) =>
  renderToStaticMarkup(createElement(ExplanationLayer, {
    view: { x: 0, y: 0, w: 1200, h: 620 },
    viewportPx: { width: 1200, height: 620 },
    layout: FLASH_LAYOUT,
    scene,
    metrics: [],
    progress,
    reducedMotion,
  }));
const flowAtQuarter = renderExplanation(0.25);
check('layer is a single noninteractive viewBox-locked SVG',
  (flowAtQuarter.match(/<svg\b/g) ?? []).length === 1 &&
  flowAtQuarter.includes('viewBox="0 0 1200 620"') &&
  flowAtQuarter.includes('pointer-events-none'));
check('same geometry and progress produce byte-identical SVG',
  flowAtQuarter === renderExplanation(0.25));
check('changing cue progress changes particle positions',
  flowAtQuarter !== renderExplanation(0.75));
check('reduced motion uses static direction markers',
  renderExplanation(0.25, true) === renderExplanation(0.75, true));
check('missing scene or anchor leaves no overlay',
  renderExplanation(0.5, false, { ...flashScene, anchor: { type: 'unit', id: 'MISSING' } }) === '' &&
  renderToStaticMarkup(createElement(ExplanationLayer, {
    view: { x: 0, y: 0, w: 1200, h: 620 }, viewportPx: { width: 1200, height: 620 },
    layout: FLASH_LAYOUT, scene: null, metrics: [], progress: 0.5, reducedMotion: false,
  })) === '');
const missingPrimitiveScenes = [
  { ...flashScene, primitives: [
    ...flashScene.primitives,
    { kind: 'metric' as const, anchor: { type: 'unit' as const, id: 'MISSING' }, metricId: 'productionTpd' },
  ] },
  { ...flashScene, primitives: [
    ...flashScene.primitives,
    { kind: 'particle-flow' as const, refs: [{ type: 'stream' as const, id: 'MISSING' }],
      direction: 'forward' as const, species: [] },
  ] },
  { ...flashScene, primitives: [
    ...flashScene.primitives,
    { kind: 'loop' as const, refs: flashInstruction.refs!, purgeRef: { type: 'stream' as const, id: 'MISSING' } },
  ] },
];
check('missing primitive anchors or refs suppress the entire explanation scene',
  missingPrimitiveScenes.every((scene) => renderExplanation(0.5, false, scene) === ''));
const metricScene = expandExplanation({ preset: 'metric-payoff', anchor: { type: 'unit', id: 'DRUM' }, metricIds: ['productionTpd'] });
const metricSvg = renderToStaticMarkup(createElement(ExplanationLayer, {
  view: { x: 0, y: 0, w: 1200, h: 620 }, viewportPx: { width: 1200, height: 620 },
  layout: FLASH_LAYOUT, scene: metricScene,
  metrics: [{ key: 'productionTpd', label: 'Output', raw: 0.17, display: '17%' }],
  progress: 1, reducedMotion: false,
}));
check('metric lookup uses displayed value from the active beat',
  metricSvg.includes('17%') && metricSvg.includes('Output'));
const layeredSvg = renderToStaticMarkup(createElement(ExplanationLayer, {
  view: { x: 0, y: 0, w: 1200, h: 620 }, viewportPx: { width: 1200, height: 620 },
  layout: FLASH_LAYOUT,
  scene: { ...flashScene, primitives: [...flashScene.primitives, { kind: 'metric', anchor: flashScene.anchor, metricId: 'productionTpd' }] },
  metrics: [{ key: 'productionTpd', label: 'Output', raw: 0.17, display: '17%' }],
  progress: 1, reducedMotion: false,
}));
check('layer paints paths before cutaway before metrics',
  layeredSvg.indexOf('<circle') < layeredSvg.indexOf('PHASE SPLIT') &&
  layeredSvg.indexOf('PHASE SPLIT') < layeredSvg.indexOf('Output'));
const explanationSources = [
  'src/lib/flowsheet/explanationGeometry.ts',
  'src/components/learn/explanations/ExplanationLayer.tsx',
  'src/components/learn/explanations/ExplanationBoundary.tsx',
  'src/components/learn/explanations/ProcessParticles.tsx',
  'src/components/learn/explanations/UnitCutaway.tsx',
  'src/components/learn/explanations/MetricCallout.tsx',
].map(source);
check('generic renderers have no private animation clock',
  !explanationSources.some((item) => /\b(setInterval|setTimeout|requestAnimationFrame|Date\.now|performance\.now)\b/.test(item)));
check('generic renderers contain no reference-plant IDs',
  !explanationSources.some((item) => /\b(M1|R6|S23|S24|ammonia|NH3|REFERENCE_LAYOUT)\b/i.test(item)));
const boundary = new ExplanationBoundary({ sceneKey: 'one', children: 'overlay' });
boundary.state = { sceneKey: 'one', ...ExplanationBoundary.getDerivedStateFromError() } as typeof boundary.state;
check('boundary suppresses an explanation render error', boundary.render() === null);
check('boundary resets only when the scene key changes',
  ExplanationBoundary.getDerivedStateFromProps({ sceneKey: 'one', children: 'overlay' }, boundary.state) === null &&
  isDeepStrictEqual(ExplanationBoundary.getDerivedStateFromProps({ sceneKey: 'two', children: 'overlay' }, boundary.state),
    { sceneKey: 'two', hasError: false }));

const throwingLayout = {
  ...FLASH_LAYOUT,
  units: { find: () => { throw new Error('layout unavailable'); } } as unknown as typeof FLASH_LAYOUT.units,
};
const previousError = console.error;
const previousActEnvironment = (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
let isolatedOverlayError = false;
let recoveredOverlay = false;
try {
  console.error = () => {};
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  let renderer: TestRenderer.ReactTestRenderer | undefined;
  await act(async () => {
    renderer = TestRenderer.create(createElement(ExplanationLayer, {
      view: { x: 0, y: 0, w: 1200, h: 620 }, viewportPx: { width: 1200, height: 620 },
      layout: throwingLayout, scene: flashScene, metrics: [], progress: 0.5, reducedMotion: false,
    }));
  });
  isolatedOverlayError = renderer?.toJSON() === null;
  await act(async () => renderer?.update(createElement(ExplanationLayer, {
    view: { x: 0, y: 0, w: 1200, h: 620 }, viewportPx: { width: 1200, height: 620 },
    layout: FLASH_LAYOUT, scene: { ...flashScene }, metrics: [], progress: 0.5, reducedMotion: false,
  })));
  const restored = renderer?.toJSON();
  recoveredOverlay = !Array.isArray(restored) && restored?.type === 'svg';
  await act(async () => renderer?.unmount());
} catch {
  isolatedOverlayError = false;
} finally {
  console.error = previousError;
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = previousActEnvironment;
}
check('layout resolution errors are contained by the explanation boundary', isolatedOverlayError);
check('a changed scene resets the overlay boundary after failure', recoveredOverlay);

const multiUnitSvg = renderToStaticMarkup(createElement(ExplanationLayer, {
  view: { x: 0, y: 0, w: 1200, h: 620 }, viewportPx: { width: 1200, height: 620 },
  layout: FLASH_LAYOUT,
  scene: {
    anchor: { type: 'unit', id: 'FEED' },
    primitives: [
      { kind: 'reaction', anchor: { type: 'unit', id: 'FEED' }, species: ['A'], intensity: 1 },
      { kind: 'heat', anchor: { type: 'unit', id: 'DRUM' }, direction: 'in', intensity: 1 },
    ],
  },
  metrics: [], progress: 1, reducedMotion: false,
}));
const cutawayXs = [...multiUnitSvg.matchAll(/transform="translate\(([-\d.]+) [-\d.]+\) scale\([^)]+\)"/g)]
  .map((match) => Number(match[1]));
check('one cutaway presentation places primitives at their own unit anchors',
  multiUnitSvg.includes('REACTION') && multiUnitSvg.includes('HEAT IN') &&
  cutawayXs.length === 2 && cutawayXs[1] - cutawayXs[0] > 200);

// Task 8: runtime failures, static equivalents, and viewport-safe placement.
const task8Props = {
  view: { x: 0, y: 0, w: 1200, h: 620 }, viewportPx: { width: 1200, height: 620 },
  layout: FLASH_LAYOUT, scene: flashScene, metrics: [], progress: 0.1, reducedMotion: true,
};
check('reduced motion renders arrows without moving particle circles',
  renderExplanation(0.1, true, { ...flashScene,
    primitives: flashScene.primitives.filter((primitive) => primitive.kind === 'particle-flow'),
  }).includes('<path') && !renderExplanation(0.1, true, { ...flashScene,
    primitives: flashScene.primitives.filter((primitive) => primitive.kind === 'particle-flow'),
  }).includes('<circle cx='));
const staticMetric = renderToStaticMarkup(createElement(ExplanationLayer, {
  ...task8Props, scene: metricScene,
  metrics: [{ key: 'productionTpd', label: 'Output', raw: 0.17, display: '17%' }],
}));
check('reduced motion shows final metric at the start of a cue', staticMetric.includes('17%'));
for (const bad of [
  { ...flashScene, primitives: null },
  { ...flashScene, primitives: [null] },
  { ...flashScene, primitives: [{ kind: 'phase-change', anchor: flashScene.anchor, species: null }] },
  { ...flashScene, anchor: null },
  { ...flashScene, primitives: [{ kind: 'unknown' }] },
]) {
  let empty = false;
  try {
    empty = renderToStaticMarkup(createElement(ExplanationLayer, {
      ...task8Props, scene: bad as unknown as typeof flashScene,
    })) === '';
  } catch { /* malformed scenes must resolve without relying on React recovery */ }
  check('malformed runtime scene resolves to an empty overlay', empty);
}
check('renderers expose no graph or project mutation callbacks',
  !explanationSources.some((item) => /\b(onChange|onConnect|onDelete|onMove|setGraph|updateNode|updateEdge|saveProject|dispatch)\b/.test(item)));

const placedScene = {
  anchor: { type: 'unit' as const, id: 'DRUM' },
  primitives: [
    { kind: 'reaction' as const, anchor: flashScene.anchor, species: ['A'], intensity: 1 },
    { kind: 'heat' as const, anchor: flashScene.anchor, direction: 'in' as const, intensity: 1 },
    { kind: 'particle-flow' as const, refs: flashInstruction.refs!, direction: 'forward' as const, species: [] },
    { kind: 'metric' as const, anchor: flashScene.anchor, metricId: 'productionTpd' },
  ],
};
const placementSvg = (w: number, h: number, anchor: { x: number; y: number; w: number; h: number }) =>
  renderToStaticMarkup(createElement(ExplanationLayer, {
    ...task8Props, view: { x: 0, y: 0, w, h }, viewportPx: { width: w, height: h },
    layout: { ...FLASH_LAYOUT, units: [{ ...FLASH_LAYOUT.units[0], id: 'DRUM', ...anchor }] },
    scene: placedScene, metrics: [{ key: 'productionTpd', label: 'Output', raw: 17, display: '17%' }],
  }));
const firstPlacement = (svg: string) => {
  const match = svg.match(/transform="translate\(([-\d.]+) ([-\d.]+)\) scale\([^)]+\)"/);
  return match ? { x: Number(match[1]), y: Number(match[2]) } : null;
};
for (const [w, h] of [[1280, 720], [1280, 520], [768, 1024], [390, 844]]) {
  const svg = placementSvg(w, h, { x: w / 2 - 40, y: h - 110, w: 80, h: 80 });
  const at = firstPlacement(svg);
  check(`${w}x${h} cutaway clears caption reserve and world margins`,
    svg.includes('REACTION') && !!at && at.x >= 24 && at.x + 150 <= w - 24 &&
    at.y >= 24 && at.y + 100 <= h - 76);
}
const above = firstPlacement(placementSvg(300, 400, { x: 110, y: 230, w: 80, h: 80 }));
check('narrow view falls back above anchor when neither side fits', !!above && above.y + 100 <= 212);
const cramped = placementSvg(300, 180, { x: 110, y: 40, w: 80, h: 80 });
check('no fitting cutaway degrades to paths and metrics',
  !cramped.includes('REACTION') && !cramped.includes('HEAT IN') && cramped.includes('<path') && cramped.includes('17%'));
const scaledPlacement = renderToStaticMarkup(createElement(ExplanationLayer, {
  ...task8Props, view: { x: 0, y: 0, w: 1200, h: 620 },
  viewportPx: { width: 600, height: 310 },
  layout: { ...FLASH_LAYOUT, units: [{ ...FLASH_LAYOUT.units[0], id: 'DRUM', x: 540, y: 495, w: 80, h: 80 }] },
  scene: placedScene,
}));
const scaledAt = firstPlacement(scaledPlacement);
check('caption reserve converts viewport pixels into visible world coordinates',
  !!scaledAt && scaledAt.y + 200 <= 468 && scaledAt.x >= 24 && scaledAt.x + 300 <= 1176);

let primitiveFailureIsolated = false;
let sameSceneLatched = false;
let nextSceneRecovered = false;
let diagramMounts = 0;
function DiagramSentinel() {
  // The initializer detects remounts, not just a sibling being rendered again.
  React.useState(() => { diagramMounts++; return true; });
  return createElement('svg', { id: 'diagram' });
}
const explosiveMetric: NarrativeMetric = { key: 'productionTpd', label: 'Output', raw: 17, display: null as unknown as string };
const safeMetric: NarrativeMetric = { key: 'productionTpd', label: 'Output', raw: 17, display: '17%' };
const tree = (scene: typeof metricScene, metric: NarrativeMetric = safeMetric) => createElement('div', null,
  createElement(DiagramSentinel), createElement(ExplanationLayer, { ...task8Props, scene, metrics: [metric] }));
try {
  console.error = () => {};
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  let renderer: TestRenderer.ReactTestRenderer | undefined;
  await act(async () => { renderer = TestRenderer.create(tree(metricScene)); });
  await act(async () => renderer!.update(tree(metricScene, explosiveMetric)));
  primitiveFailureIsolated = renderer!.root.findAllByType('svg').length === 1 && diagramMounts === 1;
  await act(async () => renderer!.update(tree(metricScene)));
  sameSceneLatched = renderer!.root.findAllByType('svg').length === 1;
  await act(async () => renderer!.update(tree({ ...metricScene })));
  nextSceneRecovered = renderer!.root.findAllByType('svg').length === 2 && diagramMounts === 1;
  await act(async () => renderer!.unmount());
} finally {
  console.error = previousError;
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = previousActEnvironment;
}
check('throwing primitive hides only overlay and preserves mounted diagram', primitiveFailureIsolated);
check('failed primitive remains hidden for the same scene', sameSceneLatched);
check('next scene restores overlay without remounting diagram', nextSceneRecovered);

const originalFetch = globalThis.fetch;
const originalWindow = (globalThis as typeof globalThis & { window?: Window }).window;
let ttsRequests = 0;
try {
  (globalThis as typeof globalThis & { window?: Window }).window = {
    setTimeout, clearTimeout,
  } as unknown as Window & typeof globalThis;
  globalThis.fetch = async (input) => {
    if (input !== '/api/tts') throw new Error('unexpected request');
    ttsRequests++;
    return new Response('unavailable', { status: 503 });
  };
  const failedScript = 'Task 8 failed narration fixture';
  narrator.prefetch(failedScript);
  narrator.prefetch(failedScript);
  await narrator.speak(failedScript);
  check('failed TTS reaches fallback-ready error state without duplicate requests',
    ttsRequests === 1 && String(narrator.state) === 'error');
} finally {
  narrator.stop();
  globalThis.fetch = originalFetch;
  (globalThis as typeof globalThis & { window?: Window }).window = originalWindow;
}
check('director advances the cue clock when narration errors',
  /audio\.narration === 'error'/.test(directorSource) &&
  /silentClock[\s\S]*?setPosition\(fallbackSeconds, positionRef\.current\.duration\)/.test(directorSource));
const cameraEase = (canvasCamera as typeof canvasCamera & {
  cameraEase?: (frame: number, start: number, duration: number) => number;
}).cameraEase;
check('camera tween cannot extrapolate a negative view width before its first frame',
  cameraEase?.(900, 1000, 520) === 0 && cameraEase(1260, 1000, 520) === 0.875 &&
  cameraEase(1600, 1000, 520) === 1);

const flashLiveNarrative = makeFlashNarrative(solveFlash(FLASH_BASE));
check('flash documentary validates cleanly against FLASH_LAYOUT',
  validateNarrative(flashLiveNarrative, solveFlash(FLASH_BASE), FLASH_LAYOUT).ok);

for (const fam of FAMILIES) {
  const graph = fam.referenceGraph();
  const solved = executeGraph(graph);
  const layout = compileGraphToPlantLayout(graph, { title: `${fam.name} Test` });
  const layoutValid =
    layout.canvas.w > 0 &&
    layout.canvas.h > 0 &&
    layout.units.length === graph.units.length &&
    layout.streams.every((s) => s.pts.length >= 2) &&
    Boolean(layout.titleBlock.title);
  check(`common layout ground truth compiles valid sheet for ${fam.id}`, layoutValid);

  const rec: PlantRecord = {
    id: `test-${fam.id}`,
    name: `${fam.name} Test Plant`,
    brief: `Test ${fam.name} plant`,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    schemaVersion: PLANT_SCHEMA_VERSION,
    ownerId: 'test',
    graph,
    kpis: solved.kpis,
    verdict: null,
    productionTpd: solved.kpis.productionTpd,
    source: 'user',
    family: fam.id,
  };
  const generalizedDoc = compilePlantDocumentary(rec, solved, layout);
  const genValidation = validateNarrative(generalizedDoc, solved, layout);
  const sampleExpCue = generalizedDoc.steps.flatMap((b) => b.cues).find((c) => c.explanation);
  const renderedGenSvg = sampleExpCue?.explanation
    ? renderToStaticMarkup(createElement(ExplanationLayer, {
        view: { x: 0, y: 0, w: layout.canvas.w, h: layout.canvas.h },
        viewportPx: { width: 1200, height: 680 },
        layout,
        scene: expandExplanation(sampleExpCue.explanation),
        metrics: generalizedDoc.steps[0]?.metrics ?? [],
        progress: 0.65,
        reducedMotion: false,
      }))
    : '';
  check(`generalized documentary + explanation renders cleanly for ${fam.id}`,
    genValidation.ok && renderedGenSvg.includes('<svg'));
}

console.log(`\nChoreography gate: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
