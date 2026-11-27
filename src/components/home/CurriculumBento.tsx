'use client';

/**
 * CurriculumBento — textbook curriculum showcase of the 3 foundational plants.
 *
 * - Cards use crisp solid elevated surfaces (`--bg-elevated`) next to dense PFD diagrams.
 * - Featured lead card: Level 1 Single-Stage Flash Separation with enlarged tight crop.
 * - Equal-height second row: Level 2 Binary Distillation & Level 3 Haber-Bosch Ammonia Loop
 *   with tightly cropped PFD thumbnails, readable metadata chips, and bottom-aligned actions.
 */

import Link from 'next/link';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Box, Wand2 } from 'lucide-react';
import { C } from '@/lib/design/tokens';
import { Diagram } from '@/components/flowsheet/Diagram';
import { FLASH_LAYOUT } from '@/lib/flowsheet/flashLayout';
import { DISTILLATION_LAYOUT } from '@/lib/flowsheet/distillationLayout';
import { REFERENCE_LAYOUT } from '@/lib/flowsheet/layout';
import { Belt } from '@/components/learn/OrionMark';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

function OrionPill() {
  return (
    <span
      className="flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5"
      style={{
        borderColor: C.chipBorder,
        backgroundColor: C.chipBg,
        color: C.chipText,
      }}
      title="Narrated by Orion — your guide"
    >
      <Belt color={C.accentPrimary} size={11} />
      <span className="font-mono text-[11px] font-bold tracking-[0.08em]">ORION</span>
    </span>
  );
}

function MetaChip({ label, accent }: { label: string; accent?: 'green' | 'blue' }) {
  const color =
    accent === 'green'
      ? C.accentPrimary
      : accent === 'blue'
        ? C.accentSecondary
        : C.chipText;
  return (
    <span
      className="inline-flex items-center rounded-md border px-2.5 py-1 font-mono text-[11.5px] font-semibold"
      style={{
        backgroundColor: C.chipBg,
        borderColor: C.chipBorder,
        color,
      }}
    >
      {label}
    </span>
  );
}

export function CurriculumBento() {
  const reduced = useReducedMotion();
  const hoverMotion = reduced ? undefined : { y: -2 };

  return (
    <section id="curriculum" className="mt-16 scroll-mt-24 sm:mt-20" aria-label="Curriculum">
      <div id="learning-path" className="scroll-mt-24" />

      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div
            className="font-mono text-[11.5px] font-bold uppercase tracking-[0.14em]"
            style={{ color: C.accentPrimary }}
          >
            Undergraduate Process Curriculum
          </div>
          <h2
            className="mt-1 text-[22px] font-extrabold tracking-tight sm:text-[28px]"
            style={{ color: C.textPrimary }}
          >
            Master plants from one drum to a full recycle loop
          </h2>
        </div>
        <span
          className="font-mono text-[11.5px] font-semibold tracking-[0.08em]"
          style={{ color: C.textMuted }}
        >
          TEXTBOOK PFDS · PENG-ROBINSON EOS
        </span>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* 1. Featured Lead Card — Single-Stage Flash Separation */}
        <motion.div whileHover={hoverMotion} transition={{ duration: 0.16 }} className="lg:col-span-12">
          <Card
            className="gap-0 overflow-hidden border py-0 transition-[border-color,box-shadow] duration-200 hover:border-[var(--accent-primary)]/40"
            style={{
              borderColor: C.glassBorder,
              backgroundColor: C.bgElevated,
              borderRadius: C.radiusLg,
              boxShadow: 'var(--fs-card-shadow)',
            }}
          >
            <div className="grid lg:grid-cols-12">
              <div className="relative p-3 lg:col-span-7" style={{ backgroundColor: C.diagramWellBg }}>
                <div
                  className="aspect-[16/9] w-full overflow-hidden border lg:aspect-auto lg:h-full lg:min-h-[300px]"
                  style={{
                    borderColor: C.diagramWellBorder,
                    backgroundColor: C.sheet,
                    borderRadius: C.radiusMd,
                    boxShadow: 'var(--fs-tip-shadow)',
                  }}
                >
                  <Diagram
                    static
                    layout={FLASH_LAYOUT}
                    view={{ x: 56, y: 74, w: 1000, h: 455 }}
                  />
                </div>
                <div className="pointer-events-none absolute left-5 top-5 flex flex-wrap gap-1.5">
                  <span
                    className="rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold tracking-[0.08em]"
                    style={{
                      backgroundColor: C.ctaBg,
                      borderColor: C.ctaBorder,
                      color: C.ctaText,
                      boxShadow: C.ctaShadow,
                    }}
                  >
                    FEATURED · START HERE
                  </span>
                </div>
              </div>

              <div
                className="flex flex-col justify-between border-t p-5 sm:p-6 lg:col-span-5 lg:border-l lg:border-t-0"
                style={{ borderColor: C.glassBorder }}
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className="font-mono text-[11.5px] font-bold tracking-[0.1em]"
                      style={{ color: C.accentPrimary }}
                    >
                      RUNG 01 · FUNDAMENTALS
                    </span>
                    <OrionPill />
                  </div>

                  <h3
                    className="mt-2.5 text-[20px] font-extrabold tracking-tight sm:text-[22px]"
                    style={{ color: C.textPrimary }}
                  >
                    Single-Stage Flash Separation
                  </h3>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <MetaChip label="3 Units" />
                    <MetaChip label="4 Streams" />
                    <MetaChip label="15 Min Tour" />
                    <MetaChip label="Level 1 · Beginner" accent="green" />
                  </div>

                  <p className="mt-3 text-[13.5px] leading-relaxed" style={{ color: C.textSecondary }}>
                    One syngas feed stream in, two equilibrated phases out — master vapor-liquid
                    equilibrium (VLE), refrigerated condensation, and Peng-Robinson flash mechanics
                    before stepping up to multi-stage separation.
                  </p>
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-2.5 pt-2">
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
                    <Link href="/plant/flash">
                      Start learning
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="focus-ring hover-band h-9 rounded-full px-3.5 text-[12.5px] font-semibold"
                    style={{
                      borderColor: C.accentLine,
                      color: C.onAccent,
                      backgroundColor: C.accent,
                    }}
                  >
                    <Link href="/plant/flash/3d/CHILL">
                      <Box className="h-3.5 w-3.5" aria-hidden="true" />
                      3D Chiller
                    </Link>
                  </Button>
                </div>
              </div>
            </div>
          </Card>
        </motion.div>

        {/* 2. Rung 02 — Binary Distillation (equal-height pair) */}
        <motion.div
          whileHover={hoverMotion}
          transition={{ duration: 0.16 }}
          className="flex lg:col-span-6"
        >
          <Card
            className="flex h-full w-full flex-col justify-between gap-0 overflow-hidden border py-0 transition-[border-color,box-shadow] duration-200 hover:border-[var(--glass-border)]"
            style={{
              borderColor: C.glassBorder,
              backgroundColor: C.bgElevated,
              borderRadius: C.radiusLg,
              boxShadow: 'var(--fs-card-shadow)',
            }}
          >
            <div className="relative p-3" style={{ backgroundColor: C.diagramWellBg }}>
              <div
                className="aspect-[16/10] w-full overflow-hidden border"
                style={{
                  borderColor: C.diagramWellBorder,
                  backgroundColor: C.sheet,
                  borderRadius: C.radiusMd,
                  boxShadow: 'var(--fs-tip-shadow)',
                }}
              >
                <Diagram
                  static
                  layout={DISTILLATION_LAYOUT}
                  view={{ x: 170, y: 58, w: 960, h: 600 }}
                />
              </div>
            </div>

            <div
              className="flex flex-1 flex-col justify-between border-t p-5"
              style={{ borderColor: C.glassBorder }}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="font-mono text-[11.5px] font-bold tracking-[0.1em]"
                    style={{ color: C.accentSecondary }}
                  >
                    RUNG 02 · STAGED SEPARATION
                  </span>
                  <OrionPill />
                </div>

                <h3
                  className="mt-2 text-[18px] font-extrabold tracking-tight"
                  style={{ color: C.textPrimary }}
                >
                  Binary Distillation Column
                </h3>

                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  <MetaChip label="6 Units" />
                  <MetaChip label="9 Streams" />
                  <MetaChip label="20 Min Tour" />
                  <MetaChip label="Level 2 · Intermediate" accent="blue" />
                </div>

                <p className="mt-3 text-[13px] leading-relaxed" style={{ color: C.textSecondary }}>
                  Separate benzene from toluene tray by tray — adjust reflux ratio, feed quality q,
                  and stage count while the column hydraulics and 3D internals update live.
                </p>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-2 pt-2">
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
                  <Link href="/plant/distillation">
                    Climb the tower
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </Button>
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="focus-ring hover-band h-9 rounded-full px-3.5 text-[12.5px] font-semibold"
                  style={{
                    borderColor: C.accentLine,
                    color: C.onAccent,
                    backgroundColor: C.accent,
                  }}
                >
                  <Link href="/plant/distillation/3d/COLUMN">
                    <Box className="h-3.5 w-3.5" aria-hidden="true" />
                    3D Tower + Orion
                  </Link>
                </Button>
              </div>
            </div>
          </Card>
        </motion.div>

        {/* 3. Rung 03 — Steam-Methane Reforming Ammonia Plant (equal-height pair) */}
        <motion.div
          whileHover={hoverMotion}
          transition={{ duration: 0.16 }}
          className="flex lg:col-span-6"
        >
          <Card
            className="flex h-full w-full flex-col justify-between gap-0 overflow-hidden border py-0 transition-[border-color,box-shadow] duration-200 hover:border-[var(--glass-border)]"
            style={{
              borderColor: C.glassBorder,
              backgroundColor: C.bgElevated,
              borderRadius: C.radiusLg,
              boxShadow: 'var(--fs-card-shadow)',
            }}
          >
            <div className="relative p-3" style={{ backgroundColor: C.diagramWellBg }}>
              <div
                className="aspect-[16/10] w-full overflow-hidden border"
                style={{
                  borderColor: C.diagramWellBorder,
                  backgroundColor: C.sheet,
                  borderRadius: C.radiusMd,
                  boxShadow: 'var(--fs-tip-shadow)',
                }}
              >
                <Diagram
                  static
                  layout={REFERENCE_LAYOUT}
                  view={{ x: 200, y: 112, w: 1420, h: 745 }}
                />
              </div>
            </div>

            <div
              className="flex flex-1 flex-col justify-between border-t p-5"
              style={{ borderColor: C.glassBorder }}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="font-mono text-[11.5px] font-bold tracking-[0.1em]"
                    style={{ color: C.accentPrimary }}
                  >
                    RUNG 03 · 1,000 T/D CAPSTONE
                  </span>
                  <OrionPill />
                </div>

                <h3
                  className="mt-2 text-[18px] font-extrabold tracking-tight"
                  style={{ color: C.textPrimary }}
                >
                  Haber-Bosch Ammonia Synthesis Loop
                </h3>

                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  <MetaChip label="19 Units" />
                  <MetaChip label="27 Streams" />
                  <MetaChip label="25 Min Tour" />
                  <MetaChip label="Level 3 · Capstone" accent="green" />
                </div>

                <p className="mt-3 text-[13px] leading-relaxed" style={{ color: C.textSecondary }}>
                  Trace syngas generation through water-gas shift and CO₂ capture into the
                  high-pressure Haber-Bosch converter and recycle compressor circuit.
                </p>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-2 pt-2">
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
                  <Link href="/plant/reference">
                    Explore plant
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </Button>
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="focus-ring hover-band h-9 rounded-full px-3.5 text-[12.5px] font-semibold"
                  style={{
                    borderColor: C.accentLine,
                    color: C.onAccent,
                    backgroundColor: C.accent,
                  }}
                >
                  <Link href="/plant/reference/3d/E1">
                    <Box className="h-3.5 w-3.5" aria-hidden="true" />
                    3D Exchanger
                  </Link>
                </Button>
                <Button
                  asChild
                  variant="ghost"
                  size="sm"
                  className="focus-ring hover-band h-9 rounded-full px-3 text-[12.5px] font-semibold"
                  style={{ color: C.textSecondary }}
                >
                  <Link href="/plant/builder?remix=reference">
                    <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Remix
                  </Link>
                </Button>
              </div>
            </div>
          </Card>
        </motion.div>
      </div>
    </section>
  );
}
