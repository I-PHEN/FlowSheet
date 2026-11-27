/**
 * Textbook ChE equipment symbol library — ISO 10628 / Turton / Sinnott grammar.
 *
 * Every symbol renders inside its unit box (local coords 0..w, 0..h) using
 * inline `style` color tokens (`var(--fs-*)` compatibility in light & dark).
 *
 * Key textbook conventions:
 * - Heat exchangers: circular shell + internal zigzag coil + side process stubs;
 *   utility exchangers (condenser, chiller, heater) add color-coded utility arrows.
 * - Kettle reboiler: TEMA-K expanded vapor-disengagement drum, overflow weir, U-tube.
 * - Columns & pressure vessels: true elliptical dished heads, never flat boxes.
 * - Distillation column (`dcolumn`): supports Blueprint sieve trays OR live
 *   stage-by-stage Composition / Temperature heatmaps synchronized 1-to-1 with 3D.
 */

import type { CSSProperties } from 'react';
import { C, DIAGRAM_STROKE } from '@/lib/design/tokens';
import type { PlantResult } from '@/lib/engine/types';
import {
  colorComposition,
  colorTemperature,
  type ColumnColorMode,
} from '@/lib/flowsheet/colormaps';
import type { UnitNode } from '@/lib/flowsheet/layout';

interface SymProps {
  node: UnitNode;
  /** emphasized (hover) */
  hi?: boolean;
  /** selected */
  sel?: boolean;
  /** optional stage profile (for dcolumn live color fill) */
  columnProfile?: PlantResult['columnProfile'];
  /** column visualization mode (blueprint | composition | temperature) */
  colorMode?: ColumnColorMode;
}

const stroke = (hi?: boolean, sel?: boolean): CSSProperties => ({
  stroke: C.ink,
  strokeWidth: sel ? DIAGRAM_STROKE + 1.1 : hi ? DIAGRAM_STROKE + 0.6 : DIAGRAM_STROKE,
  fill: C.paper,
  strokeLinejoin: 'round',
  strokeLinecap: 'round',
});

/** Small directional arrowhead polygon pointing right/left/up/down */
function UtilityArrow({
  x,
  y,
  dir,
  color,
}: {
  x: number;
  y: number;
  dir: 'up' | 'down' | 'right' | 'left';
  color: string;
}) {
  const L = 5.5;
  const W = 3.2;
  let pts = '';
  if (dir === 'up') pts = `${x},${y} ${x - W},${y + L} ${x + W},${y + L}`;
  else if (dir === 'down') pts = `${x},${y} ${x - W},${y - L} ${x + W},${y - L}`;
  else if (dir === 'right') pts = `${x},${y} ${x - L},${y - W} ${x - L},${y + W}`;
  else pts = `${x},${y} ${x + L},${y - W} ${x + L},${y + W}`;
  return <polygon points={pts} stroke="none" style={{ fill: color }} />;
}

/**
 * Circular textbook heat exchanger (Turton / ISO 10628):
 * circle + internal 3-turn zigzag coil + left/right process stubs + optional
 * top/bottom color-coded utility arrows.
 */
function CircularExchanger({
  w,
  h,
  s,
  utilityColor,
  utilityLabel,
  utilityDir,
}: {
  w: number;
  h: number;
  s: CSSProperties;
  utilityColor?: string;
  utilityLabel?: string;
  utilityDir?: 'cool' | 'heat';
}) {
  const cx = w / 2;
  const cy = h / 2;
  const r = Math.min(w, h) * 0.39;
  const coilColor = utilityColor ?? C.inkSoft;
  const xL = cx - r * 0.72;
  const xMid1 = cx - r * 0.24;
  const xMid2 = cx + r * 0.24;
  const xR = cx + r * 0.72;
  const yTop = cy - r * 0.42;
  const yBot = cy + r * 0.42;

  // For cooling utilities (condenser / chiller): utility enters bottom, exits top
  // For heating (heater): steam enters top, condensate exits bottom
  const uStroke: CSSProperties = {
    stroke: coilColor,
    strokeWidth: 1.7,
    fill: 'none',
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  };

  return (
    <g>
      {/* horizontal process stubs connecting to box edges 2..w-2 */}
      <line x1={2} y1={cy} x2={cx - r} y2={cy} style={{ stroke: C.ink, strokeWidth: 2 }} />
      <line x1={cx + r} y1={cy} x2={w - 2} y2={cy} style={{ stroke: C.ink, strokeWidth: 2 }} />

      {/* circular shell */}
      <circle cx={cx} cy={cy} r={r} style={s} />

      {/* internal textbook zigzag coil */}
      {utilityDir === 'heat' ? (
        <path
          d={`M ${cx} ${cy - r + 1} L ${cx} ${yTop} L ${xL} ${yTop + 4} L ${xR} ${cy} L ${xL} ${yBot - 4} L ${cx} ${yBot} L ${cx} ${cy + r - 1}`}
          style={uStroke}
        />
      ) : utilityDir === 'cool' ? (
        <path
          d={`M ${cx} ${cy + r - 1} L ${cx} ${yBot} L ${xL} ${yBot - 4} L ${xR} ${cy} L ${xL} ${yTop + 4} L ${cx} ${yTop} L ${cx} ${cy - r + 1}`}
          style={uStroke}
        />
      ) : (
        <path
          d={`M ${cx - r + 2} ${cy} L ${xL} ${yTop} L ${xMid1} ${yBot} L ${xMid2} ${yTop} L ${xR} ${yBot} L ${cx + r - 2} ${cy}`}
          style={uStroke}
        />
      )}

      {/* external utility inlet/outlet arrows */}
      {utilityColor && utilityDir === 'cool' && (
        <g style={{ pointerEvents: 'none' }}>
          {/* inlet at bottom pointing up into shell */}
          <line x1={cx} y1={h + 9} x2={cx} y2={cy + r + 1} style={uStroke} />
          <UtilityArrow x={cx} y={cy + r + 1} dir="up" color={utilityColor} />
          {/* outlet at top pointing up away from shell */}
          <line x1={cx} y1={cy - r} x2={cx} y2={-9} style={uStroke} />
          <UtilityArrow x={cx} y={-9} dir="up" color={utilityColor} />
          {utilityLabel && w >= 58 && (
            <text
              x={cx + 7}
              y={-2}
              fontSize={7.5}
              fontWeight={700}
              style={{ fill: utilityColor, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}
            >
              {utilityLabel}
            </text>
          )}
        </g>
      )}
      {utilityColor && utilityDir === 'heat' && (
        <g style={{ pointerEvents: 'none' }}>
          {/* steam enters top pointing down */}
          <line x1={cx} y1={-9} x2={cx} y2={cy - r - 1} style={uStroke} />
          <UtilityArrow x={cx} y={cy - r - 1} dir="down" color={utilityColor} />
          {/* condensate exits bottom pointing down */}
          <line x1={cx} y1={cy + r} x2={cx} y2={h + 9} style={uStroke} />
          <UtilityArrow x={cx} y={h + 9} dir="down" color={utilityColor} />
          {utilityLabel && w >= 58 && (
            <text
              x={cx + 7}
              y={-2}
              fontSize={7.5}
              fontWeight={700}
              style={{ fill: utilityColor, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}
            >
              {utilityLabel}
            </text>
          )}
        </g>
      )}
    </g>
  );
}

/** Elliptical dished vertical vessel outline path spanning [x0..x1, y0..y1] */
function verticalVesselPath(x0: number, y0: number, x1: number, y1: number, dishH: number): string {
  const rx = (x1 - x0) / 2;
  return [
    `M ${x0} ${y0 + dishH}`,
    `A ${rx} ${dishH} 0 0 1 ${x1} ${y0 + dishH}`,
    `L ${x1} ${y1 - dishH}`,
    `A ${rx} ${dishH} 0 0 1 ${x0} ${y1 - dishH}`,
    'Z',
  ].join(' ');
}

/** Elliptical dished horizontal drum outline path spanning [x0..x1, y0..y1] */
function horizontalDrumPath(x0: number, y0: number, x1: number, y1: number, dishW: number): string {
  const ry = (y1 - y0) / 2;
  return [
    `M ${x0 + dishW} ${y0}`,
    `L ${x1 - dishW} ${y0}`,
    `A ${dishW} ${ry} 0 0 1 ${x1 - dishW} ${y1}`,
    `L ${x0 + dishW} ${y1}`,
    `A ${dishW} ${ry} 0 0 1 ${x0 + dishW} ${y0}`,
    'Z',
  ].join(' ');
}

export function UnitSymbol({ node, hi, sel, columnProfile, colorMode = 'blueprint' }: SymProps) {
  const { w, h, kind } = node;
  const s = stroke(hi, sel);
  const thin: CSSProperties = { stroke: C.inkSoft, strokeWidth: 1.25, fill: 'none', strokeLinecap: 'round' };
  const safeId = node.id.replace(/[^a-zA-Z0-9_-]/g, '');

  switch (kind) {
    case 'mixer': {
      const cx = w / 2;
      const cy = h / 2;
      const r = Math.min(w, h) * 0.36;
      return (
        <g>
          <circle cx={cx} cy={cy} r={r} style={s} />
          {/* textbook mixing tee / cross-chevron */}
          <path
            d={`M ${cx - r * 0.45} ${cy - r * 0.34} L ${cx + r * 0.12} ${cy} L ${cx - r * 0.45} ${cy + r * 0.34} M ${cx + r * 0.12} ${cy} L ${cx + r * 0.56} ${cy}`}
            style={{ stroke: C.ink, strokeWidth: 1.6, fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' }}
          />
        </g>
      );
    }

    case 'splitter': {
      const cx = w / 2;
      const cy = h / 2;
      const r = Math.min(w, h) * 0.36;
      return (
        <g>
          <circle cx={cx} cy={cy} r={r} style={s} />
          {/* diverging tee */}
          <path
            d={`M ${cx + r * 0.56} ${cy} L ${cx - r * 0.08} ${cy} M ${cx - r * 0.08} ${cy} L ${cx - r * 0.48} ${cy - r * 0.36} M ${cx - r * 0.08} ${cy} L ${cx - r * 0.08} ${cy + r * 0.52}`}
            style={{ stroke: C.ink, strokeWidth: 1.6, fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' }}
          />
        </g>
      );
    }

    case 'furnace': {
      const x0 = 6;
      const x1 = w - 6;
      const yTop = 8;
      const yBot = h - 6;
      const stackW = Math.max(10, (x1 - x0) * 0.16);
      const radTop = yTop + (yBot - yTop) * 0.28;
      const coilW = x1 - x0 - 14;
      const coilLeft = x0 + 7;
      return (
        <g>
          {/* chimney stack */}
          <rect x={w / 2 - stackW / 2} y={-8} width={stackW} height={yTop + 9} rx={1.5} style={s} />
          {/* classic textbook box + tapered convection arch */}
          <path
            d={`M ${x0 + 8} ${yTop} L ${x1 - 8} ${yTop} L ${x1} ${radTop} L ${x1} ${yBot} L ${x0} ${yBot} L ${x0} ${radTop} Z`}
            style={s}
          />
          {/* horizontal convection / vertical radiant serpentine coil */}
          <path
            d={`M ${x0} ${h * 0.5} H ${coilLeft} V ${radTop + 6} H ${coilLeft + coilW * 0.33} V ${h * 0.66} H ${coilLeft + coilW * 0.67} V ${radTop + 6} H ${x1 - 7} V ${h * 0.5} H ${x1}`}
            style={{ stroke: C.energy, strokeWidth: 1.7, fill: 'none', strokeLinejoin: 'round', strokeLinecap: 'round' }}
          />
          {/* clean burner flame chevrons on firebox floor */}
          {[0.28, 0.5, 0.72].map((f) => (
            <path
              key={f}
              d={`M ${w * f - 6} ${yBot - 3} Q ${w * f} ${yBot - 15} ${w * f + 6} ${yBot - 3} Z`}
              style={{ stroke: C.energy, strokeWidth: 1.3, fill: C.energyBg }}
            />
          ))}
        </g>
      );
    }

    case 'secondary': {
      const x0 = w * 0.24;
      const x1 = w * 0.76;
      const dishH = Math.min(12, h * 0.12);
      const coneTop = 8;
      const cylTop = h * 0.32;
      return (
        <g>
          {/* top air nozzle */}
          <rect x={w / 2 - 6} y={0} width={12} height={10} rx={1.5} style={s} />
          {/* tapered combustion neck + cylindrical pressure vessel + bottom elliptical dish */}
          <path
            d={`M ${w * 0.32} ${coneTop} L ${w * 0.68} ${coneTop} L ${x1} ${cylTop} L ${x1} ${h - dishH - 2} A ${(x1 - x0) / 2} ${dishH} 0 0 1 ${x0} ${h - dishH - 2} L ${x0} ${cylTop} Z`}
            style={s}
          />
          {/* combustion zone divider */}
          <line x1={x0 + 4} y1={h * 0.42} x2={x1 - 4} y2={h * 0.42} strokeDasharray="3 3" style={thin} />
          {/* catalyst bed */}
          <rect
            x={x0 + 5}
            y={h * 0.54}
            width={x1 - x0 - 10}
            height={h * 0.34}
            fill="url(#fsHatch)"
            style={{ stroke: C.inkSoft }}
            strokeWidth={1.2}
          />
        </g>
      );
    }

    case 'hex':
      return <CircularExchanger w={w} h={h} s={s} />;

    case 'condenser':
      return (
        <CircularExchanger
          w={w}
          h={h}
          s={s}
          utilityColor={C.cw}
          utilityLabel="CW"
          utilityDir="cool"
        />
      );

    case 'chiller':
      return (
        <CircularExchanger
          w={w}
          h={h}
          s={s}
          utilityColor={C.refrig}
          utilityLabel="REF"
          utilityDir="cool"
        />
      );

    case 'heater':
      return (
        <CircularExchanger
          w={w}
          h={h}
          s={s}
          utilityColor={C.energy}
          utilityLabel="STM"
          utilityDir="heat"
        />
      );

    case 'reboiler': {
      // TEMA-K kettle reboiler: left narrow neck expands smoothly into right vapor dome
      const xL = 3;
      const xMid1 = w * 0.36;
      const xMid2 = w * 0.52;
      const xR = w - 3;
      const yTopNeck = h * 0.32;
      const yTopDome = h * 0.08;
      const yBot = h * 0.88;
      const rDome = (yBot - yTopDome) / 2;
      const rNeck = (yBot - yTopNeck) / 2;
      const domeArc = Math.min(10, (xR - xMid2) * 0.45);
      const neckArc = 7;

      const shellD = [
        `M ${xL + neckArc} ${yTopNeck}`,
        `L ${xMid1} ${yTopNeck}`,
        `L ${xMid2} ${yTopDome}`,
        `L ${xR - domeArc} ${yTopDome}`,
        `A ${domeArc} ${rDome} 0 0 1 ${xR - domeArc} ${yBot}`,
        `L ${xL + neckArc} ${yBot}`,
        `A ${neckArc} ${rNeck} 0 0 1 ${xL + neckArc} ${yTopNeck}`,
        'Z',
      ].join(' ');

      const weirX = xMid2 + (xR - xMid2) * 0.56;
      const tubeY1 = h * 0.52;
      const tubeY2 = h * 0.72;
      const tubeEnd = weirX - 5;

      return (
        <g>
          {/* kettle shell */}
          <path d={shellD} style={s} />
          {/* boilup vapor top nozzle stub */}
          <line x1={w * 0.68} y1={yTopDome} x2={w * 0.68} y2={2} style={{ stroke: C.ink, strokeWidth: 2 }} />
          {/* bottoms weir overflow draw stub */}
          <line x1={w * 0.78} y1={yBot} x2={w * 0.78} y2={h - 2} style={{ stroke: C.ink, strokeWidth: 2 }} />
          {/* overflow weir plate */}
          <line x1={weirX} y1={h * 0.42} x2={weirX} y2={yBot - 1} style={{ stroke: C.inkSoft, strokeWidth: 1.6 }} />
          {/* liquid level meniscus inside kettle */}
          <line x1={xL + 8} y1={h * 0.42} x2={weirX} y2={h * 0.42} strokeDasharray="4 3" style={thin} />
          {/* U-tube hairpin steam bundle */}
          <path
            d={`M ${xL - 6} ${tubeY1} H ${tubeEnd - 4} A 5 ${(tubeY2 - tubeY1) / 2} 0 0 1 ${tubeEnd - 4} ${tubeY2} H ${xL - 6}`}
            style={{ stroke: C.energy, strokeWidth: 1.8, fill: 'none', strokeLinecap: 'round' }}
          />
          <UtilityArrow x={xL + 2} y={tubeY1} dir="right" color={C.energy} />
          <UtilityArrow x={xL - 6} y={tubeY2} dir="left" color={C.energy} />
        </g>
      );
    }

    case 'reactor': {
      const x0 = w * 0.1;
      const x1 = w * 0.9;
      const dishH = Math.min(12, h * 0.16);
      return (
        <g>
          <path d={verticalVesselPath(x0, 2, x1, h - 2, dishH)} style={s} />
          {/* catalyst bed */}
          <rect
            x={x0 + 5}
            y={h * 0.28}
            width={x1 - x0 - 10}
            height={h * 0.44}
            fill="url(#fsHatch)"
            style={{ stroke: C.inkSoft }}
            strokeWidth={1.2}
          />
          {/* distributor & support grid lines */}
          <line x1={x0 + 4} y1={h * 0.22} x2={x1 - 4} y2={h * 0.22} strokeDasharray="3 3" style={thin} />
          <line x1={x0 + 5} y1={h * 0.28} x2={x1 - 5} y2={h * 0.28} style={thin} />
          <line x1={x0 + 5} y1={h * 0.72} x2={x1 - 5} y2={h * 0.72} style={thin} />
        </g>
      );
    }

    case 'column': {
      // Textbook packed absorber / stripper: elliptical dished heads + X-crossed packed beds
      const x0 = 6;
      const x1 = w - 6;
      const dishH = Math.min(16, Math.max(8, h * 0.12));
      const pad = 6;
      const bx = x0 + pad;
      const bw = x1 - x0 - pad * 2;
      const bed1Y = dishH + h * 0.1;
      const bed1H = h * 0.24;
      const bed2Y = dishH + h * 0.42;
      const bed2H = h * 0.26;
      return (
        <g>
          <path d={verticalVesselPath(x0, 2, x1, h - 2, dishH)} style={s} />
          {/* liquid distributor bar above upper packing */}
          <line x1={bx} y1={bed1Y - 6} x2={bx + bw} y2={bed1Y - 6} strokeDasharray="4 3" style={thin} />
          {/* two classic textbook X-crossed packed beds */}
          {[
            [bed1Y, bed1H],
            [bed2Y, bed2H],
          ].map(([by, bh], idx) => (
            <g key={idx}>
              <rect x={bx} y={by} width={bw} height={bh} style={{ stroke: C.inkSoft, strokeWidth: 1.2, fill: 'none' }} />
              <line x1={bx} y1={by} x2={bx + bw} y2={by + bh} style={thin} />
              <line x1={bx + bw} y1={by} x2={bx} y2={by + bh} style={thin} />
            </g>
          ))}
          {/* bottoms liquid meniscus */}
          <line x1={x0 + 4} y1={h - dishH - 6} x2={x1 - 4} y2={h - dishH - 6} strokeDasharray="5 3" style={thin} />
        </g>
      );
    }

    case 'drum': {
      const x0 = 2;
      const x1 = w - 2;
      const y0 = 3;
      const y1 = h - 16;
      const dishW = Math.min(12, (x1 - x0) * 0.16);
      return (
        <g>
          <path d={horizontalDrumPath(x0, y0, x1, y1, dishW)} style={s} />
          {/* liquid boot */}
          <rect x={w / 2 - 8} y={y1 - 1} width={16} height={h - y1 - 1} rx={2} style={s} />
          {/* liquid interface line */}
          <line x1={x0 + dishW} y1={y1 - 9} x2={x1 - dishW} y2={y1 - 9} strokeDasharray="5 3" style={thin} />
        </g>
      );
    }

    case 'vdrum': {
      const x0 = 2;
      const x1 = w - 2;
      const y0 = 2;
      const y1 = h - 22;
      const dishH = Math.min(18, (y1 - y0) * 0.22);
      return (
        <g>
          <path d={verticalVesselPath(x0, y0, x1, y1, dishH)} style={s} />
          {/* bottom liquid boot (reaches y = h so bottoms stream touches flush) */}
          <rect x={w / 2 - 10} y={y1 - 2} width={20} height={h - y1 + 2} rx={2} style={s} />
          {/* wire-mesh demister pad near top head */}
          {h > 64 && (
            <rect
              x={x0 + 6}
              y={y0 + dishH + 3}
              width={x1 - x0 - 12}
              height={7}
              fill="url(#fsHatch)"
              style={{ stroke: C.inkSoft }}
              strokeWidth={1}
            />
          )}
          {/* liquid interface line */}
          <line x1={x0 + 6} y1={y1 - dishH - 4} x2={x1 - 6} y2={y1 - dishH - 4} strokeDasharray="5 3" style={thin} />
        </g>
      );
    }

    case 'compressor': {
      const yPad = h * 0.14;
      const yNeck = h * 0.28;
      return (
        <g>
          <path
            d={`M 3 ${yPad} L ${w - 3} ${yNeck} L ${w - 3} ${h - yNeck} L 3 ${h - yPad} Z`}
            style={s}
          />
          {/* centerline shaft + rotor hint */}
          <line x1={3} y1={h / 2} x2={w - 3} y2={h / 2} strokeDasharray="4 3" style={thin} />
          <line x1={w * 0.36} y1={h * 0.24} x2={w * 0.36} y2={h * 0.76} style={{ stroke: C.inkSoft, strokeWidth: 1.4 }} />
          <line x1={w * 0.64} y1={h * 0.29} x2={w * 0.64} y2={h * 0.71} style={{ stroke: C.inkSoft, strokeWidth: 1.4 }} />
        </g>
      );
    }

    case 'converter': {
      const x0 = w * 0.08;
      const x1 = w * 0.92;
      const dishH = Math.min(18, h * 0.14);
      return (
        <g>
          <path d={verticalVesselPath(x0, 2, x1, h - 2, dishH)} style={s} />
          {/* three adiabatic catalyst beds */}
          {[0.16, 0.44, 0.71].map((f, i) => (
            <rect
              key={i}
              x={x0 + 7}
              y={h * f}
              width={x1 - x0 - 14}
              height={h * 0.17}
              fill="url(#fsHatch)"
              style={{ stroke: C.inkSoft }}
              strokeWidth={1.2}
            />
          ))}
          {/* interbed quench-gas distribution lines */}
          {[0.38, 0.66].map((f) => (
            <g key={f}>
              <line x1={0} y1={h * f} x2={x0} y2={h * f} style={{ stroke: C.ink, strokeWidth: 2 }} />
              <line x1={x0 + 6} y1={h * f} x2={x1 - 6} y2={h * f} strokeDasharray="4 3" style={thin} />
            </g>
          ))}
        </g>
      );
    }

    case 'source': {
      const cx = w / 2;
      const cy = h / 2;
      const r = Math.min(w, h) / 2 - 4;
      return (
        <g>
          <circle cx={cx} cy={cy} r={r} style={s} />
          <ellipse
            cx={cx}
            cy={cy}
            rx={r}
            ry={r * 0.35}
            style={{ stroke: C.inkSoft, strokeWidth: 1.15, fill: 'none' }}
          />
          <path
            d={`M ${cx - r * 0.32} ${cy - r * 0.28} L ${cx + r * 0.25} ${cy} L ${cx - r * 0.32} ${cy + r * 0.28}`}
            style={{ stroke: C.ink, strokeWidth: 1.5, fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' }}
          />
        </g>
      );
    }

    case 'dcolumn': {
      const x0 = 6;
      const x1 = w - 6;
      const dishH = Math.min(20, Math.max(9, h * 0.055));
      const vesselD = verticalVesselPath(x0, 2, x1, h - 2, dishH);
      const clipId = `dc-clip-${safeId}-${Math.round(w)}-${Math.round(h)}`;

      const stageCount = columnProfile?.stages ?? 14;
      const drawTrays = h < 100 ? 6 : Math.min(stageCount, 16);
      const trayTopY = dishH + Math.max(8, h * 0.045);
      const trayBotY = h - dishH - Math.max(10, h * 0.055);
      const traySpan = Math.max(8, trayBotY - trayTopY);
      const stepY = traySpan / Math.max(1, drawTrays);

      const showColor =
        colorMode !== 'blueprint' &&
        Boolean(columnProfile && columnProfile.stageX.length > 0 && h >= 100);

      const tValsC = columnProfile?.stageT.map((t) => t - 273.15) ?? [];
      const tMinC = tValsC.length ? Math.min(...tValsC) : 85;
      const tMaxC = tValsC.length ? Math.max(...tValsC) : 122;

      const stageColorAt = (idx: number): string | undefined => {
        if (!showColor || !columnProfile) return undefined;
        const srcLen = columnProfile.stageX.length;
        const mapped = Math.min(
          srcLen - 1,
          Math.max(0, Math.round((idx / Math.max(1, drawTrays - 1)) * (srcLen - 1))),
        );
        if (colorMode === 'composition') {
          return colorComposition(columnProfile.stageX[mapped]);
        }
        return colorTemperature(tValsC[mapped], tMinC, tMaxC);
      };

      const feedFrac = columnProfile
        ? Math.max(0.08, Math.min(0.92, (columnProfile.feedStage - 0.5) / Math.max(1, columnProfile.stages)))
        : 0.5;
      const feedY = trayTopY + feedFrac * traySpan;

      return (
        <g>
          <defs>
            <clipPath id={clipId}>
              <path d={vesselD} />
            </clipPath>
          </defs>

          {/* base paper vessel body */}
          <path d={vesselD} style={s} />

          {/* live stage-by-stage liquid/temperature gradient bands inside shell */}
          {showColor && (
            <g clipPath={`url(#${clipId})`} style={{ pointerEvents: 'none' }}>
              {/* top head vapor/condensate tint */}
              <rect
                x={x0}
                y={2}
                width={x1 - x0}
                height={trayTopY - 2}
                style={{ fill: stageColorAt(0), opacity: 0.36 }}
              />
              {Array.from({ length: drawTrays }).map((_, idx) => {
                const c = stageColorAt(idx);
                const yBand = trayTopY + idx * stepY;
                return (
                  <rect
                    key={idx}
                    x={x0}
                    y={yBand}
                    width={x1 - x0}
                    height={stepY + 0.6}
                    style={{ fill: c, opacity: 0.76 }}
                  />
                );
              })}
              {/* bottoms sump pool */}
              <rect
                x={x0}
                y={trayBotY}
                width={x1 - x0}
                height={h - trayBotY}
                style={{ fill: stageColorAt(drawTrays - 1), opacity: 0.85 }}
              />
            </g>
          )}

          {/* alternating sieve trays + downcomer aprons */}
          {Array.from({ length: drawTrays }).map((_, i) => {
            const ty = trayTopY + (i + 0.5) * stepY;
            const leftGap = i % 2 === 1;
            const innerW = x1 - x0 - 10;
            const gap = innerW * 0.18;
            const tx1 = leftGap ? x0 + 5 + gap : x0 + 5;
            const tx2 = leftGap ? x1 - 5 : x1 - 5 - gap;
            const dcX = leftGap ? tx1 : tx2;
            return (
              <g key={i}>
                <line
                  x1={tx1}
                  y1={ty}
                  x2={tx2}
                  y2={ty}
                  style={{
                    stroke: showColor ? C.paper : C.inkSoft,
                    strokeWidth: showColor ? 1.5 : 1.25,
                    opacity: showColor ? 0.92 : 1,
                  }}
                />
                {h >= 120 && (
                  <line
                    x1={dcX}
                    y1={ty}
                    x2={dcX}
                    y2={Math.min(trayBotY, ty + stepY * 0.68)}
                    style={{ stroke: showColor ? C.paper : C.inkSoft, strokeWidth: 1.1, opacity: 0.85 }}
                  />
                )}
              </g>
            );
          })}

          {/* subtle counterflow motion only in Blueprint mode on full-height towers */}
          {h >= 160 && colorMode === 'blueprint' && (
            <g aria-hidden="true" style={{ pointerEvents: 'none' }}>
              {[1, 3, 5, 7, 9, 11].filter((idx) => idx < drawTrays).map((idx) => {
                const topY = trayTopY + (idx - 0.5) * stepY;
                const botY = trayTopY + (idx + 0.5) * stepY;
                const weirLeft = idx % 2 === 1;
                const downcomerX = weirLeft ? x0 + 10 : x1 - 10;
                const durV = `${1.5 + (idx % 3) * 0.2}s`;
                const durL = `${1.3 + ((idx + 1) % 3) * 0.2}s`;
                const delay = `-${((idx * 0.25) % 1.2).toFixed(2)}s`;
                return (
                  <g key={idx}>
                    <circle cx={w * 0.42} cy={botY} r={1.5} style={{ fill: C.gas }} opacity={0}>
                      <animate attributeName="cy" from={botY} to={topY} dur={durV} begin={delay} repeatCount="indefinite" />
                      <animate attributeName="opacity" values="0;0.7;0.7;0" dur={durV} begin={delay} repeatCount="indefinite" />
                    </circle>
                    <circle cx={downcomerX} cy={topY} r={1.4} style={{ fill: C.nh3 }} opacity={0}>
                      <animate attributeName="cy" from={topY} to={botY} dur={durL} begin={delay} repeatCount="indefinite" />
                      <animate attributeName="opacity" values="0;0.75;0.75;0" dur={durL} begin={delay} repeatCount="indefinite" />
                    </circle>
                  </g>
                );
              })}
            </g>
          )}

          {/* outer elliptical shell stroke crisp on top of colored bands */}
          <path d={vesselD} style={{ ...s, fill: 'none' }} />

          {/* live feed-stage indicator inside tower at active feedStage */}
          {h >= 120 && (
            <g style={{ pointerEvents: 'none' }}>
              <line
                x1={x0 + 2}
                y1={feedY}
                x2={x1 - 2}
                y2={feedY}
                strokeDasharray="3 2"
                style={{ stroke: showColor ? C.paper : C.ink, strokeWidth: 1.4, opacity: 0.7 }}
              />
              <UtilityArrow x={x0 + 9} y={feedY} dir="right" color={showColor ? C.paper : C.ink} />
            </g>
          )}
        </g>
      );
    }

    default:
      return <rect x={2} y={2} width={w - 4} height={h - 4} rx={3} style={s} />;
  }
}
