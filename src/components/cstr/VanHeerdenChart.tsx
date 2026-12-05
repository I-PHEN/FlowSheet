'use client';

/**
 * Van Heerden Heat Generation / Removal Multiplicity Plot + 4-Segment Resistance Bar + Mixing Diagnostics.
 */

import { CSTR_SPEC_MAX_TEMP, CSTR_SPEC_MIN_TEMP } from '@/lib/cstr/compare';
import { type CstrResult } from '@/lib/cstr/schema';
import { C } from '@/lib/design/tokens';
import { MathText } from '@/components/ui/MathText';

export interface VanHeerdenChartProps {
  result: CstrResult;
  baselineResult?: CstrResult | null;
}

export function VanHeerdenChart({
  result,
  baselineResult = null,
}: VanHeerdenChartProps) {
  const w = 328;
  const h = 200;
  const padL = 38;
  const padR = 14;
  const padT = 16;
  const padB = 26;
  const pw = w - padL - padR;
  const ph = h - padT - padB;

  const tMin = 12;
  const tMax = 148;
  const maxQData = result.vanHeerdenCurve.reduce(
    (m, pt) => Math.max(m, pt.qGenKW, pt.qRemKW),
    1200,
  );
  const qMax = Math.max(1400, Math.ceil(maxQData / 300) * 300);

  const xMap = (t: number) =>
    padL + ((Math.max(tMin, Math.min(tMax, t)) - tMin) / (tMax - tMin)) * pw;
  const yMap = (q: number) =>
    padT + ph - (Math.max(0, Math.min(qMax, q)) / qMax) * ph;

  const qGenPoly = result.vanHeerdenCurve
    .map((p) => `${xMap(p.tempC).toFixed(1)},${yMap(p.qGenKW).toFixed(1)}`)
    .join(' ');
  const qRemPoly = result.vanHeerdenCurve
    .map((p) => `${xMap(p.tempC).toFixed(1)},${yMap(p.qRemKW).toFixed(1)}`)
    .join(' ');

  const baseQRemPoly = baselineResult
    ? baselineResult.vanHeerdenCurve
        .map((p) => `${xMap(p.tempC).toFixed(1)},${yMap(p.qRemKW).toFixed(1)}`)
        .join(' ')
    : '';

  const specX1 = xMap(CSTR_SPEC_MIN_TEMP);
  const specX2 = xMap(CSTR_SPEC_MAX_TEMP);
  const bubbleX = xMap(result.safety.bubblePointC);

  const curX = xMap(result.tempC);
  const curY = yMap(result.qGenKW + result.qShaftKW);

  const r = result.heatTransfer.resistances;
  const resSegments = [
    { id: 'hi', label: 'Internal 1/h_i', pct: r.internalFilmPct, color: '#0ea5e9' },
    { id: 'wall', label: '316L Wall', pct: r.wallPct, color: '#64748b' },
    { id: 'foul', label: 'Fouling R_f', pct: r.foulingPct, color: '#b45309' },
    { id: 'ho', label: 'Jacket 1/h_o', pct: r.jacketFilmPct, color: '#f97316' },
  ];

  const mix = result.mixing;

  return (
    <div className="space-y-3" data-testid="van-heerden-chart">
      {/* Panel 1: Van Heerden Qgen / Qrem Multiplicity */}
      <div
        className="rounded-[14px] border p-2.5"
        style={{ borderColor: C.glassBorder, backgroundColor: C.bgBase }}
      >
        <div className="mb-1 flex items-center justify-between font-mono text-[10px]">
          <span className="font-extrabold tracking-wider" style={{ color: C.textSecondary }}>
            VAN HEERDEN <MathText text="Q_gen vs. Q_rem" />
          </span>
          <span style={{ color: C.textMuted }}>
            {result.roots.length} {result.roots.length === 1 ? 'ROOT' : 'ROOTS'}
          </span>
        </div>

        <svg viewBox={`0 0 ${w} ${h}`} className="w-full select-none" role="img" aria-label="Van Heerden heat generation and removal diagram">
          {/* Spec window band 55..82 °C */}
          <rect
            x={specX1}
            y={padT}
            width={Math.max(2, specX2 - specX1)}
            height={ph}
            fill="rgba(22, 163, 74, 0.12)"
          />
          <line x1={specX1} y1={padT} x2={specX1} y2={padT + ph} stroke="#16a34a" strokeDasharray="3 3" strokeOpacity={0.55} />
          <line x1={specX2} y1={padT} x2={specX2} y2={padT + ph} stroke="#16a34a" strokeDasharray="3 3" strokeOpacity={0.55} />
          <text x={(specX1 + specX2) / 2} y={padT + 10} textAnchor="middle" fill="#16a34a" fontSize="8" fontWeight="700" fontFamily="monospace">
            SPEC
          </text>

          {/* Bubble point line */}
          {result.safety.bubblePointC <= tMax && (
            <>
              <line
                x1={bubbleX}
                y1={padT}
                x2={bubbleX}
                y2={padT + ph}
                stroke="#ef4444"
                strokeDasharray="2 3"
                strokeOpacity={0.65}
              />
              <text x={bubbleX - 3} y={padT + ph - 5} textAnchor="end" fill="#ef4444" fontSize="7.5" fontFamily="monospace">
                T<tspan dy="2" fontSize="6">b</tspan><tspan dy="-2"> {result.safety.bubblePointC.toFixed(0)}°C</tspan>
              </text>
            </>
          )}

          {/* Grid lines */}
          {[0, 0.5, 1].map((frac) => {
            const qv = qMax * frac;
            const yy = yMap(qv);
            return (
              <g key={frac}>
                <line x1={padL} y1={yy} x2={padL + pw} y2={yy} stroke={C.glassBorder} strokeWidth={0.7} />
                <text x={padL - 4} y={yy + 3} textAnchor="end" fill={C.textMuted} fontSize="8" fontFamily="monospace">
                  {Math.round(qv)}
                </text>
              </g>
            );
          })}
          {[20, 50, 80, 110, 140].map((tv) => {
            const xx = xMap(tv);
            return (
              <text key={tv} x={xx} y={padT + ph + 13} textAnchor="middle" fill={C.textMuted} fontSize="8" fontFamily="monospace">
                {tv}°
              </text>
            );
          })}
          <text x={padL - 4} y={padT - 4} textAnchor="end" fill={C.textMuted} fontSize="8" fontFamily="monospace">
            kW
          </text>

          {/* Optional baseline Qrem ghost */}
          {baseQRemPoly && (
            <polyline
              fill="none"
              stroke="#38bdf8"
              strokeWidth={1.3}
              strokeDasharray="3 3"
              strokeOpacity={0.45}
              points={baseQRemPoly}
            />
          )}

          {/* Qgen & Qrem curves */}
          <polyline fill="none" stroke="#f59e0b" strokeWidth={2.2} points={qGenPoly} />
          <polyline fill="none" stroke="#0ea5e9" strokeWidth={2.0} points={qRemPoly} />

          {/* All steady-state intersections */}
          {result.roots.map((rt, idx) => {
            const rx = xMap(rt.tempC);
            const ry = yMap(rt.qGenKW);
            const isSelected = !result.isDynamicSnapshot && idx === result.activeRootIndex;
            return (
              <g key={`${rt.label}-${idx}`}>
                <circle
                  cx={rx}
                  cy={ry}
                  r={isSelected ? 4.8 : 3.6}
                  fill={rt.stable ? (rt.label === 'extinguished' ? '#38bdf8' : '#22c55e') : C.bgBase}
                  stroke={rt.stable ? '#ffffff' : '#f59e0b'}
                  strokeWidth={rt.stable ? 1.5 : 1.8}
                />
              </g>
            );
          })}

          {/* Pulsing dynamic state cursor when in Dynamic ODE mode */}
          {result.isDynamicSnapshot && (
            <g>
              <circle cx={curX} cy={curY} r={7} fill="#f59e0b" fillOpacity={0.25} />
              <circle cx={curX} cy={curY} r={4.2} fill="#ef4444" stroke="#ffffff" strokeWidth={1.4} />
            </g>
          )}
        </svg>

        <div className="mt-1 flex flex-wrap items-center justify-between gap-2 font-mono text-[9.5px]">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1" style={{ color: '#f59e0b' }}>
              <span className="h-2 w-2 rounded-full bg-amber-500" />
              <MathText text={`Q_gen (${result.qGenKW.toFixed(0)} kW)`} />
            </span>
            <span className="inline-flex items-center gap-1" style={{ color: '#0ea5e9' }}>
              <span className="h-2 w-2 rounded-full bg-sky-500" />
              <MathText text={`Q_rem (${result.qRemKW.toFixed(0)} kW)`} />
            </span>
          </div>
          <span style={{ color: C.textMuted }}>● Stable · ○ Saddle</span>
        </div>
      </div>

      {/* Panel 2: 4-Segment Series Thermal Resistance Breakdown */}
      <div
        className="rounded-[14px] border p-2.5"
        style={{ borderColor: C.glassBorder, backgroundColor: C.bgBase }}
      >
        <div className="flex items-center justify-between font-mono text-[10px]">
          <span className="font-extrabold tracking-wider" style={{ color: C.textSecondary }}>
            THERMAL RESISTANCE (1/<i className="italic">U</i>)
          </span>
          <strong style={{ color: C.textPrimary }}>
            <i className="italic">U</i> = {result.heatTransfer.uOverallWm2K.toFixed(0)} W/(m²·K)
          </strong>
        </div>

        <div className="mt-2 flex h-3 w-full overflow-hidden rounded-full border" style={{ borderColor: C.glassBorder }}>
          {resSegments.map((seg) => (
            <div
              key={seg.id}
              title={`${seg.label}: ${seg.pct.toFixed(1)}%`}
              style={{
                width: `${Math.max(1.5, seg.pct)}%`,
                backgroundColor: seg.color,
              }}
            />
          ))}
        </div>

        <div className="mt-2 grid grid-cols-2 gap-1.5 font-mono text-[9.5px]">
          {resSegments.map((seg) => (
            <div key={seg.id} className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1" style={{ color: C.textSecondary }}>
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: seg.color }} />
                <MathText text={seg.label} />
              </span>
              <strong style={{ color: C.textPrimary }}>{seg.pct.toFixed(1)}%</strong>
            </div>
          ))}
        </div>
      </div>

      {/* Panel 3: Mixing & Agitation Hydrodynamics Grid */}
      <div
        className="rounded-[14px] border p-2.5"
        style={{ borderColor: C.glassBorder, backgroundColor: C.bgBase }}
      >
        <div className="mb-2 flex items-center justify-between font-mono text-[10px]">
          <span className="font-extrabold tracking-wider" style={{ color: C.textSecondary }}>
            MIXING HYDRODYNAMICS (AG-100)
          </span>
          <span
            className="rounded-full px-2 py-0.5 text-[9px] font-bold uppercase"
            style={{ backgroundColor: C.bgElevated, color: C.accentPrimary }}
          >
            {mix.flowRegime}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1.5 font-mono text-[10px]">
          <div className="rounded-lg border px-2 py-1" style={{ borderColor: C.glassBorder, backgroundColor: C.bgElevated }}>
            <div className="text-[8.5px]" style={{ color: C.textMuted }}>
              <MathText text="Re_i / N_p" />
            </div>
            <strong style={{ color: C.textPrimary }}>
              {Math.round(mix.reynolds).toLocaleString()} · {mix.powerNumber.toFixed(2)}
            </strong>
          </div>
          <div className="rounded-lg border px-2 py-1" style={{ borderColor: C.glassBorder, backgroundColor: C.bgElevated }}>
            <div className="text-[8.5px]" style={{ color: C.textMuted }}>
              <MathText text="Shaft Power / θ_95" />
            </div>
            <strong style={{ color: C.textPrimary }}>
              {mix.shaftPowerKW.toFixed(2)} kW · {mix.blendTime95Sec.toFixed(1)} s
            </strong>
          </div>
          <div className="rounded-lg border px-2 py-1" style={{ borderColor: C.glassBorder, backgroundColor: C.bgElevated }}>
            <div className="text-[8.5px]" style={{ color: C.textMuted }}>
              Vortex Depth / <i className="italic">Fr</i>
            </div>
            <strong style={{ color: mix.vortexDepthNorm > 0.35 ? C.statusWarning : C.textPrimary }}>
              {(mix.vortexDepthM * 100).toFixed(1)} cm · <i className="italic">Fr</i> {mix.froude.toFixed(2)}
            </strong>
          </div>
          <div className="rounded-lg border px-2 py-1" style={{ borderColor: C.glassBorder, backgroundColor: C.bgElevated }}>
            <div className="text-[8.5px]" style={{ color: C.textMuted }}>Active Mix / Hotspot</div>
            <strong style={{ color: mix.effectiveMixFrac < 0.85 ? C.statusError : C.textPrimary }}>
              {(mix.effectiveMixFrac * 100).toFixed(0)}% · +{mix.hotspotDeltaC.toFixed(1)}°C
            </strong>
          </div>
        </div>
      </div>
    </div>
  );
}
