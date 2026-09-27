/** Run: bun scripts/explanatory-choreography-tests.ts */

import { isDeepStrictEqual } from 'node:util';
import { narrator } from '../src/lib/audio/narration';
import { documentarySeconds, seekTimeline } from '../src/lib/narrative/timeline';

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
