'use client';

/**
 * OrionDirector3D — embodied Live AI Director & Tour Guide Controller.
 *
 * - Dedicated `LIVE TALK` toggle materializing the animated 3D Orion Tour Guide
 *   inside the scene and enabling continuous hands-free voice conversation
 * - Instant barge-in (click avatar, tap mic, type, or press Esc)
 * - Zero-latency browser SpeechSynthesis (<40 ms start) + /api/tts fallback
 * - Strict ≤2-line replacing cinema captions (≤12 words per cue + line-clamp-2)
 * - Full control over 3D camera, shell modes, colormaps, and plant sliders
 */

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from 'react';
import { Keyboard, Mic, MicOff, PhoneOff, Send, SkipForward, Square, Volume2, VolumeX, X } from 'lucide-react';
import { C } from '@/lib/design/tokens';
import { liveSpeech } from '@/lib/audio/liveSpeech';
import { narrator } from '@/lib/audio/narration';
import { Belt } from '@/components/learn/OrionMark';
import { buildCaptionCues, captionTextAtWord } from '@/lib/ui/captionTimeline';
import {
  buildDeterministicOrion3d,
  tryFastLocalCommand,
  type Orion3dActions,
  type Orion3dBeat,
  type Orion3dModelId,
  type Orion3dRequest,
  type Orion3dResponse,
} from '@/lib/three/orion3d';
import type { OrionGuideMode } from './models/OrionGuideAvatar';
import type { ColorMode3D, Distill3dState, ShellMode } from '@/lib/three/types';

interface SpeechRecognitionAltLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAltLike;
}

interface SpeechRecognitionEventLike {
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechCtor = new () => SpeechRecognitionLike;

function getSpeechCtor(): SpeechCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechCtor;
    webkitSpeechRecognition?: SpeechCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const subscribeNoop = () => () => {};
const getSpeechSupport = () => Boolean(getSpeechCtor());
const getServerSpeechSupport = () => false;

const STARTER_TRIGGERS: Record<Orion3dModelId, [string, string]> = {
  'distillation-column': ['Walk me through the tower', 'Show me the pinch'],
  'shell-and-tube': ['Walk me through this exchanger', 'Explain LMTD & baffles'],
};

const LIVE_WELCOME: Record<Orion3dModelId, Orion3dBeat> = {
  'distillation-column': {
    id: 'live-welcome-distill',
    title: 'Live Tour Guide Online',
    spoken:
      'Orion online. Ask me anything about this tower, or tell me to move the camera or adjust reflux.',
    actions: {
      cameraPreset: 'overview',
      shellMode: 'cutaway',
      highlightPart: 'tower',
    },
  },
  'shell-and-tube': {
    id: 'live-welcome-hx',
    title: 'Live Tour Guide Online',
    spoken:
      'Orion online. Ask me about the copper tubes, baffles, or heat duty and I will guide you around.',
    actions: {
      cameraPreset: 'overview',
      shellMode: 'cutaway',
      highlightPart: 'bundle',
    },
  },
};

export interface OrionGuideSyncState {
  liveMode: boolean;
  mode: OrionGuideMode;
  focusPart: string | null;
}

export interface OrionDirectorHandle {
  ask: (prompt: string, clickedPart?: string | null) => void;
  toggleLive: () => void;
  interruptAndListen: () => void;
  stop: () => void;
}

export interface OrionDirector3DProps {
  modelId: Orion3dModelId;
  unitTag: string;
  unitName: string;
  shellMode: ShellMode;
  colorMode: ColorMode3D;
  distillState?: Distill3dState;
  selectedPartId?: string | null;
  onApplyActions: (actions: Orion3dActions) => void;
  onHighlightChange: (partId: string | null) => void;
  onActiveChange?: (active: boolean) => void;
  onGuideChange?: (state: OrionGuideSyncState) => void;
}

export const OrionDirector3D = forwardRef<OrionDirectorHandle, OrionDirector3DProps>(
  function OrionDirector3D(
    {
      modelId,
      unitTag,
      unitName,
      shellMode,
      colorMode,
      distillState,
      selectedPartId = null,
      onApplyActions,
      onHighlightChange,
      onActiveChange,
      onGuideChange,
    },
    ref,
  ) {
    const speechSupported = useSyncExternalStore(
      subscribeNoop,
      getSpeechSupport,
      getServerSpeechSupport,
    );

    const [liveMode, setLiveMode] = useState(false);
    const [inputText, setInputText] = useState('');
    const [inputFocused, setInputFocused] = useState(false);
    const [hasEngaged, setHasEngaged] = useState(false);
    const [thinking, setThinking] = useState(false);
    const [listening, setListening] = useState(false);
    const [voiceOn, setVoiceOn] = useState(true);
    const [beats, setBeats] = useState<Orion3dBeat[]>([]);
    const [beatIdx, setBeatIdx] = useState(0);
    const [playing, setPlaying] = useState(false);
    const [visibleWords, setVisibleWords] = useState(0);
    const [captionOpen, setCaptionOpen] = useState(false);
    const [focusPart, setFocusPart] = useState<string | null>(null);
    const [liveTypingOpen, setLiveTypingOpen] = useState(false);

    const orbPulseRef = useRef<HTMLDivElement>(null);
    const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
    const abortRef = useRef<AbortController | null>(null);
    const historyRef = useRef<Array<{ role: 'user' | 'orion'; text: string }>>([]);

    const runIdRef = useRef(0);
    const rafRef = useRef<number | null>(null);
    const advancedKeyRef = useRef<string>('');
    const lastWordsRef = useRef(0);
    const boundaryWordRef = useRef(0);

    const onApplyRef = useRef(onApplyActions);
    const onHighlightRef = useRef(onHighlightChange);
    const onActiveRef = useRef(onActiveChange);
    const onGuideRef = useRef(onGuideChange);
    const voiceOnRef = useRef(voiceOn);
    const liveModeRef = useRef(liveMode);
    const typingRef = useRef(false);
    const liveRef = useRef({ shellMode, colorMode, distillState, selectedPartId, unitTag, unitName, modelId });

    useEffect(() => {
      onApplyRef.current = onApplyActions;
      onHighlightRef.current = onHighlightChange;
      onActiveRef.current = onActiveChange;
      onGuideRef.current = onGuideChange;
      voiceOnRef.current = voiceOn;
      liveModeRef.current = liveMode;
      typingRef.current = inputFocused || inputText.trim().length > 0;
      liveRef.current = { shellMode, colorMode, distillState, selectedPartId, unitTag, unitName, modelId };
    }, [
      onApplyActions,
      onHighlightChange,
      onActiveChange,
      onGuideChange,
      voiceOn,
      liveMode,
      inputFocused,
      inputText,
      shellMode,
      colorMode,
      distillState,
      selectedPartId,
      unitTag,
      unitName,
      modelId,
    ]);

    const guideMode: OrionGuideMode = listening
      ? 'listening'
      : thinking
        ? 'thinking'
        : playing
          ? 'speaking'
          : 'idle';

    useEffect(() => {
      onGuideRef.current?.({
        liveMode,
        mode: guideMode,
        focusPart,
      });
    }, [liveMode, guideMode, focusPart]);

    const resetOrbScale = () => {
      if (orbPulseRef.current) orbPulseRef.current.style.transform = 'scale(1)';
    };

    const stopSpeechAudio = useCallback(() => {
      liveSpeech.stop();
      narrator.stop();
    }, []);

    const stopRecognition = useCallback(() => {
      try {
        recognitionRef.current?.stop();
      } catch {
        /* ignore */
      }
      setListening(false);
    }, []);

    const stopPlaybackOnly = useCallback(() => {
      runIdRef.current += 1;
      if (rafRef.current != null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      stopSpeechAudio();
      setPlaying(false);
      onHighlightRef.current(null);
      resetOrbScale();
    }, [stopSpeechAudio]);

    const submitRef = useRef<(raw: string, clickedPart?: string | null) => Promise<void>>(async () => {});

    const startListening = useCallback(() => {
      const Ctor = getSpeechCtor();
      if (!Ctor) return;
      try {
        stopPlaybackOnly();
        stopRecognition();
        const rec = new Ctor();
        rec.lang = 'en-US';
        rec.interimResults = true;
        rec.maxAlternatives = 1;
        rec.continuous = false;

        let finalText = '';
        let submitted = false;
        rec.onresult = (ev) => {
          let interim = '';
          for (let i = 0; i < ev.results.length; i++) {
            const r = ev.results[i];
            const piece = r[0]?.transcript ?? '';
            if (r.isFinal) finalText += piece;
            else interim += piece;
          }
          setInputText((finalText || interim).trimStart());
          if (!submitted && finalText.trim().length >= 2) {
            submitted = true;
            try {
              rec.stop();
            } catch {
              /* ignore */
            }
            setListening(false);
            void submitRef.current(finalText.trim());
          }
        };
        rec.onerror = () => setListening(false);
        rec.onend = () => setListening(false);

        recognitionRef.current = rec;
        setListening(true);
        rec.start();
      } catch {
        setListening(false);
      }
    }, [stopPlaybackOnly, stopRecognition]);

    const dismissCaptions = useCallback(() => {
      stopRecognition();
      stopPlaybackOnly();
      setLiveMode(false);
      setLiveTypingOpen(false);
      setCaptionOpen(false);
      setBeats([]);
      setFocusPart(null);
      onActiveRef.current?.(false);
    }, [stopPlaybackOnly, stopRecognition]);

    const playBeatRef = useRef<(runId: number, allBeats: Orion3dBeat[], idx: number) => void>(() => {});

    const finishSequence = useCallback(
      (allBeats: Orion3dBeat[]) => {
        if (rafRef.current != null) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
        const finalWords = allBeats[allBeats.length - 1]?.spoken.split(/\s+/).filter(Boolean).length ?? 0;
        setVisibleWords(finalWords);
        setPlaying(false);
        resetOrbScale();

        // Hands-free back-and-forth: automatically listen after Orion finishes in Live Talk mode
        if (liveModeRef.current && speechSupported && !typingRef.current) {
          startListening();
        }
      },
      [speechSupported, startListening],
    );

    const playBeat = useCallback(
      (runId: number, allBeats: Orion3dBeat[], idx: number) => {
        if (runIdRef.current !== runId) return;
        if (idx >= allBeats.length) {
          finishSequence(allBeats);
          return;
        }

        const beat = allBeats[idx];
        const words = beat.spoken.trim().split(/\s+/).filter(Boolean);
        const totalWords = Math.max(1, words.length);
        const silentDurationMs = Math.max(2400, Math.min(8200, totalWords * 370));

        if (rafRef.current != null) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }

        setBeatIdx(idx);
        setPlaying(true);
        setCaptionOpen(true);
        lastWordsRef.current = 1;
        boundaryWordRef.current = 1;
        setVisibleWords(1);

        // Apply 3D camera, shellMode, colorMode, highlight ring, sliders, and 3D avatar target
        const partTarget = beat.actions?.highlightPart ?? null;
        setFocusPart(partTarget);
        onHighlightRef.current(partTarget);
        if (beat.actions) {
          onApplyRef.current(beat.actions);
        }

        const key = `${runId}:${idx}`;
        const advanceOnce = () => {
          if (advancedKeyRef.current === key || runIdRef.current !== runId) return;
          advancedKeyRef.current = key;
          playBeatRef.current(runId, allBeats, idx + 1);
        };

        const useVoice = voiceOnRef.current;
        let usingNativeSpeech = false;

        stopSpeechAudio();

        if (useVoice && liveSpeech.supported()) {
          usingNativeSpeech = liveSpeech.speak(beat.spoken, {
            onWordIndex: (w) => {
              if (runIdRef.current === runId) {
                boundaryWordRef.current = Math.max(boundaryWordRef.current, w);
              }
            },
            onEnd: advanceOnce,
            onError: () => {
              usingNativeSpeech = false;
            },
          });
        } else if (useVoice) {
          void narrator.speak(beat.spoken, { force: true, deadlineMs: 3600 });
          const nextBeat = allBeats[idx + 1];
          if (nextBeat) narrator.prefetch(nextBeat.spoken);
        }

        const startMs = performance.now();

        const tick = () => {
          if (runIdRef.current !== runId) return;
          const elapsed = performance.now() - startMs;
          const voiceActive = voiceOnRef.current;
          const nState = narrator.state;
          let wordCount = 1;
          let amp = 0;

          if (voiceActive && usingNativeSpeech && liveSpeech.isSpeaking()) {
            const fallbackWords = Math.ceil(
              Math.min(1, Math.max(0.06, elapsed / silentDurationMs)) * totalWords,
            );
            wordCount = Math.max(boundaryWordRef.current, fallbackWords);
            amp = liveSpeech.amplitude();
          } else if (voiceActive && !usingNativeSpeech && nState === 'speaking') {
            const p = narrator.progress() ?? Math.min(0.98, elapsed / silentDurationMs);
            wordCount = Math.ceil(Math.max(0.06, p) * totalWords);
            amp = narrator.amplitude() ?? 0.35 + 0.22 * Math.sin(elapsed * 0.012);
          } else if (voiceActive && !usingNativeSpeech && nState === 'loading') {
            wordCount = Math.ceil(Math.min(0.18, elapsed / 2600) * totalWords);
            amp = 0.14 + 0.08 * Math.sin(elapsed * 0.008);
          } else {
            const p = Math.min(1, elapsed / silentDurationMs);
            wordCount = Math.ceil(Math.max(0.06, p) * totalWords);
            amp = 0.08 + 0.06 * Math.sin(elapsed * 0.005);
          }

          wordCount = Math.max(1, Math.min(totalWords, wordCount));
          if (wordCount !== lastWordsRef.current) {
            lastWordsRef.current = wordCount;
            setVisibleWords(wordCount);
          }

          if (orbPulseRef.current) {
            orbPulseRef.current.style.transform = `scale(${(1 + amp * 0.28).toFixed(3)})`;
          }

          const finishedSilently =
            (!voiceActive || (!usingNativeSpeech && (nState === 'error' || nState === 'blocked'))) &&
            elapsed >= silentDurationMs;
          if (finishedSilently) {
            advanceOnce();
            return;
          }

          rafRef.current = requestAnimationFrame(tick);
        };

        rafRef.current = requestAnimationFrame(tick);
      },
      [finishSequence, stopSpeechAudio],
    );

    useEffect(() => {
      playBeatRef.current = playBeat;
    }, [playBeat]);

    // Advance cleanly when /api/tts narrator finishes (when browser SpeechSynthesis isn't used)
    useEffect(() => {
      return narrator.subscribe((state, cause) => {
        if (state === 'idle' && cause === 'ended' && playing && beats.length > 0 && !liveSpeech.isSpeaking()) {
          const runId = runIdRef.current;
          const key = `${runId}:${beatIdx}`;
          if (advancedKeyRef.current !== key) {
            advancedKeyRef.current = key;
            playBeatRef.current(runId, beats, beatIdx + 1);
          }
        }
      });
    }, [playing, beats, beatIdx]);

    const submitPrompt = useCallback(
      async (rawPrompt: string, clickedPartOverride?: string | null) => {
        const prompt = rawPrompt.trim();
        if (prompt.length < 2) return;

        stopRecognition();
        setHasEngaged(true);
        setInputText('');
        setCaptionOpen(true);
        onActiveRef.current?.(true);

        stopPlaybackOnly();
        const myRunId = runIdRef.current;

        const snap = liveRef.current;
        const reqBody: Orion3dRequest = {
          prompt,
          modelId: snap.modelId,
          mode: liveModeRef.current ? 'live' : 'ask',
          unitTag: snap.unitTag,
          unitName: snap.unitName,
          clickedPart: clickedPartOverride !== undefined ? clickedPartOverride : snap.selectedPartId,
          history: historyRef.current.slice(-6),
          liveState: {
            shellMode: snap.shellMode,
            colorMode: snap.colorMode,
            ...(snap.distillState ? { distill: snap.distillState } : {}),
          },
        };

        // 0-ms client-side fast path for direct hardware commands
        const localFast = tryFastLocalCommand(reqBody);
        if (localFast) {
          setThinking(false);
          const spokenSummary = localFast.beats.map((b) => b.spoken).join(' ').slice(0, 240);
          historyRef.current = [
            ...historyRef.current.slice(-4),
            { role: 'user', text: prompt },
            { role: 'orion', text: spokenSummary },
          ];
          setBeats(localFast.beats);
          playBeatRef.current(myRunId, localFast.beats, 0);
          return;
        }

        setThinking(true);
        abortRef.current?.abort();
        const controller = new AbortController();
        abortRef.current = controller;

        let result: Orion3dResponse;
        try {
          const res = await fetch('/api/orion/3d', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(reqBody),
            signal: controller.signal,
          });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          result = (await res.json()) as Orion3dResponse;
          if (!Array.isArray(result.beats) || result.beats.length === 0) {
            throw new Error('empty beats');
          }
        } catch (err) {
          if ((err as Error).name === 'AbortError' || runIdRef.current !== myRunId) return;
          result = buildDeterministicOrion3d(reqBody);
        }

        if (runIdRef.current !== myRunId) return;
        setThinking(false);

        const spokenSummary = result.beats.map((b) => b.spoken).join(' ').slice(0, 240);
        historyRef.current = [
          ...historyRef.current.slice(-4),
          { role: 'user', text: prompt },
          { role: 'orion', text: spokenSummary },
        ];

        setBeats(result.beats);
        playBeatRef.current(myRunId, result.beats, 0);
      },
      [stopPlaybackOnly, stopRecognition],
    );

    useEffect(() => {
      submitRef.current = submitPrompt;
    }, [submitPrompt]);

    const toggleLiveMode = useCallback(() => {
      if (liveModeRef.current) {
        dismissCaptions();
        return;
      }
      setLiveMode(true);
      liveModeRef.current = true;
      setHasEngaged(true);
      setCaptionOpen(true);
      setThinking(false);
      onActiveRef.current?.(true);

      stopPlaybackOnly();
      const myRunId = runIdRef.current;
      const welcome = LIVE_WELCOME[liveRef.current.modelId];
      setBeats([welcome]);
      playBeatRef.current(myRunId, [welcome], 0);
    }, [dismissCaptions, stopPlaybackOnly]);

    const interruptAndListen = useCallback(() => {
      if (listening) {
        stopRecognition();
        return;
      }
      if (!liveModeRef.current) {
        setLiveMode(true);
        liveModeRef.current = true;
      }
      setHasEngaged(true);
      setCaptionOpen(true);
      onActiveRef.current?.(true);
      if (speechSupported) startListening();
      else stopPlaybackOnly();
    }, [listening, speechSupported, startListening, stopPlaybackOnly, stopRecognition]);

    useImperativeHandle(
      ref,
      () => ({
        ask: (prompt: string, clickedPart?: string | null) => {
          void submitPrompt(prompt, clickedPart);
        },
        toggleLive: toggleLiveMode,
        interruptAndListen,
        stop: dismissCaptions,
      }),
      [submitPrompt, toggleLiveMode, interruptAndListen, dismissCaptions],
    );

    useEffect(() => {
      if (!liveMode) return;
      const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') dismissCaptions();
      };
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    }, [liveMode, dismissCaptions]);

    const toggleVoice = () => {
      const next = !voiceOn;
      setVoiceOn(next);
      if (!next) stopSpeechAudio();
    };

    const toggleMic = () => {
      if (listening) stopRecognition();
      else startListening();
    };

    useEffect(() => {
      return () => {
        abortRef.current?.abort();
        try {
          recognitionRef.current?.abort();
        } catch {
          /* ignore */
        }
        if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
        liveSpeech.stop();
        narrator.stop();
      };
    }, []);

    const handleFormSubmit = (e: FormEvent) => {
      e.preventDefault();
      if (liveTypingOpen) setLiveTypingOpen(false);
      void submitPrompt(inputText);
    };

    const currentBeat = beats[beatIdx] ?? null;

    // Strict ≤2-line replacing cue timeline
    const cues = useMemo(
      () => (currentBeat ? buildCaptionCues(currentBeat.spoken) : []),
      [currentBeat],
    );
    const activeCueText = useMemo(() => {
      if (!currentBeat || cues.length === 0) return '';
      const streamingCue = captionTextAtWord(cues, visibleWords);
      return streamingCue || cues[cues.length - 1]?.text || '';
    }, [currentBeat, cues, visibleWords]);

    const isStreaming = playing && cues.length > 0 && visibleWords < (cues[cues.length - 1]?.endWord ?? 0);
    const starters = STARTER_TRIGGERS[modelId];
    const showStarters = !liveMode && !hasEngaged && !captionOpen && !thinking && !inputFocused && !inputText;

    const showCaptionRibbon = liveMode || thinking || listening || (captionOpen && currentBeat);

    return (
      <>
        {/* SLIM FLOATING CINEMA SUBTITLE RIBBON (STRICTLY <= 2 LINES) */}
        {showCaptionRibbon && (
          <div
            className={
              liveMode
                ? 'pointer-events-auto absolute bottom-4 left-1/2 z-30 w-[min(560px,calc(100vw-24px))] -translate-x-1/2 rounded-2xl border px-4 py-2.5 shadow-2xl backdrop-blur-md md:left-4 md:w-[min(520px,calc(100vw-248px))] md:translate-x-0 lg:left-1/2 lg:w-[min(560px,calc(100vw-480px))] lg:-translate-x-1/2'
                : 'pointer-events-auto absolute bottom-[106px] left-1/2 z-30 w-[min(560px,calc(100vw-24px))] -translate-x-1/2 rounded-2xl border px-3.5 py-2.5 shadow-2xl backdrop-blur-md'
            }
            style={{
              background: 'rgba(13, 17, 23, 0.88)',
              borderColor: listening ? 'rgba(56, 189, 248, 0.45)' : 'rgba(255, 255, 255, 0.14)',
            }}
            aria-live="polite"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="truncate font-mono text-[9.5px] font-extrabold tracking-[0.13em]"
                  style={{ color: listening ? '#7DD3FC' : '#A7F3D0' }}
                >
                  {listening
                    ? 'ORION · LISTENING…'
                    : thinking
                      ? 'ORION · ANALYZING…'
                      : currentBeat
                        ? `ORION${liveMode ? ' · LIVE' : ''}${beats.length > 1 ? ` · ${beatIdx + 1}/${beats.length}` : ''} · ${(currentBeat.title ?? '').toUpperCase()}`
                        : 'ORION · LIVE READY'}
                </span>
                {currentBeat?.actions?.specPatch && !thinking && !listening && (
                  <span className="shrink-0 rounded-full bg-amber-500/20 px-2 py-0.5 font-mono text-[8.5px] font-bold tracking-wider text-amber-300">
                    SLIDER MOVED
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={dismissCaptions}
                aria-label="Close Orion"
                className="shrink-0 rounded-md p-0.5 text-slate-400 transition-colors hover:text-white"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {listening ? (
              <p className="mt-1 line-clamp-2 text-[13.5px] font-semibold leading-snug text-sky-200 sm:text-[14.5px]">
                {inputText ? `“${inputText}”` : 'Speak naturally — ask why, move the camera, or set a slider…'}
              </p>
            ) : thinking ? (
              <p className="mt-1 line-clamp-2 text-[13.5px] font-medium leading-snug text-slate-300">
                Checking live {unitTag} state…
              </p>
            ) : currentBeat ? (
              <>
                <p className="mt-1 line-clamp-2 min-h-[1.45em] text-[14px] font-semibold leading-snug text-[#FFF9E6] sm:text-[15px]">
                  {activeCueText}
                  {isStreaming && (
                    <span
                      className="caret ml-1 inline-block h-[13px] w-[4px] bg-[#FFF9E6] align-[-2px]"
                      aria-hidden="true"
                    />
                  )}
                </p>

                {currentBeat.equation && (
                  <div className="mt-1.5 flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1">
                    <span className="shrink-0 font-mono text-[9px] font-bold uppercase tracking-wider text-slate-300">
                      {currentBeat.equation.title}
                    </span>
                    <span className="truncate font-mono text-[11px] font-bold text-[#6EE7B7]">
                      {currentBeat.equation.formula}
                    </span>
                  </div>
                )}
              </>
            ) : (
              <p className="mt-1 line-clamp-2 text-[13.5px] font-medium leading-snug text-slate-300">
                Speak naturally or tap the keyboard icon to ask Orion anything.
              </p>
            )}
          </div>
        )}

        {/* TWO CLEAN STARTER TRIGGERS (ONLY WHILE IDLE BEFORE FIRST USE) */}
        {showStarters && (
          <div className="pointer-events-auto absolute bottom-[104px] left-1/2 z-20 flex -translate-x-1/2 flex-wrap items-center justify-center gap-2">
            {starters.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => void submitPrompt(s)}
                className="glass focus-ring hover-band rounded-full px-3.5 py-1.5 font-mono text-[10.5px] font-bold tracking-[0.05em] transition-transform active:scale-95"
                style={{ color: C.textPrimary }}
              >
                {s}
              </button>
            ))}
          </div>
        )}

        {liveMode ? (
          /* SHRUNK LIVE MODE CONTROL PILL (bottom-right desktop, top-[116px] mobile) */
          <div className="pointer-events-auto absolute right-3 top-[116px] z-30 md:bottom-4 md:right-4 md:top-auto">
            {liveTypingOpen && (
              <form
                onSubmit={handleFormSubmit}
                className="glass-strong absolute right-0 top-full mt-2 flex w-[min(320px,calc(100vw-24px))] items-center gap-1.5 rounded-full p-1.5 md:bottom-full md:top-auto md:mb-2 md:mt-0"
                aria-label="Send message to Orion in Live Mode"
              >
                <input
                  type="text"
                  autoFocus
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onFocus={() => setInputFocused(true)}
                  onBlur={() => setInputFocused(false)}
                  disabled={thinking}
                  maxLength={500}
                  placeholder="Ask or command Orion…"
                  aria-label="Ask or command Orion"
                  className="min-w-0 flex-1 bg-transparent px-2.5 text-[12px] font-medium outline-none"
                  style={{ color: C.ink }}
                />
                <button
                  type="submit"
                  disabled={inputText.trim().length < 2 || thinking}
                  aria-label="Send"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition-opacity disabled:opacity-30"
                  style={{ background: C.accent, borderColor: C.accentLine, color: C.onAccent }}
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </form>
            )}

            <div
              className="glass-strong flex items-center gap-1.5 rounded-full p-1.5"
              aria-label="Live Orion Controls"
            >
              <span
                className="relative ml-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full"
                style={{
                  background: listening ? '#0284c7' : thinking ? '#d97706' : C.nh3,
                }}
                title={listening ? 'Listening' : thinking ? 'Analyzing' : playing ? 'Speaking' : 'Live ready'}
              >
                <span
                  ref={orbPulseRef}
                  className="absolute inset-0 rounded-full bg-white/30"
                  aria-hidden="true"
                />
                <Belt color="#ffffff" size={11} />
              </span>

              {playing && (
                <button
                  type="button"
                  onClick={stopPlaybackOnly}
                  title="Stop speaking"
                  aria-label="Stop speaking"
                  className="hover-band flex h-7 w-7 items-center justify-center rounded-full border"
                  style={{ borderColor: C.bandLine, color: C.ink }}
                >
                  <Square className="h-3 w-3" aria-hidden="true" />
                </button>
              )}

              {speechSupported && (
                <button
                  type="button"
                  onClick={toggleMic}
                  title={listening ? 'Stop microphone' : playing ? 'Interrupt & speak to Orion' : 'Speak to Orion'}
                  aria-label={listening ? 'Stop microphone' : 'Speak to Orion'}
                  aria-pressed={listening}
                  className="flex h-7 w-7 items-center justify-center rounded-full border transition-colors"
                  style={{
                    borderColor: listening ? '#0284c7' : C.bandLine,
                    background: listening ? '#0284c7' : 'transparent',
                    color: listening ? '#ffffff' : C.ink,
                  }}
                >
                  {listening ? (
                    <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={toggleVoice}
                title={voiceOn ? 'Mute Orion voice' : 'Unmute Orion voice'}
                aria-label={voiceOn ? 'Mute Orion voice' : 'Unmute Orion voice'}
                aria-pressed={voiceOn}
                className="hover-band flex h-7 w-7 items-center justify-center rounded-full border"
                style={{
                  borderColor: C.bandLine,
                  color: voiceOn ? C.ink : C.inkFaint,
                }}
              >
                {voiceOn ? (
                  <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setLiveTypingOpen((v) => !v)}
                title="Type to Orion"
                aria-label="Type to Orion"
                aria-pressed={liveTypingOpen}
                className="hover-band flex h-7 w-7 items-center justify-center rounded-full border"
                style={{
                  borderColor: liveTypingOpen ? C.ink : C.bandLine,
                  background: liveTypingOpen ? C.band : 'transparent',
                  color: C.ink,
                }}
              >
                <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={dismissCaptions}
                title="End Live Mode (Esc)"
                aria-label="End Live Mode"
                className="flex h-7 items-center gap-1 rounded-full bg-red-600 px-2.5 font-mono text-[10px] font-extrabold tracking-[0.08em] text-white transition-colors hover:bg-red-700"
              >
                <PhoneOff className="h-3 w-3" aria-hidden="true" />
                <span>End</span>
              </button>
            </div>
          </div>
        ) : (
          /* STANDARD INSPECT MODE: COMPACT EMBODIED LIVE TALK & DIRECTOR BAR */
          <form
            onSubmit={handleFormSubmit}
            className="glass-strong pointer-events-auto absolute bottom-[52px] left-1/2 z-30 flex w-[min(600px,calc(100vw-24px))] -translate-x-1/2 items-center gap-1.5 rounded-full p-1.5 pl-1.5"
            aria-label="Live Orion 3D Tour Guide"
          >
            {/* Dedicated LIVE TALK toggle button + animated Voice Orb */}
            <button
              type="button"
              onClick={toggleLiveMode}
              aria-pressed={liveMode}
              title="Start Live Talk with 3D Orion Tour Guide"
              className="flex shrink-0 items-center gap-1.5 rounded-full border py-1 pl-1.5 pr-2.5 font-mono text-[10px] font-extrabold tracking-[0.09em] transition-colors"
              style={{
                background: C.accent,
                borderColor: C.accentLine,
                color: C.onAccent,
              }}
            >
              <span className="relative flex h-5 w-5 items-center justify-center">
                <span
                  ref={orbPulseRef}
                  className="absolute inset-0 rounded-full bg-white/30"
                  aria-hidden="true"
                />
                <Belt color={C.onAccent} size={11} />
              </span>
              <span className="hidden sm:inline">LIVE TALK</span>
            </button>

            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onFocus={() => setInputFocused(true)}
              onBlur={() => setInputFocused(false)}
              disabled={thinking}
              maxLength={500}
              aria-label="Ask or instruct Orion"
              placeholder={
                listening
                  ? 'Listening… speak naturally'
                  : thinking
                    ? `Orion is checking ${unitTag}…`
                    : 'Talk or type — e.g. "Set reflux to 1.4"'
              }
              className="min-w-0 flex-1 bg-transparent px-1 text-[12px] font-medium outline-none placeholder:opacity-65 disabled:cursor-wait"
              style={{ color: C.ink }}
            />

            <div className="flex shrink-0 items-center gap-1">
              {playing && beats.length > 1 && beatIdx < beats.length - 1 && (
                <button
                  type="button"
                  onClick={() => {
                    const runId = runIdRef.current;
                    const key = `${runId}:${beatIdx}`;
                    if (advancedKeyRef.current !== key) {
                      advancedKeyRef.current = key;
                      playBeatRef.current(runId, beats, beatIdx + 1);
                    }
                  }}
                  title="Next beat"
                  aria-label="Next beat"
                  className="hover-band flex h-7 w-7 items-center justify-center rounded-full border"
                  style={{ borderColor: C.bandLine, color: C.ink }}
                >
                  <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}

              {playing && (
                <button
                  type="button"
                  onClick={stopPlaybackOnly}
                  title="Stop speaking"
                  aria-label="Stop speaking"
                  className="hover-band flex h-7 w-7 items-center justify-center rounded-full border"
                  style={{ borderColor: C.bandLine, color: C.ink }}
                >
                  <Square className="h-3 w-3" aria-hidden="true" />
                </button>
              )}

              <button
                type="button"
                onClick={toggleVoice}
                title={voiceOn ? 'Mute Orion voice' : 'Unmute Orion voice'}
                aria-label={voiceOn ? 'Mute Orion voice' : 'Unmute Orion voice'}
                aria-pressed={voiceOn}
                className="hover-band flex h-7 w-7 items-center justify-center rounded-full border"
                style={{
                  borderColor: C.bandLine,
                  color: voiceOn ? C.ink : C.inkFaint,
                }}
              >
                {voiceOn ? (
                  <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>

              {speechSupported && (
                <button
                  type="button"
                  onClick={toggleMic}
                  title={listening ? 'Stop microphone' : playing ? 'Interrupt & speak to Orion' : 'Speak to Orion'}
                  aria-label={listening ? 'Stop microphone' : 'Speak to Orion'}
                  aria-pressed={listening}
                  className="flex h-7 w-7 items-center justify-center rounded-full border transition-colors"
                  style={{
                    borderColor: listening ? '#0284c7' : C.bandLine,
                    background: listening ? '#0284c7' : 'transparent',
                    color: listening ? '#ffffff' : C.ink,
                  }}
                >
                  {listening ? (
                    <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              )}

              <button
                type="submit"
                disabled={inputText.trim().length < 2 || thinking}
                title="Send to Orion"
                aria-label="Send to Orion"
                className="flex h-7 w-7 items-center justify-center rounded-full border transition-opacity disabled:opacity-30"
                style={{
                  background: C.accent,
                  borderColor: C.accentLine,
                  color: C.onAccent,
                }}
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </form>
        )}
      </>
    );
  },
);
