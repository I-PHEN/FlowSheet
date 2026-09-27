/** Run: bun scripts/explanatory-choreography-tests.ts */

import { isDeepStrictEqual } from 'node:util';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { narrator } from '../src/lib/audio/narration';
import { documentarySeconds, seekTimeline } from '../src/lib/narrative/timeline';
import * as choreography from '../src/lib/narrative/choreography';
import * as captions from '../src/lib/ui/useSyncedCaption';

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
check('terminal completion re-arms after a seek',
  /\[currentBeat, pace, playing, beatProgress, audio\.prefs\.voice, audio\.narration, clockEpoch, armCompletion\]/.test(directorSource));
check('live media duration changes only the current effective beat',
  /beatIndex === idx && liveDuration !== null \? liveDuration : beat\.estimatedSeconds/.test(directorSource));
check('pending seek preserves target local seconds',
  /Math\.min\(duration, pending\.seconds\)/.test(directorSource) &&
  /narrator\.seekToSeconds\(seconds\)/.test(directorSource));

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

console.log(`\nChoreography gate: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
