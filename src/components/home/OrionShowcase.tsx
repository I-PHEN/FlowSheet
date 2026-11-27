'use client';

/**
 * OrionShowcase — flagship interactive Orion card on Home:
 * - Left: live 3D Orion Guide portrait pulsing to Orion's real audio RMS
 * - Right: ChatGPT-style circular organic liquid-wave orb (click to Play/Pause)
 *   paired with borderless Apple-Lyrics-style streaming captions synced to speech.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Pause, Play, RotateCcw } from 'lucide-react';
import { C } from '@/lib/design/tokens';
import { liveSpeech } from '@/lib/audio/liveSpeech';
import { Belt } from '@/components/learn/OrionMark';
import { StageLoader } from '@/components/three/StageLoader';
import { buildCaptionCues } from '@/lib/ui/captionTimeline';
import { Button } from '@/components/ui/button';

const OrionPortraitStage = dynamic(() => import('@/components/home/OrionPortraitStage'), {
  ssr: false,
  loading: () => <StageLoader visible label="Loading Orion..." />,
});

let orionPortraitWarmed = false;

const ORION_INTRO_SCRIPT =
  "Name's Orion. Thirty years on the catwalks — I've heard every pump about to give, and smelled every leak that mattered. Step into any 3D unit with me, and I'll walk you through the physics live.";

const INTRO_WORDS = ORION_INTRO_SCRIPT.trim().split(/\s+/).filter(Boolean);
const INTRO_CUES = buildCaptionCues(ORION_INTRO_SCRIPT);

// Punctuation-weighted normalized cumulative end fraction [0..1] for each word
const WORD_CUMULATIVE_FRACS: number[] = (() => {
  const weights = INTRO_WORDS.map((w) => {
    const pause = /[.!?]$/.test(w) ? 9 : /[,;—–-]$/.test(w) ? 4 : 0;
    return Math.max(2, w.length) + pause;
  });
  const total = weights.reduce((acc, v) => acc + v, 0) || 1;
  let running = 0;
  return weights.map((w) => {
    running += w / total;
    return running;
  });
})();

function wordCountAtFraction(frac: number): number {
  if (frac <= 0) return 0;
  for (let i = 0; i < WORD_CUMULATIVE_FRACS.length; i++) {
    if (frac <= WORD_CUMULATIVE_FRACS[i]) return i + 1;
  }
  return INTRO_WORDS.length;
}

const ORB_LAYERS = [
  { freqA: 3, freqB: 5, speedA: 2.4, speedB: -3.1, phase: 0.0, gain: 1.0, rgba: '16, 185, 129', alpha: 0.24 },
  { freqA: 4, freqB: 2, speedA: -2.0, speedB: 2.7, phase: 1.8, gain: 0.85, rgba: '20, 184, 166', alpha: 0.22 },
  { freqA: 2, freqB: 5, speedA: 1.7, speedB: -2.5, phase: 3.4, gain: 0.72, rgba: '210, 214, 220', alpha: 0.16 },
] as const;

function CircularVoiceOrb({
  playing,
  ampRef,
  progressRef,
  onToggle,
}: {
  playing: boolean;
  ampRef: React.RefObject<number>;
  progressRef: React.RefObject<number>;
  onToggle: () => void;
}) {
  const reduced = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let smoothAmp = 0;

    const draw = (nowMs: number) => {
      const dpr = window.devicePixelRatio || 1;
      const w = cv.clientWidth;
      const h = cv.clientHeight;
      if (w > 0 && h > 0) {
        if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
          cv.width = Math.round(w * dpr);
          cv.height = Math.round(h * dpr);
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        const cx = w / 2;
        const cy = h / 2;
        const half = Math.min(w, h) / 2;
        const baseR = half * 0.56;

        const targetAmp = playing ? Math.max(0.14, Math.min(1, ampRef.current)) : 0;
        const k = targetAmp > smoothAmp ? 0.35 : 0.12;
        smoothAmp += (targetAmp - smoothAmp) * k;

        const t = reduced ? 0 : nowMs * 0.001;
        const waveAmp = reduced
          ? playing
            ? 4.5
            : 0
          : playing
            ? 3.8 + smoothAmp * 14.0
            : 1.5 + 0.6 * Math.sin(t * 1.4);

        // 1 — Outer subtle guide track + progress arc
        const trackR = half * 0.88;
        ctx.beginPath();
        ctx.arc(cx, cy, trackR, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(130, 145, 160, 0.22)';
        ctx.lineWidth = 1.6;
        ctx.stroke();

        const prog = Math.max(0, Math.min(1, progressRef.current));
        if (prog > 0.002) {
          ctx.beginPath();
          ctx.arc(cx, cy, trackR, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2);
          ctx.strokeStyle = '#10b981';
          ctx.lineWidth = 2.2;
          ctx.lineCap = 'round';
          ctx.stroke();
        }

        // 2 — Three organic layered polar wave loops
        const steps = 84;
        for (let l = 0; l < ORB_LAYERS.length; l++) {
          const layer = ORB_LAYERS[l];
          ctx.beginPath();
          for (let i = 0; i <= steps; i++) {
            const theta = (i / steps) * Math.PI * 2;
            const mod =
              Math.sin(layer.freqA * theta + t * layer.speedA + layer.phase) +
              0.6 * Math.cos(layer.freqB * theta + t * layer.speedB - layer.phase * 0.5) +
              0.35 * Math.sin(2 * theta + t * 1.6);
            const r = baseR + 4 + waveAmp * layer.gain * (0.45 + 0.35 * mod);
            const px = cx + Math.cos(theta) * r;
            const py = cy + Math.sin(theta) * r;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          const grad = ctx.createRadialGradient(cx, cy, baseR * 0.25, cx, cy, baseR + 22);
          grad.addColorStop(0, `rgba(${layer.rgba}, ${layer.alpha + (playing ? 0.12 : 0)})`);
          grad.addColorStop(1, `rgba(${layer.rgba}, 0.04)`);
          ctx.fillStyle = grad;
          ctx.fill();
        }

        // 3 — Sculptural luminous core orb
        const coreR = baseR * (0.86 + smoothAmp * 0.14);
        const coreGrad = ctx.createRadialGradient(
          cx - coreR * 0.28,
          cy - coreR * 0.3,
          coreR * 0.1,
          cx,
          cy,
          coreR,
        );
        coreGrad.addColorStop(0, playing ? '#A7F3D0' : '#6EE7B7');
        coreGrad.addColorStop(0.55, '#10B981');
        coreGrad.addColorStop(1, '#047857');
        ctx.beginPath();
        ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
        ctx.fillStyle = coreGrad;
        ctx.fill();
      }
      if (playing && !reduced) {
        raf = requestAnimationFrame(draw);
      }
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [playing, reduced, ampRef, progressRef]);

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={playing ? 'Pause Orion briefing' : 'Play Orion briefing'}
      aria-pressed={playing}
      className="focus-ring group relative flex h-[144px] w-[144px] shrink-0 items-center justify-center rounded-full outline-none transition-transform duration-200 hover:scale-[1.03] active:scale-[0.98] sm:h-[156px] sm:w-[156px]"
    >
      <canvas ref={canvasRef} className="h-full w-full" style={{ display: 'block' }} aria-hidden="true" />
      <span
        className={`pointer-events-none absolute flex h-10 w-10 items-center justify-center rounded-full bg-black/25 text-white backdrop-blur-xs transition-opacity duration-200 ${
          playing ? 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100' : 'opacity-95'
        }`}
        aria-hidden="true"
      >
        {playing ? (
          <Pause className="h-4 w-4 fill-current" />
        ) : (
          <Play className="ml-0.5 h-4 w-4 fill-current" />
        )}
      </span>
    </button>
  );
}

export function OrionShowcase() {
  const sectionRef = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const [stageMounted, setStageMounted] = useState(() => orionPortraitWarmed);
  const [inView, setInView] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [usingFallbackSpeech, setUsingFallbackSpeech] = useState(false);
  const [spokenWords, setSpokenWords] = useState(0);

  const ampRef = useRef(0);
  const progressRef = useRef(0);
  const lastWordRef = useRef(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const freqBufRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const rafRef = useRef<number | null>(null);
  const playingRef = useRef(false);

  // Mount the 3D WebGL stage cleanly when scrolled near the viewport (avoiding
  // shader compile stall during initial Hero paint), and never unmount once warm.
  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((e) => e.isIntersecting);
        setInView(visible);
        if (visible) {
          orionPortraitWarmed = true;
          setStageMounted(true);
        }
      },
      { rootMargin: '40px', threshold: 0.1 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const stopMeterLoop = useCallback(() => {
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    ampRef.current = 0;
  }, []);

  const stopAllPlayback = useCallback(() => {
    playingRef.current = false;
    setPlaying(false);
    stopMeterLoop();
    audioRef.current?.pause();
    liveSpeech.stop();
  }, [stopMeterLoop]);

  const startMeterLoop = useCallback(
    (isSpeechFallback: boolean) => {
      stopMeterLoop();
      const tick = () => {
        if (!playingRef.current) return;
        if (isSpeechFallback) {
          ampRef.current = liveSpeech.amplitude();
        } else {
          const analyser = analyserRef.current;
          const buf = freqBufRef.current;
          const audio = audioRef.current;
          if (analyser && buf) {
            analyser.getByteTimeDomainData(buf);
            let sumSq = 0;
            for (let i = 0; i < buf.length; i++) {
              const norm = (buf[i] - 128) / 128;
              sumSq += norm * norm;
            }
            ampRef.current = Math.min(1, Math.sqrt(sumSq / buf.length) * 3.4);
          } else {
            ampRef.current = 0.25 + 0.18 * Math.sin(performance.now() * 0.012);
          }

          if (audio && audio.duration > 0) {
            const frac = Math.max(0, Math.min(1, audio.currentTime / audio.duration));
            progressRef.current = frac;
            const nextWords = Math.max(1, wordCountAtFraction(frac));
            if (nextWords !== lastWordRef.current) {
              lastWordRef.current = nextWords;
              setSpokenWords(nextWords);
            }
          }
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [stopMeterLoop],
  );

  const ensureWavAudio = useCallback(() => {
    if (!audioRef.current) {
      const el = new Audio('/audio/orion-intro.wav');
      el.preload = 'auto';
      el.onended = () => {
        playingRef.current = false;
        setPlaying(false);
        stopMeterLoop();
        progressRef.current = 1;
        lastWordRef.current = INTRO_WORDS.length;
        setSpokenWords(INTRO_WORDS.length);
      };
      audioRef.current = el;
    }
    const el = audioRef.current;
    if (!analyserRef.current && typeof window !== 'undefined') {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AC) {
        try {
          const ctx = new AC();
          const source = ctx.createMediaElementSource(el);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          analyser.connect(ctx.destination);
          audioCtxRef.current = ctx;
          analyserRef.current = analyser;
          freqBufRef.current = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
        } catch {
          /* fall back cleanly if WebAudio analyser fails */
        }
      }
    }
    return el;
  }, [stopMeterLoop]);

  const playFromStart = useCallback(async () => {
    liveSpeech.stop();
    const audio = ensureWavAudio();
    if (audioCtxRef.current?.state === 'suspended') {
      await audioCtxRef.current.resume().catch(() => {});
    }
    progressRef.current = 0;
    lastWordRef.current = 1;
    setSpokenWords(1);

    try {
      audio.currentTime = 0;
      await audio.play();
      setUsingFallbackSpeech(false);
      playingRef.current = true;
      setPlaying(true);
      startMeterLoop(false);
    } catch {
      const ok = liveSpeech.speak(ORION_INTRO_SCRIPT, {
        onWordIndex: (w) => {
          const clamped = Math.max(1, Math.min(INTRO_WORDS.length, w));
          progressRef.current = clamped / INTRO_WORDS.length;
          if (clamped !== lastWordRef.current) {
            lastWordRef.current = clamped;
            setSpokenWords(clamped);
          }
        },
        onEnd: () => {
          playingRef.current = false;
          setPlaying(false);
          stopMeterLoop();
          progressRef.current = 1;
          lastWordRef.current = INTRO_WORDS.length;
          setSpokenWords(INTRO_WORDS.length);
        },
        onError: () => {
          playingRef.current = false;
          setPlaying(false);
          stopMeterLoop();
        },
      });
      if (ok) {
        setUsingFallbackSpeech(true);
        playingRef.current = true;
        setPlaying(true);
        startMeterLoop(true);
      }
    }
  }, [ensureWavAudio, startMeterLoop, stopMeterLoop]);

  const togglePlay = useCallback(async () => {
    if (playingRef.current) {
      stopAllPlayback();
      return;
    }
    const audio = audioRef.current;
    if (
      audio &&
      !usingFallbackSpeech &&
      audio.currentTime > 0 &&
      audio.currentTime < (audio.duration || 0)
    ) {
      if (audioCtxRef.current?.state === 'suspended') {
        await audioCtxRef.current.resume().catch(() => {});
      }
      try {
        await audio.play();
        playingRef.current = true;
        setPlaying(true);
        startMeterLoop(false);
        return;
      } catch {
        /* fallback to fresh start */
      }
    }
    await playFromStart();
  }, [playFromStart, startMeterLoop, stopAllPlayback, usingFallbackSpeech]);

  useEffect(() => {
    return () => {
      playingRef.current = false;
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
      liveSpeech.stop();
    };
  }, []);

  // Derive active 1-2 line caption cue & highlighted word span
  const activeCue =
    spokenWords > 0
      ? INTRO_CUES.find((c) => spokenWords > c.startWord && spokenWords <= c.endWord) ??
        INTRO_CUES[INTRO_CUES.length - 1]
      : null;
  const activeCueWords = activeCue ? activeCue.text.split(/\s+/) : [];

  const statusKicker = playing
    ? 'ORION · SPEAKING'
    : spokenWords >= INTRO_WORDS.length
      ? 'ORION · BRIEFING COMPLETE'
      : spokenWords > 0
        ? 'ORION · PAUSED'
        : 'TAP ORB TO HEAR ORION';

  return (
    <section ref={sectionRef} className="mt-16 sm:mt-20" aria-label="Meet Orion 3D Tour Guide">
      <div
        className="glass overflow-hidden"
        style={{
          borderRadius: C.radiusXl,
        }}
      >
        <div className="grid lg:grid-cols-12">
          {/* Left: Live 3D Orion Portrait */}
          <div
            className="relative min-h-[300px] border-b sm:min-h-[350px] lg:col-span-5 lg:border-b-0 lg:border-r"
            style={{ borderColor: C.cardStageBorder, background: 'var(--orion-stage-bg)' }}
          >
            {stageMounted ? (
              <OrionPortraitStage speaking={playing} inView={inView} amplitudeRef={ampRef} />
            ) : (
              <StageLoader visible label="Loading Orion..." />
            )}

            <div
              className="glass-strong pointer-events-none absolute left-4 top-4 z-20 flex items-center gap-2 rounded-full px-3 py-1 font-mono text-[11px] font-bold tracking-[0.1em]"
              style={{
                color: playing ? C.accentPrimary : C.textSecondary,
              }}
            >
              <span
                className={`inline-block h-1.5 w-1.5 rounded-full ${playing ? 'bd-pulse' : ''}`}
                style={{ backgroundColor: playing ? C.accentPrimary : C.textMuted }}
                aria-hidden="true"
              />
              {playing ? 'SPEAKING' : 'LIVE 3D AVATAR · DRAG TO ORBIT'}
            </div>
          </div>

          {/* Right: Circular Liquid-Wave Orb + Stylish Editorial Streaming Captions */}
          <div className="flex flex-col justify-between p-6 sm:p-9 lg:col-span-7">
            <div>
              <span
                className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1"
                style={{ backgroundColor: C.chipBg, borderColor: C.chipBorder }}
              >
                <Belt color={C.accentPrimary} />
                <span
                  className="font-mono text-[11px] font-bold tracking-[0.1em]"
                  style={{ color: C.chipText }}
                >
                  ORION · AI PROCESS TOUR GUIDE
                </span>
              </span>

              <h2
                className="mt-4 text-[24px] font-extrabold tracking-tight sm:text-[30px]"
                style={{ color: C.textPrimary }}
              >
                Meet your live 3D tour guide.
              </h2>

              <p
                className="mt-2 max-w-[540px] text-[14px] leading-relaxed"
                style={{ color: C.textSecondary }}
              >
                Orion flies beside the equipment, moves the camera, opens cutaways, and adjusts
                live operating sliders while you talk.
              </p>
            </div>

            {/* Interactive Circular Wave Orb + Borderless Streaming Captions */}
            <div className="my-6 flex flex-col items-center gap-6 sm:flex-row sm:items-center">
              <CircularVoiceOrb
                playing={playing}
                ampRef={ampRef}
                progressRef={progressRef}
                onToggle={() => void togglePlay()}
              />

              <div className="flex min-h-[96px] flex-1 flex-col justify-center text-center sm:text-left">
                <div className="flex items-center justify-center gap-2 sm:justify-start">
                  <span
                    className={`inline-block h-1.5 w-1.5 rounded-full ${playing ? 'bd-pulse' : ''}`}
                    style={{ backgroundColor: playing ? C.accentPrimary : C.textMuted }}
                    aria-hidden="true"
                  />
                  <span
                    className="font-mono text-[11px] font-bold tracking-[0.12em]"
                    style={{ color: playing ? C.accentPrimary : C.textMuted }}
                  >
                    {statusKicker}
                  </span>
                </div>

                <div className="mt-2.5 min-h-[60px]" aria-live="polite">
                  {activeCue ? (
                    <AnimatePresence mode="wait">
                      <motion.p
                        key={activeCue.startWord}
                        initial={reduced ? { opacity: 1 } : { opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={reduced ? { opacity: 1 } : { opacity: 0, y: -4 }}
                        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                        className="text-[17px] font-semibold leading-snug tracking-tight sm:text-[19px]"
                      >
                        {activeCueWords.map((word, idx) => {
                          const wordPos = activeCue.startWord + idx + 1;
                          const isCurrent = playing && wordPos === spokenWords;
                          const isSpoken = wordPos < spokenWords || (!playing && wordPos <= spokenWords);
                          return (
                            <span
                              key={`${activeCue.startWord}-${idx}`}
                              className="transition-colors duration-150"
                              style={{
                                color: isCurrent ? C.accentPrimary : C.textPrimary,
                                opacity: isCurrent || isSpoken ? 1 : 0.42,
                              }}
                            >
                              {word}
                              {idx < activeCueWords.length - 1 ? ' ' : ''}
                            </span>
                          );
                        })}
                      </motion.p>
                    </AnimatePresence>
                  ) : (
                    <p
                      className="text-[16px] font-medium italic leading-relaxed sm:text-[17px]"
                      style={{ color: C.textSecondary }}
                    >
                      “Name&apos;s Orion. Thirty years on the catwalks — step into any 3D unit with
                      me.”
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Minimal Bottom Action Strip */}
            <div
              className="flex flex-wrap items-center justify-between gap-3 border-t pt-4"
              style={{ borderColor: C.glassBorder }}
            >
              <div className="flex items-center gap-3">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={spokenWords === 0 && !playing}
                  onClick={() => void playFromStart()}
                  className="focus-ring h-8 rounded-full px-3 text-[12px] font-semibold"
                  style={{ color: C.textSecondary }}
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Replay
                </Button>
                <span
                  className="hidden font-mono text-[11px] font-semibold tracking-[0.08em] sm:inline"
                  style={{ color: C.textMuted }}
                >
                  VOICE + SYNCED CAPTIONS
                </span>
              </div>

              <Button
                asChild
                size="sm"
                className="focus-ring h-9 rounded-full border px-4 text-[12.5px] font-bold transition-[transform,filter] duration-150 hover:-translate-y-px hover:brightness-110"
                style={{
                  backgroundColor: C.ctaBg,
                  color: C.ctaText,
                  borderColor: C.ctaBorder,
                  boxShadow: C.ctaShadow,
                }}
              >
                <Link href="/plant/distillation/3d/COLUMN">
                  Talk with Orion in 3D
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
