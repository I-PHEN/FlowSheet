'use client';

/**
 * Dual-panel high-contrast SVG visualization for E-100:
 *  1) Axial Temperature Profile Th(z) & Tc(z) (showing 2-pass Pass 1 / Pass 2 turnaround)
 *     plus optional baseline ghost curves & 70 °C process outlet spec limit.
 *  2) Thermal Resistance Breakdown (1/Uo stacked horizontal bar + exact % breakdown
 *     for Shell Film, Copper Wall, Fouling Rf, and Tube Film).
 */

import { C } from '@/lib/design/tokens';
import { MathText } from '@/components/ui/MathText';
import { HX_SPEC_MAX_TH_OUT } from '@/lib/heatExchanger/compare';
import { HX_GEOMETRY, type HeatExchangerResult } from '@/lib/heatExchanger/schema';

export interface AxialTempChartProps {
  result: HeatExchangerResult;
  baselineResult?: HeatExchangerResult | null;
}

function buildPolyline(
  pts: Array<{ z: number; t: number }>,
  xMap: (z: number) => number,
  yMap: (t: number) => number,
): string {
  return pts.map((p) => `${xMap(p.z).toFixed(1)},${yMap(p.t).toFixed(1)}`).join(' ');
}

export function AxialTempChart({ result, baselineResult = null }: AxialTempChartProps) {
  const w = 328;
  const h = 196;
  const padL = 36;
  const padR = 14;
  const padT = 16;
  const padB = 26;
  const pw = w - padL - padR;
  const ph = h - padT - padB;

  const tMin = Math.min(10, Math.floor((result.inputs.tColdInC - 5) / 10) * 10);
  const tMax = Math.max(140, Math.ceil((result.inputs.tHotInC + 8) / 10) * 10);

  const xMap = (z: number) => padL + z * pw;
  const yMap = (t: number) => padT + ph - ((t - tMin) / Math.max(1, tMax - tMin)) * ph;

  const profile = result.axialProfile;
  const isTwoPass = result.tubeSide.effectivePasses === 2 && profile[0]?.tColdPass1C !== undefined;

  const hotLine = buildPolyline(
    profile.map((n) => ({ z: n.z, t: n.tHotC })),
    xMap,
    yMap,
  );
  const coldLine = buildPolyline(
    profile.map((n) => ({ z: n.z, t: n.tColdC })),
    xMap,
    yMap,
  );
  const pass1Line = isTwoPass
    ? buildPolyline(
        profile.map((n) => ({ z: n.z, t: n.tColdPass1C ?? n.tColdC })),
        xMap,
        yMap,
      )
    : '';
  const pass2Line = isTwoPass
    ? buildPolyline(
        profile.map((n) => ({ z: n.z, t: n.tColdPass2C ?? n.tColdC })),
        xMap,
        yMap,
      )
    : '';

  const baseHotLine = baselineResult
    ? buildPolyline(
        baselineResult.axialProfile.map((n) => ({ z: n.z, t: n.tHotC })),
        xMap,
        yMap,
      )
    : '';
  const baseColdLine = baselineResult
    ? buildPolyline(
        baselineResult.axialProfile.map((n) => ({ z: n.z, t: n.tColdC })),
        xMap,
        yMap,
      )
    : '';

  const specY = yMap(HX_SPEC_MAX_TH_OUT);
  const yTicks = [20, 45, 70, 95, 120, 145].filter((v) => v >= tMin && v <= tMax);

  const r = result.resistances;
  const barSegments = [
    {
      id: 'shell',
      label: 'Shell 1/h_o',
      pct: r.shellFilmPct,
      color: '#f97316',
    },
    {
      id: 'foul',
      label: 'Fouling R_f',
      pct: r.foulingPct,
      color: '#b45309',
    },
    {
      id: 'tube',
      label: 'Tube 1/h_i',
      pct: r.tubeFilmPct,
      color: '#0ea5e9',
    },
    {
      id: 'wall',
      label: 'Copper R_w',
      pct: r.wallPct,
      color: '#d97706',
    },
  ];

  return (
    <div className="space-y-3" data-testid="axial-temp-chart">
      {/* Panel 1: Axial T(z) Profile */}
      <div
        className="rounded-[14px] border p-2.5"
        style={{ borderColor: C.glassBorder, backgroundColor: C.bgBase }}
      >
        <div className="mb-1 flex items-center justify-between">
          <span className="font-mono text-[10px] font-extrabold tracking-wider" style={{ color: C.textSecondary }}>
            AXIAL PROFILE · {result.inputs.flowArrangement.toUpperCase()} ({result.tubeSide.effectivePasses}-PASS)
          </span>
          <span
            className="rounded-full px-1.5 py-0.5 font-mono text-[9.5px] font-bold"
            style={{
              backgroundColor: result.tHotOutC <= HX_SPEC_MAX_TH_OUT ? 'rgba(22,163,74,0.14)' : 'rgba(220,38,38,0.16)',
              color: result.tHotOutC <= HX_SPEC_MAX_TH_OUT ? C.statusSuccess : C.statusError,
            }}
          >
            <MathText text={`Th,out ${result.tHotOutC.toFixed(1)} °C`} />
          </span>
        </div>

        <svg
          viewBox={`0 0 ${w} ${h}`}
          className="w-full"
          role="img"
          aria-label="Axial shell and tube temperature profile along exchanger length"
        >
          {/* Horizontal gridlines & labels */}
          {yTicks.map((tv) => {
            const yy = yMap(tv);
            return (
              <g key={tv}>
                <line
                  x1={padL}
                  y1={yy}
                  x2={w - padR}
                  y2={yy}
                  stroke="currentColor"
                  strokeOpacity={0.1}
                  strokeWidth={1}
                />
                <text
                  x={padL - 5}
                  y={yy + 3}
                  textAnchor="end"
                  fontSize="9"
                  fontFamily="monospace"
                  fill="currentColor"
                  opacity={0.62}
                >
                  {tv}°
                </text>
              </g>
            );
          })}

          {/* Axes */}
          <line x1={padL} y1={padT} x2={padL} y2={h - padB} stroke="currentColor" strokeOpacity={0.3} />
          <line x1={padL} y1={h - padB} x2={w - padR} y2={h - padB} stroke="currentColor" strokeOpacity={0.3} />

          {/* 70 °C Outlet Spec Threshold */}
          <line
            x1={padL}
            y1={specY}
            x2={w - padR}
            y2={specY}
            stroke="#ef4444"
            strokeWidth={1}
            strokeDasharray="4 3"
            opacity={0.75}
          />
          <text
            x={w - padR - 2}
            y={specY - 3}
            textAnchor="end"
            fontSize="8.5"
            fontFamily="monospace"
            fill="#ef4444"
            fontWeight="700"
          >
            SPEC ≤ 70°C
          </text>

          {/* Optional baseline overlay */}
          {baselineResult && (
            <>
              <polyline
                fill="none"
                stroke="#94a3b8"
                strokeWidth={1.3}
                strokeDasharray="3 3"
                points={baseHotLine}
                opacity={0.65}
              />
              <polyline
                fill="none"
                stroke="#64748b"
                strokeWidth={1.3}
                strokeDasharray="3 3"
                points={baseColdLine}
                opacity={0.55}
              />
            </>
          )}

          {/* Cooling water profiles */}
          {isTwoPass ? (
            <>
              <polyline fill="none" stroke="#38bdf8" strokeWidth={1.7} strokeDasharray="4 2.5" points={pass1Line} />
              <polyline fill="none" stroke="#0284c7" strokeWidth={2.3} points={pass2Line} />
            </>
          ) : (
            <polyline fill="none" stroke="#0ea5e9" strokeWidth={2.4} points={coldLine} />
          )}

          {/* Hot Toluene Shell-side profile */}
          <polyline fill="none" stroke="#f97316" strokeWidth={2.6} points={hotLine} />

          {/* Endpoint markers */}
          <circle cx={xMap(0)} cy={yMap(result.inputs.tHotInC)} r={3.2} fill="#f97316" />
          <circle cx={xMap(1)} cy={yMap(result.tHotOutC)} r={3.4} fill={result.tHotOutC <= 70 ? '#22c55e' : '#ef4444'} />
          <circle
            cx={xMap(result.inputs.flowArrangement === 'co-current' ? 0 : isTwoPass ? 0 : 1)}
            cy={yMap(result.inputs.tColdInC)}
            r={3.2}
            fill="#38bdf8"
          />
          <circle
            cx={xMap(result.inputs.flowArrangement === 'co-current' ? 1 : 0)}
            cy={yMap(result.tColdOutC)}
            r={3.2}
            fill="#0284c7"
          />

          {/* Bottom axis labels */}
          <text x={padL} y={h - 8} fontSize="8.5" fontFamily="monospace" fill="currentColor" opacity={0.65}>
            z = 0m (Front)
          </text>
          <text
            x={w - padR}
            y={h - 8}
            textAnchor="end"
            fontSize="8.5"
            fontFamily="monospace"
            fill="currentColor"
            opacity={0.65}
          >
            z = {HX_GEOMETRY.tubeLengthM.toFixed(1)}m (Rear)
          </text>
        </svg>

        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1.5 text-[10px] font-mono">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1" style={{ color: '#f97316' }}>
              <span className="inline-block h-1.5 w-3 rounded-full bg-orange-500" />
              Hot Toluene
            </span>
            <span className="inline-flex items-center gap-1" style={{ color: '#0ea5e9' }}>
              <span className="inline-block h-1.5 w-3 rounded-full bg-sky-500" />
              {isTwoPass ? 'CW Pass 1 / 2' : 'Cooling Water'}
            </span>
          </div>
          <span style={{ color: C.textSecondary }}>
            LMTD <strong>{result.lmtdCounterC.toFixed(1)}°</strong> · <MathText text="Ft" />{' '}
            <strong style={{ color: result.ftCorrection < 0.8 ? C.statusWarning : C.textPrimary }}>
              {result.ftCorrection.toFixed(3)}
            </strong>{' '}
            · ε <strong>{(result.effectiveness * 100).toFixed(0)}%</strong>
          </span>
        </div>
      </div>

      {/* Panel 2: Overall Thermal Resistance 1/Uo Breakdown */}
      <div
        className="rounded-[14px] border p-2.5"
        style={{ borderColor: C.glassBorder, backgroundColor: C.bgBase }}
      >
        <div className="flex items-baseline justify-between">
          <span className="font-mono text-[10px] font-extrabold tracking-wider" style={{ color: C.textSecondary }}>
            THERMAL RESISTANCE (1 / <MathText text="Uo" />)
          </span>
          <span className="font-mono text-[10.5px] font-bold" style={{ color: C.textPrimary }}>
            <MathText text={`Uo = ${result.uOverallWm2K.toFixed(0)}`} />{' '}
            <span style={{ color: C.textMuted }}>
              vs clean {result.uCleanWm2K.toFixed(0)} W/(m²·K)
            </span>
          </span>
        </div>

        {/* Stacked horizontal proportion bar */}
        <div className="mt-2 flex h-3.5 w-full overflow-hidden rounded-full bg-black/15">
          {barSegments.map((seg) => (
            <div
              key={seg.id}
              title={`${seg.label}: ${seg.pct.toFixed(1)}%`}
              style={{
                width: `${Math.max(0.8, seg.pct)}%`,
                backgroundColor: seg.color,
              }}
            />
          ))}
        </div>

        <div className="mt-2 grid grid-cols-2 gap-1.5 font-mono text-[10px]">
          {barSegments.map((seg) => (
            <div
              key={seg.id}
              className="flex items-center justify-between rounded-lg border px-2 py-1"
              style={{
                borderColor: seg.id === 'foul' && seg.pct >= 30 ? C.statusWarning : C.glassBorder,
                backgroundColor: C.bgElevated,
              }}
            >
              <span className="flex items-center gap-1.5" style={{ color: C.textSecondary }}>
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: seg.color }} />
                <MathText text={seg.label} />
              </span>
              <strong style={{ color: seg.id === 'foul' && seg.pct >= 30 ? C.statusWarning : C.textPrimary }}>
                {seg.pct.toFixed(1)}%
              </strong>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
