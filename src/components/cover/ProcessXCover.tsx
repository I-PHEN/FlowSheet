'use client';

import { startTransition, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ArrowRight,
  BookOpen,
  Box,
  CheckCircle2,
  Cpu,
  FlaskConical,
  Glasses,
  Laptop,
  Layers,
  MessageSquare,
  Mic,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { ProcessXMark, ProcessXName } from '@/components/brand/ProcessXMark';
import { CoverColumnBackdrop } from '@/components/cover/CoverColumnBackdrop';
import { FeedbackModal } from '@/components/feedback/FeedbackModal';
import { ThemeToggle } from '@/components/ThemeToggle';
import {
  PersistentStageViewport,
  usePersistentStageReady,
} from '@/components/three/PersistentStageProvider';
import { AmbientBackground } from '@/components/ui/ambient-background';
import { MathText } from '@/components/ui/MathText';
import { SpotlightCard } from '@/components/ui/spotlight-card';
import { EQUIPMENT_REGISTRY } from '@/lib/arena/equipmentRegistry';
import { C } from '@/lib/design/tokens';
import { resultTo3dState } from '@/lib/distillation/knowledge';
import { BASELINE_INPUT } from '@/lib/distillation/schema';
import { solveDistillation } from '@/lib/distillation/solver';
import { useDeviceGraphicsProfile } from '@/lib/three/deviceProfile';
import { type CameraPreset, DISTILLATION_MODEL_ENTRY } from '@/lib/three/types';

const HERO_EASE = [0.22, 1, 0.36, 1] as const;

const HERO_OVERVIEW_PRESET: CameraPreset[] = [
  {
    id: 'overview',
    label: 'Overview',
    position: [1.55, 3.05, 9.4],
    target: [0.55, 2.75, 0],
    fov: 35,
  },
];

export function ProcessXCover() {
  const persistentReady = usePersistentStageReady();
  const { isMobile } = useDeviceGraphicsProfile();
  const [desktopIdleReady, setDesktopIdleReady] = useState(() => persistentReady);
  const [userRequested3d, setUserRequested3d] = useState(false);
  const [stageReadyLocal, setStageReadyLocal] = useState(() => persistentReady);
  const [hideHud, setHideHud] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [stageInView, setStageInView] = useState(true);
  const [tabVisible, setTabVisible] = useState(true);
  const stageBoxRef = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();

  const mountStage = persistentReady || (!isMobile && desktopIdleReady) || userRequested3d;
  const stageReady = stageReadyLocal || persistentReady;

  const baseline = useMemo(() => solveDistillation(BASELINE_INPUT), []);
  const distillState = useMemo(() => resultTo3dState(baseline), [baseline]);

  // Prewarm textures in idle window + defer desktop 3D stage mount ~320ms so initial paint & scroll never hitch
  useEffect(() => {
    const hudRaf = window.requestAnimationFrame(() => {
      if (new URLSearchParams(window.location.search).get('hud') === '0') {
        setHideHud(true);
      }
    });

    if (isMobile || persistentReady) {
      return () => window.cancelAnimationFrame(hudRaf);
    }

    let cancelled = false;
    let idleId: number | null = null;
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    const timer = window.setTimeout(() => {
      const startBoot = () => {
        if (cancelled) return;
        const dark = document.documentElement.classList.contains('dark');
        void import('@/lib/three/pbr')
          .then((m) => m.prewarmIndustrialTextures(dark))
          .catch(() => undefined)
          .finally(() => {
            if (!cancelled) {
              startTransition(() => setDesktopIdleReady(true));
            }
          });
      };

      if (typeof win.requestIdleCallback === 'function') {
        idleId = win.requestIdleCallback(startBoot, { timeout: 600 });
      } else {
        startBoot();
      }
    }, 320);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(hudRaf);
      window.clearTimeout(timer);
      if (idleId !== null && typeof win.cancelIdleCallback === 'function') {
        win.cancelIdleCallback(idleId);
      }
    };
  }, [isMobile, persistentReady]);

  // Pause 3D render loop when scrolled off-screen or tab is backgrounded
  useEffect(() => {
    const el = stageBoxRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setStageInView(entry.isIntersecting);
      },
      { threshold: 0.05 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    const onVis = () => setTabVisible(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const reveal = (delay: number) =>
    reducedMotion
      ? {}
      : {
          initial: { opacity: 0.01, y: 10 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.36, delay, ease: HERO_EASE },
        };

  return (
    <div
      className="relative flex min-h-dvh flex-col overflow-x-hidden"
      style={{ backgroundColor: C.bgBase, color: C.textPrimary }}
    >
      <AmbientBackground />

      {/* Minimal top utility header */}
      <header className="relative z-10 mx-auto flex w-full max-w-[1320px] items-center justify-between px-5 py-4 sm:px-8">
        <div className="flex items-center gap-2.5">
          <ProcessXMark size={28} />
          <span className="font-display text-2xl font-medium tracking-tight" style={{ color: C.textPrimary }}>
            <ProcessXName />
          </span>
          <span
            className="glass-pill hidden rounded-full px-2.5 py-0.5 font-mono text-[10.5px] font-bold tracking-[0.14em] sm:inline-flex"
            style={{ color: C.textMuted }}
          >
            3D PROCESS LAB
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setFeedbackOpen(true)}
            title="Send quick feedback via WhatsApp"
            className="glass-pill focus-ring hover-band inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-mono text-[10.5px] font-bold tracking-wider"
            style={{ color: '#25D366' }}
          >
            <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden xs:inline">FEEDBACK</span>
          </button>
          <Link
            href="/plant"
            className="glass-pill focus-ring hover-band hidden rounded-full px-3.5 py-1.5 font-mono text-[11px] font-bold tracking-wider sm:inline-flex"
            style={{ color: C.accentPrimary }}
          >
            CONNECTED PLANT
          </Link>
          <Link
            href="/lab"
            className="glass-pill focus-ring hover-band hidden rounded-full px-3.5 py-1.5 font-mono text-[11px] font-bold tracking-wider sm:inline-flex"
            style={{ color: C.textPrimary }}
          >
            OPEN LAB
          </Link>
          <ThemeToggle />
        </div>
      </header>

      {/* Elevated Asymmetric Atelier Split + Equipment Bay Strip */}
      <main className="relative z-10 mx-auto flex w-full max-w-[1320px] flex-1 flex-col justify-center gap-7 px-5 pb-10 pt-2 sm:px-8">
        <div className="grid w-full grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-10">
          {/* Editorial Left Column */}
          <div className="flex flex-col items-start lg:col-span-5">
            <motion.div
              {...reveal(0)}
              className="inline-flex items-center gap-2 rounded-full border px-3 py-1 font-mono text-[10.5px] font-bold tracking-[0.16em]"
              style={{
                backgroundColor: C.chipBg,
                color: C.chipText,
                borderColor: C.chipBorder,
              }}
            >
              3D UNIT OPERATIONS · XR-READY
            </motion.div>

            <motion.h1
              {...reveal(0.04)}
              className="font-display mt-5 text-[2.45rem] font-medium leading-[1.04] tracking-[-0.025em] sm:text-[3.25rem] xl:text-[3.55rem]"
              style={{ color: C.textPrimary }}
            >
              Process engineering,{' '}
              <span className="font-normal italic" style={{ color: C.accentPrimary }}>
                opened to the core.
              </span>
            </motion.h1>

            <motion.p
              {...reveal(0.08)}
              className="mt-4 max-w-[490px] text-[15px] leading-relaxed"
              style={{ color: C.textSecondary }}
            >
              Cutaway 3D unit operations driven by first-principles solvers, real fault
              autopsies, and Gibbs—your live voice &amp; chat AI engineering assistant—built to
              expand from distillation to spatial VR.
            </motion.p>

            {/* Streamlined Inline Provenance Micro-Strip */}
            <motion.div
              {...reveal(0.11)}
              className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 border-y py-2.5 font-mono text-[10.5px] font-bold tracking-[0.11em]"
              style={{ borderColor: C.glassBorder }}
              aria-label="Three-tier model provenance"
            >
              <span
                className="inline-flex items-center gap-1.5"
                style={{ color: C.statusSuccess }}
                title="Constants & properties anchored to literature"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                LITERATURE
              </span>
              <span className="h-3 w-px" style={{ backgroundColor: C.glassBorder }} aria-hidden="true" />
              <span
                className="inline-flex items-center gap-1.5"
                style={{ color: C.statusRunning }}
                title="EOS, balances & transport solved from first principles"
              >
                <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                FIRST-PRINCIPLES
              </span>
              <span className="h-3 w-px" style={{ backgroundColor: C.glassBorder }} aria-hidden="true" />
              <span
                className="inline-flex items-center gap-1.5"
                style={{ color: C.statusWarning }}
                title="Idealized bounds stated with explicit assumptions"
              >
                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                IDEALIZED
              </span>
            </motion.div>

            {/* Compact Gibbs AI Assistant Feature Callout */}
            <motion.div {...reveal(0.125)} className="mt-4 w-full max-w-[490px]">
              <Link
                href="/lab"
                className="glass focus-ring hover-band group flex items-center justify-between gap-3 rounded-[14px] px-3.5 py-2.5 transition-transform hover:-translate-y-0.5"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border"
                    style={{
                      backgroundColor: C.chipBg,
                      borderColor: C.chipBorder,
                      color: C.accentPrimary,
                    }}
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <div
                      className="flex items-center gap-1.5 font-mono text-[10.5px] font-bold tracking-[0.11em]"
                      style={{ color: C.textPrimary }}
                    >
                      <span>GIBBS AI ASSISTANT</span>
                      <Mic className="h-3 w-3 shrink-0" style={{ color: C.accentPrimary }} aria-hidden="true" />
                    </div>
                    <p className="truncate text-[12px]" style={{ color: C.textSecondary }}>
                      Voice &amp; chat copilot wired to live 3D telemetry &amp; fault diagnosis
                    </p>
                  </div>
                </div>
                <ArrowRight
                  className="h-3.5 w-3.5 shrink-0 transition-transform group-hover:translate-x-0.5"
                  style={{ color: C.accentPrimary }}
                  aria-hidden="true"
                />
              </Link>
            </motion.div>

            {/* Primary & Secondary CTAs */}
            <motion.div {...reveal(0.145)} className="mt-5 flex flex-wrap items-center gap-3">
              <Link
                href="/lab/distillation"
                className="focus-ring inline-flex items-center gap-2 rounded-full border px-6 py-3 text-[14px] font-bold transition-transform hover:-translate-y-0.5"
                style={{
                  backgroundColor: C.ctaBg,
                  color: C.ctaText,
                  borderColor: C.ctaBorder,
                  boxShadow: C.ctaShadow,
                }}
              >
                Enter 3D Lab
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>

              <Link
                href="/plant"
                className="glass focus-ring hover-band inline-flex items-center gap-2 rounded-full border px-5 py-3 text-[14px] font-bold"
                style={{ color: C.accentPrimary, borderColor: C.chipBorder }}
              >
                <Layers className="h-4 w-4" aria-hidden="true" />
                Connected Plant
              </Link>

              <Link
                href="/lab?mode=autopsy"
                className="glass focus-ring hover-band inline-flex items-center gap-2 rounded-full px-5 py-3 text-[14px] font-bold"
                style={{ color: C.textPrimary }}
              >
                <Wrench className="h-4 w-4" aria-hidden="true" />
                Column Autopsy
              </Link>
            </motion.div>

            {/* Direct mode jumps */}
            <motion.div
              {...reveal(0.17)}
              className="mt-5 flex flex-wrap items-center gap-3.5 text-[12.5px]"
              style={{ color: C.textMuted }}
            >
              <Link href="/lab?mode=guide" className="hover:underline" style={{ color: C.textSecondary }}>
                5 Guided Chapters →
              </Link>
              <span aria-hidden="true">·</span>
              <Link href="/lab?mode=quiz" className="hover:underline" style={{ color: C.textSecondary }}>
                Mastery Quiz →
              </Link>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                <FlaskConical className="h-3 w-3" aria-hidden="true" />
                <i className="italic">x</i>
                <sub className="text-[0.74em]">D</sub> {(baseline.xD * 100).toFixed(1)}% · {baseline.inputs.stages} stages
              </span>
            </motion.div>

            <motion.p
              {...reveal(0.185)}
              className="mt-2.5 flex items-center gap-1.5 font-mono text-[10.5px] md:hidden"
              style={{ color: C.textMuted }}
            >
              <Laptop className="h-3 w-3 shrink-0" style={{ color: C.accentPrimary }} aria-hidden="true" />
              Best experienced on a laptop or desktop · Mobile Eco 3D enabled
            </motion.p>
          </div>

          {/* Right Column: 0ms Photorealistic Backdrop + Persistent Live WebGL Stage */}
          <motion.div {...reveal(0.06)} className="lg:col-span-7">
            <div
              ref={stageBoxRef}
              className="glass-strong relative h-[340px] w-full overflow-hidden rounded-[26px] sm:h-[470px] lg:h-[545px]"
              aria-label="Interactive 3D distillation column preview"
            >
              {/* Top specular hairline sheen */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 z-30 h-px opacity-80"
                style={{
                  background:
                    'linear-gradient(90deg, transparent 6%, rgba(255, 255, 255, 0.55) 50%, transparent 94%)',
                }}
              />

              <CoverColumnBackdrop ready={stageReady} />

              <div className="relative z-10 h-full w-full">
                {mountStage && (
                  <PersistentStageViewport
                    model={DISTILLATION_MODEL_ENTRY}
                    preview
                    paused={!stageInView || !tabVisible}
                    hideDefaultLoader
                    onReady={() => setStageReadyLocal(true)}
                    shellMode="cutaway"
                    colorMode="composition"
                    distillState={distillState}
                    cameraPresets={HERO_OVERVIEW_PRESET}
                    activePresetId="overview"
                    spin={!hideHud}
                  />
                )}
              </div>

              {!hideHud && (
                <>
                  {/* Top-left floating unit tag */}
                  <div className="pointer-events-none absolute left-4 top-4 z-20">
                    <div
                      className="glass inline-flex items-center gap-2 rounded-full px-3 py-1 font-mono text-[10px] font-bold tracking-[0.14em]"
                      style={{ color: C.textPrimary }}
                    >
                      <span
                        className="bd-pulse h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: C.accentPrimary }}
                        aria-hidden="true"
                      />
                      T-101 · CUTAWAY
                    </div>
                  </div>

                  {/* Minimal bottom HUD telemetry bar */}
                  <div className="pointer-events-none absolute inset-x-4 bottom-4 z-20 flex flex-wrap items-center justify-between gap-2">
                    {isMobile && !mountStage ? (
                      <button
                        type="button"
                        onClick={() => setUserRequested3d(true)}
                        className="glass-strong focus-ring hover-band pointer-events-auto inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-mono text-[10.5px] font-bold tracking-[0.11em]"
                        style={{ color: C.accentPrimary, borderColor: C.chipBorder }}
                      >
                        <Box className="h-3.5 w-3.5" aria-hidden="true" />
                        TAP FOR LIVE 3D
                      </button>
                    ) : (
                      <div
                        className="glass rounded-full px-3 py-1 font-mono text-[10.5px] font-bold tracking-[0.12em]"
                        style={{ color: C.textSecondary }}
                      >
                        FEATURED LIVE UNIT · DRAG TO ORBIT
                      </div>
                    )}
                    <div
                      className="glass rounded-full px-3 py-1 font-mono text-[10.5px] font-bold"
                      style={{ color: C.textPrimary }}
                    >
                      <i className="italic">x</i>
                      <sub className="text-[0.74em]">D</sub> {(baseline.xD * 100).toFixed(1)}% ·{' '}
                      <i className="italic">x</i>
                      <sub className="text-[0.74em]">B</sub> {(baseline.xB * 100).toFixed(2)}%
                    </div>
                  </div>
                </>
              )}
            </div>
          </motion.div>
        </div>

        {/* Modular Equipment Bay Strip */}
        <section aria-label="ProcessX Equipment Bay">
          <div className="mb-2.5 flex items-center justify-between px-1">
            <span className="font-mono text-[10.5px] font-bold tracking-[0.16em]" style={{ color: C.textMuted }}>
              EQUIPMENT BAY · CONNECTED PLANT &amp; STANDALONE LABS
            </span>
            <span className="hidden font-mono text-[10.5px] sm:inline" style={{ color: C.textMuted }}>
              1:1 METRIC RIGS · WEBXR READY
            </span>
          </div>

          {/* Featured Connected Plant Showcase Card */}
          <SpotlightCard
            beam
            accentRgb="16, 185, 129"
            className="mb-4"
            style={{ borderRadius: '20px' }}
          >
            <Link
              href="/plant"
              data-testid="cover-connected-plant-card"
              className="focus-ring flex flex-col justify-between gap-4 p-5 lg:flex-row lg:items-center lg:gap-6"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[9.5px] font-bold tracking-[0.12em]"
                    style={{
                      borderColor: C.chipBorder,
                      backgroundColor: C.chipBg,
                      color: C.statusSuccess,
                    }}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: C.statusSuccess }}
                      aria-hidden="true"
                    />
                    LIVE · CONNECTED PLANT
                  </span>
                  <span
                    className="rounded-full border px-2.5 py-0.5 font-mono text-[9.5px] font-bold tracking-[0.1em]"
                    style={{
                      borderColor: C.glassBorder,
                      backgroundColor: C.bgElevated,
                      color: C.accentPrimary,
                    }}
                  >
                    COUPLED 3-UNIT TRAIN
                  </span>
                </div>

                <h2
                  className="font-display mt-2 text-[1.4rem] font-medium leading-tight sm:text-[1.6rem]"
                  style={{ color: C.textPrimary }}
                >
                  Propylene Glycol Process Train
                </h2>

                <p className="mt-1 max-w-[680px] text-[13px] leading-relaxed" style={{ color: C.textSecondary }}>
                  Real-time coupled mass &amp; energy simulation across all three rigs — inject upstream
                  fouling or reactor upsets and watch cascades propagate live down the train.
                </p>

                <div className="mt-3 flex flex-wrap items-center gap-1.5 font-mono text-[10px] font-bold">
                  {[
                    ['S-1', 'Feed'],
                    ['R-100', 'CSTR'],
                    ['E-100', 'Cooler'],
                    ['T-101', 'Column'],
                    ['PG', 'Product'],
                  ].map(([tag, name], idx) => (
                    <div key={tag} className="flex items-center gap-1.5">
                      {idx > 0 && (
                        <ArrowRight className="h-3 w-3 shrink-0" style={{ color: C.textMuted }} aria-hidden="true" />
                      )}
                      <span
                        className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5"
                        style={{
                          borderColor: tag.startsWith('R-') || tag.startsWith('E-') || tag.startsWith('T-') ? C.chipBorder : C.glassBorder,
                          backgroundColor: C.bgElevated,
                          color: tag === 'PG' ? C.statusSuccess : C.textPrimary,
                        }}
                      >
                        <span style={{ color: tag.startsWith('R-') || tag.startsWith('E-') || tag.startsWith('T-') ? C.accentPrimary : C.textMuted }}>
                          {tag}
                        </span>
                        <span className="font-sans text-[10.5px] font-medium" style={{ color: C.textSecondary }}>
                          {name}
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex shrink-0 items-center lg:pl-2">
                <span
                  className="inline-flex items-center gap-2 rounded-full border px-5 py-2.5 font-mono text-[11px] font-extrabold tracking-[0.08em] transition-transform group-hover:translate-x-0.5"
                  style={{
                    borderColor: C.ctaBorder,
                    backgroundColor: C.ctaBg,
                    color: C.ctaText,
                    boxShadow: C.ctaShadow,
                  }}
                >
                  <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                  LAUNCH CONNECTED PLANT
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </div>
            </Link>
          </SpotlightCard>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {EQUIPMENT_REGISTRY.map((item) => {
              const isLive = item.status === 'live';
              const isNext = item.status === 'next';
              const statusColor = isLive
                ? C.statusSuccess
                : isNext
                  ? C.statusRunning
                  : C.textMuted;
              const accentRgb = isLive
                ? '245, 158, 11'
                : isNext
                  ? '56, 189, 248'
                  : '148, 163, 184';

              return (
                <SpotlightCard
                  key={item.id}
                  beam={isLive}
                  accentRgb={accentRgb}
                  className="h-full"
                  style={{ borderRadius: '18px' }}
                >
                  <Link
                    href={item.href}
                    className="focus-ring flex h-full flex-col justify-between p-4"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="font-mono text-[11px] font-extrabold tracking-[0.12em]"
                          style={{ color: C.textPrimary }}
                        >
                          {item.tag}
                        </span>
                        <span
                          className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[9.5px] font-bold tracking-[0.12em]"
                          style={{
                            borderColor: isLive ? C.chipBorder : C.glassBorder,
                            backgroundColor: isLive ? C.chipBg : C.bgElevated,
                            color: statusColor,
                          }}
                        >
                          {isLive ? (
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: C.statusSuccess }}
                              aria-hidden="true"
                            />
                          ) : isNext ? (
                            <Layers className="h-2.5 w-2.5" aria-hidden="true" />
                          ) : (
                            <Glasses className="h-2.5 w-2.5" aria-hidden="true" />
                          )}
                          {item.statusLabel}
                        </span>
                      </div>

                      <h2
                        className="font-display mt-2 text-[1.15rem] font-medium leading-snug"
                        style={{ color: C.textPrimary }}
                      >
                        {item.name}
                      </h2>

                      <p className="mt-1 text-[12.5px] leading-relaxed" style={{ color: C.textSecondary }}>
                        <MathText text={`${item.systemSummary} · ${item.physicsSummary}`} />
                      </p>
                    </div>

                    <div
                      className="mt-3 flex items-center justify-between border-t pt-2.5 font-mono text-[10.5px] font-bold tracking-wider"
                      style={{ borderColor: C.glassBorder, color: isLive ? C.accentPrimary : C.textMuted }}
                    >
                      <span>{isLive ? 'OPEN 3D LAB' : 'VIEW MODULE SPEC'}</span>
                      <ArrowRight
                        className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </div>
                  </Link>
                </SpotlightCard>
              );
            })}
          </div>
        </section>
      </main>

      <FeedbackModal
        isOpen={feedbackOpen}
        onClose={() => setFeedbackOpen(false)}
        equipmentTag="PROCESSX"
      />
    </div>
  );
}
