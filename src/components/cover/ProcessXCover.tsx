'use client';

import { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Cpu,
  FlaskConical,
  Glasses,
  Layers,
  Wrench,
} from 'lucide-react';
import { ProcessXMark } from '@/components/brand/ProcessXMark';
import { CoverColumnBackdrop } from '@/components/cover/CoverColumnBackdrop';
import { getDistillationPresets } from '@/components/three/models/DistillationColumn';
import { ThemeToggle } from '@/components/ThemeToggle';
import { AmbientBackground } from '@/components/ui/ambient-background';
import { EQUIPMENT_REGISTRY } from '@/lib/arena/equipmentRegistry';
import { C } from '@/lib/design/tokens';
import { resultTo3dState } from '@/lib/distillation/knowledge';
import { BASELINE_INPUT } from '@/lib/distillation/schema';
import { solveDistillation } from '@/lib/distillation/solver';
import { DISTILLATION_MODEL_ENTRY } from '@/lib/three/types';

const ModelStage = dynamic(() => import('@/components/three/ModelStage'), {
  ssr: false,
  loading: () => null,
});

export function ProcessXCover() {
  const [stageReady, setStageReady] = useState(false);

  const baseline = useMemo(() => solveDistillation(BASELINE_INPUT), []);
  const distillState = useMemo(() => resultTo3dState(baseline), [baseline]);
  const presets = useMemo(
    () => [getDistillationPresets(BASELINE_INPUT.feedStage, BASELINE_INPUT.stages)[0]],
    [],
  );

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
            ProcessX
          </span>
          <span
            className="hidden rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] font-bold tracking-[0.14em] sm:inline-flex"
            style={{ borderColor: C.glassBorder, backgroundColor: C.bgElevated, color: C.textMuted }}
          >
            3D PROCESS LAB · V1
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            href="/lab"
            className="glass focus-ring hover-band hidden rounded-full px-3.5 py-1.5 font-mono text-[11px] font-bold tracking-wider sm:inline-flex"
            style={{ color: C.textPrimary }}
          >
            OPEN LAB
          </Link>
          <ThemeToggle />
        </div>
      </header>

      {/* Main two-column architectural cover + compact Equipment Bay strip */}
      <main className="relative z-10 mx-auto flex w-full max-w-[1320px] flex-1 flex-col justify-center gap-8 px-5 pb-10 pt-2 sm:px-8">
        <div className="grid w-full grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-10">
          <div className="flex flex-col items-start lg:col-span-5">
            <div
              className="inline-flex items-center gap-2 rounded-full border px-3 py-1 font-mono text-[10.5px] font-bold tracking-[0.16em]"
              style={{
                backgroundColor: C.chipBg,
                color: C.chipText,
                borderColor: C.chipBorder,
              }}
            >
              INTERACTIVE 3D PROCESS ENGINEERING LAB
            </div>

            <h1
              className="font-display mt-5 text-[2.45rem] font-medium leading-[1.06] tracking-[-0.02em] sm:text-[3.3rem]"
              style={{ color: C.textPrimary }}
            >
              Inspect, dissect, and rescue living process equipment.
            </h1>

            <p
              className="mt-4 max-w-[500px] text-[15px] leading-relaxed"
              style={{ color: C.textSecondary }}
            >
              An interactive 3D engineering laboratory starting with Distillation (T-101) and
              expanding across unit operations and spatial WebXR—deterministic first-principles
              solvers, cutaway hardware internals, Equipment Autopsy upsets, and voice-first Gibbs
              diagnostics grounded in provenance.
            </p>

            {/* 3-Tier Provenance Legend */}
            <div
              className="glass mt-6 grid w-full max-w-[500px] grid-cols-3 gap-2 rounded-[16px] p-3"
              aria-label="Three-tier model provenance"
            >
              <div>
                <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold tracking-wider" style={{ color: C.statusSuccess }}>
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  LITERATURE
                </div>
                <p className="mt-0.5 text-[11.5px] leading-snug" style={{ color: C.textMuted }}>
                  Constants &amp; properties
                </p>
              </div>
              <div>
                <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold tracking-wider" style={{ color: C.statusRunning }}>
                  <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                  FIRST-PRINCIPLES
                </div>
                <p className="mt-0.5 text-[11.5px] leading-snug" style={{ color: C.textMuted }}>
                  EOS, balances &amp; transport
                </p>
              </div>
              <div>
                <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold tracking-wider" style={{ color: C.statusWarning }}>
                  <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  IDEALIZED
                </div>
                <p className="mt-0.5 text-[11.5px] leading-snug" style={{ color: C.textMuted }}>
                  Explicit assumptions
                </p>
              </div>
            </div>

            {/* Primary & Secondary CTAs */}
            <div className="mt-6 flex flex-wrap items-center gap-3">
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
                Enter Distillation Lab
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>

              <Link
                href="/lab?mode=autopsy"
                className="glass focus-ring hover-band inline-flex items-center gap-2 rounded-full px-5 py-3 text-[14px] font-bold"
                style={{ color: C.textPrimary }}
              >
                <Wrench className="h-4 w-4" aria-hidden="true" />
                Column Autopsy
              </Link>
            </div>

            {/* Direct mode jumps */}
            <div className="mt-5 flex flex-wrap items-center gap-4 text-[12.5px]" style={{ color: C.textMuted }}>
              <Link href="/lab?mode=guide" className="hover:underline" style={{ color: C.textSecondary }}>
                5 Guided Chapters →
              </Link>
              <span>·</span>
              <Link href="/lab?mode=quiz" className="hover:underline" style={{ color: C.textSecondary }}>
                Interactive Mastery Quiz →
              </Link>
              <span>·</span>
              <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                <FlaskConical className="h-3 w-3" aria-hidden="true" />
                xD {(baseline.xD * 100).toFixed(1)}% · {baseline.inputs.stages} stages
              </span>
            </div>
          </div>

          {/* Right Column: Instant Schematic Backdrop + Fast-Booting Live 3D Stage */}
          <div className="lg:col-span-7">
            <div
              className="glass-strong relative h-[410px] w-full overflow-hidden rounded-[24px] sm:h-[490px] lg:h-[540px]"
              aria-label="Interactive 3D distillation column preview"
            >
              <CoverColumnBackdrop ready={stageReady} />

              <div className="relative z-10 h-full w-full">
                <ModelStage
                  model={DISTILLATION_MODEL_ENTRY}
                  preview
                  hideDefaultLoader
                  onReady={() => setStageReady(true)}
                  shellMode="cutaway"
                  colorMode="composition"
                  distillState={distillState}
                  cameraPresets={presets}
                  activePresetId="overview"
                  spin
                />
              </div>

              <div className="pointer-events-none absolute inset-x-4 bottom-4 z-20 flex flex-wrap items-center justify-between gap-2">
                <div
                  className="glass rounded-full px-3 py-1 font-mono text-[10.5px] font-bold tracking-[0.12em]"
                  style={{ color: C.textSecondary }}
                >
                  FEATURED LIVE UNIT · T-101 · DRAG TO ORBIT
                </div>
                <div
                  className="glass rounded-full px-3 py-1 font-mono text-[10.5px] font-bold"
                  style={{ color: C.textPrimary }}
                >
                  xD {(baseline.xD * 100).toFixed(1)}% · xB {(baseline.xB * 100).toFixed(2)}%
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Compact Multi-Equipment Bay Strip */}
        <section aria-label="ProcessX Equipment Bay">
          <div className="mb-2.5 flex items-center justify-between px-1">
            <span className="font-mono text-[10.5px] font-bold tracking-[0.16em]" style={{ color: C.textMuted }}>
              EQUIPMENT BAY · MODULAR 5-ZONE LAB ARCHITECTURE
            </span>
            <span className="hidden font-mono text-[10.5px] sm:inline" style={{ color: C.textMuted }}>
              1:1 METRIC RIGS · WEBXR READY
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {EQUIPMENT_REGISTRY.map((item) => {
              const isLive = item.status === 'live';
              const isNext = item.status === 'next';
              const statusColor = isLive
                ? C.statusSuccess
                : isNext
                  ? C.statusRunning
                  : C.textMuted;

              return (
                <Link
                  key={item.id}
                  href={item.href}
                  className="glass focus-ring hover-band group flex flex-col justify-between rounded-[18px] p-4 transition-transform hover:-translate-y-0.5"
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
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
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
                      {item.systemSummary} · {item.physicsSummary}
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
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
