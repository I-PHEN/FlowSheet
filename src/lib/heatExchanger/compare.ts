import type { HeatExchangerResult } from './schema';

export const HX_SPEC_MAX_TH_OUT = 70.0;
export const HX_SPEC_MAX_SHELL_DP = 70.0;
export const HX_SPEC_MAX_TUBE_DP = 35.0;
export const HX_SPEC_MIN_FT = 0.80;

export interface HeatExchangerComparison {
  dutyDeltaMW: number;
  dutyDeltaPct: number;
  tHotOutDeltaC: number;
  tColdOutDeltaC: number;
  uDeltaWm2K: number;
  uDeltaPct: number;
  shellDpDeltaKPa: number;
  tubeDpDeltaKPa: number;
  ftDelta: number;
  foulingShareDeltaPct: number;
}

export function compareHeatExchangerRuns(
  baseline: HeatExchangerResult,
  current: HeatExchangerResult,
): HeatExchangerComparison {
  return {
    dutyDeltaMW: current.dutyMW - baseline.dutyMW,
    dutyDeltaPct: ((current.dutyMW - baseline.dutyMW) / Math.max(1e-6, baseline.dutyMW)) * 100,
    tHotOutDeltaC: current.tHotOutC - baseline.tHotOutC,
    tColdOutDeltaC: current.tColdOutC - baseline.tColdOutC,
    uDeltaWm2K: current.uOverallWm2K - baseline.uOverallWm2K,
    uDeltaPct: ((current.uOverallWm2K - baseline.uOverallWm2K) / Math.max(1, baseline.uOverallWm2K)) * 100,
    shellDpDeltaKPa: current.bellDelaware.deltaPShellKPa - baseline.bellDelaware.deltaPShellKPa,
    tubeDpDeltaKPa: current.tubeSide.deltaPTubeKPa - baseline.tubeSide.deltaPTubeKPa,
    ftDelta: current.ftCorrection - baseline.ftCorrection,
    foulingShareDeltaPct: current.resistances.foulingPct - baseline.resistances.foulingPct,
  };
}
