'use client';

/**
 * GibbsVoiceBar — canonical Voice-First copilot dock centered beneath the 3D column.
 *
 * - Default interaction is voice: tap `TALK TO GIBBS` to speak via Web SpeechRecognition
 *   (or enable `LIVE` for hands-free back-and-forth conversation), with animated 60 FPS
 *   waveform bars, instant barge-in cancellation, `<40ms` Fast voice vs Gemini `Kore` HD voice.
 * - Floating live caption + tool action pills appear directly above the bar while active.
 * - Optional compact Keyboard input and Past Turns Log stay collapsed until toggled.
 */

import { Fragment, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Compass,
  History,
  Keyboard,
  Mic,
  MicOff,
  Radio,
  Send,
  Sliders,
  Square,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react';
import { C } from '@/lib/design/tokens';
import { gibbsVoice, type GibbsVoiceMode } from '@/lib/audio/gibbsVoice';
import {
  exhaustTutorQuota,
  getQuotaSnapshot,
  getServerQuotaSnapshot,
  MAX_LIVE_CONSECUTIVE_TURNS,
  MAX_LIVE_DURATION_MS,
  MAX_TUTOR_TURNS_PER_DAY,
  MAX_VOICE_TURNS_PER_DAY,
  recordTutorTurn,
  subscribeQuota,
} from '@/lib/audio/voiceQuota';
import type {
  GibbsClientAction,
  GibbsSocraticCard,
  GibbsStreamEvent,
  GibbsUiContext,
} from '@/lib/distillation/gibbs';
import { getProvenanceCatalog } from '@/lib/distillation/knowledge';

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

interface VoiceTurn {
  id: string;
  userText: string;
  assistantText: string;
  actions: GibbsClientAction[];
  quizCard?: GibbsSocraticCard;
  selectedOptionId?: 'a' | 'b' | 'c';
  citations?: { provenanceIds: string[]; partIds: string[] };
  error?: string;
}

export interface PendingGibbsPrompt {
  nonce: number;
  text: string;
}

export interface GibbsVoiceBarProps {
  context: GibbsUiContext;
  pendingPrompt: PendingGibbsPrompt | null;
  onExecuteAction: (action: GibbsClientAction) => void;
  onFocusPart: (partId: string) => void;
  onOpenProvenance: (provenanceId: string) => void;
}

function normalizeDisplayText(raw: string): string {
  return raw
    .replace(/\^\s*\\circ\s*/g, '°')
    .replace(/\\circ/g, '°')
    .replace(/\\alpha/g, 'α')
    .replace(/\\Delta/g, 'Δ')
    .replace(/\\lambda/g, 'λ')
    .replace(/\\approx/g, '≈')
    .replace(/\\geq|\\ge/g, '≥')
    .replace(/\\leq|\\le/g, '≤')
    .replace(/\\sim/g, '~')
    .replace(/\\times/g, '×')
    .replace(/\\cdot/g, '·')
    .replace(/\\%/g, '%')
    .replace(/\\quad|\\qquad/g, '  ')
    .replace(/\\(?:bar|overline)\{([A-Za-z]+)\}/g, '$1̄')
    .replace(/\\text\{([^}]*)\}/g, '$1')
    .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1)/($2)')
    .replace(/\\_/g, '_');
}

function renderInline(text: string): React.ReactNode[] {
  const cleaned = normalizeDisplayText(text);
  const tokens = cleaned.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`|\$\$[^$\n]+\$\$|\$(?!\d)[^$\n]+\$)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return (
        <strong key={i} className="font-semibold" style={{ color: C.textPrimary }}>
          {renderInline(tok.slice(2, -2))}
        </strong>
      );
    }
    if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
      return (
        <em key={i} className="italic" style={{ color: C.textPrimary }}>
          {renderInline(tok.slice(1, -1))}
        </em>
      );
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code
          key={i}
          className="rounded px-1 py-0.5 font-mono text-[10.5px]"
          style={{ backgroundColor: C.bgBase, color: C.accentPrimary }}
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    if ((tok.startsWith('$$') && tok.endsWith('$$')) || (tok.startsWith('$') && tok.endsWith('$'))) {
      const inner = tok.startsWith('$$') ? tok.slice(2, -2) : tok.slice(1, -1);
      return (
        <span key={i} className="font-mono font-semibold" style={{ color: C.textPrimary }}>
          {inner.replace(/[\{\}]/g, '')}
        </span>
      );
    }
    return <Fragment key={i}>{tok}</Fragment>;
  });
}

function CaptionProse({ text }: { text: string }) {
  const lines = text.split('\n').filter((l) => l.trim().length > 0);
  return (
    <div className="space-y-1 text-[12px] leading-snug" style={{ color: C.textSecondary }}>
      {lines.map((line, i) => {
        const clean = line.trim().replace(/^#{1,4}\s+/, '').replace(/^[-*]\s+/, '• ');
        return <p key={i}>{renderInline(clean)}</p>;
      })}
    </div>
  );
}

export function GibbsVoiceBar({
  context,
  pendingPrompt,
  onExecuteAction,
  onFocusPart,
  onOpenProvenance,
}: GibbsVoiceBarProps) {
  const speechSupported = useSyncExternalStore(
    subscribeNoop,
    getSpeechSupport,
    getServerSpeechSupport,
  );
  const quota = useSyncExternalStore(
    subscribeQuota,
    getQuotaSnapshot,
    getServerQuotaSnapshot,
  );

  const [turns, setTurns] = useState<VoiceTurn[]>([]);
  const [liveMode, setLiveMode] = useState(false);
  const [listening, setListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [thinking, setThinking] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [statusLabel, setStatusLabel] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [voiceMode, setVoiceMode] = useState<GibbsVoiceMode>('fast');
  const [captionOpen, setCaptionOpen] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [micNotice, setMicNotice] = useState<string | null>(null);
  const [capNotice, setCapNotice] = useState<string | null>(null);

  const contextRef = useRef(context);
  const turnsRef = useRef(turns);
  const onExecuteActionRef = useRef(onExecuteAction);
  const liveModeRef = useRef(liveMode);
  const liveTurnCountRef = useRef(0);
  const liveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const handledNonceRef = useRef<number>(0);
  const barRefs = useRef<Array<HTMLSpanElement | null>>([null, null, null, null, null]);
  const startListeningRef = useRef<() => void>(() => {});

  useEffect(() => {
    contextRef.current = context;
  }, [context]);

  useEffect(() => {
    turnsRef.current = turns;
  }, [turns]);

  useEffect(() => {
    onExecuteActionRef.current = onExecuteAction;
  }, [onExecuteAction]);

  useEffect(() => {
    liveModeRef.current = liveMode;
  }, [liveMode]);

  const provenanceById = useMemo(() => {
    const map = new Map<string, string>();
    getProvenanceCatalog().entries.forEach((e) => map.set(e.id, e.label));
    return map;
  }, []);

  // 60 FPS animated waveform bars while Gibbs is speaking or listening
  useEffect(() => {
    if (!speaking && !listening) {
      barRefs.current.forEach((el) => {
        if (el) el.style.transform = 'scaleY(0.28)';
      });
      return;
    }
    let raf = 0;
    const tick = (now: number) => {
      const t = now * 0.008;
      const amp = speaking ? Math.max(0.25, gibbsVoice.amplitude()) : 0.42;
      for (let i = 0; i < 5; i++) {
        const el = barRefs.current[i];
        if (!el) continue;
        const wave = 0.35 + 0.65 * Math.abs(Math.sin(t + i * 0.85));
        const scale = Math.max(0.22, Math.min(1.0, 0.22 + amp * wave * 0.78));
        el.style.transform = `scaleY(${scale.toFixed(2)})`;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [speaking, listening]);

  const stopListening = useCallback(() => {
    if (recRef.current) {
      try {
        recRef.current.onresult = null;
        recRef.current.onerror = null;
        recRef.current.onend = null;
        recRef.current.stop();
      } catch {
        // ignore stop quirks
      }
      recRef.current = null;
    }
    setListening(false);
    setInterimText('');
  }, []);

  const stopLiveLoop = useCallback(
    (notice?: string) => {
      if (liveTimerRef.current) {
        clearTimeout(liveTimerRef.current);
        liveTimerRef.current = null;
      }
      liveTurnCountRef.current = 0;
      setLiveMode(false);
      stopListening();
      if (notice) setCapNotice(notice);
    },
    [stopListening],
  );

  useEffect(() => {
    return gibbsVoice.subscribeHdCapReached(() => {
      setVoiceMode('fast');
      setCapNotice('HD neural voice demo cap reached. Switched to on-device Fast Voice.');
    });
  }, []);

  const interruptAll = useCallback(() => {
    stopListening();
    abortRef.current?.abort();
    abortRef.current = null;
    gibbsVoice.stop();
    setThinking(false);
    setSpeaking(false);
    setStatusLabel(null);
  }, [stopListening]);

  const sendTurn = useCallback(
    async (rawText: string, isVoice = false) => {
      const userText = rawText.trim();
      if (!userText) return;

      const snap = getQuotaSnapshot();
      if (snap.tutorRemaining <= 0) {
        interruptAll();
        stopLiveLoop(
          `Daily Gibbs AI demo cap reached (${MAX_TUTOR_TURNS_PER_DAY}/${MAX_TUTOR_TURNS_PER_DAY} turns today). All 3D physics sliders, Autopsy & Guided Chapters remain live.`,
        );
        return;
      }
      if (isVoice && snap.voiceRemaining <= 0) {
        interruptAll();
        stopLiveLoop(
          `Demo voice cap reached (${MAX_VOICE_TURNS_PER_DAY}/${MAX_VOICE_TURNS_PER_DAY} voice turns today). Use keyboard or explore the 3D workbench directly.`,
        );
        setKeyboardOpen(true);
        return;
      }

      interruptAll();
      recordTutorTurn(isVoice);
      if (isVoice && liveModeRef.current) {
        liveTurnCountRef.current += 1;
      }
      setCaptionOpen(true);
      setHistoryOpen(false);
      setMicNotice(null);
      setCapNotice(null);

      const ctrl = new AbortController();
      abortRef.current = ctrl;
      const turnId = `t_${Date.now()}`;

      const historyMessages = [
        ...turnsRef.current
          .filter((t) => t.assistantText.trim() && !t.error)
          .slice(-10)
          .flatMap((t) => [
            { role: 'user' as const, content: t.userText },
            { role: 'assistant' as const, content: t.assistantText },
          ]),
        { role: 'user' as const, content: userText },
      ];

      setTurns((prev) => [
        ...prev,
        { id: turnId, userText, assistantText: '', actions: [] },
      ]);
      setThinking(true);
      setStatusLabel('Thinking...');

      let replyBuffer = '';
      let ackSpoken = false;

      try {
        const res = await fetch('/api/tutor', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messages: historyMessages,
            context: contextRef.current,
          }),
          signal: ctrl.signal,
        });

        if (!res.ok || !res.body) {
          const errJson = (await res.json().catch(() => null)) as
            | { error?: string; code?: string }
            | null;
          const msg = errJson?.error ?? `Tutor error (HTTP ${res.status})`;
          if (res.status === 429 && errJson?.code === 'TUTOR_CAP') {
            exhaustTutorQuota();
            stopLiveLoop(msg);
          }
          setTurns((prev) =>
            prev.map((t) => (t.id === turnId ? { ...t, error: msg } : t)),
          );
          return;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith('data:')) continue;
            const jsonStr = line.slice(5).trim();
            if (!jsonStr) continue;

            let ev: GibbsStreamEvent;
            try {
              ev = JSON.parse(jsonStr) as GibbsStreamEvent;
            } catch {
              continue;
            }

            if (ev.type === 'status') {
              setStatusLabel(ev.text);
            } else if (ev.type === 'action') {
              onExecuteActionRef.current(ev.action);
              if (!ackSpoken && ev.action.narration) {
                ackSpoken = true;
                setSpeaking(true);
                gibbsVoice.speakAck(ev.action.narration, {
                  onStart: () => setSpeaking(true),
                });
              }
              setTurns((prev) =>
                prev.map((t) =>
                  t.id === turnId ? { ...t, actions: [...t.actions, ev.action] } : t,
                ),
              );
            } else if (ev.type === 'quiz_card') {
              setTurns((prev) =>
                prev.map((t) => (t.id === turnId ? { ...t, quizCard: ev.card } : t)),
              );
            } else if (ev.type === 'delta') {
              setStatusLabel(null);
              replyBuffer += ev.text;
              setTurns((prev) =>
                prev.map((t) =>
                  t.id === turnId ? { ...t, assistantText: t.assistantText + ev.text } : t,
                ),
              );
            } else if (ev.type === 'citations') {
              setTurns((prev) =>
                prev.map((t) =>
                  t.id === turnId
                    ? {
                        ...t,
                        citations: { provenanceIds: ev.provenanceIds, partIds: ev.partIds },
                      }
                    : t,
                ),
              );
            } else if (ev.type === 'error') {
              setTurns((prev) =>
                prev.map((t) => (t.id === turnId ? { ...t, error: ev.message } : t)),
              );
            }
          }
        }

        if (replyBuffer.trim() && !ctrl.signal.aborted) {
          setSpeaking(true);
          gibbsVoice.speakReply(replyBuffer, {
            onStart: () => setSpeaking(true),
            onEnd: () => {
              setSpeaking(false);
              if (liveModeRef.current && !ctrl.signal.aborted) {
                const postSnap = getQuotaSnapshot();
                if (
                  liveTurnCountRef.current >= MAX_LIVE_CONSECUTIVE_TURNS ||
                  postSnap.voiceRemaining <= 0 ||
                  postSnap.tutorRemaining <= 0
                ) {
                  stopLiveLoop(
                    `Hands-free Live paused after ${MAX_LIVE_CONSECUTIVE_TURNS} turns to conserve voice quota.`,
                  );
                  return;
                }
                setTimeout(() => {
                  const latest = getQuotaSnapshot();
                  if (
                    liveModeRef.current &&
                    latest.voiceRemaining > 0 &&
                    latest.tutorRemaining > 0 &&
                    liveTurnCountRef.current < MAX_LIVE_CONSECUTIVE_TURNS
                  ) {
                    startListeningRef.current();
                  }
                }, 260);
              }
            },
          });
        } else {
          setSpeaking(false);
        }
      } catch (err) {
        if ((err as { name?: string })?.name !== 'AbortError') {
          const msg = err instanceof Error ? err.message : 'Network error reaching Gibbs';
          setTurns((prev) =>
            prev.map((t) => (t.id === turnId ? { ...t, error: msg } : t)),
          );
        }
      } finally {
        setThinking(false);
        setStatusLabel(null);
        if (abortRef.current === ctrl) abortRef.current = null;
      }
    },
    [interruptAll, stopLiveLoop],
  );

  const startListening = useCallback(() => {
    const snap = getQuotaSnapshot();
    if (snap.tutorRemaining <= 0) {
      stopLiveLoop(
        `Daily Gibbs AI demo cap reached (${MAX_TUTOR_TURNS_PER_DAY}/${MAX_TUTOR_TURNS_PER_DAY} turns today). All 3D physics sliders, Autopsy & Guided Chapters remain live.`,
      );
      return;
    }
    if (snap.voiceRemaining <= 0) {
      stopLiveLoop(
        `Demo voice cap reached (${MAX_VOICE_TURNS_PER_DAY}/${MAX_VOICE_TURNS_PER_DAY} voice turns today). Use keyboard or explore the 3D workbench directly.`,
      );
      setKeyboardOpen(true);
      return;
    }

    const Ctor = getSpeechCtor();
    if (!Ctor) {
      setMicNotice('Browser microphone speech recognition unavailable here — type below instead.');
      setKeyboardOpen(true);
      setTimeout(() => inputRef.current?.focus(), 40);
      return;
    }

    interruptAll();
    const rec = new Ctor();
    rec.lang = 'en-US';
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.continuous = false;

    let finalStr = '';
    rec.onresult = (ev) => {
      let interim = '';
      for (let i = 0; i < ev.results.length; i++) {
        const res = ev.results[i];
        const seg = res[0]?.transcript ?? '';
        if (res.isFinal) finalStr += `${seg} `;
        else interim += seg;
      }
      const combined = (finalStr + interim).trim();
      setInterimText(combined);
      if (finalStr.trim()) {
        stopListening();
        void sendTurn(finalStr.trim(), true);
      }
    };
    rec.onerror = () => {
      stopListening();
      stopLiveLoop();
      setMicNotice('Microphone permission blocked or unavailable — use keyboard mode if needed.');
    };
    rec.onend = () => {
      setListening(false);
      recRef.current = null;
    };

    recRef.current = rec;
    setListening(true);
    setInterimText('');
    setMicNotice(null);
    try {
      rec.start();
    } catch {
      stopListening();
    }
  }, [interruptAll, sendTurn, stopListening, stopLiveLoop]);

  useEffect(() => {
    startListeningRef.current = startListening;
  }, [startListening]);

  useEffect(() => {
    if (pendingPrompt && pendingPrompt.nonce !== handledNonceRef.current) {
      handledNonceRef.current = pendingPrompt.nonce;
      void sendTurn(pendingPrompt.text, false);
    }
  }, [pendingPrompt, sendTurn]);

  useEffect(() => {
    return () => {
      if (liveTimerRef.current) {
        clearTimeout(liveTimerRef.current);
        liveTimerRef.current = null;
      }
      interruptAll();
    };
  }, [interruptAll]);

  const activeTurn = turns[turns.length - 1] ?? null;

  const quickChips = useMemo(() => {
    if (context.mode === 'guide') {
      return ['Raise reflux to 3.6 live', 'Switch to Temp °C', 'Quiz me on this chapter'];
    }
    if (context.mode === 'autopsy') {
      return ['Give me a clue from telemetry', 'Focus 3D on key suspect', 'Compare to baseline'];
    }
    if (context.mode === 'quiz') {
      return ['Give me a hint without spoiling', 'Ask me a bonus question'];
    }
    return ['Set reflux to 3.8 & explain', 'Show X-Ray flow & preheater', 'Is tray 7 flooding?'];
  }, [context.mode]);

  const voiceCapped = quota.voiceRemaining <= 0 || quota.tutorRemaining <= 0;

  return (
    <div
      className="pointer-events-none flex w-full max-w-[calc(100vw-24px)] flex-col items-center gap-1.5 sm:max-w-[560px]"
      aria-label="Gibbs voice copilot"
    >
      {/* Optional Past Turns Log Popover */}
      {historyOpen && turns.length > 0 && (
        <div
          className="glass-strong pointer-events-auto max-h-[210px] w-full space-y-2 overflow-y-auto rounded-[18px] p-3"
          aria-label="Gibbs voice transcript history"
        >
          <div className="flex items-center justify-between font-mono text-[10px] font-bold tracking-wider" style={{ color: C.textMuted }}>
            <span>VOICE LOG ({turns.length})</span>
            <button
              type="button"
              onClick={() => setHistoryOpen(false)}
              className="focus-ring rounded p-0.5"
              aria-label="Close voice history"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
          {turns.map((t) => (
            <div key={t.id} className="space-y-1 border-t pt-1.5 first:border-t-0 first:pt-0" style={{ borderColor: C.glassBorder }}>
              <div className="text-[11px] font-semibold" style={{ color: C.accentPrimary }}>
                You: {t.userText}
              </div>
              {t.assistantText && <CaptionProse text={t.assistantText} />}
            </div>
          ))}
        </div>
      )}

      {/* Floating Live Cinema Caption + Action Card */}
      {captionOpen && activeTurn && (
        <div
          className="glass-strong pointer-events-auto max-h-[168px] w-full space-y-2 overflow-y-auto rounded-[18px] p-3 shadow-md"
          aria-live="polite"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="font-mono text-[9.5px] font-bold tracking-wider" style={{ color: C.accentPrimary }}>
              {thinking
                ? statusLabel ?? 'GIBBS THINKING...'
                : speaking
                  ? 'GIBBS SPEAKING'
                  : `YOU · "${activeTurn.userText}"`}
            </div>
            <button
              type="button"
              onClick={() => setCaptionOpen(false)}
              aria-label="Hide live caption"
              className="focus-ring hover-band rounded p-0.5"
              style={{ color: C.textMuted }}
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {activeTurn.actions.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {activeTurn.actions.map((act, idx) => (
                <div
                  key={idx}
                  className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[9.5px] font-bold"
                  style={{ borderColor: C.chipBorder, backgroundColor: C.chipBg, color: C.chipText }}
                >
                  {act.kind === 'update_sliders' ? (
                    <Sliders className="h-3 w-3 shrink-0" aria-hidden="true" />
                  ) : (
                    <Compass className="h-3 w-3 shrink-0" aria-hidden="true" />
                  )}
                  {act.kind === 'update_sliders' && act.summaryDeltas.length > 0 ? (
                    act.summaryDeltas.map((d) => (
                      <span key={d.field} className="inline-flex items-center gap-1">
                        {d.label}: {d.from}
                        <ArrowRight className="h-2.5 w-2.5" aria-hidden="true" />
                        {d.to}
                      </span>
                    ))
                  ) : (
                    <span>{act.narration}</span>
                  )}
                </div>
              ))}
            </div>
          )}

          {activeTurn.assistantText && <CaptionProse text={activeTurn.assistantText} />}

          {activeTurn.quizCard && (
            <div
              className="rounded-xl border p-2.5"
              style={{ borderColor: C.glassBorder, backgroundColor: C.bgBase }}
            >
              <div className="text-[11.5px] font-semibold" style={{ color: C.textPrimary }}>
                {activeTurn.quizCard.prompt}
              </div>
              <div className="mt-1.5 grid grid-cols-1 gap-1 sm:grid-cols-3">
                {activeTurn.quizCard.options.map((opt) => {
                  const answered = Boolean(activeTurn.selectedOptionId);
                  const chosen = activeTurn.selectedOptionId === opt.id;
                  const right = opt.id === activeTurn.quizCard!.correctOptionId;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setTurns((prev) =>
                          prev.map((it) =>
                            it.id === activeTurn.id ? { ...it, selectedOptionId: opt.id } : it,
                          ),
                        )
                      }
                      className="focus-ring rounded-lg border px-2 py-1 text-left text-[10.5px]"
                      style={{
                        borderColor:
                          answered && right
                            ? C.statusSuccess
                            : chosen && !right
                              ? C.statusError
                              : C.glassBorder,
                        backgroundColor: C.bgElevated,
                        color: C.textPrimary,
                      }}
                    >
                      <strong className="uppercase">{opt.id}.</strong> {opt.label}
                    </button>
                  );
                })}
              </div>
              {activeTurn.selectedOptionId && (
                <div className="mt-1.5 flex items-center gap-1.5 text-[11px]" style={{ color: C.textPrimary }}>
                  {activeTurn.selectedOptionId === activeTurn.quizCard.correctOptionId ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" style={{ color: C.statusSuccess }} />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 shrink-0" style={{ color: C.statusError }} />
                  )}
                  <span>{activeTurn.quizCard.explanation}</span>
                </div>
              )}
            </div>
          )}

          {activeTurn.error && (
            <div className="text-[11px] font-medium" style={{ color: C.statusError }}>
              {activeTurn.error}
            </div>
          )}

          {activeTurn.citations &&
            (activeTurn.citations.partIds.length > 0 ||
              activeTurn.citations.provenanceIds.length > 0) && (
              <div className="flex flex-wrap gap-1">
                {activeTurn.citations.partIds.map((pid) => (
                  <button
                    key={pid}
                    type="button"
                    onClick={() => onFocusPart(pid)}
                    className="focus-ring rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold"
                    style={{ borderColor: C.glassBorder, backgroundColor: C.bgBase, color: C.textPrimary }}
                  >
                    Focus {pid}
                  </button>
                ))}
                {activeTurn.citations.provenanceIds.map((prId) => (
                  <button
                    key={prId}
                    type="button"
                    onClick={() => onOpenProvenance(prId)}
                    className="focus-ring rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold"
                    style={{ borderColor: C.chipBorder, backgroundColor: C.chipBg, color: C.chipText }}
                  >
                    {provenanceById.get(prId) ?? prId}
                  </button>
                ))}
              </div>
            )}
        </div>
      )}

      {/* Secondary Optional Keyboard Input Popover (collapsed by default — Voice First!) */}
      {keyboardOpen && (
        <div
          className="glass-strong pointer-events-auto w-full space-y-1.5 rounded-[18px] p-2.5"
          aria-label="Gibbs text input"
        >
          <div className="flex flex-wrap gap-1">
            {quickChips.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={thinking || quota.tutorRemaining <= 0}
                onClick={() => {
                  setKeyboardOpen(false);
                  void sendTurn(chip, false);
                }}
                className="focus-ring hover-band rounded-full border px-2 py-0.5 text-[10px] font-medium disabled:opacity-50"
                style={{ borderColor: C.glassBorder, backgroundColor: C.bgBase, color: C.textSecondary }}
              >
                {chip}
              </button>
            ))}
          </div>
          {micNotice && (
            <p className="px-1 text-[10.5px]" style={{ color: C.statusWarning }}>
              {micNotice}
            </p>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!draft.trim() || thinking || quota.tutorRemaining <= 0) return;
              const q = draft;
              setDraft('');
              setKeyboardOpen(false);
              void sendTurn(q, false);
            }}
            className="flex items-center gap-1.5"
          >
            <input
              ref={inputRef}
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder='Type to Gibbs (e.g. "Set reflux to 3.6 and switch to Temp C")...'
              className="focus-ring h-8 min-w-0 flex-1 rounded-full border px-3 text-[12px]"
              style={{
                borderColor: C.glassBorder,
                backgroundColor: C.bgElevated,
                color: C.textPrimary,
              }}
            />
            <button
              type="submit"
              disabled={!draft.trim() || thinking}
              aria-label="Send prompt to Gibbs"
              className="focus-ring flex h-8 w-8 shrink-0 items-center justify-center rounded-full border disabled:opacity-45"
              style={{ borderColor: C.ctaBorder, backgroundColor: C.ctaBg, color: C.ctaText }}
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </form>
        </div>
      )}

      {capNotice && (
        <div
          className="glass-strong pointer-events-auto flex max-w-full items-center gap-2 rounded-full px-3 py-1 text-[10.5px] font-medium shadow-sm"
          role="status"
          style={{ color: C.statusWarning }}
        >
          <span className="truncate">{capNotice}</span>
          <button
            type="button"
            onClick={() => setCapNotice(null)}
            aria-label="Dismiss voice cap notice"
            className="focus-ring rounded p-0.5"
            style={{ color: C.textMuted }}
          >
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Primary Voice-First Orb & Mic Control Pill */}
      <div
        className="glass-strong pointer-events-auto flex items-center gap-1 rounded-full px-1.5 py-1.5 shadow-sm sm:gap-1.5 sm:px-2"
        role="region"
        aria-label="Gibbs voice control bar"
      >
        {/* Main Talk / Listen / Barge-In Trigger */}
        <button
          type="button"
          disabled={!listening && !speaking && voiceCapped}
          onClick={() => {
            if (speaking) {
              interruptAll();
              if (speechSupported && !voiceCapped) startListening();
            } else if (listening) {
              stopListening();
            } else {
              startListening();
            }
          }}
          className="focus-ring inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 font-mono text-[10px] font-extrabold tracking-[0.07em] transition-colors disabled:opacity-50 sm:gap-2 sm:px-3.5 sm:text-[10.5px]"
          style={{
            borderColor: listening || speaking ? C.accentPrimary : C.ctaBorder,
            backgroundColor: listening
              ? '#0284c7'
              : speaking
                ? C.accentPrimary
                : C.ctaBg,
            color: listening || speaking ? '#ffffff' : C.ctaText,
          }}
        >
          {listening ? (
            <MicOff className="h-3.5 w-3.5 animate-pulse" aria-hidden="true" />
          ) : (
            <Mic className="h-3.5 w-3.5" aria-hidden="true" />
          )}

          {/* 5-bar 60 FPS animated waveform */}
          <span className="hidden h-3.5 items-center gap-[2px] sm:flex" aria-hidden="true">
            {[0, 1, 2, 3, 4].map((i) => (
              <span
                key={i}
                ref={(el) => {
                  barRefs.current[i] = el;
                }}
                className="block h-3 w-[2px] origin-center rounded-full bg-current transition-transform duration-75"
                style={{ transform: 'scaleY(0.28)' }}
              />
            ))}
          </span>

          <span className="max-w-[145px] truncate sm:max-w-[190px]">
            {listening
              ? interimText || 'LISTENING...'
              : thinking
                ? 'SOLVING...'
                : speaking
                  ? 'SPEAKING · TAP'
                  : quota.voiceRemaining <= 0
                    ? 'VOICE CAPPED'
                    : 'TALK TO GIBBS'}
          </span>

          <span
            className="rounded-full border px-1.5 py-0.5 font-mono text-[8.5px] font-bold tracking-wider"
            style={{
              borderColor: quota.voiceRemaining <= 0 ? C.statusWarning : C.glassBorder,
              backgroundColor: listening || speaking ? 'rgba(255,255,255,0.16)' : C.chipBg,
              color:
                listening || speaking
                  ? '#ffffff'
                  : quota.voiceRemaining <= 0
                    ? C.statusWarning
                    : C.chipText,
            }}
          >
            {quota.voiceRemaining <= 0 ? '0/8' : `${quota.voiceRemaining}/${MAX_VOICE_TURNS_PER_DAY} VOICE`}
          </span>
        </button>

        {/* Stop button while thinking or speaking */}
        {(thinking || speaking) && (
          <button
            type="button"
            onClick={interruptAll}
            title="Stop Gibbs"
            aria-label="Stop Gibbs"
            className="focus-ring hover-band flex h-8 w-8 items-center justify-center rounded-full border"
            style={{ borderColor: C.glassBorder, color: C.statusError, backgroundColor: C.bgBase }}
          >
            <Square className="h-3 w-3" aria-hidden="true" />
          </button>
        )}

        {/* Hands-Free Live Mode Toggle */}
        <button
          type="button"
          disabled={!liveMode && voiceCapped}
          onClick={() => {
            const next = !liveMode;
            if (next) {
              if (voiceCapped) {
                stopLiveLoop(
                  `Demo voice cap reached (${MAX_VOICE_TURNS_PER_DAY}/${MAX_VOICE_TURNS_PER_DAY} voice turns today). Use keyboard or explore the 3D workbench directly.`,
                );
                return;
              }
              liveTurnCountRef.current = 0;
              if (liveTimerRef.current) clearTimeout(liveTimerRef.current);
              liveTimerRef.current = setTimeout(() => {
                stopLiveLoop('Hands-free Live paused after 90s to conserve voice quota.');
              }, MAX_LIVE_DURATION_MS);
              setLiveMode(true);
              setCapNotice(null);
              if (!listening && !speaking && !thinking) {
                startListening();
              }
            } else {
              stopLiveLoop();
            }
          }}
          aria-pressed={liveMode}
          title={
            liveMode
              ? 'Disable hands-free continuous Live Voice'
              : `Enable hands-free Live Voice loop (capped at ${MAX_LIVE_CONSECUTIVE_TURNS} turns)`
          }
          className="focus-ring hover-band inline-flex h-8 items-center gap-1 rounded-full border px-2 font-mono text-[10px] font-bold tracking-wider disabled:opacity-45 sm:px-2.5"
          style={{
            borderColor: liveMode ? C.statusSuccess : C.glassBorder,
            backgroundColor: liveMode ? 'rgba(22, 101, 52, 0.14)' : C.bgBase,
            color: liveMode ? C.statusSuccess : C.textSecondary,
          }}
        >
          <Radio className="h-3 w-3" aria-hidden="true" />
          <span className="hidden sm:inline">LIVE</span>
        </button>

        {/* Voice Fast / Neural HD Selector */}
        <button
          type="button"
          disabled={quota.hdRemaining <= 0 && voiceMode === 'fast'}
          onClick={() => {
            if (quota.hdRemaining <= 0) {
              setVoiceMode('fast');
              gibbsVoice.setMode('fast');
              setCapNotice('HD neural voice demo cap reached (5/5). Using Fast Voice.');
              return;
            }
            const next: GibbsVoiceMode = voiceMode === 'fast' ? 'hd' : 'fast';
            setVoiceMode(next);
            gibbsVoice.setMode(next);
          }}
          title={
            quota.hdRemaining <= 0
              ? 'HD Voice cap reached — using Fast Voice (<40 ms)'
              : voiceMode === 'fast'
                ? `Fast Voice (<40 ms Web Speech) — click for Gemini HD Voice (${quota.hdRemaining}/5 left)`
                : 'HD Neural Voice (Gemini Kore) — click for Fast Voice'
          }
          className="focus-ring hover-band hidden h-8 items-center rounded-full border px-2 font-mono text-[9.5px] font-bold disabled:opacity-50 sm:inline-flex"
          style={{
            borderColor: voiceMode === 'hd' ? C.accentPrimary : C.glassBorder,
            color: voiceMode === 'hd' ? C.accentPrimary : C.textMuted,
            backgroundColor: C.bgBase,
          }}
        >
          {voiceMode === 'fast' ? 'FAST' : 'HD VOICE'}
        </button>

        {/* Mute / Unmute */}
        <button
          type="button"
          onClick={() => {
            const next = !muted;
            setMuted(next);
            gibbsVoice.setMuted(next);
            if (next) setSpeaking(false);
          }}
          aria-pressed={muted}
          aria-label={muted ? 'Unmute Gibbs voice' : 'Mute Gibbs voice'}
          title={muted ? 'Unmute Gibbs voice' : 'Mute Gibbs voice'}
          className="focus-ring hover-band flex h-8 w-8 items-center justify-center rounded-full border"
          style={{
            borderColor: C.glassBorder,
            color: muted ? C.statusError : C.textPrimary,
            backgroundColor: C.bgBase,
          }}
        >
          {muted ? (
            <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>

        {/* Secondary Keyboard Fallback Toggle */}
        <button
          type="button"
          onClick={() => {
            const next = !keyboardOpen;
            setKeyboardOpen(next);
            setHistoryOpen(false);
            if (next) setTimeout(() => inputRef.current?.focus(), 40);
          }}
          aria-pressed={keyboardOpen}
          aria-label="Type prompt instead of speaking"
          title="Type to Gibbs"
          className="focus-ring hover-band flex h-8 w-8 items-center justify-center rounded-full border"
          style={{
            borderColor: keyboardOpen ? C.accentPrimary : C.glassBorder,
            color: keyboardOpen ? C.accentPrimary : C.textSecondary,
            backgroundColor: C.bgBase,
          }}
        >
          <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        {/* Compact Voice Transcript History Toggle (only once turns exist) */}
        {turns.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setHistoryOpen((v) => !v);
              setKeyboardOpen(false);
            }}
            aria-pressed={historyOpen}
            aria-label="Toggle voice transcript log"
            title="Past turns log"
            className="focus-ring hover-band flex h-8 items-center gap-1 rounded-full border px-2 font-mono text-[9.5px] font-bold"
            style={{
              borderColor: historyOpen ? C.accentPrimary : C.glassBorder,
              color: historyOpen ? C.accentPrimary : C.textSecondary,
              backgroundColor: C.bgBase,
            }}
          >
            <History className="h-3 w-3" aria-hidden="true" />
            <span>{turns.length}</span>
          </button>
        )}
      </div>
    </div>
  );
}
