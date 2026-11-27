'use client';

/**
 * Pure presentational flowsheet SVG — the ONE-sheet textbook PFD renderer.
 *
 * No hooks, no browser APIs: renders on the server (library thumbnails)
 * and inside the interactive canvas alike. Handlers are optional props;
 * the interactive wrapper supplies them, the static thumbnail does not.
 *
 * Every plant arrives as a PlantLayout (hand-authored prebuilt or
 * computed), and every plant gets the textbook drawing-office treatment:
 *
 *   - a sheet frame + title block (the drawing is a document)
 *   - unit tag + name placed by the label engine, never under a line
 *   - optional textbook stream micro-labels & amber energy duty chips
 *   - live column tray Composition / Temperature gradient fill + legend
 *   - sheet-colored masks behind text so any residual crossing passes behind
 *
 * All colors are CSS variable references — applied through inline `style`
 * (SVG presentation attributes cannot resolve var()), switching cleanly
 * between light "white desk" and dark "charcoal" themes.
 */

import { C, FONT, STREAM_STYLE, STREAM_W, STREAM_W_HI } from '@/lib/design/tokens';
import type { PlantResult } from '@/lib/engine/types';
import {
  legendStopsFor,
  type ColumnColorMode,
} from '@/lib/flowsheet/colormaps';
import { REFERENCE_LAYOUT, type PlantLayout, type StreamEdge, type UnitNode } from '@/lib/flowsheet/layout';
import { placeAnnotations, placeUnitLabels, polyHitsRect, unitHitRect, type Rect, type UnitLabel } from '@/lib/flowsheet/labels';
import { pointAt, polyLen } from '@/lib/flowsheet/geom';
import { UnitSymbol } from './Symbols';

export interface Focus {
  type: 'unit' | 'stream';
  id: string;
}

interface DiagramProps {
  /** the plant to draw (defaults to the SMR reference sheet) */
  layout?: PlantLayout;
  /** controlled viewBox (pan/zoom); default = full canvas */
  view?: { x: number; y: number; w: number; h: number };
  /** optional solved result — enables live column tray gradients & energy duty chips */
  result?: PlantResult;
  /** distillation tower coloring mode */
  colorMode?: ColumnColorMode;
  /** focused unit/stream (halo + emphasis) — selection or tour spotlight */
  focus?: Focus | null;
  /** a narrative beat may illuminate several related items at once */
  spotlights?: Focus[];
  /** hovered unit/stream (stroke emphasis only) */
  hover?: Focus | null;
  onUnitEnter?: (id: string | null) => void;
  onUnitClick?: (id: string) => void;
  onStreamEnter?: (id: string | null) => void;
  onStreamClick?: (id: string) => void;
  /** click on empty canvas (deselect) */
  onBackgroundClick?: () => void;
  /** suppress interactivity (thumbnail) */
  static?: boolean;
  /** ids newly added during a live AI build — triggers entrance draw/pop animations */
  freshIds?: ReadonlySet<string>;
  /** leave SVG background transparent so ambient canvas shows outside the sheet */
  transparentBg?: boolean;
  /** omit the bottom-right engineering title-block card inside compact/studio views */
  hideTitleBlock?: boolean;
}

function Arrow({ x, y, angle, color }: { x: number; y: number; angle: number; color: string }) {
  const L = 10;
  const W = 5;
  return (
    <polygon
      points={`${x},${y} ${x - L * Math.cos(angle) + W * Math.sin(angle)},${y - L * Math.sin(angle) - W * Math.cos(angle)} ${x - L * Math.cos(angle) - W * Math.sin(angle)},${y - L * Math.sin(angle) + W * Math.cos(angle)}`}
      stroke="none"
      style={{ fill: color }}
    />
  );
}

const DUTY_KINDS = new Set(['condenser', 'reboiler', 'heater', 'chiller', 'furnace']);

const LAYOUT_CACHE = new WeakMap<
  PlantLayout,
  {
    unitLabels: Map<string, UnitLabel>;
    annotations: ReturnType<typeof placeAnnotations>;
  }
>();

function getPlacedLayoutText(L: PlantLayout) {
  let cached = LAYOUT_CACHE.get(L);
  if (!cached) {
    cached = {
      unitLabels: placeUnitLabels(L),
      annotations: placeAnnotations(L),
    };
    LAYOUT_CACHE.set(L, cached);
  }
  return cached;
}

function fmtDutyMw(prefix: string, raw: number): string {
  const val = Math.abs(raw);
  const digits = val >= 10 ? 1 : 2;
  return `${prefix} ${val.toFixed(digits)} MW`;
}

function extractDutyLabel(u: UnitNode, result?: PlantResult): string | null {
  if (!result || !DUTY_KINDS.has(u.kind)) return null;
  const ur = result.units[u.id];
  if (!ur) return null;
  const metric =
    ur.metrics.find((m) => m.label === 'Duty') ??
    ur.metrics.find((m) => /duty/i.test(m.label));
  if (!metric) return null;
  const prefix = u.kind === 'condenser' ? 'Qc' : u.kind === 'reboiler' ? 'Qr' : 'Q';
  if (typeof metric.raw === 'number' && Number.isFinite(metric.raw)) {
    return fmtDutyMw(prefix, metric.raw);
  }
  const mwMatch = metric.value.match(/[-+]?\d+(?:\.\d+)?\s*MW/i);
  if (mwMatch) {
    return `${prefix} ${mwMatch[0].replace('-', '')}`;
  }
  return null;
}

function extractColumnDuties(u: UnitNode, result?: PlantResult): Array<{ text: string; role: 'cond' | 'reb' }> {
  if (!result || u.kind !== 'dcolumn') return [];
  const ur = result.units[u.id];
  if (!ur) return [];
  const out: Array<{ text: string; role: 'cond' | 'reb' }> = [];
  const condM = ur.metrics.find((m) => /condenser.*duty/i.test(m.label));
  const rebM = ur.metrics.find((m) => /reboiler.*duty/i.test(m.label));
  if (condM && typeof condM.raw === 'number' && Number.isFinite(condM.raw)) {
    out.push({ text: fmtDutyMw('Qc', condM.raw), role: 'cond' });
  }
  if (rebM && typeof rebM.raw === 'number' && Number.isFinite(rebM.raw)) {
    out.push({ text: fmtDutyMw('Qr', rebM.raw), role: 'reb' });
  }
  return out;
}

interface PlacedDutyChip {
  unitId: string;
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
}

function placeDutyChips(
  L: PlantLayout,
  unitLabels: Map<string, UnitLabel>,
  result?: PlantResult,
): PlacedDutyChip[] {
  if (!result) return [];
  const chips: PlacedDutyChip[] = [];
  const taken: Rect[] = [];
  for (const lab of unitLabels.values()) taken.push(lab.rect);
  taken.push({
    x: L.titleBlock.x - 6,
    y: L.titleBlock.y - 6,
    w: L.titleBlock.w + 12,
    h: L.titleBlock.h + 12,
  });

  const fits = (r: Rect): boolean => {
    if (
      r.x < L.sheet.x + 8 ||
      r.y < L.sheet.y + 8 ||
      r.x + r.w > L.sheet.x + L.sheet.w - 8 ||
      r.y + r.h > L.sheet.y + L.sheet.h - 8
    ) {
      return false;
    }
    if (L.streams.some((s) => polyHitsRect(s.pts, r, 4))) return false;
    if (
      L.units.some(
        (u) =>
          r.x < u.x + u.w + 4 &&
          r.x + r.w + 4 > u.x &&
          r.y < u.y + u.h + 4 &&
          r.y + r.h + 4 > u.y,
      )
    ) {
      return false;
    }
    if (
      taken.some(
        (t) =>
          r.x < t.x + t.w + 4 &&
          r.x + r.w + 4 > t.x &&
          r.y < t.y + t.h + 4 &&
          r.y + r.h + 4 > t.y,
      )
    ) {
      return false;
    }
    return true;
  };

  const hasExplicitAux = L.units.some((u) => u.kind === 'condenser' || u.kind === 'reboiler');

  for (const u of L.units) {
    if (u.kind === 'dcolumn' && !hasExplicitAux) {
      const colDuties = extractColumnDuties(u, result);
      for (const cd of colDuties) {
        const w = Math.max(66, cd.text.length * 6.5 + 14);
        const h = 18;
        const cx = u.x + u.w / 2;
        const candidates: Array<[number, number]> =
          cd.role === 'cond'
            ? [
                [cx - w / 2, u.y - 26],
                [u.x + u.w + 10, u.y + 8],
                [u.x - w - 10, u.y + 8],
              ]
            : [
                [u.x - w - 10, u.y + u.h - 24],
                [cx - w / 2, u.y + u.h + 44],
                [u.x + u.w + 10, u.y + u.h - 24],
              ];
        let chosen: Rect | null = null;
        for (const [x, y] of candidates) {
          const r = { x, y, w, h };
          if (fits(r)) {
            chosen = r;
            break;
          }
        }
        if (!chosen) chosen = { x: candidates[0][0], y: candidates[0][1], w, h };
        taken.push(chosen);
        chips.push({ unitId: `${u.id}-${cd.role}`, ...chosen, text: cd.text });
      }
      continue;
    }
    const text = extractDutyLabel(u, result);
    if (!text) continue;
    const w = Math.max(66, text.length * 6.5 + 14);
    const h = 18;
    const cx = u.x + u.w / 2;
    const cy = u.y + u.h / 2;
    // utility arrows extend ~11px above/below circular exchangers
    const topClear = u.kind === 'condenser' || u.kind === 'chiller' || u.kind === 'heater' ? 30 : 24;
    const candidates: Array<[number, number]> = [
      [cx - w / 2, u.y - topClear],
      [u.x - w - 10, cy - h / 2],
      [u.x + u.w + 10, cy - h / 2],
      [cx - w / 2, u.y + u.h + 44],
    ];
    let chosen: Rect | null = null;
    for (const [x, y] of candidates) {
      const r = { x, y, w, h };
      if (fits(r)) {
        chosen = r;
        break;
      }
    }
    if (!chosen) {
      chosen = { x: cx - w / 2, y: u.y - topClear, w, h };
    }
    taken.push(chosen);
    chips.push({ unitId: u.id, ...chosen, text });
  }
  return chips;
}

function StreamPath({
  s,
  dim,
  emphasized,
  isFresh,
  canvasH,
  transparentBg,
  onEnter,
  onClick,
}: {
  s: StreamEdge;
  dim: boolean;
  emphasized: boolean;
  isFresh?: boolean;
  canvasH: number;
  transparentBg?: boolean;
  onEnter?: (id: string | null) => void;
  onClick?: (id: string) => void;
}) {
  const st = STREAM_STYLE[s.cls] ?? STREAM_STYLE.syngas;
  const d = s.pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p[0]} ${p[1]}`).join(' ');
  const end = pointAt(s.pts, 1);
  // direction chevron mid-line on long runs only (short runs: end arrow suffices)
  const showMid = polyLen(s.pts) > 200 && s.labelAt != null;
  const mid = showMid ? pointAt(s.pts, (s.labelAt ?? 0.5) + 0.07) : null;
  const pill = pointAt(s.pts, s.labelAt ?? 0.5);
  const num = s.id.replace(/^S0?/, '');
  const pillW = 7 + num.length * 7.5;

  // textbook stream micro-label placement (above on low bottom runs, below elsewhere)
  const placeAbove = pill.y > canvasH - 110 || (pill.y > 490 && pill.y < 525);
  const labelY = placeAbove ? pill.y - 16 : pill.y + 20;
  const labelW = s.streamLabel ? s.streamLabel.length * 5.2 + 8 : 0;

  return (
    <g opacity={dim ? 0.24 : 1} style={{ transition: 'opacity 160ms' }}>
      {/* fat invisible hit path — generous 36px stroke so hover is effortless */}
      {onEnter && (
        <path
          d={d}
          fill="none"
          stroke="rgba(0,0,0,0)"
          strokeWidth={36}
          style={{ pointerEvents: 'stroke', cursor: onClick ? 'pointer' : 'default' }}
          onPointerEnter={() => onEnter(s.id)}
          onPointerLeave={() => onEnter(null)}
          onClick={() => onClick?.(s.id)}
        />
      )}
      <path
        d={d}
        fill="none"
        pathLength={isFresh && !st.dash ? 1 : undefined}
        strokeWidth={emphasized ? STREAM_W_HI : STREAM_W}
        strokeDasharray={st.dash}
        strokeLinejoin="round"
        strokeLinecap="round"
        className={isFresh && !st.dash ? 'bd-draw' : undefined}
        style={{ stroke: st.color, pointerEvents: 'none' }}
      />
      <g className={isFresh ? 'bd-pop' : undefined} style={{ pointerEvents: 'none' }}>
        <Arrow x={end.x} y={end.y} angle={end.angle} color={st.color} />
        {mid && <Arrow x={mid.x} y={mid.y} angle={mid.angle} color={st.color} />}
      </g>
      {/* textbook stream name micro-label (masked behind text so lines never cross words) */}
      {s.streamLabel && (
        <g className={isFresh ? 'bd-late' : undefined} style={{ pointerEvents: 'none' }}>
          {!transparentBg && (
            <rect
              x={pill.x - labelW / 2}
              y={labelY - 8.5}
              width={labelW}
              height={11}
              rx={2}
              style={{ fill: C.sheet }}
            />
          )}
          <text
            x={pill.x}
            y={labelY}
            textAnchor="middle"
            fontSize={7.8}
            fontWeight={700}
            letterSpacing={0.8}
            style={{ fill: C.inkSoft, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}
          >
            {s.streamLabel}
          </text>
        </g>
      )}
      {/* stream number pill — interactive so clicking/hovering the pill also targets the stream */}
      <g
        className={isFresh ? 'bd-late' : undefined}
        style={{ cursor: onClick ? 'pointer' : 'default', pointerEvents: onEnter ? 'auto' : 'none' }}
        {...((onEnter || onClick)
          ? {
              onPointerEnter: () => onEnter?.(s.id),
              onPointerLeave: () => onEnter?.(null),
              onClick: () => onClick?.(s.id),
            }
          : {})}
      >
        <rect
          x={pill.x - pillW / 2}
          y={pill.y - 9}
          width={pillW}
          height={18}
          rx={9}
          strokeWidth={emphasized ? 2 : 1.3}
          style={{ fill: C.paper, stroke: emphasized ? C.ink : st.color }}
        />
        <text
          x={pill.x}
          y={pill.y + 4}
          textAnchor="middle"
          fontSize={FONT.pill}
          fontWeight={700}
          style={{ fill: C.ink, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}
        >
          {num}
        </text>
      </g>
    </g>
  );
}

export function Diagram({
  layout,
  view,
  result,
  colorMode = 'blueprint',
  focus,
  spotlights = [],
  hover,
  onUnitEnter,
  onUnitClick,
  onStreamEnter,
  onStreamClick,
  onBackgroundClick,
  static: isStatic,
  freshIds,
  transparentBg = false,
  hideTitleBlock = false,
}: DiagramProps) {
  const L = layout ?? REFERENCE_LAYOUT;
  const focusStream = focus?.type === 'stream' ? focus.id : null;
  const hoverStream = hover?.type === 'stream' ? hover.id : null;
  const spotlightStreams = spotlights.filter((item) => item.type === 'stream').map((item) => item.id);
  const activeStreams = new Set(hoverStream ? [hoverStream] : focusStream ? [focusStream] : spotlightStreams);
  const focusUnit = focus?.type === 'unit' ? focus.id : null;
  const hoverUnit = hover?.type === 'unit' ? hover.id : null;
  const spotlightUnits = spotlights.filter((item) => item.type === 'unit').map((item) => item.id);
  const activeUnits = new Set(hoverUnit ? [hoverUnit] : focusUnit ? [focusUnit] : spotlightUnits);

  // ---- the drawing office: labels first, lines respect them (cached per layout) ----
  const { unitLabels, annotations } = getPlacedLayoutText(L);
  const dutyChips = placeDutyChips(L, unitLabels, result);
  const tb = L.titleBlock;

  const colProf = result?.columnProfile;
  const showColLegend = Boolean(colProf && colorMode !== 'blueprint');
  const legendStops =
    colorMode === 'composition' || colorMode === 'temperature' ? legendStopsFor(colorMode) : [];
  const legendGradId = `fsColGrad-${colorMode}-${L.canvas.w}`;
  const tValsC = colProf?.stageT.map((t) => t - 273.15) ?? [];
  const tMinC = tValsC.length ? Math.min(...tValsC) : 85;
  const tMaxC = tValsC.length ? Math.max(...tValsC) : 122;

  /** the surface a text block sits on — its mask must match the sheet. */
  const surfaceFor = (r: { x: number; y: number; w: number; h: number }): string => {
    if (transparentBg) return 'var(--sheet-mask)';
    const onSheet =
      r.x < L.sheet.x + L.sheet.w &&
      r.x + r.w > L.sheet.x &&
      r.y < L.sheet.y + L.sheet.h &&
      r.y + r.h > L.sheet.y;
    return onSheet ? C.sheet : C.canvas;
  };

  return (
    <svg
      viewBox={
        view ? `${view.x} ${view.y} ${view.w} ${view.h}` : `0 0 ${L.canvas.w} ${L.canvas.h}`
      }
      width={L.canvas.w}
      height={L.canvas.h}
      style={{
        display: 'block',
        width: '100%',
        height: '100%',
        background: transparentBg ? 'transparent' : C.canvas,
        fontFamily: 'inherit',
      }}
      aria-label="Process flow diagram"
    >
      <defs>
        <pattern
          id="fsHatch"
          width="7"
          height="7"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <line x1="0" y1="0" x2="0" y2="7" strokeWidth="1.3" style={{ stroke: C.inkSoft }} />
        </pattern>
        {/* the sheet lies ON the canvas — a soft shadow gives it that */}
        <filter id="fsSheetShadow" x="-4%" y="-4%" width="108%" height="112%">
          <feDropShadow dx="0" dy="4" stdDeviation="7" floodOpacity="0.20" />
        </filter>
        {showColLegend && (
          <linearGradient id={legendGradId} x1="0%" y1="0%" x2="100%" y2="0%">
            {legendStops.map((st) => (
              <stop key={st.offset} offset={`${Math.round(st.offset * 100)}%`} stopColor={st.color} />
            ))}
          </linearGradient>
        )}
      </defs>

      {/* click-catcher background (deselect on empty canvas) */}
      {!isStatic && (
        <rect
          x={0}
          y={0}
          width={L.canvas.w}
          height={L.canvas.h}
          style={{ fill: transparentBg ? 'transparent' : C.canvas }}
          onClick={() => onBackgroundClick?.()}
        />
      )}

      {/* the sheet — ONE coherent box the whole flowsheet is drawn on */}
      <rect
        x={L.sheet.x}
        y={L.sheet.y}
        width={L.sheet.w}
        height={L.sheet.h}
        rx={transparentBg ? 16 : 6}
        strokeWidth={transparentBg ? 1.4 : 1.8}
        filter={transparentBg ? undefined : 'url(#fsSheetShadow)'}
        style={{
          fill: transparentBg ? 'var(--sheet-glass-fill)' : C.sheet,
          stroke: transparentBg ? 'var(--glass-border)' : C.bandLine,
          pointerEvents: 'none',
        }}
      />

      {/* section captions — zones are regions of the one sheet */}
      {L.zones.map((b) => (
        <g key={b.id} style={{ pointerEvents: 'none' }}>
          <text
            x={b.x + 20}
            y={b.y + 28}
            fontSize={FONT.bandLabel}
            fontWeight={700}
            letterSpacing={2.6}
            style={{ fill: C.inkSoft }}
          >
            {b.label}
          </text>
          <line
            x1={b.x + 20}
            y1={b.y + 40}
            x2={b.x + b.w - 20}
            y2={b.y + 40}
            style={{ stroke: C.bandLine, strokeWidth: 1.2 }}
          />
        </g>
      ))}

      {/* zone walls */}
      {L.zoneDividers.map((d, i) => (
        <line
          key={i}
          x1={d.x1}
          y1={d.y1}
          x2={d.x2}
          y2={d.y2}
          style={{ stroke: C.bandLine, strokeWidth: 1.4, pointerEvents: 'none' }}
        />
      ))}

      {/* on-sheet column color-scale legend when Composition / Temperature mode is active */}
      {showColLegend && colProf && (
        <g transform={`translate(${L.sheet.x + 22}, ${L.sheet.y + 18})`} style={{ pointerEvents: 'none' }}>
          <rect
            x={0}
            y={0}
            width={224}
            height={42}
            rx={6}
            strokeWidth={1.2}
            style={{
              fill: transparentBg ? 'var(--glass-bg)' : C.paper,
              stroke: transparentBg ? 'var(--glass-border)' : C.bandLine,
            }}
          />
          <text
            x={10}
            y={14}
            fontSize={8.5}
            fontWeight={800}
            letterSpacing={1.2}
            style={{ fill: C.inkSoft, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}
          >
            {colorMode === 'composition'
              ? `${colProf.lightLabel.toUpperCase()} IN LIQUID (MOL %)`
              : 'STAGE TEMPERATURE (°C)'}
          </text>
          <rect x={10} y={20} width={204} height={7} rx={3.5} fill={`url(#${legendGradId})`} />
          <text
            x={10}
            y={37}
            fontSize={8}
            fontWeight={700}
            style={{ fill: C.inkFaint, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}
          >
            {colorMode === 'composition'
              ? `0% (${colProf.heavyLabel})`
              : `${tMinC.toFixed(0)} °C (Top)`}
          </text>
          <text
            x={214}
            y={37}
            textAnchor="end"
            fontSize={8}
            fontWeight={700}
            style={{ fill: C.inkFaint, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}
          >
            {colorMode === 'composition'
              ? `100% (${colProf.lightLabel})`
              : `${tMaxC.toFixed(0)} °C (Bottom)`}
          </text>
        </g>
      )}

      {/* the title block */}
      {!hideTitleBlock && (
        <g style={{ pointerEvents: 'none' }}>
          <rect
            x={tb.x}
            y={tb.y}
            width={tb.w}
            height={tb.h}
            strokeWidth={1.4}
            style={{
              fill: transparentBg ? 'var(--glass-bg)' : C.paper,
              stroke: transparentBg ? 'var(--glass-border)' : C.bandLine,
            }}
          />
          <text
            x={tb.x + 12}
            y={tb.y + 24}
            fontSize={12}
            fontWeight={800}
            letterSpacing={0.8}
            style={{ fill: C.ink }}
          >
            {tb.title}
          </text>
          <line
            x1={tb.x + 10}
            y1={tb.y + 34}
            x2={tb.x + tb.w - 10}
            y2={tb.y + 34}
            style={{ stroke: C.bandLine, strokeWidth: 1.2 }}
          />
          <text
            x={tb.x + 12}
            y={tb.y + 50}
            fontSize={9}
            fontWeight={700}
            letterSpacing={1.4}
            style={{ fill: C.inkSoft }}
          >
            {tb.subtitle}
          </text>
          <text
            x={tb.x + 12}
            y={tb.y + tb.h - 12}
            fontSize={8}
            fontWeight={600}
            letterSpacing={1.2}
            style={{ fill: C.inkFaint }}
          >
            {tb.foot}
          </text>
        </g>
      )}

      {/* margin annotations — masked only when a line crosses them on translucent sheets */}
      {annotations.map((a, i) => {
        const needsMask = !transparentBg || L.streams.some((s) => polyHitsRect(s.pts, a.rect));
        return (
          <g key={`${a.text}-${i}`} style={{ pointerEvents: 'none' }}>
            {needsMask && (
              <rect
                x={a.rect.x - 3}
                y={a.rect.y}
                width={a.rect.w + 6}
                height={a.rect.h + 2}
                rx={3}
                style={{ fill: surfaceFor(a.rect) }}
              />
            )}
            <text
              x={a.x}
              y={a.y}
              fontSize={FONT.annotation}
              fontWeight={600}
              letterSpacing={1.6}
              textAnchor={a.anchor}
              style={{ fill: C.inkSoft }}
            >
              {a.text}
            </text>
          </g>
        );
      })}

      {/* streams */}
      {L.streams.map((s) => (
        <StreamPath
          key={s.id}
          s={s}
          dim={activeStreams.size > 0 && !activeStreams.has(s.id)}
          emphasized={activeStreams.has(s.id)}
          isFresh={freshIds?.has(s.id)}
          canvasH={L.canvas.h}
          transparentBg={transparentBg}
          onEnter={isStatic ? undefined : onStreamEnter}
          onClick={isStatic ? undefined : onStreamClick}
        />
      ))}

      {/* unit halos (selection / tour spotlight) — box + its label */}
      {L.units.map((u) =>
        activeUnits.has(u.id) ? (
          <rect
            key={`h-${u.id}`}
            x={unitHitRect(u, unitLabels.get(u.id), 13).x}
            y={unitHitRect(u, unitLabels.get(u.id), 13).y}
            width={unitHitRect(u, unitLabels.get(u.id), 13).w}
            height={unitHitRect(u, unitLabels.get(u.id), 13).h}
            rx={12}
            style={{ fill: C.halo, pointerEvents: 'none' }}
          />
        ) : null,
      )}

      {/* units */}
      {L.units.map((u) => {
        const lab = unitLabels.get(u.id);
        const hit = unitHitRect(u, lab, 24);
        const freshU = freshIds?.has(u.id);
        return (
          <g key={u.id} className={freshU ? 'bd-unit-in' : undefined}>
            {/* hit area — follows the moved label so a click still lands */}
            {!isStatic && (
              <rect
                x={hit.x}
                y={hit.y}
                width={hit.w}
                height={hit.h}
                fill="rgba(0,0,0,0)"
                style={{ cursor: 'pointer' }}
                onPointerEnter={() => onUnitEnter?.(u.id)}
                onPointerLeave={() => onUnitEnter?.(null)}
                onClick={() => onUnitClick?.(u.id)}
              />
            )}
            <g transform={`translate(${u.x}, ${u.y})`}>
              <UnitSymbol
                node={u}
                hi={hoverUnit === u.id}
                sel={activeUnits.has(u.id)}
                columnProfile={u.kind === 'dcolumn' ? colProf : undefined}
                colorMode={colorMode}
              />
            </g>
            {/* tag + name at the placed position, masked when crossed */}
            {lab && (
              <g style={{ pointerEvents: 'none' }}>
                {(!transparentBg || L.streams.some((s) => polyHitsRect(s.pts, lab.rect))) && (
                  <rect
                    x={lab.rect.x - 3}
                    y={lab.rect.y + 3}
                    width={lab.rect.w + 6}
                    height={lab.rect.h - 5}
                    rx={3}
                    style={{ fill: surfaceFor(lab.rect) }}
                  />
                )}
                <text
                  x={lab.cx}
                  y={lab.above ? lab.lowBy : lab.lowBy - 15}
                  textAnchor="middle"
                  fontSize={FONT.tag}
                  fontWeight={700}
                  style={{ fill: C.ink, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}
                >
                  {lab.above ? u.label : u.tag}
                </text>
                <text
                  x={lab.cx}
                  y={lab.lowBy}
                  textAnchor="middle"
                  fontSize={FONT.name}
                  fontWeight={600}
                  letterSpacing={1.2}
                  style={{ fill: C.inkSoft }}
                >
                  {lab.above ? u.tag : u.label}
                </text>
              </g>
            )}
          </g>
        );
      })}

      {/* amber textbook energy duty chips (Qc / Qr / Q) */}
      {dutyChips.map((chip) => (
        <g
          key={`duty-${chip.unitId}`}
          transform={`translate(${chip.x}, ${chip.y})`}
          style={{ pointerEvents: 'none' }}
        >
          <rect
            x={0}
            y={0}
            width={chip.w}
            height={chip.h}
            rx={4}
            strokeWidth={1.1}
            style={{ fill: C.energyBg, stroke: C.energy }}
          />
          <text
            x={chip.w / 2}
            y={12.5}
            textAnchor="middle"
            fontSize={9}
            fontWeight={800}
            style={{ fill: C.energy, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}
          >
            {chip.text}
          </text>
        </g>
      ))}
    </svg>
  );
}
