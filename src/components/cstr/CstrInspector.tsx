'use client';

import { ArrowUpRight, Maximize2, Sparkles, X } from 'lucide-react';
import { EquationBlock, MathText } from '@/components/ui/MathText';
import type { CstrComponentRecord } from '@/lib/cstr/schema';
import { C } from '@/lib/design/tokens';

const CSTR_TIER_STYLE: Record<CstrComponentRecord['tier'], { label: string; bg: string; text: string }> = {
  core: { label: 'VESSEL & JACKET', bg: 'rgba(245, 158, 11, 0.14)', text: C.accentPrimary },
  mixing: { label: 'AGITATION', bg: 'rgba(14, 165, 233, 0.14)', text: '#38bdf8' },
  instrumentation: { label: 'SAFETY & CONTROL', bg: 'rgba(22, 163, 74, 0.14)', text: C.statusSuccess },
};

const CSTR_TELEMETRY_LABELS: Record<string, string> = {
  tempC: 'Reactor T (°C)',
  bulkTempC: 'Bulk T (°C)',
  measuredTempC: 'TT-100 T (°C)',
  setpointC: 'Setpoint Tsp (°C)',
  conversionPct: 'Conversion X_A (%)',
  pressureBar: 'Pressure (bar)',
  vesselPBar: 'Vessel P (bar)',
  vaporPBar: 'Vapor P (bar)',
  barrierPBar: 'Seal P (bar)',
  setPointBar: 'PSV Set (bar)',
  tauSec: 'Residence τ (s)',
  damkohler: 'Damköhler Da',
  qGenKW: 'Q_gen (kW)',
  qJacketKW: 'Q_jacket (kW)',
  qEvapKW: 'Q_evap (kW)',
  uOverallWm2K: 'Overall U (W/(m²·K))',
  hoWm2K: 'Jacket h_o (W/(m²·K))',
  hiWm2K: 'Internal h_i (W/(m²·K))',
  jacketInC: 'Jacket In (°C)',
  jacketOutC: 'Jacket Out (°C)',
  jacketVelMs: 'Jacket Vel (m/s)',
  jacketDpKPa: 'Jacket ΔP (kPa)',
  foulingPct: 'Rf Share (%)',
  rpm: 'Speed (RPM)',
  shaftPowerKW: 'Shaft Power (kW)',
  motorPowerKW: 'Motor Power (kW)',
  torqueNm: 'Torque (N·m)',
  reynolds: 'Impeller Re_i',
  powerNumber: 'Power Num N_p',
  bafflesInstalled: 'Baffles',
  blendTime95Sec: 'Blend θ_95 (s)',
  vortexDepthCm: 'Vortex Depth (cm)',
  effectiveMixPct: 'Active Mix (%)',
  tipSpeedMs: 'Tip Speed (m/s)',
  feedLps: 'Feed Flow (L/s)',
  flowLps: 'Outlet Flow (L/s)',
  feedConcMolM3: 'Feed C_A0 (mol/m³)',
  outletConcMolM3: 'Out C_A (mol/m³)',
  feedTempC: 'Feed T₀ (°C)',
  fv100Pct: 'FV-100 (%)',
  tv100Pct: 'TV-100 (%)',
  coolantKgS: 'Coolant (kg/s)',
  hotspotDeltaC: 'Hotspot ΔT (°C)',
  psvLiftPct: 'PSV Lift (%)',
  psvVentKgS: 'Vent Rate (kg/s)',
  bubblePointC: 'Bubble T (°C)',
  controlMode: 'Control',
  pidMode: 'Mode',
  regime: 'Regime',
  volumeM3: 'Liquid Vol (m³)',
  fillPct: 'Fill Level (%)',
  boilIntensityPct: 'Boil Froth (%)',
};

export interface CstrInspectorProps {
  record: CstrComponentRecord | null;
  open: boolean;
  onClose: () => void;
  onFocusCamera: (presetId: string) => void;
  onOpenProvenance: (provenanceId: string) => void;
  onAskGibbs?: (prompt: string) => void;
}

export function CstrInspector({
  record,
  open,
  onClose,
  onFocusCamera,
  onOpenProvenance,
  onAskGibbs,
}: CstrInspectorProps) {
  if (!open) return null;

  if (!record) {
    return (
      <aside
        className="glass-strong cstr-inspector-aside absolute inset-x-2 bottom-2 top-auto z-40 rounded-[20px] p-3.5 md:inset-x-auto md:bottom-auto md:left-3 md:z-20 md:w-[280px] md:p-4"
        aria-label="Reactor hardware overview"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="font-mono text-[10px] font-bold tracking-[0.14em]" style={{ color: C.textMuted }}>
              CLICK TO INSPECT
            </div>
            <h2 className="mt-0.5 text-[14.5px] font-bold" style={{ color: C.textPrimary }}>
              Jacketed CSTR R-100
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Hide hardware inspector"
            className="focus-ring hover-band rounded-md border p-1"
            style={{ borderColor: C.glassBorder, color: C.textSecondary }}
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
        <p className="mt-2 text-[12px] leading-relaxed" style={{ color: C.textSecondary }}>
          Click the dual Rushton/PBT impellers, spiral jacket baffles, Plan 53A seal pot,
          <code className="font-mono"> PSV-100</code> relief stack, or <code className="font-mono">TV-100</code>{' '}
          coolant valve — or use <strong style={{ color: C.textPrimary }}>PARTS</strong> — to inspect live CSTR telemetry.
        </p>
      </aside>
    );
  }

  const tierStyle = CSTR_TIER_STYLE[record.tier] ?? CSTR_TIER_STYLE.core;
  const entries = Object.entries(record.liveValues).slice(0, 6);

  return (
    <aside
      className="glass-strong cstr-inspector-aside absolute inset-x-2 bottom-2 top-auto z-40 max-h-[42dvh] overflow-y-auto rounded-[20px] p-3.5 md:inset-x-auto md:bottom-auto md:left-3 md:z-20 md:w-[292px] md:p-4"
      aria-label={`Hardware inspector for ${record.title}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className="rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-extrabold tracking-[0.09em]"
              style={{
                borderColor: C.glassBorder,
                backgroundColor: tierStyle.bg,
                color: tierStyle.text,
              }}
            >
              {tierStyle.label}
            </span>
            <span className="font-mono text-[10px] font-bold" style={{ color: C.textMuted }}>
              {record.tag}
            </span>
          </div>
          <h2 className="mt-1 text-[14px] font-bold leading-snug" style={{ color: C.textPrimary }}>
            {record.title}
          </h2>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close inspector"
          className="focus-ring hover-band shrink-0 rounded-md border p-1"
          style={{ borderColor: C.glassBorder, color: C.textSecondary }}
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      <p className="mt-2 text-[11.5px] leading-relaxed" style={{ color: C.textSecondary }}>
        <MathText text={record.summary} />
      </p>
      <p className="mt-1 text-[11px] leading-relaxed" style={{ color: C.textMuted }}>
        <MathText text={record.detail} />
      </p>

      <EquationBlock equation={record.equation} label="Governing Model" compact className="mt-2.5" />

      {entries.length > 0 && (
        <div className="mt-2.5 grid grid-cols-2 gap-1.5 font-mono text-[10px]">
          {entries.map(([k, v]) => (
            <div
              key={k}
              className="rounded-lg border px-2 py-1"
              style={{ borderColor: C.glassBorder, backgroundColor: C.bgBase }}
            >
              <div className="truncate text-[8.5px]" style={{ color: C.textMuted }}>
                <MathText text={CSTR_TELEMETRY_LABELS[k] ?? k} />
              </div>
              <strong style={{ color: C.textPrimary }}>
                {typeof v === 'boolean' ? (v ? 'Installed' : 'Removed') : String(v)}
              </strong>
            </div>
          ))}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => onFocusCamera(record.cameraPreset)}
          className="focus-ring hover-band inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-[9.5px] font-bold"
          style={{ borderColor: C.glassBorder, color: C.textPrimary }}
        >
          <Maximize2 className="h-3 w-3" aria-hidden="true" />
          FRAME PART
        </button>
        {onAskGibbs && (
          <button
            type="button"
            onClick={() =>
              onAskGibbs(`Explain ${record.tag} (${record.title}) and its role in the current R-100 operating state.`)
            }
            className="focus-ring hover-band inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-[9.5px] font-bold"
            style={{ borderColor: C.ctaBorder, backgroundColor: C.ctaBg, color: C.ctaText }}
          >
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            ASK GIBBS
          </button>
        )}
      </div>

      {record.provenanceIds.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1 border-t pt-2" style={{ borderColor: C.glassBorder }}>
          {record.provenanceIds.map((pid) => (
            <button
              key={pid}
              type="button"
              onClick={() => onOpenProvenance(pid)}
              className="focus-ring inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold"
              style={{ borderColor: C.glassBorder, color: C.accentPrimary }}
            >
              {pid}
              <ArrowUpRight className="h-2.5 w-2.5" aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
    </aside>
  );
}
