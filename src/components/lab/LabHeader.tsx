'use client';

import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Cpu,
  PanelRight,
  PanelRightClose,
  XCircle,
} from 'lucide-react';
import { C } from '@/lib/design/tokens';
import type { DistillationResult } from '@/lib/distillation/schema';
import { SPEC_MAX_XB, SPEC_MIN_XD } from '@/lib/distillation/compare';
import { ThemeToggle } from '@/components/ThemeToggle';
import type { LabMode } from './LabTypes';

const MODES: Array<{ id: LabMode; label: string }> = [
  { id: 'guide', label: 'Guide' },
  { id: 'lab', label: 'Lab' },
  { id: 'autopsy', label: 'Autopsy' },
  { id: 'quiz', label: 'Quiz' },
];

export interface LabHeaderProps {
  mode: LabMode;
  onModeChange: (mode: LabMode) => void;
  result: DistillationResult;
  viewingBaseline: boolean;
  drawerOpen: boolean;
  onToggleDrawer: () => void;
  lowPower: boolean;
  onToggleLowPower: () => void;
  hasBaseline: boolean;
}

export function LabHeader({
  mode,
  onModeChange,
  result,
  viewingBaseline,
  drawerOpen,
  onToggleDrawer,
  lowPower,
  onToggleLowPower,
  hasBaseline,
}: LabHeaderProps) {
  const xDMet = result.feasible && result.xD >= SPEC_MIN_XD;
  const xBMet = result.feasible && result.xB <= SPEC_MAX_XB;
  const specPass = xDMet && xBMet;
  const warningCount = result.diagnostics.warnings.length;

  return (
    <header className="pointer-events-none absolute inset-x-3 top-3 z-30 flex flex-nowrap items-center justify-between gap-2">
      {/* Left: Brand Pill + Live Telemetry Strip */}
      <div className="flex min-w-0 items-center gap-2">
        <div className="glass pointer-events-auto inline-flex h-[40px] shrink-0 items-center gap-2 rounded-full pl-1.5 pr-3.5">
          <Link
            href="/"
            aria-label="Back to ProcessX cover"
            className="focus-ring hover-band flex h-7 w-7 shrink-0 items-center justify-center rounded-full border"
            style={{
              borderColor: C.glassBorder,
              color: C.textPrimary,
              backgroundColor: C.bgElevated,
            }}
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          <span className="font-display text-[17px] font-medium tracking-tight" style={{ color: C.textPrimary }}>
            ProcessX
          </span>
          <span
            className="hidden rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-bold tracking-[0.12em] sm:inline-flex"
            style={{
              borderColor: C.glassBorder,
              color: C.textMuted,
              backgroundColor: C.bgBase,
            }}
          >
            T-101
          </span>
        </div>

        <div
          className="glass pointer-events-auto hidden h-[40px] shrink-0 items-center gap-2.5 rounded-full px-3 font-mono text-[11px] lg:flex"
          style={{ color: C.textPrimary }}
        >
          {viewingBaseline && (
            <span
              className="rounded-full px-2 py-0.5 text-[9.5px] font-extrabold tracking-wider"
              style={{ backgroundColor: C.chipBg, color: C.chipText }}
            >
              BASELINE
            </span>
          )}
          {!result.feasible ? (
            <span className="flex items-center gap-1 font-bold" style={{ color: C.statusError }}>
              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
              INFEASIBLE FLOWS
            </span>
          ) : (
            <>
              <span>
                xD <strong>{(result.xD * 100).toFixed(1)}%</strong>
              </span>
              <span>
                xB <strong>{(result.xB * 100).toFixed(2)}%</strong>
              </span>
              <span className="hidden 2xl:inline">
                R/Rmin <strong>{(result.inputs.refluxRatio / Math.max(1e-6, result.Rmin)).toFixed(2)}</strong>
              </span>
              <span className="hidden 2xl:inline" style={{ color: C.cw }}>
                Qc <strong>{result.QcMW.toFixed(2)} MW</strong>
              </span>
              <span className="hidden 2xl:inline" style={{ color: C.energy }}>
                Qr <strong>{result.QrMW.toFixed(2)} MW</strong>
              </span>
              {result.pinched ? (
                <span className="flex items-center gap-1 font-bold" style={{ color: C.statusWarning }}>
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  PINCHED
                </span>
              ) : specPass ? (
                <span className="flex items-center gap-1 font-bold" style={{ color: C.statusSuccess }}>
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  SPEC PASS
                </span>
              ) : (
                <span className="flex items-center gap-1 font-bold" style={{ color: C.statusError }}>
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  OFF-SPEC
                </span>
              )}
            </>
          )}
        </div>
      </div>

      {/* Center: 4 Intent-Driven Mode Switcher */}
      <nav
        className="glass pointer-events-auto flex h-[40px] shrink-0 items-center overflow-hidden rounded-full p-1 font-mono text-[11px] font-bold tracking-[0.08em]"
        aria-label="ProcessX lab modes"
      >
        {MODES.map((m) => {
          const active = mode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => onModeChange(m.id)}
              aria-current={active ? 'page' : undefined}
              className="focus-ring rounded-full px-2.5 py-1.5 transition-colors sm:px-3.5"
              style={{
                backgroundColor: active ? C.accentPrimary : 'transparent',
                color: active ? C.onAccentPrimary : C.textSecondary,
              }}
            >
              {m.label.toUpperCase()}
            </button>
          );
        })}
      </nav>

      {/* Right: Workbench Drawer, Eco 60 FPS, Theme */}
      <div className="pointer-events-auto flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={onToggleDrawer}
          aria-pressed={drawerOpen}
          className="glass focus-ring hover-band inline-flex h-[40px] items-center gap-1.5 rounded-full px-3.5 font-mono text-[10.5px] font-bold tracking-[0.08em]"
          style={{
            color: drawerOpen ? C.accentPrimary : C.textPrimary,
            borderColor: drawerOpen ? C.accentPrimary : undefined,
          }}
        >
          {drawerOpen ? (
            <PanelRightClose className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <PanelRight className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span className="hidden sm:inline">WORKBENCH</span>
          {(warningCount > 0 || hasBaseline) && (
            <span
              className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[9.5px] font-extrabold"
              style={{
                backgroundColor: warningCount > 0 ? C.statusWarning : C.chipBg,
                color: warningCount > 0 ? '#0B0D11' : C.chipText,
              }}
            >
              {warningCount > 0 ? warningCount : 'Δ'}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleLowPower}
          aria-pressed={lowPower}
          title="Low-power 60 FPS graphics profile (disables soft shadows & caps pixel ratio)"
          className="glass focus-ring hover-band inline-flex h-[40px] items-center gap-1.5 rounded-full px-3 font-mono text-[10.5px] font-bold tracking-[0.08em]"
          style={{
            color: lowPower ? C.statusSuccess : C.textSecondary,
            borderColor: lowPower ? C.statusSuccess : undefined,
          }}
        >
          <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden md:inline">{lowPower ? 'ECO ON' : 'ECO'}</span>
        </button>

        <ThemeToggle />
      </div>
    </header>
  );
}
