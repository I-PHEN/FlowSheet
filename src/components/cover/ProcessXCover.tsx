'use client';

import { useEffect, useMemo } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { ArrowRight, BookOpen, CheckCircle2, Cpu, FlaskConical, Wrench } from 'lucide-react';
import { C } from '@/lib/design/tokens';
import { BASELINE_INPUT } from '@/lib/distillation/schema';
import { solveDistillation } from '@/lib/distillation/solver';
import { resultTo3dState } from '@/lib/distillation/knowledge';
import { DISTILLATION_MODEL_ENTRY } from '@/lib/three/types';
import { getDistillationPresets } from '@/components/three/models/DistillationColumn';
import { StageLoader } from '@/components/three/StageLoader';
import { ThemeToggle } from '@/components/ThemeToggle';
import { AmbientBackground } from '@/components/ui/ambient-background';

const ModelStage = dynamic(() => import('@/components/three/ModelStage'), {
  ssr: false,
  loading: () => <StageLoader visible label="Preparing 3D column..." />,
});

export function ProcessXCover() {
  const baseline = useMemo(() => solveDistillation(BASELINE_INPUT), []);
  const distillState = useMemo(() => resultTo3dState(baseline), [baseline]);
  const presets = useMemo(
    () => [getDistillationPresets(BASELINE_INPUT.feedStage, BASELINE_INPUT.stages)[0]],
    [],
  );

  useEffect(() => {
    void import('@/components/three/ModelStage');
  }, []);

  return (
    <div
      className="relative flex min-h-dvh flex-col overflow-x-hidden"
      style={{ backgroundColor: C.bgBase, color: C.textPrimary }}
    >
      <AmbientBackground />

      {/* Minimal top utility header */}
      <header className="relative z-10 mx-auto flex w-full max-w-[1320px] items-center justify-between px-5 py-4 sm:px-8">
        <div className="flex items-center gap-3">
          <span className="font-display text-2xl font-medium tracking-tight" style={{ color: C.textPrimary }}>
            ProcessX
          </span>
          <span
            className="hidden rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] font-bold tracking-[0.14em] sm:inline-flex"
            style={{ borderColor: C.glassBorder, backgroundColor: C.bgElevated, color: C.textMuted }}
          >
            {baseline.modelVersion.toUpperCase()} · BENZENE–TOLUENE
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

      {/* Main two-column architectural cover */}
      <main className="relative z-10 mx-auto grid w-full max-w-[1320px] flex-1 grid-cols-1 items-center gap-8 px-5 pb-10 pt-2 sm:px-8 lg:grid-cols-12 lg:gap-10">
        <div className="flex flex-col items-start lg:col-span-5">
          <div
            className="inline-flex items-center gap-2 rounded-full border px-3 py-1 font-mono text-[10.5px] font-bold tracking-[0.16em]"
            style={{
              backgroundColor: C.chipBg,
              color: C.chipText,
              borderColor: C.chipBorder,
            }}
          >
            INTERACTIVE DISTILLATION LABORATORY
          </div>

          <h1
            className="font-display mt-5 text-[2.5rem] font-medium leading-[1.06] tracking-[-0.02em] sm:text-[3.35rem]"
            style={{ color: C.textPrimary }}
          >
            Inspect, dissect, and rescue a living distillation column.
          </h1>

          <p
            className="mt-4 max-w-[500px] text-[15px] leading-relaxed"
            style={{ color: C.textSecondary }}
          >
            A deterministic Peng–Robinson and McCabe–Thiele rating environment paired with a cutaway
            3D sieve-tray tower. Pull trays out of the shell, inject process upsets in Column
            Autopsy, and trace every reported number back to its thermodynamic basis.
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
                Critical constants &amp; Cp fits
              </p>
            </div>
            <div>
              <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold tracking-wider" style={{ color: C.statusRunning }}>
                <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                PR-EOS
              </div>
              <p className="mt-0.5 text-[11.5px] leading-snug" style={{ color: C.textMuted }}>
                VLE α, feed q &amp; enthalpy
              </p>
            </div>
            <div>
              <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold tracking-wider" style={{ color: C.statusWarning }}>
                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                IDEALIZED
              </div>
              <p className="mt-0.5 text-[11.5px] leading-snug" style={{ color: C.textMuted }}>
                CMO &amp; 100% stage eq.
              </p>
            </div>
          </div>

          {/* Primary & Secondary CTAs */}
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              href="/lab"
              className="focus-ring inline-flex items-center gap-2 rounded-full border px-6 py-3 text-[14px] font-bold transition-transform hover:-translate-y-0.5"
              style={{
                backgroundColor: C.ctaBg,
                color: C.ctaText,
                borderColor: C.ctaBorder,
                boxShadow: C.ctaShadow,
              }}
            >
              Enter the Lab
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

        {/* Right Column: Live 3D Column Stage Preview */}
        <div className="lg:col-span-7">
          <div
            className="glass-strong relative h-[430px] w-full overflow-hidden rounded-[24px] sm:h-[520px] lg:h-[590px]"
            aria-label="Interactive 3D distillation column preview"
          >
            <ModelStage
              model={DISTILLATION_MODEL_ENTRY}
              shellMode="cutaway"
              colorMode="composition"
              distillState={distillState}
              cameraPresets={presets}
              activePresetId="overview"
              spin
            />

            <div className="pointer-events-none absolute inset-x-4 bottom-4 flex flex-wrap items-center justify-between gap-2">
              <div
                className="glass rounded-full px-3 py-1 font-mono text-[10.5px] font-bold tracking-[0.12em]"
                style={{ color: C.textSecondary }}
              >
                T-101 · E-102 · V-101 · E-103 · DRAG TO ORBIT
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
      </main>
    </div>
  );
}
