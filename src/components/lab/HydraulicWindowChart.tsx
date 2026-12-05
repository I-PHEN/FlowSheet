'use client';

import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, RotateCcw, Sliders } from 'lucide-react';
import { C } from '@/lib/design/tokens';
import {
  buildHydraulicWindowCurves,
  type HydraulicWindowPoint,
} from '@/lib/distillation/hydraulics';
import {
  DEFAULT_TRAY_DESIGN,
  type DistillationInput,
  type DistillationResult,
  type HydraulicRegime,
} from '@/lib/distillation/schema';
import { OperateSlider } from './OperateSlider';

const SVG_W = 320;
const SVG_H = 248;
const PAD_L = 42;
const PAD_R = 14;
const PAD_T = 16;
const PAD_B = 34;
const PLOT_W = SVG_W - PAD_L - PAD_R;
const PLOT_H = SVG_H - PAD_T - PAD_B;

function pointsToPath(pts: HydraulicWindowPoint[], sx: (L: number) => number, sy: (V: number) => number, closed = false): string {
  if (pts.length === 0) return '';
  const body = pts
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${sx(pt.L).toFixed(1)} ${sy(pt.V).toFixed(1)}`)
    .join(' ');
  return closed ? `${body} Z` : body;
}

function regimeColors(regime: HydraulicRegime): { color: string; bg: string; border: string } {
  switch (regime) {
    case 'normal':
      return {
        color: C.statusSuccess,
        bg: 'rgba(22, 101, 52, 0.12)',
        border: 'rgba(22, 101, 52, 0.30)',
      };
    case 'near_flood':
    case 'weeping':
      return {
        color: C.statusWarning,
        bg: 'rgba(180, 83, 9, 0.12)',
        border: 'rgba(180, 83, 9, 0.32)',
      };
    case 'flooding':
    case 'downcomer_flood':
    case 'dumping':
    case 'infeasible':
    default:
      return {
        color: C.statusError,
        bg: 'rgba(176, 62, 32, 0.12)',
        border: 'rgba(176, 62, 32, 0.35)',
      };
  }
}

export interface HydraulicWindowChartProps {
  result: DistillationResult;
  input: DistillationInput;
  onInputChange: (next: DistillationInput) => void;
  aiHighlightedFields?: Set<keyof DistillationInput>;
  onOpenProvenance?: (id: string) => void;
}

export function HydraulicWindowChart({
  result,
  input,
  onInputChange,
  aiHighlightedFields,
  onOpenProvenance,
}: HydraulicWindowChartProps) {
  const [hoveredSec, setHoveredSec] = useState<'rectifying' | 'stripping' | null>(null);
  const [hardwareOpen, setHardwareOpen] = useState(false);

  const hyd = result.hydraulics;
  const curves = useMemo(() => buildHydraulicWindowCurves(hyd), [hyd]);

  const sx = (L: number) => PAD_L + Math.max(0, Math.min(1, L / curves.maxL)) * PLOT_W;
  const sy = (V: number) => SVG_H - PAD_B - Math.max(0, Math.min(1, V / curves.maxV)) * PLOT_H;

  const badge = regimeColors(hyd.regime);
  const maxFlood = Math.max(hyd.maxJetFloodFrac, hyd.maxDowncomerBackupFrac);

  const diameter = input.columnDiameterM ?? DEFAULT_TRAY_DESIGN.columnDiameterM;
  const spacing = input.traySpacingM ?? DEFAULT_TRAY_DESIGN.traySpacingM;
  const weirHeight = input.weirHeightM ?? DEFAULT_TRAY_DESIGN.weirHeightM;
  const holeAreaFrac = input.holeAreaFrac ?? DEFAULT_TRAY_DESIGN.holeAreaFrac;
  const designDirty =
    Math.abs(diameter - DEFAULT_TRAY_DESIGN.columnDiameterM) > 1e-4 ||
    Math.abs(spacing - DEFAULT_TRAY_DESIGN.traySpacingM) > 1e-4 ||
    Math.abs(weirHeight - DEFAULT_TRAY_DESIGN.weirHeightM) > 1e-5 ||
    Math.abs(holeAreaFrac - DEFAULT_TRAY_DESIGN.holeAreaFrac) > 1e-5;

  const activeSec = hoveredSec
    ? hoveredSec === 'rectifying'
      ? hyd.rectifying
      : hyd.stripping
    : hyd.governingSection === 'rectifying'
      ? hyd.rectifying
      : hyd.stripping;

  const xTicks = [0.25, 0.5, 0.75, 1.0].map((f) => Math.round((curves.maxL * f) / 50) * 50);
  const yTicks = [0.25, 0.5, 0.75, 1.0].map((f) => Math.round((curves.maxV * f) / 50) * 50);

  return (
    <div className="space-y-3">
      {/* Regime Status Banner */}
      <div
        className="rounded-[14px] border p-3"
        style={{ borderColor: C.glassBorder, backgroundColor: C.bgBase }}
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-[13px] font-bold" style={{ color: C.textPrimary }}>
              Sieve-Tray Hydraulic Window
            </h3>
            <p className="text-[10.5px]" style={{ color: C.textMuted }}>
              Fair jet flood · Francis weir ΔP · Eduljee weep
            </p>
          </div>
          <span
            className="rounded-full border px-2.5 py-0.5 font-mono text-[9.5px] font-extrabold tracking-wider"
            style={{
              backgroundColor: badge.bg,
              color: badge.color,
              borderColor: badge.border,
            }}
          >
            {hyd.regimeLabel}
          </span>
        </div>

        <div className="mt-2.5 grid grid-cols-3 gap-1.5 font-mono">
          <div
            className="rounded-xl border px-2 py-1.5"
            style={{ borderColor: C.glassBorder, backgroundColor: C.bgElevated }}
          >
            <div className="text-[9.5px]" style={{ color: C.textMuted }}>
              Max Flood
            </div>
            <div
              className="text-[12px] font-bold"
              style={{
                color:
                  maxFlood >= 1.0
                    ? C.statusError
                    : maxFlood >= 0.8
                      ? C.statusWarning
                      : C.textPrimary,
              }}
            >
              {hyd.regime === 'infeasible' ? '--' : `${(maxFlood * 100).toFixed(0)}%`}
            </div>
          </div>

          <div
            className="rounded-xl border px-2 py-1.5"
            style={{ borderColor: C.glassBorder, backgroundColor: C.bgElevated }}
          >
            <div className="text-[9.5px]" style={{ color: C.textMuted }}>
              Column ΔP
            </div>
            <div className="text-[12px] font-bold" style={{ color: C.textPrimary }}>
              {hyd.columnDeltaPBar.toFixed(3)} bar
            </div>
          </div>

          <div
            className="rounded-xl border px-2 py-1.5"
            style={{ borderColor: C.glassBorder, backgroundColor: C.bgElevated }}
          >
            <div className="text-[9.5px]" style={{ color: C.textMuted }}>
              Tray Eff Ea
            </div>
            <div
              className="text-[12px] font-bold"
              style={{
                color:
                  hyd.efficiencyDegraded
                    ? hyd.effectiveEfficiency < 0.6
                      ? C.statusError
                      : C.statusWarning
                    : C.statusSuccess,
              }}
            >
              {hyd.regime === 'infeasible'
                ? '--'
                : `${(hyd.effectiveEfficiency * 100).toFixed(0)}%`}
            </div>
          </div>
        </div>
      </div>

      {/* SVG Operating Window Chart */}
      <div
        className="relative overflow-hidden rounded-[14px] border p-1.5"
        style={{ backgroundColor: C.diagramWellBg, borderColor: C.diagramWellBorder }}
      >
        <svg
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          className="w-full select-none"
          role="img"
          aria-label="Sieve tray hydraulic operating window chart"
        >
          {/* Gridlines & Ticks */}
          {xTicks.map((tickL) => (
            <g key={`x-${tickL}`}>
              <line
                x1={sx(tickL)}
                y1={PAD_T}
                x2={sx(tickL)}
                y2={SVG_H - PAD_B}
                stroke="var(--fs-band-line)"
                strokeWidth="0.7"
                strokeDasharray="2 3"
              />
              <text
                x={sx(tickL)}
                y={SVG_H - PAD_B + 12}
                textAnchor="middle"
                fontSize="8"
                fill="var(--fs-ink-faint)"
                fontFamily="var(--font-mono)"
              >
                {tickL}
              </text>
            </g>
          ))}
          {yTicks.map((tickV) => (
            <g key={`y-${tickV}`}>
              <line
                x1={PAD_L}
                y1={sy(tickV)}
                x2={SVG_W - PAD_R}
                y2={sy(tickV)}
                stroke="var(--fs-band-line)"
                strokeWidth="0.7"
                strokeDasharray="2 3"
              />
              <text
                x={PAD_L - 5}
                y={sy(tickV) + 3}
                textAnchor="end"
                fontSize="8"
                fill="var(--fs-ink-faint)"
                fontFamily="var(--font-mono)"
              >
                {tickV}
              </text>
            </g>
          ))}

          {/* Plot Border */}
          <rect
            x={PAD_L}
            y={PAD_T}
            width={PLOT_W}
            height={PLOT_H}
            fill="none"
            stroke="var(--fs-band-line)"
            strokeWidth="1"
          />

          {/* Shaded Safe & Margin Operating Regions */}
          {curves.safePolygon.length >= 3 && (
            <path
              d={pointsToPath(curves.safePolygon, sx, sy, true)}
              fill="var(--status-success)"
              fillOpacity="0.14"
            />
          )}
          {curves.marginPolygon.length >= 3 && (
            <path
              d={pointsToPath(curves.marginPolygon, sx, sy, true)}
              fill="var(--status-warning)"
              fillOpacity="0.12"
            />
          )}

          {/* Hydraulic Boundary Curves */}
          <path
            d={pointsToPath(curves.jetFlood100, sx, sy)}
            fill="none"
            stroke="var(--status-error)"
            strokeWidth="1.65"
          />
          <path
            d={pointsToPath(curves.jetFlood85, sx, sy)}
            fill="none"
            stroke="var(--status-warning)"
            strokeWidth="1.2"
            strokeDasharray="4 3"
          />
          {curves.dcBackup100.length >= 2 && (
            <path
              d={pointsToPath(curves.dcBackup100, sx, sy)}
              fill="none"
              stroke="var(--fs-energy)"
              strokeWidth="1.45"
              strokeDasharray="2 2.5"
            />
          )}
          <path
            d={pointsToPath(curves.weepLimit, sx, sy)}
            fill="none"
            stroke="var(--fs-cw)"
            strokeWidth="1.5"
          />

          {/* Feed Jump Connector (Rectifying -> Stripping) */}
          {hyd.regime !== 'infeasible' && (
            <line
              x1={sx(curves.rectPoint.L)}
              y1={sy(curves.rectPoint.V)}
              x2={sx(curves.stripPoint.L)}
              y2={sy(curves.stripPoint.V)}
              stroke="var(--fs-ink-faint)"
              strokeWidth="1.1"
              strokeDasharray="3 2.5"
            />
          )}

          {/* Rectifying & Stripping Operating Dots */}
          {hyd.regime !== 'infeasible' && (
            <>
              <g
                className="cursor-pointer"
                onMouseEnter={() => setHoveredSec('rectifying')}
                onMouseLeave={() => setHoveredSec(null)}
              >
                <circle
                  cx={sx(curves.rectPoint.L)}
                  cy={sy(curves.rectPoint.V)}
                  r="10"
                  fill="transparent"
                />
                <circle
                  cx={sx(curves.rectPoint.L)}
                  cy={sy(curves.rectPoint.V)}
                  r={hoveredSec === 'rectifying' ? 5.6 : 4.5}
                  fill="var(--fs-cw)"
                  stroke="var(--fs-paper)"
                  strokeWidth="1.4"
                />
                <text
                  x={sx(curves.rectPoint.L)}
                  y={sy(curves.rectPoint.V) - 8}
                  textAnchor="middle"
                  fontSize="8.5"
                  fontWeight="800"
                  fill="var(--fs-ink)"
                  fontFamily="var(--font-mono)"
                >
                  R
                </text>
              </g>

              <g
                className="cursor-pointer"
                onMouseEnter={() => setHoveredSec('stripping')}
                onMouseLeave={() => setHoveredSec(null)}
              >
                <circle
                  cx={sx(curves.stripPoint.L)}
                  cy={sy(curves.stripPoint.V)}
                  r="10"
                  fill="transparent"
                />
                <circle
                  cx={sx(curves.stripPoint.L)}
                  cy={sy(curves.stripPoint.V)}
                  r={hoveredSec === 'stripping' ? 5.6 : 4.5}
                  fill="var(--fs-energy)"
                  stroke="var(--fs-paper)"
                  strokeWidth="1.4"
                />
                <text
                  x={sx(curves.stripPoint.L)}
                  y={sy(curves.stripPoint.V) - 8}
                  textAnchor="middle"
                  fontSize="8.5"
                  fontWeight="800"
                  fill="var(--fs-ink)"
                  fontFamily="var(--font-mono)"
                >
                  S
                </text>
              </g>
            </>
          )}

          {/* Axis Labels */}
          <text
            x={PAD_L + PLOT_W / 2}
            y={SVG_H - 6}
            textAnchor="middle"
            fontSize="9"
            fontWeight="700"
            fill="var(--fs-ink-soft)"
            fontFamily="var(--font-mono)"
          >
            Liquid Traffic L (kmol/h)
          </text>
          <text
            x={11}
            y={PAD_T + PLOT_H / 2}
            textAnchor="middle"
            fontSize="9"
            fontWeight="700"
            fill="var(--fs-ink-soft)"
            fontFamily="var(--font-mono)"
            transform={`rotate(-90 11 ${PAD_T + PLOT_H / 2})`}
          >
            Vapor Traffic V (kmol/h)
          </text>
        </svg>

        {/* Compact Chart Legend */}
        <div
          className="mt-1 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 px-1.5 font-mono text-[9.5px]"
          style={{ color: C.textSecondary }}
        >
          <span className="inline-flex items-center gap-1">
            <span
              className="h-2.5 w-2.5 rounded-sm"
              style={{ backgroundColor: 'rgba(22, 101, 52, 0.25)', border: '1px solid var(--status-success)' }}
            />
            Safe
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-0.5 w-3" style={{ backgroundColor: 'var(--status-error)' }} />
            Jet 100%
          </span>
          <span className="inline-flex items-center gap-1">
            <span
              className="h-0.5 w-3 border-b border-dotted"
              style={{ borderColor: 'var(--fs-energy)' }}
            />
            DC 100%
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-0.5 w-3" style={{ backgroundColor: 'var(--fs-cw)' }} />
            Weep
          </span>
        </div>

        {/* Active Section Readout Strip */}
        {hyd.regime !== 'infeasible' && (
          <div
            className="mt-1.5 flex items-center justify-between rounded-lg px-2.5 py-1 font-mono text-[10px]"
            style={{ backgroundColor: C.bgElevated, color: C.textPrimary }}
          >
            <span className="font-bold uppercase">
              {activeSec.section === 'rectifying' ? 'R · Rectifying' : 'S · Stripping'}
            </span>
            <span>
              V={activeSec.vaporFlowKmolH.toFixed(0)} · L={activeSec.liquidFlowKmolH.toFixed(0)} ·{' '}
              {(activeSec.jetFloodFrac * 100).toFixed(0)}% fld · Ea {(activeSec.stageEfficiency * 100).toFixed(0)}%
            </span>
          </div>
        )}
      </div>

      {/* Two-Section Hydraulic Breakdown Table */}
      <div
        className="rounded-[14px] border p-3"
        style={{ borderColor: C.glassBorder, backgroundColor: C.bgBase }}
      >
        <div className="mb-2 flex items-center justify-between font-mono text-[10px] font-bold tracking-wider" style={{ color: C.textMuted }}>
          <span>SECTION HYDRAULICS BREAKDOWN</span>
          <span>ρV {activeSec.rhoV.toFixed(2)} · ρL {activeSec.rhoL.toFixed(0)} kg/m³</span>
        </div>

        <table className="w-full font-mono text-[10.5px]">
          <thead>
            <tr className="border-b text-left" style={{ borderColor: C.glassBorder, color: C.textMuted }}>
              <th className="pb-1 font-semibold">Metric</th>
              <th className="pb-1 text-right font-semibold" style={{ color: C.cw }}>
                Rect
              </th>
              <th className="pb-1 text-right font-semibold" style={{ color: C.energy }}>
                Strip
              </th>
            </tr>
          </thead>
          <tbody className="divide-y" style={{ borderColor: C.glassBorder, color: C.textPrimary }}>
            <tr style={{ borderColor: C.glassBorder }}>
              <td className="py-1" style={{ color: C.textSecondary }}>
                Jet Flood (Fair)
              </td>
              <td className="py-1 text-right font-bold">
                {(hyd.rectifying.jetFloodFrac * 100).toFixed(1)}%
              </td>
              <td className="py-1 text-right font-bold">
                {(hyd.stripping.jetFloodFrac * 100).toFixed(1)}%
              </td>
            </tr>
            <tr style={{ borderColor: C.glassBorder }}>
              <td className="py-1" style={{ color: C.textSecondary }}>
                DC Froth Backup
              </td>
              <td className="py-1 text-right font-bold">
                {(hyd.rectifying.downcomerBackupFrac * 100).toFixed(1)}%
              </td>
              <td className="py-1 text-right font-bold">
                {(hyd.stripping.downcomerBackupFrac * 100).toFixed(1)}%
              </td>
            </tr>
            <tr style={{ borderColor: C.glassBorder }}>
              <td className="py-1" style={{ color: C.textSecondary }}>
                Weep Ratio (uh,min/uh)
              </td>
              <td className="py-1 text-right font-bold">
                {hyd.rectifying.weepRatio.toFixed(2)}×
              </td>
              <td className="py-1 text-right font-bold">
                {hyd.stripping.weepRatio.toFixed(2)}×
              </td>
            </tr>
            <tr style={{ borderColor: C.glassBorder }}>
              <td className="py-1" style={{ color: C.textSecondary }}>
                Tray ΔP
              </td>
              <td className="py-1 text-right font-bold">
                {(hyd.rectifying.trayDeltaPBar * 1000).toFixed(1)} mbar
              </td>
              <td className="py-1 text-right font-bold">
                {(hyd.stripping.trayDeltaPBar * 1000).toFixed(1)} mbar
              </td>
            </tr>
            <tr style={{ borderColor: C.glassBorder }}>
              <td className="py-1" style={{ color: C.textSecondary }}>
                Hole Vel uh
              </td>
              <td className="py-1 text-right font-bold">
                {hyd.rectifying.holeVelocityMs.toFixed(1)} m/s
              </td>
              <td className="py-1 text-right font-bold">
                {hyd.stripping.holeVelocityMs.toFixed(1)} m/s
              </td>
            </tr>
            <tr style={{ borderColor: C.glassBorder }}>
              <td className="py-1" style={{ color: C.textSecondary }}>
                Murphree Eff Ea
              </td>
              <td className="py-1 text-right font-bold">
                {(hyd.rectifying.stageEfficiency * 100).toFixed(0)}%
              </td>
              <td className="py-1 text-right font-bold">
                {(hyd.stripping.stageEfficiency * 100).toFixed(0)}%
              </td>
            </tr>
          </tbody>
        </table>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 border-t pt-2 font-mono text-[9.5px]" style={{ borderColor: C.glassBorder, color: C.textMuted }}>
          <span>σ {(activeSec.sigmaNm * 1000).toFixed(1)} mN/m · Flv {activeSec.flowParameterFlv.toFixed(3)}</span>
          {onOpenProvenance && (
            <button
              type="button"
              onClick={() => onOpenProvenance('hydraulics_fair_flood')}
              className="focus-ring underline-offset-2 hover:underline"
              style={{ color: C.accentPrimary }}
            >
              Fair · Eduljee · Colburn
            </button>
          )}
        </div>
      </div>

      {/* Collapsible Tray Hardware Geometry Controls */}
      <div
        className="rounded-[14px] border p-3"
        style={{ borderColor: C.glassBorder, backgroundColor: C.bgBase }}
      >
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setHardwareOpen((v) => !v)}
            className="focus-ring flex flex-1 items-center justify-between gap-2 text-left"
          >
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold tracking-wider" style={{ color: C.textPrimary }}>
              <Sliders className="h-3.5 w-3.5" style={{ color: C.accentPrimary }} aria-hidden="true" />
              TRAY HARDWARE · Dc {diameter.toFixed(2)}m · Ts {spacing.toFixed(2)}m
            </span>
            {hardwareOpen ? (
              <ChevronUp className="h-3.5 w-3.5 shrink-0" style={{ color: C.textMuted }} />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 shrink-0" style={{ color: C.textMuted }} />
            )}
          </button>
          {designDirty && (
            <button
              type="button"
              onClick={() =>
                onInputChange({
                  ...input,
                  columnDiameterM: DEFAULT_TRAY_DESIGN.columnDiameterM,
                  traySpacingM: DEFAULT_TRAY_DESIGN.traySpacingM,
                  weirHeightM: DEFAULT_TRAY_DESIGN.weirHeightM,
                  holeAreaFrac: DEFAULT_TRAY_DESIGN.holeAreaFrac,
                })
              }
              aria-label="Reset tray hardware geometry"
              className="focus-ring hover-band inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold"
              style={{ borderColor: C.glassBorder, color: C.textSecondary, backgroundColor: C.bgElevated }}
            >
              <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" />
              RESET
            </button>
          )}
        </div>

        {hardwareOpen && (
          <div className="mt-3 space-y-2.5 border-t pt-2.5" style={{ borderColor: C.glassBorder }}>
            <OperateSlider
              label="Column diameter Dc"
              value={diameter}
              unit="m"
              min={1.6}
              max={4.5}
              step={0.05}
              fmt={(v) => v.toFixed(2)}
              onChange={(v) => onInputChange({ ...input, columnDiameterM: v })}
              aiHighlighted={aiHighlightedFields?.has('columnDiameterM')}
            />
            <OperateSlider
              label="Tray spacing Ts"
              value={spacing}
              unit="m"
              min={0.25}
              max={0.75}
              step={0.05}
              fmt={(v) => v.toFixed(2)}
              onChange={(v) => onInputChange({ ...input, traySpacingM: v })}
              aiHighlighted={aiHighlightedFields?.has('traySpacingM')}
            />
            <OperateSlider
              label="Outlet weir height hw"
              value={weirHeight}
              unit="mm"
              min={0.025}
              max={0.1}
              step={0.005}
              fmt={(v) => (v * 1000).toFixed(0)}
              onChange={(v) => onInputChange({ ...input, weirHeightM: v })}
              aiHighlighted={aiHighlightedFields?.has('weirHeightM')}
            />
            <OperateSlider
              label="Sieve hole area Ah/Aa"
              value={holeAreaFrac}
              unit="%"
              min={0.05}
              max={0.14}
              step={0.005}
              fmt={(v) => (v * 100).toFixed(1)}
              onChange={(v) => onInputChange({ ...input, holeAreaFrac: v })}
              aiHighlighted={aiHighlightedFields?.has('holeAreaFrac')}
            />
          </div>
        )}
      </div>
    </div>
  );
}
