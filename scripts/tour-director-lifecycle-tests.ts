/** Run: bun scripts/tour-director-lifecycle-tests.ts */

import { strict as assert } from 'node:assert';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { narrator, type NarrationState } from '../src/lib/audio/narration';
import { stepScript } from '../src/lib/audio/tourAudio';
import { CinemaBar } from '../src/components/learn/CinemaBar';
import { useTourDirector } from '../src/lib/ui/tourDirector';
import type { Tour } from '../src/lib/content/units';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const beat = (id: string) => ({
  id,
  purpose: 'feed',
  title: `Beat ${id}`,
  text: 'One two three four five six.',
  ref: { type: 'unit', id },
  framing: 'fit',
  spotlights: [{ type: 'unit', id }],
  cues: [{ id: `${id}-cue`, text: 'One two three four five six.', focus: [{ type: 'unit', id }], camera: 'hold' }],
  music: { mood: 'quiet', intensity: 1 },
  estimatedSeconds: 80,
});
const documentary = {
  id: 'lifecycle-documentary', mode: 'documentary', steps: [beat('A'), beat('B')],
} as unknown as Tour;
const explanationTour = {
  id: 'explanation-lifecycle', mode: 'documentary', steps: [{
    ...beat('A'),
    cues: [
      { ...beat('A').cues[0], id: 'first', explanation: { preset: 'heated-reaction', anchor: { type: 'unit', id: 'A' } } },
      { ...beat('A').cues[0], id: 'second', explanation: { preset: 'heated-reaction', anchor: { type: 'unit', id: 'B' } } },
    ],
  }],
} as unknown as Tour;
const legacy = {
  id: 'lifecycle-legacy', steps: [{
    title: 'Old tour', text: 'Legacy caption should remain visible.',
    ref: { type: 'unit', id: 'A' }, framing: 'fit',
  }],
} as Tour;

class Clock {
  now = 0;
  nextId = 0;
  frames = new Map<number, FrameRequestCallback>();
  timers = new Map<number, { due: number; run: () => void }>();

  requestAnimationFrame = (run: FrameRequestCallback) => {
    const id = ++this.nextId;
    this.frames.set(id, run);
    return id;
  };
  cancelAnimationFrame = (id: number) => { this.frames.delete(id); };
  setTimeout = (run: () => void, delay = 0) => {
    const id = ++this.nextId;
    this.timers.set(id, { due: this.now + delay, run });
    return id;
  };
  clearTimeout = (id: number) => { this.timers.delete(id); };

  async advance(ms: number) {
    this.now += ms;
    await act(async () => {
      const ready = [...this.timers].filter(([, timer]) => timer.due <= this.now);
      for (const [id, timer] of ready) {
        this.timers.delete(id);
        timer.run();
      }
      const frames = [...this.frames.values()];
      this.frames.clear();
      for (const frame of frames) frame(this.now);
    });
  }
}

type Director = ReturnType<typeof useTourDirector>;
type ControlledNarrator = {
  audio: HTMLAudioElement | null;
  currentText: string | null;
  setState(state: NarrationState, cause?: string): void;
};

async function withDirector(run: (context: {
  current(): Director;
  clock: Clock;
  spoken: string[];
  media: { currentTime: number; duration: number };
  speaking(seconds: number, duration: number): Promise<void>;
  ended(): Promise<void>;
  view(): string;
}) => Promise<void>, showBar = false) {
  const clock = new Clock();
  const previousWindow = globalThis.window;
  const previousRaf = globalThis.requestAnimationFrame;
  const previousCancelRaf = globalThis.cancelAnimationFrame;
  const storage = new Map<string, string>();
  globalThis.window = {
    ...clock,
    requestAnimationFrame: clock.requestAnimationFrame,
    cancelAnimationFrame: clock.cancelAnimationFrame,
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => { storage.set(key, value); },
    },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true,
  } as unknown as Window & typeof globalThis;
  globalThis.requestAnimationFrame = clock.requestAnimationFrame;
  globalThis.cancelAnimationFrame = clock.cancelAnimationFrame;

  const controlled = narrator as unknown as ControlledNarrator;
  const originalSpeak = narrator.speak;
  const media = { currentTime: 0, duration: 120, pause() {}, onended: null };
  const spoken: string[] = [];
  controlled.audio = media as unknown as HTMLAudioElement;
  narrator.speak = async (script: string) => {
    spoken.push(script);
    controlled.currentText = script;
    controlled.setState('loading');
  };
  let director: Director | null = null;
  let renderer: ReactTestRenderer | null = null;
  function Harness() {
    const current = useTourDirector(() => ({ title: 'Roam', text: 'Roaming caption is independent.' }));
    React.useEffect(() => { director = current; }, [current]);
    return showBar ? React.createElement(CinemaBar, { director: current }) : null;
  }
  try {
    await act(async () => { renderer = create(React.createElement(Harness)); });
    await clock.advance(16); // hydrate audio preferences
    const current = () => {
      if (!director) throw new Error('director did not mount');
      return director;
    };
    await run({
      current, clock, spoken, media,
      speaking: async (seconds, duration) => {
        await act(async () => {
          media.currentTime = seconds;
          media.duration = duration;
          controlled.currentText = stepScript(current().tour!.steps[current().idx]);
          controlled.setState('speaking');
        });
        await clock.advance(16);
      },
      ended: async () => {
        await act(async () => {
          media.currentTime = media.duration;
          controlled.currentText = null;
          controlled.setState('idle', 'ended');
        });
      },
      view: () => JSON.stringify(renderer?.toJSON()),
    });
  } finally {
    if (renderer) await act(async () => { renderer!.unmount(); });
    narrator.speak = originalSpeak;
    controlled.audio = null;
    controlled.currentText = null;
    narrator.state = 'idle';
    globalThis.window = previousWindow;
    globalThis.requestAnimationFrame = previousRaf;
    globalThis.cancelAnimationFrame = previousCancelRaf;
  }
}

let passed = 0;
let failed = 0;
async function check(name: string, run: () => Promise<void>) {
  try {
    await run();
    passed++;
    console.log(`  OK ${name}`);
  } catch (error) {
    failed++;
    console.log(`  FAIL ${name}: ${(error as Error).message}`);
  }
}

await check('legacy voiced tours keep their captions visible', () => withDirector(async ({ current, speaking, view }) => {
  await act(async () => { current().start(legacy); });
  await speaking(5, 10);
  assert.ok(view().includes('Legacy caption should remain visible'), 'legacy caption is blank');
}, true));

await check('legacy silent tours keep their captions visible', () => withDirector(async ({ current, view }) => {
  await act(async () => { current().start(legacy); current().audio.toggleVoice(); });
  assert.ok(view().includes('Legacy caption should remain visible'), 'silent legacy caption is blank');
}, true));

await check('roaming captions do not inherit documentary beat progress', () => withDirector(async ({ current, speaking, view }) => {
  await act(async () => { current().start(documentary); });
  await speaking(60, 120);
  await act(async () => { current().roamTo({ type: 'unit', id: 'outside' }); });
  assert.ok(view().includes('Roaming caption is independent'), 'roaming caption inherited beat progress');
}, true));

await check('explanation scene identity survives progress updates and changes with the cue', () => withDirector(async ({ current, speaking, media, clock }) => {
  await act(async () => { current().start(explanationTour); });
  await speaking(12, 120);
  const first = current().activeExplanation;
  assert.ok(first, 'first cue has no scene');
  const firstProgress = current().beatProgress;
  media.currentTime = 18;
  await clock.advance(16);
  assert.ok(current().beatProgress > firstProgress, 'beat progress did not advance');
  assert.equal(current().activeCue?.id, 'first');
  assert.strictEqual(current().activeExplanation, first, 'progress rebuilt the active scene');
  media.currentTime = 90;
  await clock.advance(16);
  assert.equal(current().activeCue?.id, 'second');
  assert.ok(current().activeExplanation);
  assert.notStrictEqual(current().activeExplanation, first, 'next cue reused the previous scene');
}));

await check('authored documentary caption remains visible when roaming to another beat', () => withDirector(async ({ current, clock, view }) => {
  await act(async () => { current().start(documentary); });
  await act(async () => { current().roamTo({ type: 'unit', id: 'B' }); });
  assert.equal(current().idx, 1);
  assert.equal(current().playing, false);
  assert.ok(view().includes('One two three four five six.'), 'authored roam caption is blank');
  await clock.advance(5000);
  assert.equal(current().beatProgress, 0, 'roaming restarted the documentary clock');
}, true));

await check('pause and resume preserve 60 local seconds in 120-second audio', () => withDirector(async ({ current, speaking, media }) => {
  await act(async () => { current().start(documentary); });
  await speaking(60, 120);
  await act(async () => { current().pause(); });
  await act(async () => { current().resume(); });
  await speaking(0, 120);
  assert.equal(media.currentTime, 60);
}));

await check('loading ignores stale stopped-media time and retains 60 local seconds', () => withDirector(async ({ current, speaking, media, clock }) => {
  await act(async () => { current().start(documentary); });
  await speaking(60, 120);
  await act(async () => { current().pause(); });
  media.currentTime = 0; // a stopped audio element remains readable during the next load
  await act(async () => { current().resume(); });
  await clock.advance(16);
  assert.ok(current().beatProgress > 0.49 && current().beatProgress < 0.51, 'loading rewound the retained clock');
  await speaking(0, 120);
  assert.equal(media.currentTime, 60);
}));

await check('paused seeking uses the last live duration and local seconds', () => withDirector(async ({ current, speaking, media }) => {
  await act(async () => { current().start(documentary); });
  await speaking(60, 120);
  await act(async () => { current().pause(); });
  await act(async () => { current().seekBy(10); });
  await act(async () => { current().resume(); });
  await speaking(0, 120);
  assert.equal(media.currentTime, 70);
}));

await check('backward seek during post-audio landing restarts voice at local seconds', () => withDirector(async ({ current, speaking, ended, spoken, media }) => {
  await act(async () => { current().start(documentary); });
  await speaking(118, 120);
  await ended();
  const before = spoken.length;
  await act(async () => { current().seekBy(-10); });
  assert.equal(spoken.length, before + 1);
  await speaking(0, 120);
  assert.equal(media.currentTime, 110);
}));

await check('endpoint seek during landing re-arms completion and advances', () => withDirector(async ({ current, speaking, ended, clock }) => {
  await act(async () => { current().start(documentary); });
  await speaking(118, 120);
  await ended();
  await act(async () => { current().seekBy(0); });
  assert.equal(current().idx, 0, 'endpoint seek crossed to another beat');
  await clock.advance(900);
  await clock.advance(900);
  assert.equal(current().idx, 1);
}));

await check('authored terminal during loading waits for resolved media timing', () => withDirector(async ({ current, clock }) => {
  await act(async () => { current().start(documentary, 1); });
  await act(async () => { current().seekBy(80); });
  assert.equal(current().beatProgress, 1);
  await clock.advance(900);
  assert.ok(current().tour, 'unresolved authored endpoint ended the tour');
}));

await check('longer loaded audio cancels a stale terminal landing timer', () => withDirector(async ({ current, speaking, clock }) => {
  await act(async () => { current().start(documentary, 1); });
  await act(async () => { current().seekBy(80); });
  await speaking(0, 120);
  assert.ok(current().beatProgress > 0.66 && current().beatProgress < 0.67, 'live duration did not correct progress');
  await clock.advance(900);
  assert.ok(current().tour, 'stale authored landing timer ended the tour');
}));

await check('authoritative subterminal timing cancels an armed landing timer', () => withDirector(async ({ current, speaking, media, clock }) => {
  await act(async () => { current().start(documentary, 1); });
  await speaking(120, 120);
  media.currentTime = 80;
  await clock.advance(16);
  assert.ok(current().beatProgress > 0.66 && current().beatProgress < 0.67, 'live clock did not move below terminal');
  await clock.advance(900);
  assert.ok(current().tour, 'armed landing timer survived authoritative subterminal timing');
}));

await check('voice-off intentional stop continues silently without terminal jump', () => withDirector(async ({ current, speaking, clock }) => {
  await act(async () => { current().start(documentary); });
  await speaking(60, 120);
  await act(async () => { current().audio.toggleVoice(); });
  assert.ok(current().beatProgress > 0.49 && current().beatProgress < 0.51);
  await clock.advance(16);
  await clock.advance(5000);
  assert.ok(current().beatProgress > 0.5 && current().beatProgress < 1);
}));

await check('fallback playback updates pending local seconds before restored TTS', () => withDirector(async ({ current, speaking, clock, media }) => {
  await act(async () => { current().start(documentary); current().audio.toggleVoice(); });
  await act(async () => { current().seekBy(10); });
  await clock.advance(16);
  await clock.advance(5000);
  await act(async () => { current().audio.toggleVoice(); });
  await speaking(0, 120);
  assert.equal(media.currentTime, 15);
}));

await check('cross-beat rewind uses remembered 120-second media instead of 80-second estimate', () => withDirector(async ({ current, speaking, media }) => {
  await act(async () => { current().start(documentary); });
  await speaking(119, 120);
  await act(async () => { current().seekBy(10); });
  assert.equal(current().idx, 1);
  await speaking(0, 100);
  assert.equal(media.currentTime, 9);
  await act(async () => { current().seekBy(-10); });
  assert.equal(current().idx, 0);
  await speaking(0, 120);
  assert.equal(media.currentTime, 119);
}));

await check('paused seek into a hold cue restores the preceding focus camera', () => withDirector(async ({ current }) => {
  const cameraTour = { ...documentary, steps: [{ ...beat('A'), cues: [
    { id: 'focus', text: 'One two three.', focus: [{ type: 'unit', id: 'B' }], camera: 'focus' },
    { id: 'hold', text: 'Four five six.', focus: [], camera: 'hold' },
  ] }] } as unknown as Tour;
  await act(async () => { current().start(cameraTour); current().pause(); });
  await act(async () => { current().seekBy(70); });
  const cam = current().cam;
  assert.deepEqual(cam && { kind: cam.kind, ref: cam.kind === 'fly' ? cam.ref : null },
    { kind: 'fly', ref: { type: 'unit', id: 'B' } });
  assert.equal(cam?.immediate, true);
  assert.equal(current().playing, false);
}));

await check('clicking the active chapter restarts media and cue at zero', () => withDirector(async ({ current, speaking, spoken, media }) => {
  await act(async () => { current().start(documentary); });
  await speaking(40, 120);
  const count = spoken.length;
  await act(async () => { current().jump(0); });
  assert.equal(current().beatProgress, 0);
  assert.ok(spoken.length > count, 'same chapter did not restart narration');
  await speaking(0, 120);
  assert.equal(media.currentTime, 0);
}));

await check('enabling voice after ordinary silent playback keeps the current second', () => withDirector(async ({ current, speaking, clock, media }) => {
  await act(async () => { current().start(documentary); current().audio.toggleVoice(); });
  await clock.advance(16);
  await clock.advance(5000);
  await act(async () => { current().audio.toggleVoice(); });
  await speaking(0, 120);
  assert.equal(media.currentTime, 5);
}));

await check('roaming to another authored beat never resumes the old beat second', () => withDirector(async ({ current, speaking, media }) => {
  await act(async () => { current().start(documentary); });
  await speaking(60, 120);
  await act(async () => { current().roamTo({ type: 'unit', id: 'B' }); });
  await act(async () => { current().resume(); });
  await speaking(0, 120);
  assert.equal(current().idx, 1);
  assert.equal(media.currentTime, 0);
}));

await check('documentary unit selection pauses without changing the story beat', () => withDirector(async ({ current, speaking, media }) => {
  await act(async () => { current().start(documentary); });
  await speaking(42, 120);
  await act(async () => { current().pauseAt({ type: 'unit', id: 'B' }); });
  assert.equal(current().idx, 0);
  assert.equal(current().playing, false);
  assert.equal(current().pace, 'roam');
  const cam = current().cam;
  assert.deepEqual(cam && { kind: cam.kind, ref: cam.kind === 'fly' ? cam.ref : null },
    { kind: 'fly', ref: { type: 'unit', id: 'B' } });
  await act(async () => { current().resume(); });
  await speaking(0, 120);
  assert.equal(media.currentTime, 42);
}));

await check('short destination media carries unresolved seek overflow into the following beat', () => withDirector(async ({ current, speaking }) => {
  const three = { ...documentary, steps: [beat('A'), beat('B'), beat('C')] } as unknown as Tour;
  await act(async () => { current().start(three); });
  await speaking(119, 120);
  await act(async () => { current().seekBy(50); });
  assert.equal(current().idx, 1);
  await speaking(0, 20);
  assert.equal(current().idx, 2);
  assert.equal(current().documentarySeconds, 169);
}));

console.log(`\nTour director lifecycle gate: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
