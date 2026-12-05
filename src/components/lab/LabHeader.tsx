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
  const hyd = result.hydraulics;
  const maxFloodPct = Math.round(
    Math.max(hyd.maxJetFloodFrac, hyd.maxDowncomerBackupFrac) * 100,
  );
  const hydText =
    hyd.regime === 'flooding' || hyd.regime === 'downcomer_flood'
      ? `${maxFloodPct}% FLOOD`
      : hyd.regime === 'dumping'
        ? 'DUMPING'
        : hyd.regime === 'weeping'
          ? `WEEP ${hyd.maxWeepRatio.toFixed(1)}×`
          : `${maxFloodPct}% FLD`;
  const hydColor =
    hyd.regime === 'flooding' || hyd.regime === 'downcomer_flood' || hyd.regime === 'dumping'
      ? C.statusError
      : hyd.regime === 'near_flood' || hyd.regime === 'weeping'
        ? C.statusWarning
        : C.textSecondary;

  return (
    <div
      className="glass pointer-events-auto hidden h-[40px] shrink-0 items-center gap-2 rounded-full px-2.5 font-mono text-[10.5px] lg:flex"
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
            <i className="italic">x</i>
            <sub className="text-[0.74em]">D</sub> <strong>{(result.xD * 100).toFixed(1)}%</strong>
          </span>
          <span>
            <i className="italic">x</i>
            <sub className="text-[0.74em]">B</sub> <strong>{(result.xB * 100).toFixed(2)}%</strong>
          </span>
          <span className="hidden 2xl:inline">
            <i className="italic">R</i>/<i className="italic">R</i>
            <sub className="text-[0.74em]">min</sub>{' '}
            <strong>{(result.inputs.refluxRatio / Math.max(1e-6, result.Rmin)).toFixed(2)}</strong>
          </span>
          <span className="hidden 2xl:inline" style={{ color: C.cw }}>
            <i className="italic">Q</i>
            <sub className="text-[0.74em]">c</sub> <strong>{result.QcMW.toFixed(2)} MW</strong>
          </span>
          <span className="hidden 2xl:inline" style={{ color: C.energy }}>
            <i className="italic">Q</i>
            <sub className="text-[0.74em]">r</sub> <strong>{result.QrMW.toFixed(2)} MW</strong>
          </span>
          <span
            className="rounded-full px-1.5 py-0.5 text-[10px] font-bold"
            style={{ backgroundColor: C.bgElevated, color: hydColor }}
            title={`Hydraulic regime: ${hyd.regimeLabel} (Ea ${(hyd.effectiveEfficiency * 100).toFixed(0)}%)`}
          >
            {hydText}
          </span>
          {result.pinched ? (
            <span className="flex items-center gap-1 font-bold" style={{ color: C.statusWarning }}>
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              PINCHED
            </span>
          ) : specPass ? (
            <span className="flex items-center gap-1 font-bold" style={{ color: C.statusSuccess }}>
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Spec pass
            </span>
          ) : (
            <span className="flex items-center gap-1 font-bold" style={{ color: C.statusError }}>
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              Off spec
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
