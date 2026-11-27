'use client';

import { useState } from 'react';
import { Eye, Flame, GitCompareArrows, Layers, RotateCcw, Wind } from 'lucide-react';
import { C } from '@/lib/design/tokens';
import type { ColorMode3D, ShellMode, StageOverlays3D } from '@/lib/three/types';

export interface PrincipleAidsBarProps {
  shellMode: ShellMode;
  onShellModeChange: (mode: ShellMode) => void;
  colorMode: ColorMode3D;
  onColorModeChange: (mode: ColorMode3D) => void;
  overlays: StageOverlays3D;
  onOverlaysChange: (next: StageOverlays3D) => void;
  hasSelectedPart: boolean;
  hasBaseline: boolean;
  viewingBaseline: boolean;
  onToggleViewingBaseline: () => void;
  drawerOpen?: boolean;
}

export function PrincipleAidsBar({
  shellMode,
  onShellModeChange,
  colorMode,
  onColorModeChange,
  overlays,
  onOverlaysChange,
  hasSelectedPart,
  hasBaseline,
  viewingBaseline,
  onToggleViewingBaseline,
  drawerOpen = true,
}: PrincipleAidsBarProps) {
  const [teardownOpen, setTeardownOpen] = useState(false);

  const toggleOverlay = (key: 'flowPath' | 'heatPath' | 'isolate') => {
    onOverlaysChange({ ...overlays, [key]: !overlays[key] });
  };

  return (
    <div
      className={`pointer-events-none absolute left-3 top-[60px] z-20 flex max-w-[calc(100vw-24px)] flex-col items-start gap-2 ${
        drawerOpen ? 'md:max-w-[calc(100vw-408px)]' : ''
      }`}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        {/* Shell mode */}
        <div
          className="glass pointer-events-auto flex overflow-hidden rounded-full font-mono text-[10px] font-extrabold tracking-[0.09em]"
          role="group"
          aria-label="Shell display mode"
        >
          {(
            [
              ['assembled', 'ASSEMBLED'],
              ['cutaway', 'CUTAWAY'],
              ['glass', 'GLASS'],
            ] as const
          ).map(([val, label], idx) => (
            <button
              key={val}
              type="button"
              onClick={() => onShellModeChange(val)}
              aria-pressed={shellMode === val}
              className={`focus-ring px-2.5 py-1.5 transition-colors ${idx > 0 ? 'border-l' : ''}`}
              style={{
                borderColor: C.glassBorder,
                backgroundColor: shellMode === val ? C.bgElevated : 'transparent',
                color: shellMode === val ? C.textPrimary : C.textSecondary,
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Colormap mode */}
        <div
          className="glass pointer-events-auto flex overflow-hidden rounded-full font-mono text-[10px] font-extrabold tracking-[0.09em]"
          role="group"
          aria-label="Tray colormap mode"
        >
          {(
            [
              ['realistic', 'REAL'],
              ['composition', 'BENZENE %'],
              ['temperature', 'TEMP °C'],
            ] as const
          ).map(([val, label], idx) => (
            <button
              key={val}
              type="button"
              onClick={() => onColorModeChange(val)}
              aria-pressed={colorMode === val}
              className={`focus-ring px-2.5 py-1.5 transition-colors ${idx > 0 ? 'border-l' : ''}`}
              style={{
                borderColor: C.glassBorder,
                backgroundColor: colorMode === val ? C.bgElevated : 'transparent',
                color: colorMode === val ? C.textPrimary : C.textSecondary,
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Principle Diagnostic Toggles */}
        <button
          type="button"
          onClick={() => toggleOverlay('flowPath')}
          aria-pressed={overlays.flowPath}
          title="Toggle X-Ray pipes & internal sight-flow"
          className="glass focus-ring hover-band pointer-events-auto inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 font-mono text-[10px] font-extrabold tracking-[0.08em]"
          style={{
            color: overlays.flowPath ? C.accentPrimary : C.textSecondary,
            borderColor: overlays.flowPath ? C.accentPrimary : undefined,
          }}
        >
          <Wind className="h-3 w-3" aria-hidden="true" />
          FLOW
        </button>

        <button
          type="button"
          onClick={() => toggleOverlay('heatPath')}
          aria-pressed={overlays.heatPath}
          className="glass focus-ring hover-band pointer-events-auto inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 font-mono text-[10px] font-extrabold tracking-[0.08em]"
          style={{
            color: overlays.heatPath ? C.energy : C.textSecondary,
            borderColor: overlays.heatPath ? C.energy : undefined,
          }}
        >
          <Flame className="h-3 w-3" aria-hidden="true" />
          HEAT
        </button>

        <button
          type="button"
          onClick={() => toggleOverlay('isolate')}
          aria-pressed={overlays.isolate}
          disabled={!hasSelectedPart && !overlays.isolate}
          title={hasSelectedPart ? 'Isolate selected assembly' : 'Click any tray or vessel part first to isolate'}
          className="glass focus-ring hover-band pointer-events-auto inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 font-mono text-[10px] font-extrabold tracking-[0.08em] disabled:opacity-65"
          style={{
            color: overlays.isolate ? C.accentPrimary : C.textSecondary,
            borderColor: overlays.isolate ? C.accentPrimary : undefined,
          }}
        >
          <Eye className="h-3 w-3" aria-hidden="true" />
          ISOLATE
        </button>

        {/* CAD Teardown Popover Trigger */}
        <button
          type="button"
          onClick={() => setTeardownOpen((v) => !v)}
          aria-pressed={teardownOpen || overlays.explode > 0.01}
          className="glass focus-ring hover-band pointer-events-auto inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 font-mono text-[10px] font-extrabold tracking-[0.08em]"
          style={{
            color: overlays.explode > 0.01 || teardownOpen ? C.accentPrimary : C.textSecondary,
            borderColor: overlays.explode > 0.01 || teardownOpen ? C.accentPrimary : undefined,
          }}
        >
          <Layers className="h-3 w-3" aria-hidden="true" />
          TEARDOWN{overlays.explode > 0.01 ? ` ${Math.round(overlays.explode * 100)}%` : ''}
        </button>

        {/* Instant Baseline ↔ Current Flip */}
        {hasBaseline && (
          <button
            type="button"
            onClick={onToggleViewingBaseline}
            aria-pressed={viewingBaseline}
            className="glass focus-ring hover-band pointer-events-auto inline-flex items-center gap-1 rounded-full px-3 py-1.5 font-mono text-[10px] font-extrabold tracking-[0.08em]"
            style={{
              backgroundColor: viewingBaseline ? C.accentPrimary : undefined,
              color: viewingBaseline ? C.onAccentPrimary : C.textPrimary,
            }}
          >
            <GitCompareArrows className="h-3 w-3" aria-hidden="true" />
            {viewingBaseline ? 'VIEWING: BASELINE (FLIP)' : 'BASELINE ↔ CURRENT'}
          </button>
        )}
      </div>

      {/* Expandable Zero-Lag CAD Teardown Drawer */}
      {teardownOpen && (
        <div
          className="glass-strong pointer-events-auto w-[278px] rounded-[16px] p-3"
          role="region"
          aria-label="CAD column teardown controls"
        >
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-extrabold tracking-[0.12em]" style={{ color: C.textSecondary }}>
              3-STAGE CAD TEARDOWN
            </span>
            <button
              type="button"
              onClick={() => onOverlaysChange({ ...overlays, explode: 0 })}
              className="focus-ring hover-band inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[9.5px] font-bold"
              style={{ borderColor: C.glassBorder, color: C.textSecondary }}
            >
              <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" />
              RESET
            </button>
          </div>

          <div className="mt-2">
            <div className="flex items-baseline justify-between text-[11px]">
              <span style={{ color: C.textMuted }}>
                {overlays.explode <= 0.05
                  ? 'Assembled'
                  : overlays.explode <= 0.38
                    ? 'Stage 1: Peel Catwalks'
                    : overlays.explode <= 0.72
                      ? 'Stage 2: Separate Auxiliaries'
                      : 'Stage 3: Fan Out Sieve Trays'}
              </span>
              <span className="font-mono font-bold" style={{ color: C.textPrimary }}>
                {Math.round(overlays.explode * 100)}%
              </span>
            </div>
            <input
              type="range"
              className="op-slider mt-1.5"
              min={0}
              max={1}
              step={0.01}
              value={overlays.explode}
              aria-label="Column teardown explosion progress"
              onChange={(e) => onOverlaysChange({ ...overlays, explode: Number(e.target.value) })}
              style={
                {
                  '--op-fill': `linear-gradient(to right, var(--fs-ink) 0%, var(--fs-ink) ${overlays.explode * 100}%, var(--fs-band-line) ${overlays.explode * 100}%, var(--fs-band-line) 100%)`,
                } as React.CSSProperties
              }
            />
          </div>

          <div className="mt-2.5 grid grid-cols-3 gap-1.5 font-mono text-[9.5px] font-bold">
            {[
              { label: '0% CLOSE', val: 0 },
              { label: '55% AUX', val: 0.55 },
              { label: '100% ALL', val: 1.0 },
            ].map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => onOverlaysChange({ ...overlays, explode: p.val })}
                className="focus-ring hover-band rounded-lg border py-1"
                style={{
                  borderColor: C.glassBorder,
                  backgroundColor: Math.abs(overlays.explode - p.val) < 0.04 ? C.bgElevated : 'transparent',
                  color: C.textPrimary,
                }}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
