import { CSTR_GEOMETRY, type CstrResult } from './schema';

export const CSTR_SPEC_MIN_TEMP = CSTR_GEOMETRY.specTempMinC;
export const CSTR_SPEC_MAX_TEMP = CSTR_GEOMETRY.specTempMaxC;
export const CSTR_SPEC_MIN_CONV = CSTR_GEOMETRY.specMinConversion;
export const CSTR_SPEC_MAX_PRESSURE = CSTR_GEOMETRY.specMaxPressureBar;

export interface CstrComparison {
  tempDeltaC: number;
  conversionDeltaPct: number;
  pressureDeltaBar: number;
  uDeltaWm2K: number;
  uDeltaPct: number;
  qJacketDeltaKW: number;
  shaftPowerDeltaKW: number;
  foulingShareDeltaPct: number;
}

export function compareCstrRuns(
  baseline: CstrResult,
  current: CstrResult,
): CstrComparison {
  return {
    tempDeltaC: current.tempC - baseline.tempC,
    conversionDeltaPct: (current.conversion - baseline.conversion) * 100,
    pressureDeltaBar: current.safety.vesselPressureBar - baseline.safety.vesselPressureBar,
    uDeltaWm2K: current.heatTransfer.uOverallWm2K - baseline.heatTransfer.uOverallWm2K,
    uDeltaPct:
      ((current.heatTransfer.uOverallWm2K - baseline.heatTransfer.uOverallWm2K) /
        Math.max(1, baseline.heatTransfer.uOverallWm2K)) *
      100,
    qJacketDeltaKW: current.qJacketKW - baseline.qJacketKW,
    shaftPowerDeltaKW: current.mixing.shaftPowerKW - baseline.mixing.shaftPowerKW,
    foulingShareDeltaPct:
      current.heatTransfer.resistances.foulingPct - baseline.heatTransfer.resistances.foulingPct,
  };
}
