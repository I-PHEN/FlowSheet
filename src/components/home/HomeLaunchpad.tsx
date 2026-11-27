'use client';

/**
 * HomeLaunchpad — centered focal hero for Flowsheet.
 *
 * Hierarchy: confident headline -> focal `glass-strong` AI Studio prompt box ->
 * glass starter pills -> three equal-height capability cards (3D Lab, AI Studio, Curriculum).
 */

import { useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, BookOpen, Box, Cpu, Sparkles } from 'lucide-react';
import { C } from '@/lib/design/tokens';
import { SpotlightCard } from '@/components/ui/spotlight-card';

const STARTER_PROMPTS = [
  'Benzene–toluene distillation column',
  '1,000 t/d ammonia plant with recycle',
] as const;

function TowerStagePreview() {
  const trays = ['#6FAE8C', '#5E987A', '#9A9B9F', '#828388', '#6E6F74', '#5A5B60'];
  return (
    <div
      className="relative flex h-[138px] w-full items-center justify-center overflow-hidden border-b px-4"
      style={{ backgroundColor: C.cardStageBg, borderColor: C.cardStageBorder }}
    >
      <svg className="mt-2 h-full w-full max-w-[270px]" viewBox="0 0 260 124" aria-hidden="true">
        <g transform="translate(0, 8)">
          <path
            d="M 46 58 H 96 M 130 16 V 10 H 184 M 130 98 V 104 H 184"
            fill="none"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ stroke: C.accentSecondary }}
          />
          <circle cx="42" cy="58" r="5" style={{ fill: C.feed }} />
          <circle cx="187" cy="10" r="3.5" style={{ fill: C.accentPrimary }} />
          <circle cx="187" cy="104" r="3.5" style={{ fill: C.accentSecondary }} />

          <rect
            x="100"
            y="16"
            width="60"
            height="82"
            rx="18"
            strokeWidth="1.8"
            style={{ fill: C.bgElevated, stroke: C.textPrimary }}
          />
          <rect
            x="108"
            y="25"
            width="44"
            height="64"
            rx="9"
            strokeWidth="1"
            style={{ fill: C.bgBase, stroke: C.glassBorder }}
          />
          {trays.map((clr, idx) => (
            <g key={clr}>
              <line
                x1="112"
                y1={32 + idx * 10}
                x2="148"
                y2={32 + idx * 10}
                stroke={clr}
                strokeWidth="2.6"
                strokeLinecap="round"
              />
              <circle cx={121 + (idx % 3) * 8} cy={29.5 + idx * 10} r="1.4" fill={clr} opacity="0.85" />
            </g>
          ))}

          <g transform="translate(216 56)">
            <circle r="15" fill="none" stroke="var(--accent-primary)" strokeWidth="1.1" strokeDasharray="3 3" opacity="0.7" />
            <circle r="7.5" style={{ fill: C.bgElevated, stroke: C.accentPrimary }} strokeWidth="1.5" />
            <circle cx="-2.4" cy="0" r="1.2" style={{ fill: C.accentPrimary }} />
            <circle cx="0" cy="-1.5" r="1.4" style={{ fill: C.accentPrimary }} />
            <circle cx="2.4" cy="-3" r="1.2" style={{ fill: C.accentPrimary }} />
          </g>
        </g>
      </svg>

      <span
        className="absolute right-3 top-2.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold tracking-[0.08em]"
        style={{ backgroundColor: C.chipBg, borderColor: C.chipBorder, color: C.accentPrimary }}
      >
        60 FPS · ORION
      </span>
    </div>
  );
}

function AgentPipelineStagePreview() {
  const nodes = [
    { x: 26, label: 'Arch', emerald: false },
    { x: 76, label: 'Eng', emerald: false },
    { x: 126, label: 'Solve', emerald: false },
    { x: 176, label: 'Crit', emerald: false },
    { x: 226, label: 'Done', emerald: true },
  ];
  return (
    <div
      className="relative flex h-[138px] w-full items-center justify-center overflow-hidden border-b px-4"
      style={{ backgroundColor: C.cardStageBg, borderColor: C.cardStageBorder }}
    >
      <svg className="h-full w-full max-w-[270px]" viewBox="0 0 260 116" aria-hidden="true">
        <line
          x1="26"
          y1="54"
          x2="226"
          y2="54"
          strokeWidth="2"
          strokeDasharray="4 3"
          style={{ stroke: C.accentSecondary }}
        />
        <line
          x1="26"
          y1="54"
          x2="176"
          y2="54"
          strokeWidth="2.2"
          style={{ stroke: C.accentSecondary }}
        />

        {nodes.map((n, i) => (
          <g key={n.label} transform={`translate(${n.x}, 54)`}>
            <circle
              r={n.emerald ? 13 : 11}
              strokeWidth={n.emerald ? 2 : 1.5}
              style={{
                fill: C.bgElevated,
                stroke: n.emerald ? C.accentPrimary : C.accentSecondary,
              }}
            />
            <text
              x="0"
              y="3.5"
              textAnchor="middle"
              fontSize="9.5"
              fontWeight="800"
              style={{
                fill: n.emerald ? C.accentPrimary : C.textPrimary,
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              }}
            >
              {n.emerald ? '✓' : i + 1}
            </text>
            <text
              x="0"
              y="28"
              textAnchor="middle"
              fontSize="9.5"
              fontWeight="700"
              letterSpacing="0.04em"
              style={{ fill: C.textSecondary }}
            >
              {n.label}
            </text>
          </g>
        ))}
      </svg>

      <span
        className="absolute right-3 top-2.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold tracking-[0.08em]"
        style={{ backgroundColor: C.chipBg, borderColor: C.chipBorder, color: C.chipText }}
      >
        5-AGENT PR-EOS
      </span>
    </div>
  );
}

function CurriculumStagePreview() {
  return (
    <div
      className="relative flex h-[138px] w-full items-center justify-center overflow-hidden border-b px-4"
      style={{ backgroundColor: C.cardStageBg, borderColor: C.cardStageBorder }}
    >
      <svg className="h-full w-full max-w-[270px]" viewBox="0 0 260 116" aria-hidden="true">
        <path
          d="M 38 44 H 78 M 114 44 H 158 M 192 44 H 228"
          fill="none"
          strokeWidth="2.2"
          strokeLinecap="round"
          style={{ stroke: C.accentSecondary }}
        />
        <path
          d="M 176 60 V 78 H 96 V 60"
          fill="none"
          strokeWidth="1.9"
          strokeLinejoin="round"
          style={{ stroke: C.accentPrimary }}
        />
        <polygon points="96,59 92,66 100,66" style={{ fill: C.accentPrimary }} />

        <circle cx="30" cy="44" r="10" strokeWidth="1.6" style={{ fill: C.bgElevated, stroke: C.feed }} />
        <rect x="78" y="28" width="36" height="32" rx="6" strokeWidth="1.7" style={{ fill: C.bgElevated, stroke: C.textPrimary }} />
        <line x1="84" y1="39" x2="108" y2="39" strokeWidth="1.2" style={{ stroke: C.textSecondary }} />
        <line x1="84" y1="49" x2="108" y2="49" strokeWidth="1.2" style={{ stroke: C.textSecondary }} />
        <rect x="158" y="28" width="34" height="32" rx="10" strokeWidth="1.7" style={{ fill: C.bgElevated, stroke: C.textPrimary }} />
        <line x1="166" y1="44" x2="184" y2="44" strokeWidth="1.3" strokeDasharray="3 2" style={{ stroke: C.accentPrimary }} />
        <circle cx="228" cy="44" r="4" style={{ fill: C.accentPrimary }} />
      </svg>

      <div className="absolute bottom-2.5 left-3 flex flex-wrap gap-1.5">
        {['Flash', '14-Stage', '19-Unit Loop'].map((chip) => (
          <span
            key={chip}
            className="rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold"
            style={{ backgroundColor: C.chipBg, borderColor: C.chipBorder, color: C.chipText }}
          >
            {chip}
          </span>
        ))}
      </div>
    </div>
  );
}

interface HeroCardSpec {
  kicker: string;
  title: string;
  caption: string;
  cta: string;
  href: string;
  isHash: boolean;
  accentRgb: string;
  accentColor: string;
  icon: typeof Box;
  beam?: boolean;
  preview: React.ReactNode;
}

const CAPABILITIES: HeroCardSpec[] = [
  {
    kicker: '01 / 3D LAB',
    title: 'Interactive 3D Cutaways',
    caption: 'Open shell cutaways, inspect sieve-tray hydraulics, and let Orion drive the camera and sliders live.',
    cta: 'Launch 3D Lab',
    href: '/plant/distillation/3d/COLUMN',
    isHash: false,
    accentRgb: '236, 236, 238',
    accentColor: C.textSecondary,
    icon: Box,
    beam: true,
    preview: <TowerStagePreview />,
  },
  {
    kicker: '02 / AI STUDIO',
    title: 'Multi-Agent Engineering',
    caption: 'Describe any chemical route — five agents architect, wire, solve, and verify a textbook flowsheet.',
    cta: 'Open AI Studio',
    href: '/plant/builder',
    isHash: false,
    accentRgb: '236, 236, 238',
    accentColor: C.textSecondary,
    icon: Cpu,
    preview: <AgentPipelineStagePreview />,
  },
  {
    kicker: '03 / CURRICULUM',
    title: 'Three Textbook Plants',
    caption: "Progress from a single flash drum to a full ammonia recycle loop with Orion's synced visual animations.",
    cta: 'Explore Curriculum',
    href: '#curriculum',
    isHash: true,
    accentRgb: '236, 236, 238',
    accentColor: C.textSecondary,
    icon: BookOpen,
    preview: <CurriculumStagePreview />,
  },
];

export function HomeLaunchpad() {
  const router = useRouter();
  const reduced = useReducedMotion();
  const [prompt, setPrompt] = useState('');
  const taRef = useRef<HTMLTextAreaElement>(null);

  const navigateWithPrompt = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed) {
      router.push(`/plant/builder?prompt=${encodeURIComponent(trimmed)}`);
    } else {
      router.push('/plant/builder');
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    navigateWithPrompt(prompt);
  };

  const handleTextareaChange = (val: string) => {
    setPrompt(val);
    const el = taRef.current;
    if (el) {
      el.style.height = 'auto';
      el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      navigateWithPrompt(prompt);
    }
  };

  const launchChip = (text: string) => {
    router.push(`/plant/builder?prompt=${encodeURIComponent(text)}`);
  };

  const fadeUp = (delay: number) =>
    reduced
      ? {}
      : {
          initial: { opacity: 0, y: 10 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.24, delay, ease: [0.22, 1, 0.36, 1] as const },
        };

  return (
    <section className="pb-6 pt-12 text-center sm:pb-10 sm:pt-20" aria-label="Flowsheet Launchpad">
      {/* Eyebrow telemetry tag */}
      <motion.div
        {...fadeUp(0)}
        className="glass-pill inline-flex items-center justify-center gap-2 rounded-full px-3.5 py-1 font-mono text-[11px] font-bold tracking-[0.14em]"
        style={{ color: C.textSecondary }}
      >
        <span
          className="bd-pulse inline-block h-2 w-2 rounded-full"
          style={{
            backgroundColor: C.accentPrimary,
            boxShadow: `0 0 10px ${C.accentGlow}`,
          }}
          aria-hidden="true"
        />
        <span>AI PLANT STUDIO · REAL-TIME PR-EOS · 3D LAB</span>
      </motion.div>

      {/* Confident tightly tracked display headline */}
      <motion.h1
        {...fadeUp(0.04)}
        className="mx-auto mt-6 max-w-4xl text-[40px] font-black leading-[1.03] tracking-[-0.04em] [text-wrap:balance] sm:text-[58px] lg:text-[66px]"
        style={{ color: C.textPrimary }}
      >
        Engineer and tour every
        <br />
        chemical plant — <span style={{ color: C.accentPrimary }}>live.</span>
      </motion.h1>

      {/* Readable subtitle */}
      <motion.p
        {...fadeUp(0.08)}
        className="mx-auto mt-5 max-w-[590px] text-[15.5px] font-medium leading-relaxed sm:text-[17.5px]"
        style={{ color: C.textSecondary }}
      >
        Interactive textbook flowsheets, 60 FPS 3D equipment cutaways, and a multi-agent studio
        that architects and solves your process in real time.
      </motion.p>

      {/* Focal AI Studio Prompt Box — dark smoked glass with neutral focus ring */}
      <motion.form
        {...fadeUp(0.12)}
        onSubmit={handleSubmit}
        className="mx-auto mt-9 max-w-[760px]"
        role="search"
        aria-label="Describe a chemical plant to engineer"
      >
        <div
          className="glass-strong flex items-end gap-2.5 p-2.5 transition-[box-shadow,border-color] duration-200 focus-within:ring-2 focus-within:ring-[var(--fs-accent-line)] focus-within:ring-offset-2 focus-within:ring-offset-[var(--bg-base)]"
          style={{
            borderRadius: C.radiusLg,
          }}
        >
          <span
            className="mb-1 ml-1 flex h-10 w-10 shrink-0 items-center justify-center border"
            style={{
              backgroundColor: C.band,
              borderColor: C.glassBorder,
              borderRadius: C.radiusMd,
              color: C.textPrimary,
            }}
            aria-hidden="true"
          >
            <Sparkles className="h-4.5 w-4.5" />
          </span>

          <textarea
            ref={taRef}
            rows={1}
            value={prompt}
            onChange={(e) => handleTextareaChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Describe any plant — e.g. 500 t/d methanol synthesis"
            aria-label="Chemical plant description"
            className="min-h-[44px] max-h-[120px] flex-1 resize-none overflow-hidden bg-transparent px-1.5 py-2.5 text-[15px] font-medium leading-[1.45] outline-none placeholder:text-[var(--text-muted)] placeholder:opacity-100 sm:text-[15.5px]"
            style={{ color: C.textPrimary }}
          />

          <button
            type="submit"
            className="focus-ring mb-0.5 inline-flex h-11 shrink-0 items-center gap-2 border px-5 text-[13.5px] font-bold transition-[transform,filter] duration-150 hover:-translate-y-px hover:brightness-110 active:translate-y-0"
            style={{
              backgroundColor: C.ctaBg,
              color: C.ctaText,
              borderColor: C.ctaBorder,
              borderRadius: C.radiusMd,
              boxShadow: C.ctaShadow,
            }}
          >
            <span>Build Plant</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </motion.form>

      {/* Starter example pills */}
      <motion.div
        {...fadeUp(0.16)}
        className="mt-4 flex flex-wrap items-center justify-center gap-2"
      >
        <span
          className="font-mono text-[11px] font-bold uppercase tracking-[0.12em]"
          style={{ color: C.textMuted }}
        >
          Try:
        </span>
        {STARTER_PROMPTS.map((chip) => (
          <button
            key={chip}
            type="button"
            onClick={() => launchChip(chip)}
            className="glass-pill focus-ring inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition-transform duration-150 hover:-translate-y-0.5"
            style={{ color: C.textSecondary }}
          >
            <span>{chip}</span>
            <ArrowRight className="h-3 w-3 opacity-75" aria-hidden="true" />
          </button>
        ))}
      </motion.div>

      {/* Three Equal-Height Feature Cards (3D Lab, AI Studio, Curriculum) */}
      <motion.div
        {...fadeUp(0.2)}
        className="mx-auto mt-12 grid max-w-[1140px] items-stretch gap-5 text-left md:grid-cols-3"
      >
        {CAPABILITIES.map((cap) => {
          const Icon = cap.icon;
          const cardBody = (
            <SpotlightCard accentRgb={cap.accentRgb} beam={cap.beam} className="h-full">
              {cap.preview}
              <div className="flex flex-1 flex-col justify-between p-5">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="font-mono text-[11.5px] font-bold tracking-[0.12em]"
                      style={{ color: cap.accentColor }}
                    >
                      {cap.kicker}
                    </span>
                    <span
                      className="flex h-7 w-7 items-center justify-center border"
                      style={{
                        backgroundColor: C.chipBg,
                        borderColor: C.chipBorder,
                        borderRadius: C.radiusSm,
                        color: cap.accentColor,
                      }}
                      aria-hidden="true"
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                  </div>
                  <h2
                    className="mt-2.5 text-[16.5px] font-extrabold tracking-tight"
                    style={{ color: C.textPrimary }}
                  >
                    {cap.title}
                  </h2>
                  <p className="mt-1.5 text-[13px] leading-relaxed" style={{ color: C.textSecondary }}>
                    {cap.caption}
                  </p>
                </div>

                <div
                  className="mt-5 flex items-center justify-between border-t pt-3.5 text-[12.5px] font-bold"
                  style={{ borderColor: C.glassBorder, color: C.textPrimary }}
                >
                  <span>{cap.cta}</span>
                  <ArrowRight
                    className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1"
                    style={{ color: cap.accentColor }}
                    aria-hidden="true"
                  />
                </div>
              </div>
            </SpotlightCard>
          );

          return cap.isHash ? (
            <a
              key={cap.kicker}
              href={cap.href}
              className="focus-ring flex h-full rounded-[20px]"
            >
              {cardBody}
            </a>
          ) : (
            <Link
              key={cap.kicker}
              href={cap.href}
              className="focus-ring flex h-full rounded-[20px]"
            >
              {cardBody}
            </Link>
          );
        })}
      </motion.div>
    </section>
  );
}
