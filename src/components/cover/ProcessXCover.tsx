'use client';

import { startTransition, useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { ArrowDown, ArrowRight, Box, Github, MessageSquare, Mic } from 'lucide-react';
import { ProcessXMark, ProcessXName } from '@/components/brand/ProcessXMark';
import { FeedbackModal } from '@/components/feedback/FeedbackModal';
import { ThemeToggle } from '@/components/ThemeToggle';
import { usePersistentStageReady } from '@/components/three/PersistentStageProvider';
import { EQUIPMENT_REGISTRY } from '@/lib/arena/equipmentRegistry';
import {
  type CoverCase,
  type CoverStats,
  HERO_FRAME_QUERIES,
  type HeroFrame,
  STORY_STEPS,
  type StoryStepId,
} from '@/lib/cover/story';
import { C } from '@/lib/design/tokens';
import { useDeviceGraphicsProfile } from '@/lib/three/deviceProfile';

const HeroStage = dynamic(() => import('./HeroStage'), { ssr: false, loading: () => null });

const REPO_URL = 'https://github.com/I-PHEN/FlowSheet';

// Labs are listed in the order the feed travels through the plant.
const PROCESS_ORDER = ['R-100', 'E-100', 'T-101'];

const fmt = (n: number, digits = 0) =>
  n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });

interface StoryCopy {
  id: Exclude<StoryStepId, 'overview'>;
  tag: string;
  unit: string;
  title: string;
  body: string;
  stat: (s: CoverStats) => string;
}

const STORY_COPY: StoryCopy[] = [
  {
    id: 'r100',
    tag: 'R-100',
    unit: 'Jacketed CSTR',
    title: 'It starts with a reaction.',
    body: 'Propylene oxide and water react inside a 2.5 m³ jacketed vessel. The reaction releases heat, and the cooling jacket has to carry it away fast enough to stay stable.',
    stat: (s) => `${fmt(s.conversionPct, 1)}% conversion at ${fmt(s.reactorTempC, 1)} °C`,
  },
  {
    id: 'e100',
    tag: 'E-100',
    unit: 'Shell & tube exchanger',
    title: 'The heat has to go somewhere.',
    body: 'The hot product runs through 128 copper tubes while cooling water flows around them. Foul those tubes and every unit downstream feels it.',
    stat: (s) => `${fmt(s.dutyKW)} kW removed · leaves at ${fmt(s.coolerOutC, 1)} °C`,
  },
  {
    id: 't101',
    tag: 'T-101',
    unit: 'Distillation column',
    title: 'Then the column pulls it apart.',
    body: 'Sieve trays separate propylene glycol from what is left. Push too much vapour up the column and the trays flood.',
    stat: (s) => `${fmt(s.pgKgH)} kg/h of glycol · trays at ${fmt(s.floodPct)}% of flooding`,
  },
];

const PROVENANCE = [
  {
    label: 'Literature',
    body: 'Physical constants and correlations cited to their textbooks and papers.',
  },
  {
    label: 'First principles',
    body: 'Mass, energy and equilibrium solved live, so changes ripple through honestly.',
  },
  {
    label: 'Idealised',
    body: 'Where a model simplifies, the assumption is stated next to the number.',
  },
];

const SEVERITY_COLOR: Record<CoverCase['severity'], string> = {
  critical: C.statusError,
  high: C.statusWarning,
  moderate: C.statusRunning,
};

/**
 * Pre-rendered frames of the live stage. They are CSS backgrounds so only the
 * frame for the current theme and screen shape is downloaded (see globals.css).
 * The opening frame is always present; the rest are armed after page load.
 */
function Poster({ step, active, armed }: { step: StoryStepId; active: boolean; armed: boolean }) {
  return (
    <div
      className={`px-poster absolute inset-0 transition-opacity duration-500 ease-out ${
        armed ? `px-poster-${step}` : ''
      } ${active ? 'opacity-100' : 'opacity-0'}`}
    />
  );
}

export function ProcessXCover({ stats, cases }: { stats: CoverStats; cases: CoverCase[] }) {
  const persistentReady = usePersistentStageReady();
  const { isMobile, isConstrained } = useDeviceGraphicsProfile();

  const [step, setStep] = useState<StoryStepId>('overview');
  const [focusNonce, setFocusNonce] = useState(0);
  const [desktopIdleReady, setDesktopIdleReady] = useState(false);
  const [userRequested3d, setUserRequested3d] = useState(false);
  const [stageReady, setStageReady] = useState(false);
  const [storyInView, setStoryInView] = useState(true);
  const [tabVisible, setTabVisible] = useState(true);
  const [scrolled, setScrolled] = useState(false);
  const [hideHud, setHideHud] = useState(false);
  const [frame, setFrame] = useState<HeroFrame>('wide');
  const [postersArmed, setPostersArmed] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  const storyRef = useRef<HTMLElement>(null);
  const stepRefs = useRef<Partial<Record<StoryStepId, HTMLElement | null>>>({});

  // ?hud=0 (poster capture) always mounts the live stage, whatever the screen size.
  const mountStage = persistentReady || (!isMobile && desktopIdleReady) || userRequested3d || hideHud;
  const showLive = mountStage && stageReady;

  // Desktop: the poster is a pixel-matched frame of the live stage, so the 3D can
  // wait until the visitor first moves, scrolls or types (or ~3 s pass). That
  // keeps the main thread free while the headline and buttons become usable.
  useEffect(() => {
    const hud = window.requestAnimationFrame(() => {
      if (new URLSearchParams(window.location.search).get('hud') === '0') setHideHud(true);
    });
    if (isMobile || persistentReady) return () => window.cancelAnimationFrame(hud);

    let cancelled = false;
    let started = false;
    let idleId: number | null = null;
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    const INTENT_EVENTS = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'] as const;
    const boot = () => {
      if (cancelled) return;
      const dark = document.documentElement.classList.contains('dark');
      void import('@/lib/three/pbr')
        .then((m) => m.prewarmIndustrialTextures(dark))
        .catch(() => undefined)
        .finally(() => {
          if (!cancelled) startTransition(() => setDesktopIdleReady(true));
        });
    };
    const start = () => {
      if (started) return;
      started = true;
      for (const ev of INTENT_EVENTS) window.removeEventListener(ev, start);
      window.clearTimeout(timer);
      if (typeof win.requestIdleCallback === 'function') {
        idleId = win.requestIdleCallback(boot, { timeout: 600 });
      } else {
        boot();
      }
    };
    for (const ev of INTENT_EVENTS) window.addEventListener(ev, start, { passive: true, once: true });
    const timer = window.setTimeout(start, 3000);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(hud);
      window.clearTimeout(timer);
      for (const ev of INTENT_EVENTS) window.removeEventListener(ev, start);
      if (idleId !== null && typeof win.cancelIdleCallback === 'function') win.cancelIdleCallback(idleId);
    };
  }, [isMobile, persistentReady]);

  // Framing follows the layout: below lg the copy sits at the bottom of the
  // screen, and squarer landscape screens give the copy more of the width.
  useEffect(() => {
    const portraitMq = window.matchMedia(HERO_FRAME_QUERIES.portrait);
    const narrowMq = window.matchMedia(HERO_FRAME_QUERIES.narrow);
    const sync = () => {
      setFrame(portraitMq.matches ? 'portrait' : narrowMq.matches ? 'narrow' : 'wide');
      setFocusNonce((n) => n + 1);
    };
    sync();
    portraitMq.addEventListener('change', sync);
    narrowMq.addEventListener('change', sync);

    // Later story frames only matter once the opening frame is on screen.
    const arm = () => setPostersArmed(true);
    let armTimer: number | null = null;
    const onLoad = () => {
      armTimer = window.setTimeout(arm, 300);
    };
    if (document.readyState === 'complete') onLoad();
    else window.addEventListener('load', onLoad, { once: true });

    return () => {
      portraitMq.removeEventListener('change', sync);
      narrowMq.removeEventListener('change', sync);
      window.removeEventListener('load', onLoad);
      if (armTimer !== null) window.clearTimeout(armTimer);
    };
  }, []);

  // Which story step sits on the centre line of the viewport drives the camera.
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const id = (entry.target as HTMLElement).dataset.step as StoryStepId | undefined;
          if (!id) continue;
          setStep((prev) => {
            if (prev !== id) setFocusNonce((n) => n + 1);
            return id;
          });
        }
      },
      { rootMargin: '-48% 0px -48% 0px' },
    );
    for (const id of STORY_STEPS) {
      const el = stepRefs.current[id];
      if (el) obs.observe(el);
    }
    return () => obs.disconnect();
  }, []);

  // Pause rendering when the story is off-screen or the tab is hidden.
  useEffect(() => {
    const el = storyRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(([e]) => e && setStoryInView(e.isIntersecting), {
      threshold: 0,
    });
    obs.observe(el);
    const onVis = () => setTabVisible(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', onVis);
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      obs.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  const onStageReady = useCallback(() => setStageReady(true), []);

  const scrollToStep = (id: StoryStepId) => {
    stepRefs.current[id]?.scrollIntoView({ block: 'center' });
  };

  const liveLabs = EQUIPMENT_REGISTRY.filter((e) => e.status === 'live').sort(
    (a, b) => PROCESS_ORDER.indexOf(a.tag) - PROCESS_ORDER.indexOf(b.tag),
  );
  const nextLab = EQUIPMENT_REGISTRY.find((e) => e.status !== 'live');

  return (
    <div className="relative min-h-dvh" style={{ backgroundColor: C.bgBase, color: C.textPrimary }}>
      <a
        href="#main"
        className="focus-ring sr-only z-50 rounded-full px-4 py-2 focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
        style={{ backgroundColor: C.ctaBg, color: C.ctaText }}
      >
        Skip to content
      </a>

      {/* Header */}
      <header
        className={`fixed inset-x-0 top-0 z-40 border-b transition-[background-color,border-color,backdrop-filter] duration-300 ${
          hideHud ? 'hidden' : ''
        } ${scrolled ? 'px-header-scrolled' : 'border-transparent'}`}
      >
        <div className="mx-auto flex w-full max-w-[1320px] items-center justify-between px-5 py-3.5 sm:px-8">
          <Link href="/" className="focus-ring flex items-center gap-2.5 rounded-lg" aria-label="ProcessX home">
            <ProcessXMark size={28} />
            <span className="font-display text-[1.55rem] font-medium leading-none tracking-tight">
              <ProcessXName />
            </span>
          </Link>
          <nav className="flex items-center gap-1.5 sm:gap-2" aria-label="Primary">
            <a href="#labs" className="px-nav-link focus-ring hidden sm:inline-flex">
              Labs
            </a>
            <Link href="/plant" className="px-nav-link focus-ring hidden sm:inline-flex">
              Plant
            </Link>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="px-nav-link focus-ring hidden md:inline-flex"
            >
              <Github className="h-4 w-4" aria-hidden="true" />
              GitHub
            </a>
            <button
              type="button"
              onClick={() => setFeedbackOpen(true)}
              className="px-icon-btn focus-ring"
              aria-label="Send feedback"
              title="Send feedback"
            >
              <MessageSquare className="h-4 w-4" aria-hidden="true" />
            </button>
            <ThemeToggle />
            <Link href="/plant" className="px-btn-primary focus-ring ml-1 hidden px-4 py-2 text-[13px] lg:inline-flex">
              Enter the lab
            </Link>
          </nav>
        </div>
      </header>

      <main id="main">
        {/* Story: one pinned stage, copy scrolls past it */}
        <section ref={storyRef} id="journey" aria-label="A tour of the connected plant" className="relative">
          <div className="sticky top-0 h-[100svh] w-full overflow-hidden" aria-hidden="true">
            <div className="absolute inset-0 bg-[#B7C4D4] dark:bg-[#0E131B]" />
            <div className={`absolute inset-0 transition-opacity duration-700 ease-out ${showLive ? 'opacity-0' : 'opacity-100'}`}>
              {STORY_STEPS.map((id) => (
                <Poster key={id} step={id} active={step === id} armed={id === 'overview' || postersArmed} />
              ))}
            </div>
            <div className="absolute inset-0">
              {mountStage && (
                <HeroStage
                  step={step}
                  focusNonce={focusNonce}
                  frame={frame}
                  paused={!storyInView || !tabVisible}
                  lowPower={isConstrained}
                  onReady={onStageReady}
                />
              )}
            </div>
            {!hideHud && <div className="px-stage-scrim pointer-events-none absolute inset-0" />}
          </div>

          <div className={`relative z-10 -mt-[100svh] ${hideHud ? 'invisible' : ''}`}>
            {/* 1 · First screen */}
            <div
              ref={(el) => {
                stepRefs.current.overview = el;
              }}
              data-step="overview"
              className="pointer-events-none relative mx-auto flex min-h-[100svh] w-full max-w-[1320px] items-end px-5 pb-16 pt-28 sm:px-8 lg:items-center lg:pb-0"
            >
              {/* Phones and tablets get the frame first; the live stage is one tap away. */}
              {isMobile && !mountStage && (
                <button
                  type="button"
                  onClick={() => setUserRequested3d(true)}
                  className="px-btn-secondary focus-ring pointer-events-auto absolute right-5 top-[4.75rem] px-3.5 py-1.5 text-[12.5px] sm:right-8"
                >
                  <Box className="h-3.5 w-3.5" aria-hidden="true" />
                  Load live 3D
                </button>
              )}
              <div className="pointer-events-auto max-w-[560px]">
                <p className="px-rise font-mono text-[11px] font-semibold uppercase tracking-[0.18em]" style={{ color: C.textMuted }}>
                  Interactive 3D chemical engineering lab
                </p>
                <h1 className="px-rise px-delay-1 font-display mt-4 text-[3.1rem] font-medium leading-[0.98] tracking-[-0.03em] sm:text-[4.4rem] xl:text-[5.2rem]">
                  See inside
                  <br />
                  <span className="italic" style={{ color: C.accentPrimary }}>
                    the plant.
                  </span>
                </h1>
                <p className="px-rise px-delay-2 mt-6 max-w-[470px] text-[16.5px] leading-relaxed sm:text-[17.5px]" style={{ color: C.textSecondary }}>
                  Cut open a reactor, a heat exchanger and a distillation column. Run real physics, break
                  them on purpose, and let <span style={{ color: C.textPrimary }}>Gibbs</span>, your AI
                  tutor, talk you through what happened.
                </p>
                <div className="px-rise px-delay-3 mt-8 flex flex-wrap items-center gap-3">
                  <Link href="/plant" className="px-btn-primary focus-ring px-6 py-3 text-[15px]">
                    Enter the lab
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <a href="#step-r100" className="px-btn-secondary focus-ring px-5 py-3 text-[15px]">
                    Watch the plant run
                    <ArrowDown className="h-4 w-4" aria-hidden="true" />
                  </a>
                </div>
                <p className="px-rise px-delay-4 mt-7 text-[13px]" style={{ color: C.textMuted }}>
                  Peng–Robinson · Bell–Delaware · Van Heerden — every number traced to its source.
                </p>
              </div>
            </div>

            {/* 2–4 · The journey through the plant */}
            {STORY_COPY.map((s, i) => (
              <div
                key={s.id}
                id={`step-${s.id}`}
                ref={(el) => {
                  stepRefs.current[s.id] = el;
                }}
                data-step={s.id}
                className="pointer-events-none mx-auto flex min-h-[100svh] w-full max-w-[1320px] items-end px-5 pb-10 sm:px-8 lg:items-center lg:pb-0"
              >
                <article className="px-story-card px-reveal pointer-events-auto w-full max-w-[440px] rounded-[22px] p-6 sm:p-7">
                  <div className="flex items-center gap-2 font-mono text-[11px] font-semibold tracking-[0.14em]">
                    <span style={{ color: C.accentPrimary }}>{s.tag}</span>
                    <span style={{ color: C.textMuted }}>·</span>
                    <span className="uppercase" style={{ color: C.textMuted }}>
                      {s.unit}
                    </span>
                    <span className="ml-auto" style={{ color: C.textMuted }}>
                      {i + 1}/3
                    </span>
                  </div>
                  <h2 className="font-display mt-3 text-[2rem] font-medium leading-[1.08] tracking-[-0.02em] sm:text-[2.35rem]">
                    {s.title}
                  </h2>
                  <p className="mt-3 text-[15.5px] leading-relaxed" style={{ color: C.textSecondary }}>
                    {s.body}
                  </p>
                  <div className="mt-5 flex items-center gap-2 border-t pt-4 text-[13.5px]" style={{ borderColor: C.glassBorder }}>
                    <span className="bd-pulse h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: C.statusSuccess }} aria-hidden="true" />
                    <span className="font-mono" style={{ color: C.textPrimary }}>
                      {s.stat(stats)}
                    </span>
                  </div>
                  {s.id === 't101' && (
                    <Link href="/plant" className="px-btn-primary focus-ring mt-6 px-5 py-2.5 text-[14px]">
                      Run the plant yourself
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  )}
                </article>
              </div>
            ))}
          </div>

          {/* Step rail */}
          {!hideHud && (
            <nav
              aria-label="Story steps"
              className="pointer-events-none absolute inset-y-0 right-5 z-20 hidden lg:block xl:right-8"
            >
              <div className="pointer-events-auto sticky top-1/2 flex -translate-y-1/2 flex-col items-end gap-3">
                {STORY_STEPS.map((id) => {
                  const label = id === 'overview' ? 'Plant' : STORY_COPY.find((s) => s.id === id)?.tag;
                  const active = step === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => scrollToStep(id)}
                      className="focus-ring group flex items-center gap-2.5 rounded-full py-1 pl-2"
                      aria-current={active ? 'step' : undefined}
                    >
                      <span
                        className="font-mono text-[11px] font-semibold tracking-[0.12em] transition-opacity duration-200"
                        style={{ color: active ? C.textPrimary : C.textMuted, opacity: active ? 1 : 0.7 }}
                      >
                        {label}
                      </span>
                      <span
                        className="h-2 rounded-full transition-[width,background-color] duration-300 ease-out"
                        style={{
                          width: active ? 22 : 8,
                          backgroundColor: active ? C.accentPrimary : C.glassBorder,
                        }}
                      />
                    </button>
                  );
                })}
              </div>
            </nav>
          )}
        </section>

        {/* 5 · Break it on purpose */}
        <section aria-labelledby="autopsy-title" className="px-section">
          <div className="mx-auto grid w-full max-w-[1320px] gap-10 px-5 sm:px-8 lg:grid-cols-12">
            <div className="px-reveal lg:col-span-5">
              <p className="px-kicker">Autopsy mode</p>
              <h2 id="autopsy-title" className="px-h2">
                Break it <span className="italic" style={{ color: C.accentPrimary }}>on purpose.</span>
              </h2>
              <p className="px-lead">
                Every lab hides real faults. Read the symptoms, find the cause, then rescue the plant before
                the alarms take over. It is the plant trip you can afford to cause.
              </p>
              <Link href="/plant" className="px-btn-secondary focus-ring mt-7 px-5 py-2.5 text-[14px]">
                Try an autopsy
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
            <ul className="grid gap-3 lg:col-span-7">
              {cases.map((c) => (
                <li key={c.id} className="px-panel px-reveal rounded-[18px] p-5">
                  <div className="flex items-center gap-2 font-mono text-[11px] font-semibold tracking-[0.12em]">
                    <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: SEVERITY_COLOR[c.severity] }} aria-hidden="true" />
                    <span style={{ color: SEVERITY_COLOR[c.severity] }} className="uppercase">
                      {c.severity}
                    </span>
                    <span style={{ color: C.textMuted }}>· {c.caseNumber}</span>
                  </div>
                  <h3 className="mt-2 text-[16px] font-semibold leading-snug">{c.title}</h3>
                  <p className="mt-1.5 text-[14px] leading-relaxed" style={{ color: C.textSecondary }}>
                    {c.symptom}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* 6 · Meet Gibbs */}
        <section aria-labelledby="gibbs-title" className="px-section">
          <div className="mx-auto grid w-full max-w-[1320px] items-center gap-10 px-5 sm:px-8 lg:grid-cols-12">
            <div className="px-reveal lg:order-2 lg:col-span-5 lg:col-start-8">
              <p className="px-kicker">Gibbs</p>
              <h2 id="gibbs-title" className="px-h2">
                A tutor that can <span className="italic" style={{ color: C.accentPrimary }}>see the plant.</span>
              </h2>
              <p className="px-lead">
                Ask out loud or type. Gibbs reads the live simulation, turns the camera to the part that
                matters, and explains the engineering in plain words.
              </p>
            </div>
            <figure className="px-panel px-reveal rounded-[22px] p-5 sm:p-6 lg:order-1 lg:col-span-6">
              <div className="flex justify-end">
                <p className="max-w-[85%] rounded-[16px] rounded-br-[6px] px-4 py-3 text-[14.5px] leading-relaxed" style={{ backgroundColor: C.chipBg, color: C.textPrimary }}>
                  I fouled E-100 and now T-101 is flooding. Why?
                </p>
              </div>
              <div className="mt-4 flex gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border" style={{ borderColor: C.chipBorder, color: C.accentPrimary }}>
                  <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <div className="text-[14.5px] leading-relaxed" style={{ color: C.textSecondary }}>
                  <p className="font-mono text-[11px] font-semibold tracking-[0.12em]" style={{ color: C.textPrimary }}>
                    GIBBS
                  </p>
                  <p className="mt-1">
                    Fouling lowered E-100&apos;s heat-transfer coefficient, so stream S-3 now reaches the column
                    hotter and partly vaporised. That extra vapour loads the rectifying trays past 93% of
                    flooding. Clean the exchanger or raise the cooling-water flow to bring S-3 back down.
                  </p>
                </div>
              </div>
              <figcaption className="mt-5 border-t pt-3 text-[12.5px]" style={{ borderColor: C.glassBorder, color: C.textMuted }}>
                Example exchange based on autopsy case P-01.
              </figcaption>
            </figure>
          </div>
        </section>

        {/* 7 · Built on real engineering */}
        <section aria-labelledby="engineering-title" className="px-section">
          <div className="mx-auto w-full max-w-[1320px] px-5 sm:px-8">
            <div className="px-reveal max-w-[640px]">
              <p className="px-kicker">Under the hood</p>
              <h2 id="engineering-title" className="px-h2">
                Built on real <span className="italic" style={{ color: C.accentPrimary }}>engineering.</span>
              </h2>
              <p className="px-lead">
                Every number on screen comes from a first-principles solver, and every constant points back
                to where it came from.
              </p>
            </div>
            <div className="mt-10 grid gap-3 md:grid-cols-3">
              {liveLabs.map((e) => (
                <div key={e.id} className="px-panel px-reveal rounded-[18px] p-5">
                  <p className="font-mono text-[11px] font-semibold tracking-[0.14em]" style={{ color: C.accentPrimary }}>
                    {e.tag}
                  </p>
                  <h3 className="mt-2 text-[16px] font-semibold">{e.shortTitle}</h3>
                  <p className="mt-1.5 text-[14px] leading-relaxed" style={{ color: C.textSecondary }}>
                    {e.physicsSummary}
                  </p>
                </div>
              ))}
            </div>
            <dl className="mt-3 grid gap-3 md:grid-cols-3">
              {PROVENANCE.map((p) => (
                <div key={p.label} className="px-reveal rounded-[18px] border p-5" style={{ borderColor: C.glassBorder }}>
                  <dt className="text-[14px] font-semibold">{p.label}</dt>
                  <dd className="mt-1 text-[14px] leading-relaxed" style={{ color: C.textSecondary }}>
                    {p.body}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* 8 · Labs */}
        <section id="labs" aria-labelledby="labs-title" className="px-section scroll-mt-20">
          <div className="mx-auto w-full max-w-[1320px] px-5 sm:px-8">
            <div className="px-reveal flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="px-kicker">The labs</p>
                <h2 id="labs-title" className="px-h2">
                  Pick a unit. <span className="italic" style={{ color: C.accentPrimary }}>Open it up.</span>
                </h2>
              </div>
              {nextLab && (
                <p className="text-[13px]" style={{ color: C.textMuted }}>
                  Next: {nextLab.shortTitle}
                </p>
              )}
            </div>
            <div className="mt-8 grid gap-3 md:grid-cols-2 lg:grid-cols-4">
              <Link href="/plant" className="px-lab-card px-lab-card-featured focus-ring px-reveal rounded-[20px] p-5 md:col-span-2 lg:col-span-1 lg:row-span-1">
                <p className="font-mono text-[11px] font-semibold tracking-[0.14em]" style={{ color: C.statusSuccess }}>
                  CONNECTED PLANT
                </p>
                <h3 className="font-display mt-3 text-[1.45rem] font-medium leading-tight">Propylene glycol train</h3>
                <p className="mt-2 text-[14px] leading-relaxed" style={{ color: C.textSecondary }}>
                  All three units coupled live. Upset one and watch the cascade travel downstream.
                </p>
                <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold" style={{ color: C.accentPrimary }}>
                  Open the plant <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </span>
              </Link>
              {liveLabs.map((e) => (
                <Link key={e.id} href={e.href} className="px-lab-card focus-ring px-reveal rounded-[20px] p-5">
                  <p className="font-mono text-[11px] font-semibold tracking-[0.14em]" style={{ color: C.accentPrimary }}>
                    {e.tag}
                  </p>
                  <h3 className="font-display mt-3 text-[1.45rem] font-medium leading-tight">{e.shortTitle}</h3>
                  <p className="mt-2 text-[14px] leading-relaxed" style={{ color: C.textSecondary }}>
                    {e.systemSummary}
                  </p>
                  <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold" style={{ color: C.textPrimary }}>
                    Open lab <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t" style={{ borderColor: C.glassBorder }}>
        <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-6 px-5 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <div className="flex items-center gap-2.5">
            <ProcessXMark size={24} />
            <span className="font-display text-xl font-medium">
              <ProcessXName />
            </span>
            <span className="ml-2 text-[13px]" style={{ color: C.textMuted }}>
              See inside the plant.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px]" style={{ color: C.textSecondary }}>
            <a href="#labs" className="focus-ring rounded hover:underline">
              Labs
            </a>
            <Link href="/plant" className="focus-ring rounded hover:underline">
              Connected plant
            </Link>
            <a href={REPO_URL} target="_blank" rel="noreferrer" className="focus-ring rounded hover:underline">
              Source on GitHub
            </a>
            <button type="button" onClick={() => setFeedbackOpen(true)} className="focus-ring rounded hover:underline">
              Send feedback
            </button>
          </div>
        </div>
      </footer>

      <FeedbackModal isOpen={feedbackOpen} onClose={() => setFeedbackOpen(false)} equipmentTag="Cover" />
    </div>
  );
}
