'use client';

/**
 * Multi-channel Dynamic Trend Stripchart for R-100:
 *  Panel 1: Reactor Temp T(t), Setpoint T_sp, Jacket Outlet Tj,out(t), Spec window
 *  Panel 2: Conversion X_A(t) (%) and TV-100 Coolant Valve Opening (%)
 *  Panel 3: Vessel Headspace Pressure P(t) (bar) vs. 3.6 bar PSV-100 Setpoint
 */

import { CSTR_SPEC_MAX_TEMP, CSTR_SPEC_MIN_TEMP } from '@/lib/cstr/compare';
import { CSTR_GEOMETRY, type CstrDynamicPoint } from '@/lib/cstr/schema';
import { C } from '@/lib/design/tokens';

export interface CstrTrendChartProps {
  points: CstrDynamicPoint[];
  isLiveDynamic: boolean;
  controlMode: 'manual' | 'auto_pid';
  tempSetpointC: number;
}

function buildSvgLine(
  pts: Array<{ x: number; y: number }>,
): string {
  return pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
}

export function CstrTrendChart({
  points,
  isLiveDynamic,
  controlMode,
  tempSetpointC,
}: CstrTrendChartProps) {
  const w = 328;
  const h1 = 112;
  const h2 = 86;
  const padL = 34;
  const padR = 12;
  const padT = 12;
  const padB = 20;
  const pw = w - padL - padR;

  const safePts =
    points.length >= 2
      ? points
      : [
          {
            timeSec: 0,
            tempC: 73.5,
            jacketTempC: 21.8,
            jacketOutletTempC: 27.6,
            conversionPct: 87,
            pressureBar: 2.0,
            tv100Pct: 58,
          },
          {
            timeSec: 60,
            tempC: 73.5,
            jacketTempC: 21.8,
            jacketOutletTempC: 27.6,
            conversionPct: 87,
            pressureBar: 2.0,
            tv100Pct: 58,
          },
        ];

  const t0 = safePts[0].timeSec;
  const t1 = Math.max(t0 + 60, safePts[safePts.length - 1].timeSec);
  const xMap = (sec: number) => padL + ((sec - t0) / (t1 - t0)) * pw;

  // Panel 1: Temperature
  const ph1 = h1 - padT - padB;
  const maxTempSeen = safePts.reduce((m, p) => Math.max(m, p.tempC), 100);
  const tempMin = 10;
  const tempMax = Math.max(125, Math.ceil((maxTempSeen + 8) / 15) * 15);
  const yTemp = (val: number) =>
    padT + ph1 - ((Math.max(tempMin, Math.min(tempMax, val)) - tempMin) / (tempMax - tempMin)) * ph1;

  const tempLine = buildSvgLine(safePts.map((p) => ({ x: xMap(p.timeSec), y: yTemp(p.tempC) })));
  const jacketOutLine = buildSvgLine(
    safePts.map((p) => ({ x: xMap(p.timeSec), y: yTemp(p.jacketOutletTempC) })),
  );

  // Panel 2: Conversion & TV-100
  const ph2 = h2 - padT - padB;
  const yPct = (pct: number) => padT + ph2 - (Math.max(0, Math.min(100, pct)) / 100) * ph2;
  const convLine = buildSvgLine(safePts.map((p) => ({ x: xMap(p.timeSec), y: yPct(p.conversionPct) })));
  const valveLine = buildSvgLine(safePts.map((p) => ({ x: xMap(p.timeSec), y: yPct(p.tv100Pct) })));

  // Panel 3: Pressure
  const pMin = 1.8;
  const pMax = 4.6;
  const yPress = (bar: number) =>
    padT + ph2 - ((Math.max(pMin, Math.min(pMax, bar)) - pMin) / (pMax - pMin)) * ph2;
  const pressLine = buildSvgLine(safePts.map((p) => ({ x: xMap(p.timeSec), y: yPress(p.pressureBar) })));
  const psvY = yPress(CSTR_GEOMETRY.psvSetPressureBar);

  return (
    <div className="space-y-2.5" data-testid="cstr-trend-chart">
      <div className="flex items-center justify-between font-mono text-[9.5px]">
        <span className="font-extrabold tracking-wider" style={{ color: C.textSecondary }}>
          TRANSIENT PROCESS TRENDS
        </span>
        <span
          className="rounded-full border px-2 py-0.5 text-[10px] font-bold"
          style={{
            borderColor: isLiveDynamic ? C.statusSuccess : C.glassBorder,
            color: isLiveDynamic ? C.statusSuccess : C.textMuted,
          }}
        >
          {isLiveDynamic ? 'LIVE RK4 ODE' : '20-MIN PREVIEW'}
        </span>
      </div>

      {/* Panel 1: Temperature */}
      <div className="rounded-[12px] border p-2" style={{ borderColor: C.glassBorder, backgroundColor: C.bgBase }}>
        <div className="mb-1 flex items-center justify-between font-mono text-[9.5px]">
          <span style={{ color: '#f59e0b' }}>
            <i className="italic">T</i>
            <sub className="text-[0.74em]">bulk</sub> (°C) ·{' '}
            <i className="italic">T</i>
            <sub className="text-[0.74em]">j,out</sub> (cyan)
          </span>
          <strong style={{ color: C.textPrimary }}>{safePts[safePts.length - 1].tempC.toFixed(1)} °C</strong>
        </div>
        <svg viewBox={`0 0 ${w} ${h1}`} className="w-full">
          <rect
            x={padL}
            y={yTemp(CSTR_SPEC_MAX_TEMP)}
            width={pw}
            height={Math.max(2, yTemp(CSTR_SPEC_MIN_TEMP) - yTemp(CSTR_SPEC_MAX_TEMP))}
            fill="rgba(22, 163, 74, 0.12)"
          />
          {controlMode === 'auto_pid' && (
            <line
              x1={padL}
              y1={yTemp(tempSetpointC)}
              x2={padL + pw}
              y2={yTemp(tempSetpointC)}
              stroke="#22c55e"
              strokeDasharray="3 3"
              strokeWidth={1.1}
            />
          )}
          {[25, 75, 120].filter((v) => v <= tempMax).map((tv) => (
            <g key={tv}>
              <line x1={padL} y1={yTemp(tv)} x2={padL + pw} y2={yTemp(tv)} stroke={C.glassBorder} strokeWidth={0.6} />
              <text x={padL - 4} y={yTemp(tv) + 3} textAnchor="end" fill={C.textMuted} fontSize="8" fontFamily="monospace">
                {tv}
              </text>
            </g>
          ))}
          <polyline fill="none" stroke="#38bdf8" strokeWidth={1.5} points={jacketOutLine} />
          <polyline fill="none" stroke="#f59e0b" strokeWidth={2.0} points={tempLine} />
          <text x={padL} y={h1 - 4} fill={C.textMuted} fontSize="7.5" fontFamily="monospace">
            {(t0 / 60).toFixed(1)}m
          </text>
          <text x={padL + pw} y={h1 - 4} textAnchor="end" fill={C.textMuted} fontSize="7.5" fontFamily="monospace">
            {(t1 / 60).toFixed(1)}m
          </text>
        </svg>
      </div>

      {/* Panel 2: Conversion & TV-100 */}
      <div className="rounded-[12px] border p-2" style={{ borderColor: C.glassBorder, backgroundColor: C.bgBase }}>
        <div className="mb-1 flex items-center justify-between font-mono text-[9.5px]">
          <span style={{ color: '#10b981' }}>
            Conv <i className="italic">X</i>
            <sub className="text-[0.74em]">A</sub> (%) · TV-100 (%)
          </span>
          <strong style={{ color: C.textPrimary }}>
            {safePts[safePts.length - 1].conversionPct.toFixed(1)}% · {safePts[safePts.length - 1].tv100Pct.toFixed(0)}%
          </strong>
        </div>
        <svg viewBox={`0 0 ${w} ${h2}`} className="w-full">
          {[0, 50, 100].map((v) => (
            <g key={v}>
              <line x1={padL} y1={yPct(v)} x2={padL + pw} y2={yPct(v)} stroke={C.glassBorder} strokeWidth={0.6} />
              <text x={padL - 4} y={yPct(v) + 3} textAnchor="end" fill={C.textMuted} fontSize="8" fontFamily="monospace">
                {v}
              </text>
            </g>
          ))}
          <polyline fill="none" stroke="#38bdf8" strokeWidth={1.5} strokeDasharray="3 2" points={valveLine} />
          <polyline fill="none" stroke="#10b981" strokeWidth={2.0} points={convLine} />
        </svg>
      </div>

      {/* Panel 3: Vessel Pressure & PSV Setpoint */}
      <div className="rounded-[12px] border p-2" style={{ borderColor: C.glassBorder, backgroundColor: C.bgBase }}>
        <div className="mb-1 flex items-center justify-between font-mono text-[9.5px]">
          <span style={{ color: '#ef4444' }}>Pressure P (bar) · PSV 3.6 bar</span>
          <strong style={{ color: safePts[safePts.length - 1].pressureBar > 3.5 ? C.statusError : C.textPrimary }}>
            {safePts[safePts.length - 1].pressureBar.toFixed(2)} bar
          </strong>
        </div>
        <svg viewBox={`0 0 ${w} ${h2}`} className="w-full">
          <line x1={padL} y1={psvY} x2={padL + pw} y2={psvY} stroke="#ef4444" strokeDasharray="3 3" strokeWidth={1.2} />
          {[2.0, 3.6, 4.5].map((v) => (
            <g key={v}>
              <line x1={padL} y1={yPress(v)} x2={padL + pw} y2={yPress(v)} stroke={C.glassBorder} strokeWidth={0.6} />
              <text x={padL - 4} y={yPress(v) + 3} textAnchor="end" fill={C.textMuted} fontSize="8" fontFamily="monospace">
                {v.toFixed(1)}
              </text>
            </g>
          ))}
          <polyline fill="none" stroke="#ef4444" strokeWidth={2.0} points={pressLine} />
        </svg>
      </div>
    </div>
  );
}
