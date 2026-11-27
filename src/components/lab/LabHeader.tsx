'use client';

import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { ArenaHeader } from '@/components/arena/ArenaHeader';
import { C } from '@/lib/design/tokens';
import { SPEC_MAX_XB, SPEC_MIN_XD } from '@/lib/distillation/compare';
import type { DistillationResult } from '@/lib/distillation/schema';
import type { LabMode } from './LabTypes';

export interface DistillationTelemetryStripProps {
  result: DistillationResult;
  viewingBaseline: boolean;
}

export function DistillationTelemetryStrip({
  result,
  viewingBaseline,
}: DistillationTelemetryStripProps) {
  const xDMet = result.feasible && result.xD >= SPEC_MIN_XD;
  const xBMet = result.feasible && result.xB <= SPEC_MAX_XB;
  const specPass = xDMet && xBMet;

  return (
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
  );
}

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
  const warningCount = result.diagnostics.warnings.length;
  const badgeText = warningCount > 0 ? String(warningCount) : hasBaseline ? 'Δ' : null;
  const badgeTone = warningCount > 0 ? 'warning' : 'chip';

  return (
    <ArenaHeader
      mode={mode}
      onModeChange={onModeChange}
      equipmentTag="T-101"
      telemetrySlot={<DistillationTelemetryStrip result={result} viewingBaseline={viewingBaseline} />}
      drawerOpen={drawerOpen}
      onToggleDrawer={onToggleDrawer}
      lowPower={lowPower}
      onToggleLowPower={onToggleLowPower}
      drawerBadgeText={badgeText}
      drawerBadgeTone={badgeTone}
    />
  );
}
