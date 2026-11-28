'use client';

import { useState } from 'react';
import {
  ChevronDown,
  Cpu,
  Eye,
  Flame,
  GitCompareArrows,
  Layers,
  MessageSquare,
  RotateCcw,
  SlidersHorizontal,
  Wind,
  X,
} from 'lucide-react';
import type { ArenaColorOption, ArenaTeardownConfig } from '@/lib/arena/types';
import { C } from '@/lib/design/tokens';
import type { ColorMode3D, ShellMode, StageOverlays3D } from '@/lib/three/types';

const DEFAULT_COLOR_OPTIONS: ArenaColorOption[] = [
  { id: 'realistic', label: 'REAL' },
  { id: 'composition', label: 'COMPOSITION' },
  { id: 'temperature', label: 'TEMP °C' },
];

const DEFAULT_TEARDOWN_CONFIG: ArenaTeardownConfig = {
  title: 'CAD TEARDOWN',
  stages: [
    { maxProgress: 0.05, label: 'Assembled' },
    { maxProgress: 0.38, label: 'Stage 1: Outer Guards' },
    { maxProgress: 0.72, label: 'Stage 2: Auxiliaries' },
    { maxProgress: 1.0, label: 'Stage 3: Core Internals' },
  ],
  presets: [
    { label: '0% CLOSE', value: 0 },
    { label: '55% AUX', value: 0.55 },
    { label: '100% ALL', value: 1.0 },
  ],
};

export interface ArenaPrincipleAidsBarProps {
  shellMode: ShellMode;
  onShellModeChange: (mode: ShellMode) => void;
  colorMode: ColorMode3D;
  onColorModeChange: (mode: ColorMode3D) => void;
  colorModeOptions?: ArenaColorOption[];
  teardownConfig?: ArenaTeardownConfig;
  overlays: StageOverlays3D;
  onOverlaysChange: (next: StageOverlays3D) => void;
  hasSelectedPart: boolean;
  hasBaseline: boolean;
  viewingBaseline: boolean;
  onToggleViewingBaseline: () => void;
  drawerOpen?: boolean;
  lowPower?: boolean;
  onToggleLowPower?: () => void;
  onOpenFeedback?: () => void;
}

export function ArenaPrincipleAidsBar({
  shellMode,
  onShellModeChange,
  colorMode,
  onColorModeChange,
  colorModeOptions = DEFAULT_COLOR_OPTIONS,
  teardownConfig = DEFAULT_TEARDOWN_CONFIG,
  overlays,
  onOverlaysChange,
  hasSelectedPart,
  hasBaseline,
  viewingBaseline,
  onToggleViewingBaseline,
  drawerOpen = true,
  lowPower = false,
  onToggleLowPower,
  onOpenFeedback,
}: ArenaPrincipleAidsBarProps) {
  const [teardownOpen, setTeardownOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const toggleOverlay = (key: 'flowPath' | 'heatPath' | 'isolate') => {
    onOverlaysChange({ ...overlays, [key]: !overlays[key] });
  };

  const activeTeardownLabel =
    teardownConfig.stages.find((stage) => overlays.explode <= stage.maxProgress)?.label ??
    teardownConfig.stages[teardownConfig.stages.length - 1]?.label ??
    'Assembled';

  return (
    <div
      className={`pointer-events-none absolute left-3 top-[56px] z-20 flex max-w-[calc(100vw-24px)] flex-col items-start gap-2 md:top-[58px] ${
        drawerOpen ? 'md:max-w-[calc(100vw-384px)] xl:max-w-[calc(100vw-404px)]' : ''
      }`}
    >
      {/* Mobile (<768px) Compact 3D View Trigger */}
      <div className="flex items-center gap-1.5 md:hidden">
        <button
          type="button"
          onClick={() => setMobileMenuOpen((v) => !v)}
          aria-expanded={mobileMenuOpen}
          className="glass focus-ring hover-band pointer-events-auto inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-mono text-[10px] font-extrabold tracking-[0.08em]"
          style={{
            color: mobileMenuOpen ? C.accentPrimary : C.textPrimary,
            borderColor: mobileMenuOpen ? C.accentPrimary : undefined,
          }}
        >
          <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
          <span>3D VIEW · {shellMode.toUpperCase()}</span>
          <ChevronDown
            className={`h-3 w-3 transition-transform ${mobileMenuOpen ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>

        {hasBaseline && (
          <button
            type="button"
            onClick={onToggleViewingBaseline}
            aria-pressed={viewingBaseline}
            className="glass focus-ring hover-band pointer-events-auto inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 font-mono text-[9.5px] font-extrabold tracking-[0.08em]"
            style={{
              backgroundColor: viewingBaseline ? C.accentPrimary : undefined,
              color: viewingBaseline ? C.onAccentPrimary : C.textPrimary,
            }}
          >
            <GitCompareArrows className="h-3 w-3" aria-hidden="true" />
            {viewingBaseline ? 'BASELINE' : 'FLIP'}
          </button>
        )}
      </div>

      {/* Mobile Expandable 3D View & Controls Popover */}
      {mobileMenuOpen && (
        <div
          className="glass-strong pointer-events-auto flex w-[min(300px,calc(100vw-24px))] flex-col gap-3 rounded-[18px] p-3.5 md:hidden"
          role="region"
          aria-label="Mobile 3D view controls"
        >
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-extrabold tracking-[0.12em]" style={{ color: C.textSecondary }}>
              STAGE DISPLAY &amp; AIDS
            </span>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close 3D view menu"
              className="focus-ring rounded-md border p-1"
              style={{ borderColor: C.glassBorder, color: C.textSecondary }}
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>

          <div
            className="grid grid-cols-3 overflow-hidden rounded-full border font-mono text-[9.5px] font-extrabold tracking-[0.08em]"
            style={{ borderColor: C.glassBorder }}
            role="group"
            aria-label="Mobile shell mode"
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
                className={`focus-ring py-1.5 text-center transition-colors ${idx > 0 ? 'border-l' : ''}`}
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

          <div
            className="grid overflow-hidden rounded-full border font-mono text-[9.5px] font-extrabold tracking-[0.08em]"
            style={{
              borderColor: C.glassBorder,
              gridTemplateColumns: `repeat(${colorModeOptions.length}, minmax(0, 1fr))`,
            }}
            role="group"
            aria-label="Mobile colormap mode"
          >
            {colorModeOptions.map((opt, idx) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onColorModeChange(opt.id)}
                aria-pressed={colorMode === opt.id}
                className={`focus-ring truncate px-1 py-1.5 text-center transition-colors ${idx > 0 ? 'border-l' : ''}`}
                style={{
                  borderColor: C.glassBorder,
                  backgroundColor: colorMode === opt.id ? C.bgElevated : 'transparent',
                  color: colorMode === opt.id ? C.textPrimary : C.textSecondary,
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => toggleOverlay('flowPath')}
              aria-pressed={overlays.flowPath}
              className="focus-ring inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-[9.5px] font-extrabold"
              style={{
                borderColor: overlays.flowPath ? C.accentPrimary : C.glassBorder,
                color: overlays.flowPath ? C.accentPrimary : C.textSecondary,
                backgroundColor: C.bgBase,
              }}
            >
              <Wind className="h-3 w-3" aria-hidden="true" />
              FLOW
            </button>
            <button
              type="button"
              onClick={() => toggleOverlay('heatPath')}
              aria-pressed={overlays.heatPath}
              className="focus-ring inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-[9.5px] font-extrabold"
              style={{
                borderColor: overlays.heatPath ? C.energy : C.glassBorder,
                color: overlays.heatPath ? C.energy : C.textSecondary,
                backgroundColor: C.bgBase,
              }}
            >
              <Flame className="h-3 w-3" aria-hidden="true" />
              HEAT
            </button>
            {(hasSelectedPart || overlays.isolate) && (
              <button
                type="button"
                onClick={() => toggleOverlay('isolate')}
                aria-pressed={overlays.isolate}
                className="focus-ring inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-[9.5px] font-extrabold"
                style={{
                  borderColor: overlays.isolate ? C.accentPrimary : C.glassBorder,
                  color: overlays.isolate ? C.accentPrimary : C.textSecondary,
                  backgroundColor: C.bgBase,
                }}
              >
                <Eye className="h-3 w-3" aria-hidden="true" />
                ISOLATE
              </button>
            )}
          </div>

          <div>
            <div className="flex items-baseline justify-between text-[10.5px]">
              <span className="font-mono font-bold" style={{ color: C.textSecondary }}>
                {teardownConfig.title} · {activeTeardownLabel}
              </span>
              <span className="font-mono font-bold" style={{ color: C.textPrimary }}>
                {Math.round(overlays.explode * 100)}%
              </span>
            </div>
            <input
              type="range"
              className="op-slider mt-1"
              min={0}
              max={1}
              step={0.01}
              value={overlays.explode}
              aria-label="Mobile equipment teardown explosion progress"
              onChange={(e) => onOverlaysChange({ ...overlays, explode: Number(e.target.value) })}
              style={
                {
                  '--op-fill': `linear-gradient(to right, var(--fs-ink) 0%, var(--fs-ink) ${overlays.explode * 100}%, var(--fs-band-line) ${overlays.explode * 100}%, var(--fs-band-line) 100%)`,
                } as React.CSSProperties
              }
            />
          </div>

          <div className="flex items-center justify-between gap-2 border-t pt-2.5" style={{ borderColor: C.glassBorder }}>
            {onToggleLowPower && (
              <button
                type="button"
                onClick={onToggleLowPower}
                aria-pressed={lowPower}
                className="focus-ring inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-[9.5px] font-bold"
                style={{
                  borderColor: lowPower ? C.statusSuccess : C.glassBorder,
                  color: lowPower ? C.statusSuccess : C.textSecondary,
                  backgroundColor: C.bgBase,
                }}
              >
                <Cpu className="h-3 w-3" aria-hidden="true" />
                {lowPower ? 'ECO ON' : 'ECO MODE'}
              </button>
            )}
            {onOpenFeedback && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenFeedback();
                }}
                className="focus-ring inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-[9.5px] font-bold"
                style={{
                  borderColor: C.glassBorder,
                  color: '#25D366',
                  backgroundColor: C.bgBase,
                }}
              >
                <MessageSquare className="h-3 w-3" aria-hidden="true" />
                FEEDBACK
              </button>
            )}
          </div>
        </div>
      )}

      {/* Desktop (>=768px) Single-Row Compact Principle Aids Bar */}
      <div className="hidden flex-wrap items-center gap-1.5 md:flex">
        {/* Shell mode */}
        <div
          className="glass pointer-events-auto flex overflow-hidden rounded-full font-mono text-[9.5px] font-extrabold tracking-[0.08em]"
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
              className={`focus-ring px-2.5 py-1 transition-colors ${idx > 0 ? 'border-l' : ''}`}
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
          className="glass pointer-events-auto flex overflow-hidden rounded-full font-mono text-[9.5px] font-extrabold tracking-[0.08em]"
          role="group"
          aria-label="Equipment colormap mode"
        >
          {colorModeOptions.map((opt, idx) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onColorModeChange(opt.id)}
              aria-pressed={colorMode === opt.id}
              className={`focus-ring px-2.5 py-1 transition-colors ${idx > 0 ? 'border-l' : ''}`}
              style={{
                borderColor: C.glassBorder,
                backgroundColor: colorMode === opt.id ? C.bgElevated : 'transparent',
                color: colorMode === opt.id ? C.textPrimary : C.textSecondary,
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Principle Diagnostic Toggles */}
        <button
          type="button"
          onClick={() => toggleOverlay('flowPath')}
          aria-pressed={overlays.flowPath}
          title="Toggle X-Ray pipes & internal sight-flow"
          className="glass focus-ring hover-band pointer-events-auto inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-mono text-[9.5px] font-extrabold tracking-[0.08em]"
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
          className="glass focus-ring hover-band pointer-events-auto inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-mono text-[9.5px] font-extrabold tracking-[0.08em]"
          style={{
            color: overlays.heatPath ? C.energy : C.textSecondary,
            borderColor: overlays.heatPath ? C.energy : undefined,
          }}
        >
          <Flame className="h-3 w-3" aria-hidden="true" />
          HEAT
        </button>

        {(hasSelectedPart || overlays.isolate) && (
          <button
            type="button"
            onClick={() => toggleOverlay('isolate')}
            aria-pressed={overlays.isolate}
            title="Isolate selected assembly"
            className="glass focus-ring hover-band pointer-events-auto inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-mono text-[9.5px] font-extrabold tracking-[0.08em]"
            style={{
              color: overlays.isolate ? C.accentPrimary : C.textSecondary,
              borderColor: overlays.isolate ? C.accentPrimary : undefined,
            }}
          >
            <Eye className="h-3 w-3" aria-hidden="true" />
            ISOLATE
          </button>
        )}

        {/* CAD Teardown Popover Trigger */}
        <button
          type="button"
          onClick={() => setTeardownOpen((v) => !v)}
          aria-pressed={teardownOpen || overlays.explode > 0.01}
          className="glass focus-ring hover-band pointer-events-auto inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-mono text-[9.5px] font-extrabold tracking-[0.08em]"
          style={{
            color: overlays.explode > 0.01 || teardownOpen ? C.accentPrimary : C.textSecondary,
            borderColor: overlays.explode > 0.01 || teardownOpen ? C.accentPrimary : undefined,
          }}
        >
          <Layers className="h-3 w-3" aria-hidden="true" />
          TEARDOWN{overlays.explode > 0.01 ? ` ${Math.round(overlays.explode * 100)}%` : ''}
        </button>

        {/* Instant Baseline <-> Current Flip */}
        {hasBaseline && (
          <button
            type="button"
            onClick={onToggleViewingBaseline}
            aria-pressed={viewingBaseline}
            className="glass focus-ring hover-band pointer-events-auto inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-mono text-[9.5px] font-extrabold tracking-[0.08em]"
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

      {/* Expandable Zero-Lag CAD Teardown Drawer (Desktop) */}
      {teardownOpen && (
        <div
          className="glass-strong pointer-events-auto hidden w-[278px] rounded-[16px] p-3 md:block"
          role="region"
          aria-label="CAD teardown controls"
        >
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-extrabold tracking-[0.12em]" style={{ color: C.textSecondary }}>
              {teardownConfig.title}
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
              <span style={{ color: C.textMuted }}>{activeTeardownLabel}</span>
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
              aria-label="Equipment teardown explosion progress"
              onChange={(e) => onOverlaysChange({ ...overlays, explode: Number(e.target.value) })}
              style={
                {
                  '--op-fill': `linear-gradient(to right, var(--fs-ink) 0%, var(--fs-ink) ${overlays.explode * 100}%, var(--fs-band-line) ${overlays.explode * 100}%, var(--fs-band-line) 100%)`,
                } as React.CSSProperties
              }
            />
          </div>

          <div className="mt-2.5 grid grid-cols-3 gap-1.5 font-mono text-[9.5px] font-bold">
            {teardownConfig.presets.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => onOverlaysChange({ ...overlays, explode: p.value })}
                className="focus-ring hover-band rounded-lg border py-1"
                style={{
                  borderColor: C.glassBorder,
                  backgroundColor: Math.abs(overlays.explode - p.value) < 0.04 ? C.bgElevated : 'transparent',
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
