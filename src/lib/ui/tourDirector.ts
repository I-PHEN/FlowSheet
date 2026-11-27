'use client';

/**
 * useTourDirector — the one brain behind the Learn mode.
 *
 * The Learn merge in one line: the tour script already IS the content
 * model — every TourStep is simultaneously a caption, a narration script,
 * and a camera target. The director plays that script in two paces:
 *
 *   GUIDED (cinema)  — camera flies stop → stop, captions stream in the
 *                      bottom bar, the narrator speaks each stop, and the
 *                      tour advances itself when the voice finishes (with
 *                      a reading-time dwell when voice is off).
 *   ROAM  (paused)   — the user clicked something. The camera flies to
 *                      what they clicked; a caption card appears (the
 *                      authored stop if the click matches one, otherwise a
 *                      synthesized caption); narration is optional (🔊).
 *                      Resume returns to the guided thread where it left.
 *
 * Architecture rules that make this durable:
 *   - The director is mounted ONCE PER PAGE, never inside a collapsible
 *     panel — so closing a panel can no longer kill narration.
 *   - Camera intent is DATA ({ kind: 'fly' | 'fit', seq }): each surface
 *     maps it to its own canvas (reference panTo / builder flyToRef), so
 *     the director never knows which canvas it is driving.
 *   - THE BREATHING LAW — a tour is not a slide deck. Stops marked
 *     framing 'fit' hold the whole sheet (the overview that opens a tour,
 *     the outro that lands it); every other stop dives to its unit; and
 *     BETWEEN stops the camera pulls back to the full flowsheet, holds it
 *     for a beat, then dives into the next unit — the viewer re-orients
 *     ("that is where we are") before every new close-up. Any user action
 *     (jump, roam, pause, end) cancels pending camera phases: the user
 *     always owns the camera.
 *   - Everything depends on the graph + script, never on a solve —
 *     conceptual plants (no engine) will get Learn on day one.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Ref, Tour, TourStep } from '@/lib/content/units';
import type { FlowGraph } from '@/lib/engine/graph';
import { narrator } from '@/lib/audio/narration';
import { stepScript, useTourAudio, unlockAudio } from '@/lib/audio/tourAudio';
import { setTourActive } from '@/lib/ui/tourBus';
import { isNarrativeBeat } from '@/lib/narrative/types';
import { documentarySeconds as timelineSeconds, seekTimeline } from '@/lib/narrative/timeline';
import { expandExplanation } from '@/lib/narrative/visuals/presets';
import {
  cameraAtProgress,
  resolveActiveCue,
} from '@/lib/narrative/choreography';

export type Pace = 'guided' | 'roam';

/** what the caption bar shows right now */
export interface DirectorStop {
  ref: Ref;
  title: string;
  text: string;
  /** authored tour stop vs synthesized roam caption */
  source: 'stop' | 'synth' | 'answer';
  /** position in the tour when source === 'stop' */
  idx: number | null;
}

/** data-only camera command — surfaces map this to their own canvas */
export type CamIntent =
  | { kind: 'fly'; ref: Ref; seq: number; immediate?: boolean }
  | { kind: 'fit'; seq: number; immediate?: boolean };

/** a stop's camera framing — 'fit' holds the whole sheet, 'unit' (the
 *  default) dives to the stop's ref */
export function framingOf(step: TourStep | undefined): 'unit' | 'fit' {
  return step?.framing === 'fit' ? 'fit' : 'unit';
}

/** the breathing law's timings — the pull-back to the whole flowsheet, the
 *  beat it stays on screen, and the plain breath between two consecutive
 *  wide stops (nothing to pull back from). The dwell is deliberately
 *  generous (~1.5 s): the viewer must actually SEE the whole plant and
 *  re-orient between close-ups — a half-second flash reads as "it zoomed
 *  into one component and stayed there". */
const PULL_MS = 680;
const DWELL_MS = 1500;
const BREATH_MS = 900;

/** a synthesized roam caption (page-provided: unit stories, registry facts) */
export interface RoamCaption {
  title: string;
  text: string;
}

export type OrionQuestionState =
  | { status: 'idle' }
  | { status: 'asking'; question: string }
  | { status: 'answer'; question: string }
  | { status: 'error'; question: string; message: string };

// ---------------------------------------------------------------------------
// Pure helpers (unit-tested)
// ---------------------------------------------------------------------------

/** the stop index for a ref, or −1 — a click that lands on a stop jumps to it */
export function findStopIndex(tour: Tour, ref: Ref): number {
  for (let i = 0; i < tour.steps.length; i++) {
    if (tour.steps[i].ref.type === ref.type && tour.steps[i].ref.id === ref.id) return i;
  }
  return -1;
}

/** dwell time when nobody is reading aloud: ~270 ms per word, gently clamped */
export function dwellFor(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.min(14000, 2600 + words * 270);
}

export function shouldRunTourAudio(tourActive: boolean, pace: Pace, playing: boolean): boolean {
  return tourActive && pace === 'guided' && playing;
}

/**
 * How long a caption should take to STREAM in, ms.
 *
 *   voice on  → the ESTIMATE, used only when real playback progress is
 *               unreadable: ~600 ms per word. The voice (jam, speed 1.15)
 *               measures ≈87 wpm at 1.0 ≈ 100 wpm effective — the old
 *               340 ms/word (176 wpm) streamed captions nearly twice as
 *               fast as Orion could speak them. When progress IS readable
 *               (the normal path), useSyncedCaption ignores this number
 *               entirely and reveals words straight off the audio clock.
 *   voice off → 60% of the reading dwell: the reveal itself is readable,
 *               and the tail gets the remaining 40% before auto-advance.
 */
export function streamFor(text: string, opts: { voice: boolean }): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  if (words <= 1) return 600;
  if (opts.voice) return Math.min(20000, Math.max(1600, words * 600));
  return Math.min(9000, Math.max(1200, dwellFor(text) * 0.6));
}

/** the stop to show, given the tour state (pure) */
export function resolveStop(
  tour: Tour | null,
  idx: number,
  roamStop: DirectorStop | null,
): DirectorStop | null {
  if (!tour) return null;
  if (roamStop) return roamStop;
  const step = tour.steps[idx];
  if (!step) return null;
  return { ref: step.ref, title: step.title, text: step.text, source: 'stop', idx };
}

// ---------------------------------------------------------------------------
// The hook
// ---------------------------------------------------------------------------

export interface QuestionTarget {
  plantId?: string;
  graph?: FlowGraph | null;
}

export function useTourDirector(
  synthesize?: (ref: Ref) => RoamCaption | null,
  questionTarget?: QuestionTarget,
) {
  const questionTargetRef = useRef<QuestionTarget | undefined>(questionTarget);
  useEffect(() => {
    questionTargetRef.current = questionTarget;
  }, [questionTarget]);
  const [tour, setTour] = useState<Tour | null>(null);
  const [idx, setIdx] = useState(0);
  const [pace, setPace] = useState<Pace>('guided');
  const [playing, setPlaying] = useState(true);
  const [roamStop, setRoamStop] = useState<DirectorStop | null>(null);
  const [authoredRoam, setAuthoredRoam] = useState(false);
  const [cam, setCam] = useState<CamIntent | null>(null);
  const [question, setQuestion] = useState<OrionQuestionState>({ status: 'idle' });
  const [beatProgress, setBeatProgress] = useState(0);
  const beatProgressRef = useRef(0);
  const positionRef = useRef({ seconds: 0, duration: 1 });
  const [clockEpoch, restartClock] = useState(0);
  const pendingAudioSeekRef = useRef<{ beatIndex: number; seconds: number; absoluteSeconds?: number } | null>(null);
  const resumePositionRef = useRef<{ beatId: string; seconds: number; duration: number } | null>(null);
  const resolvedDurationRef = useRef(new Map<string, number>());
  const completionArmedRef = useRef<string | null>(null);
  const naturallyEndedScriptRef = useRef<string | null>(null);
  const timerRef = useRef<number | null>(null);
  const restartAfterSeekRef = useRef(false);
  const seqRef = useRef(0);
  const questionSeqRef = useRef(0);
  const questionAbortRef = useRef<AbortController | null>(null);
  const suppressNarratorAdvanceRef = useRef(false);
  const setPosition = useCallback((seconds: number, duration: number) => {
    const boundedDuration = Math.max(0.001, duration);
    const boundedSeconds = Math.max(0, Math.min(boundedDuration, seconds));
    const progress = boundedSeconds / boundedDuration;
    if (progress < 1 && completionArmedRef.current !== null) {
      completionArmedRef.current = null;
      if (timerRef.current != null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    }
    if (progress < 1) naturallyEndedScriptRef.current = null;
    positionRef.current = { seconds: boundedSeconds, duration: boundedDuration };
    beatProgressRef.current = progress;
    setBeatProgress(progress);
  }, []);

  const fly = useCallback((ref: Ref, immediate = false) => {
    setCam({ kind: 'fly', ref, seq: ++seqRef.current, immediate });
  }, []);
  const fit = useCallback((immediate = false) => {
    setCam({ kind: 'fit', seq: ++seqRef.current, immediate });
  }, []);

  /** point the camera at a step — 'fit' stops hold the whole sheet, the
   *  rest dive to their ref (the framing law) */
  const aim = useCallback(
    (step: TourStep | undefined) => {
      if (!step) return;
      if (framingOf(step) === 'fit') fit();
      else fly(step.ref);
    },
    [fit, fly],
  );
  const aimDocumentary = useCallback((step: TourStep | undefined, progress: number, immediate = false) => {
    if (!isNarrativeBeat(step)) return aim(step);
    const intent = cameraAtProgress(step, progress);
    if (intent.kind === 'fit') fit(immediate);
    else fly(intent.ref, immediate);
  }, [aim, fit, fly]);

  // ---- camera phases (the breathing law) ----------------------------------
  // the pull-back → dwell → dive sequence is a TIMER, not state: any user
  // action clears it and takes the camera immediately.
  const camTimerRef = useRef<number | null>(null);
  const clearCamPhase = useCallback(() => {
    if (camTimerRef.current != null) {
      window.clearTimeout(camTimerRef.current);
      camTimerRef.current = null;
    }
  }, []);

  // the auto-advance timer (voice-gap / reading dwell) — same cancellation
  // contract as the camera phases; declared here so every thread action
  // below can clear both
  const clearTimer = useCallback(() => {
    if (timerRef.current != null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const cancelQuestion = useCallback(() => {
    questionAbortRef.current?.abort();
    questionAbortRef.current = null;
    questionSeqRef.current += 1;
  }, []);

  // ---- thread control -----------------------------------------------------

  const start = useCallback(
    (t: Tour, at = 0) => {
      cancelQuestion();
      completionArmedRef.current = null;
      naturallyEndedScriptRef.current = null;
      restartAfterSeekRef.current = false;
      pendingAudioSeekRef.current = null;
      resumePositionRef.current = null;
      resolvedDurationRef.current.clear();
      suppressNarratorAdvanceRef.current = true;
      unlockAudio(); // audio needs a user gesture — the click that got us here
      clearTimer();
      clearCamPhase();
      const i = Math.max(0, Math.min(t.steps.length - 1, at));
      setTour(t);
      setIdx(i);
      setPace('guided');
      setPlaying(true);
      setRoamStop(null);
      setAuthoredRoam(false);
      setQuestion({ status: 'idle' });
      aimDocumentary(t.steps[i], 0);
    },
    [aimDocumentary, clearTimer, clearCamPhase, cancelQuestion],
  );

  const end = useCallback(() => {
    cancelQuestion();
    if (!tour) return; // nothing to end — don't yank the camera either
    completionArmedRef.current = null;
    naturallyEndedScriptRef.current = null;
    restartAfterSeekRef.current = false;
    pendingAudioSeekRef.current = null;
    resumePositionRef.current = null;
    suppressNarratorAdvanceRef.current = true;
    clearTimer();
    clearCamPhase();
    setTour(null);
    setRoamStop(null);
    setAuthoredRoam(false);
    setQuestion({ status: 'idle' });
    fit(); // the tour lands on the whole plant, and stays there
  }, [tour, fit, clearTimer, clearCamPhase, cancelQuestion]);

  const jump = useCallback(
    (i: number) => {
      if (!tour) return;
      cancelQuestion();
      completionArmedRef.current = null;
      naturallyEndedScriptRef.current = null;
      restartAfterSeekRef.current = false;
      pendingAudioSeekRef.current = null;
      resumePositionRef.current = null;
      suppressNarratorAdvanceRef.current = true;
      clearTimer();
      clearCamPhase(); // the user took the thread — pending phases die
      const c = Math.max(0, Math.min(tour.steps.length - 1, i));
      if (c === idx && isNarrativeBeat(tour.steps[c])) {
        setPosition(0, resolvedDurationRef.current.get(`${tour.id}:${tour.steps[c].id}`) ?? tour.steps[c].estimatedSeconds);
        restartAfterSeekRef.current = true;
        restartClock((epoch) => epoch + 1);
      }
      setIdx(c);
      setPace('guided'); // jumping is a thread action — playback continues
      setPlaying(true);
      setRoamStop(null);
      setAuthoredRoam(false);
      setQuestion({ status: 'idle' });
      aimDocumentary(tour.steps[c], 0);
    },
    [tour, idx, setPosition, aimDocumentary, clearTimer, clearCamPhase, cancelQuestion],
  );

  const next = useCallback(() => {
    if (!tour) return;
    if (idx >= tour.steps.length - 1) end();
    else jump(idx + 1);
  }, [tour, idx, jump, end]);

  const prev = useCallback(() => {
    if (!tour) return;
    jump(Math.max(0, idx - 1));
  }, [tour, idx, jump]);

  const pause = useCallback(() => {
    const beat = tour?.steps[idx];
    if (isNarrativeBeat(beat) && narrator.state === 'speaking' && narrator.scriptOn() === stepScript(beat)) {
      const duration = narrator.durationSeconds();
      const seconds = narrator.currentSeconds();
      if (duration !== null && seconds !== null) setPosition(seconds, duration);
    }
    resumePositionRef.current = isNarrativeBeat(beat)
      ? { beatId: beat.id, ...positionRef.current } : null;
    completionArmedRef.current = null;
    restartAfterSeekRef.current = false;
    suppressNarratorAdvanceRef.current = true;
    clearTimer();
    clearCamPhase(); // a pending dive must not fire into a paused tour
    setPace('roam');
    setPlaying(false); // pause = silence, like any video
    setAuthoredRoam(false);
  }, [tour, idx, clearCamPhase, clearTimer, setPosition]);

  const resume = useCallback(() => {
    cancelQuestion();
    completionArmedRef.current = null;
    clearTimer();
    clearCamPhase();
    const beat = tour?.steps[idx];
    if (isNarrativeBeat(beat) && !pendingAudioSeekRef.current) {
      pendingAudioSeekRef.current = {
        beatIndex: idx,
        seconds: (resumePositionRef.current?.beatId === beat.id
          ? resumePositionRef.current : positionRef.current).seconds,
      };
    }
    setPace('guided');
    setPlaying(true);
    setRoamStop(null);
    setAuthoredRoam(false);
    setQuestion({ status: 'idle' });
    if (tour) aimDocumentary(tour.steps[idx], beatProgressRef.current);
  }, [tour, idx, aimDocumentary, clearTimer, clearCamPhase, cancelQuestion]);

  /** free roam: the user clicked something on the sheet */
  const roamTo = useCallback(
    (ref: Ref) => {
      if (!tour) return;
      cancelQuestion();
      completionArmedRef.current = null;
      naturallyEndedScriptRef.current = null;
      restartAfterSeekRef.current = false;
      pendingAudioSeekRef.current = null;
      const current = tour.steps[idx];
      resumePositionRef.current = isNarrativeBeat(current)
        ? { beatId: current.id, ...positionRef.current } : null;
      suppressNarratorAdvanceRef.current = true;
      clearTimer();
      clearCamPhase(); // the user owns the camera now
      setPace('roam');
      setPlaying(false);
      const hit = findStopIndex(tour, ref);
      if (hit >= 0) {
        // the click landed on an authored stop — show it, thread stays there
        setIdx(hit);
        setRoamStop(null);
        setAuthoredRoam(true);
      } else {
        setAuthoredRoam(false);
        const made = synthesize?.(ref) ?? null;
        setRoamStop(
          made
            ? { ref, title: made.title, text: made.text, source: 'synth', idx: null }
            : {
                ref,
                title: ref.id,
                text: `No written stop for this one yet — the tour continues from “${tour.steps[idx]?.title ?? 'the start'}”. Resume whenever you are ready.`,
                source: 'synth',
                idx: null,
              },
        );
      }
      fly(ref);
    },
    [tour, idx, synthesize, clearCamPhase, clearTimer, fly, cancelQuestion],
  );

  /** A documentary unit click is a bookmark, not a detour. Keep the current
   * beat and position intact, pause the film, and frame the learner's pick. */
  const pauseAt = useCallback((ref: Ref) => {
    if (!tour) return;
    pause();
    fly(ref);
  }, [tour, pause, fly]);

  const seekBy = useCallback((deltaSeconds: number) => {
    if (!tour || !('mode' in tour) || tour.mode !== 'documentary' ||
      !isNarrativeBeat(tour.steps[idx]) || !Number.isFinite(deltaSeconds)) return;
    const beats = tour.steps;
    if (!beats.every(isNarrativeBeat)) return;
    const expectedScript = stepScript(beats[idx]);
    const live = narrator.state === 'speaking' && narrator.scriptOn() === expectedScript;
    const liveDuration = live ? narrator.durationSeconds() : null;
    const durations = beats.map((beat, beatIndex) => ({
      estimatedSeconds: beatIndex === idx ? liveDuration ?? positionRef.current.duration
        : resolvedDurationRef.current.get(`${tour.id}:${beat.id}`) ?? beat.estimatedSeconds,
    }));
    const currentSeconds = live ? narrator.currentSeconds() : null;
    if (liveDuration !== null) resolvedDurationRef.current.set(`${tour.id}:${beats[idx].id}`, liveDuration);
    const localSeconds = currentSeconds ?? positionRef.current.seconds;
    const target = deltaSeconds === 0 && localSeconds === durations[idx].estimatedSeconds
      ? { beatIndex: idx, secondsIntoBeat: localSeconds, beatProgress: 1 }
      : seekTimeline(durations, { beatIndex: idx, secondsIntoBeat: localSeconds }, deltaSeconds);
    clearTimer();
    clearCamPhase();
    completionArmedRef.current = null;
    restartAfterSeekRef.current = false;
    pendingAudioSeekRef.current = { beatIndex: target.beatIndex, seconds: target.secondsIntoBeat,
      absoluteSeconds: timelineSeconds(durations, { beatIndex: target.beatIndex,
        secondsIntoBeat: target.secondsIntoBeat }) };
    setPosition(target.secondsIntoBeat, durations[target.beatIndex].estimatedSeconds);
    if (!playing) resumePositionRef.current = { beatId: beats[target.beatIndex].id, ...positionRef.current };
    restartClock((epoch) => epoch + 1);
    aimDocumentary(beats[target.beatIndex], target.beatProgress, !playing);
    if (target.beatIndex === idx) {
      if (live && narrator.seekToSeconds(target.secondsIntoBeat)) pendingAudioSeekRef.current = null;
      else if (playing && narrator.state === 'idle' && target.beatProgress < 1) {
        restartAfterSeekRef.current = true;
      }
      return;
    }
    suppressNarratorAdvanceRef.current = true;
    cancelQuestion();
    setIdx(target.beatIndex);
    setRoamStop(null);
    setQuestion({ status: 'idle' });
    setPace('guided');
  }, [tour, idx, playing, clearTimer, clearCamPhase, setPosition, cancelQuestion, aimDocumentary]);

  /** roam: narrate the card on the screen (optional by design) */
  const speakCurrent = useCallback(() => {
    const stop = resolveStop(tour, idx, roamStop);
    if (stop) void narrator.replay(stepScript(stop));
  }, [tour, idx, roamStop]);

  // ---- derived state -------------------------------------------------------

  const stop = useMemo(() => resolveStop(tour, idx, roamStop), [tour, idx, roamStop]);
  const currentBeat = isNarrativeBeat(tour?.steps[idx]) ? tour.steps[idx] : null;
  const cueState = useMemo(
    () => currentBeat ? resolveActiveCue(currentBeat, beatProgress) : null,
    [currentBeat, beatProgress],
  );
  const activeCue = cueState?.cue ?? null;
  const cueProgress = cueState?.cueProgress ?? 0;
  const activeExplanation = useMemo(
    () => activeCue?.explanation ? expandExplanation(activeCue.explanation) : null,
    [currentBeat, activeCue?.id, activeCue?.explanation],
  );
  const script = tour && playing && pace === 'guided' && tour.steps[idx]
    ? stepScript(tour.steps[idx])
    : null;

  // audio is owned HERE, at page level — panels may come and go
  const audio = useTourAudio(
    script,
    shouldRunTourAudio(tour !== null, pace, playing),
    activeCue?.musicIntensity ?? currentBeat?.music.intensity ?? 1,
  );
  const previousVoiceRef = useRef(audio.prefs.voice);
  useEffect(() => {
    if (audio.prefs.voice && !previousVoiceRef.current && currentBeat && playing) {
      pendingAudioSeekRef.current = { beatIndex: idx, seconds: positionRef.current.seconds };
    }
    previousVoiceRef.current = audio.prefs.voice;
  }, [audio.prefs.voice, currentBeat, idx, playing]);

  useEffect(() => {
    if (!restartAfterSeekRef.current) return;
    restartAfterSeekRef.current = false;
    if (currentBeat && pace === 'guided' && playing && audio.prefs.voice) audio.replay();
  }, [clockEpoch, currentBeat, pace, playing, audio.prefs.voice, audio.replay]);

  // Warm exactly one next beat only after the current voice has started.
  // That keeps a reference tour inside a small quota and avoids a burst of
  // concurrent TTS work while the opening scene is still finding its pace.
  useEffect(() => {
    const nextStep = tour?.steps[idx + 1];
    if (nextStep && audio.prefs.voice && audio.narration === 'speaking') narrator.prefetch(stepScript(nextStep));
  }, [tour, idx, audio.prefs.voice, audio.narration]);

  // THE CUE CLOCK — one 0..1 clock drives every documentary system. Real
  // audio progress owns it when available; a failed/disabled voice uses the
  // authored beat duration, preserving the same edit even in silent mode.
  useEffect(() => {
    completionArmedRef.current = null;
    const pending = pendingAudioSeekRef.current;
    const step = tour?.steps[idx];
    setPosition(pending?.beatIndex === idx && isNarrativeBeat(step) ? pending.seconds : 0,
      isNarrativeBeat(step) ? resolvedDurationRef.current.get(`${tour?.id}:${step.id}`) ?? step.estimatedSeconds : 1);
  }, [tour?.id, idx]);

  useEffect(() => {
    if (!currentBeat || audio.narration !== 'speaking' || narrator.state !== 'speaking' ||
      narrator.scriptOn() !== stepScript(currentBeat)) return;
    const pending = pendingAudioSeekRef.current;
    if (!pending || pending.beatIndex !== idx) return;
    const duration = narrator.durationSeconds();
    if (duration === null) return;
    resolvedDurationRef.current.set(`${tour?.id}:${currentBeat.id}`, duration);
    let desired = pending.seconds;
    if (pending.absoluteSeconds !== undefined && tour && 'mode' in tour && tour.mode === 'documentary' &&
      tour.steps.every(isNarrativeBeat)) {
      const durations = tour.steps.map((beat) => ({ estimatedSeconds:
        resolvedDurationRef.current.get(`${tour.id}:${beat.id}`) ?? beat.estimatedSeconds }));
      const reconciled = seekTimeline(durations,
        { beatIndex: 0, secondsIntoBeat: pending.absoluteSeconds }, 0);
      if (reconciled.beatIndex !== idx) {
        pendingAudioSeekRef.current = { beatIndex: reconciled.beatIndex,
          seconds: reconciled.secondsIntoBeat, absoluteSeconds: pending.absoluteSeconds };
        suppressNarratorAdvanceRef.current = true;
        setPosition(reconciled.secondsIntoBeat, durations[reconciled.beatIndex].estimatedSeconds);
        aimDocumentary(tour.steps[reconciled.beatIndex], reconciled.beatProgress);
        setIdx(reconciled.beatIndex);
        return;
      }
      desired = reconciled.secondsIntoBeat;
    }
    const seconds = Math.max(0, Math.min(duration, desired));
    if (narrator.seekToSeconds(seconds)) {
      pendingAudioSeekRef.current = null;
      setPosition(seconds, duration);
    }
  }, [currentBeat, idx, audio.narration, setPosition, tour, aimDocumentary]);

  useEffect(() => {
    if (!currentBeat || pace !== 'guided' || !playing) return;
    let raf = 0;
    let fallbackStarted: number | null = null;
    const expectedScript = stepScript(currentBeat);
    const silentClock = !audio.prefs.voice || audio.narration === 'error' || audio.narration === 'blocked';
    const tick = (now: number) => {
      const live = narrator.state === 'speaking' && narrator.scriptOn() === expectedScript;
      const duration = live ? narrator.durationSeconds() : null;
      const seconds = live ? narrator.currentSeconds() : null;
      if (duration !== null && seconds !== null) {
        resolvedDurationRef.current.set(`${tour?.id}:${currentBeat.id}`, duration);
        setPosition(seconds, duration);
      } else if (silentClock) {
        if (fallbackStarted == null) fallbackStarted = now - positionRef.current.seconds * 1000;
        const fallbackSeconds = (now - fallbackStarted) / 1000;
        setPosition(fallbackSeconds, positionRef.current.duration);
        const pending = pendingAudioSeekRef.current;
        if (pending?.beatIndex === idx) pending.seconds = positionRef.current.seconds;
      }
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [currentBeat, idx, pace, playing, audio.prefs.voice, audio.narration, clockEpoch, setPosition]);

  // Camera edits happen only when the spoken thought changes. Highlight and
  // music state are derived from that same cue below, so nothing can drift.
  useEffect(() => {
    if (!currentBeat || !activeCue || pace !== 'guided' || !playing) return;
    if (activeCue.camera === 'fit') fit();
    else if (activeCue.camera === 'focus' && activeCue.focus[0]) fly(activeCue.focus[0]);
  }, [currentBeat, activeCue?.id, pace, playing, fit, fly]);

  const askQuestion = useCallback(
    async (raw: string) => {
      const q = raw.trim();
      const beat = tour?.steps[idx];
      if (!tour || !isNarrativeBeat(beat) || q.length < 3) return;
      completionArmedRef.current = null;
      clearTimer();
      clearCamPhase();
      cancelQuestion();
      const requestSeq = questionSeqRef.current;
      const controller = new AbortController();
      questionAbortRef.current = controller;
      suppressNarratorAdvanceRef.current = true;
      narrator.stop();
      setPace('roam');
      setPlaying(false);
      setQuestion({ status: 'asking', question: q });
      const target = questionTargetRef.current;
      try {
        const response = await fetch('/api/narrative/question', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            question: q,
            beatId: beat.id,
            selectedRef: stop?.ref ?? beat.ref,
            learnerLevel: 'beginner',
            ...(target?.plantId ? { plantId: target.plantId } : {}),
            ...(target?.graph ? { graph: target.graph } : {}),
          }),
        });
        const body = (await response.json()) as {
          answer?: unknown;
          focus?: unknown;
          error?: unknown;
        };
        if (controller.signal.aborted || requestSeq !== questionSeqRef.current) return;
        if (!response.ok || typeof body.answer !== 'string') {
          throw new Error(typeof body.error === 'string' ? body.error : 'Orion could not answer that question.');
        }
        const rawFocus = body.focus as { type?: unknown; id?: unknown } | null;
        const focus: Ref =
          rawFocus &&
          (rawFocus.type === 'unit' || rawFocus.type === 'stream') &&
          typeof rawFocus.id === 'string'
            ? { type: rawFocus.type as Ref['type'], id: rawFocus.id }
            : beat.ref;
        setRoamStop({ ref: focus, title: q, text: body.answer, source: 'answer', idx: null });
        setQuestion({ status: 'answer', question: q });
        fly(focus);
      } catch (error) {
        if (controller.signal.aborted || requestSeq !== questionSeqRef.current) return;
        setQuestion({
          status: 'error',
          question: q,
          message: (error as Error).message || 'Orion could not answer that question.',
        });
      } finally {
        if (requestSeq === questionSeqRef.current) questionAbortRef.current = null;
      }
    },
    [tour, idx, stop, clearTimer, clearCamPhase, fly, cancelQuestion],
  );

  const spotlights = useMemo(() => {
    if (roamStop) return [roamStop.ref];
    if (currentBeat) return activeCue?.focus ?? currentBeat.spotlights;
    return stop ? [stop.ref] : [];
  }, [roamStop, currentBeat, activeCue, stop]);
  const documentarySeconds = currentBeat && tour && 'mode' in tour && tour.mode === 'documentary'
    ? timelineSeconds(tour.steps.map((step) => ({ estimatedSeconds: isNarrativeBeat(step)
      ? resolvedDurationRef.current.get(`${tour.id}:${step.id}`) ?? step.estimatedSeconds : 1 })),
      { beatIndex: idx, secondsIntoBeat: positionRef.current.seconds }) : null;

  // publish tour state for the floating Build button (ducks while narrating)
  useEffect(() => {
    setTourActive(tour !== null);
    return () => setTourActive(false);
  }, [tour]);

  // ---- auto-advance (the guided thread) -------------------------------------

  const advanceRef = useRef({
    idx,
    pace,
    playing,
    tourLen: tour?.steps.length ?? 0,
    framing: framingOf(tour?.steps[idx]),
  });
  useEffect(() => {
    advanceRef.current = {
      idx,
      pace,
      playing,
      tourLen: tour?.steps.length ?? 0,
      framing: framingOf(tour?.steps[idx]),
    };
  }, [idx, pace, playing, tour]);

  const advance = useCallback(() => {
    const s = advanceRef.current;
    if (s.pace !== 'guided' || !s.playing) return; // the user took over
    if (s.idx >= s.tourLen - 1) {
      end(); // the last stop ends over the whole plant (end() fits and stays)
      return;
    }
    clearTimer();
    clearCamPhase();
    // THE BREATHING LAW — after a stop, pull back to the whole flowsheet
    // so the viewer re-orients, hold it for a beat, then dive into the
    // next unit. From a stop that was already wide (the opening overview,
    // a map stop) there is nothing to pull back from — just a breath.
    const armPhase = (ms: number) => {
      camTimerRef.current = window.setTimeout(() => {
        camTimerRef.current = null;
        const now = advanceRef.current;
        if (now.pace !== 'guided' || !now.playing) return; // belt + braces
        jump(now.idx + 1);
      }, ms);
    };
    if (s.framing === 'fit') armPhase(BREATH_MS);
    else {
      fit(); // the pull-back (an eased flight on every canvas)
      armPhase(PULL_MS + DWELL_MS);
    }
  }, [jump, end, fit, clearTimer, clearCamPhase]);

  const armCompletion = useCallback(() => {
    const step = tour?.steps[idx];
    if (!step || pace !== 'guided' || !playing) return;
    const key = `${tour.id}:${idx}:${stepScript(step)}`;
    if (completionArmedRef.current === key) return;
    completionArmedRef.current = key;
    clearTimer();
    timerRef.current = window.setTimeout(advance, 900);
  }, [tour, idx, pace, playing, clearTimer, advance]);

  // The voice-ended signal and silent terminal clock share one landing breath.
  const prevNarr = useRef<string>('idle');
  const speakingScriptRef = useRef<string | null>(null);
  useEffect(() => {
    const unsub = narrator.subscribe((s, cause) => {
      const from = prevNarr.current;
      prevNarr.current = s;
      if (s === 'loading' || s === 'speaking' || cause === 'stopped') naturallyEndedScriptRef.current = null;
      if (s === 'speaking') {
        speakingScriptRef.current = narrator.scriptOn();
        suppressNarratorAdvanceRef.current = false;
        return;
      }
      if (suppressNarratorAdvanceRef.current) {
        suppressNarratorAdvanceRef.current = false;
        return;
      }
      if (s === 'idle' && cause === 'ended' && from === 'speaking' && speakingScriptRef.current === script) {
        naturallyEndedScriptRef.current = script;
        if (currentBeat) setPosition(positionRef.current.duration, positionRef.current.duration);
        armCompletion();
      }
    });
    return unsub;
  }, [script, currentBeat, setPosition, armCompletion]);
  useEffect(
    () => () => {
      cancelQuestion();
      clearTimer();
      clearCamPhase();
    },
    [cancelQuestion, clearTimer, clearCamPhase],
  );

  useEffect(() => {
    if (!currentBeat || pace !== 'guided' || !playing || beatProgress !== 1) return;
    const silent = !audio.prefs.voice || audio.narration === 'error' || audio.narration === 'blocked';
    const naturallyEnded = audio.narration === 'idle' && narrator.state === 'idle' &&
      naturallyEndedScriptRef.current === stepScript(currentBeat);
    if (!silent && !naturallyEnded) {
      if (narrator.state !== 'speaking' || narrator.scriptOn() !== stepScript(currentBeat)) return;
      const duration = narrator.durationSeconds();
      const seconds = narrator.currentSeconds();
      if (duration === null || seconds === null || seconds < duration) return;
    }
    armCompletion();
  }, [currentBeat, pace, playing, beatProgress, clockEpoch, audio.prefs.voice, audio.narration, armCompletion]);

  // Legacy tours retain their reading-time dwell.
  useEffect(() => {
    if (!tour || pace !== 'guided' || !playing) return;
    const step = tour.steps[idx];
    if (!step || currentBeat) return;
    const voiceOff =
      !audio.prefs.voice || audio.narration === 'error' || audio.narration === 'blocked';
    if (!voiceOff) return; // the voice path owns advancement
    clearTimer();
    timerRef.current = window.setTimeout(advance, dwellFor(stepScript(step)));
    return clearTimer;
  }, [tour, idx, pace, playing, audio.prefs.voice, audio.narration, currentBeat, advance]);

  // ---- keyboard (capture phase — the canvas never sees these) --------------

  useEffect(() => {
    if (!tour) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (e.key === 'ArrowRight') {
        next();
      } else if (e.key === 'ArrowLeft') {
        prev();
      } else if (e.key.toLowerCase() === 'j') {
        seekBy(-10);
      } else if (e.key.toLowerCase() === 'l') {
        seekBy(10);
      } else if (e.key === ' ') {
        if (t && t.tagName === 'BUTTON') return; // space clicks the focused button
        e.preventDefault();
        if (pace === 'guided' && playing) pause();
        else resume();
      } else if (e.key === 'Escape') {
        end();
      } else {
        return;
      }
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [tour, pace, playing, next, prev, pause, resume, end, seekBy]);

  return {
    // state
    tour,
    idx,
    pace,
    playing,
    stop,
    authoredRoam,
    spotlights,
    cam,
    audio,
    question,
    beatProgress,
    documentarySeconds,
    activeCue,
    cueProgress,
    activeExplanation,
    explanationProgress: cueProgress,
    activeMetrics: currentBeat?.metrics ?? [],
    // thread control
    start,
    end,
    jump,
    next,
    prev,
    pause,
    resume,
    pauseAt,
    roamTo,
    speakCurrent,
    askQuestion,
    seekBy,
  };
}

export type TourDirector = ReturnType<typeof useTourDirector>;
