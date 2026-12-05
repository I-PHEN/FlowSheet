import {
  DEFAULT_TRAY_DESIGN,
  type CompareResult,
  type DistillationInput,
  type InputDelta,
  type StageDelta,
} from './schema';
import { solveDistillation } from './solver';

const INPUT_META: Array<{ field: keyof DistillationInput; label: string; unit: string }> = [
  { field: 'feedFlow', label: 'Feed flow rate F', unit: 'kmol/h' },
  { field: 'zFeed', label: 'Feed benzene fraction zF', unit: 'mol frac' },
  { field: 'feedTempC', label: 'Feed temperature', unit: '°C' },
  { field: 'feedPressureBar', label: 'Top pressure', unit: 'bar' },
  { field: 'distillateFrac', label: 'Distillate split D/F', unit: 'frac' },
  { field: 'refluxRatio', label: 'Reflux ratio R', unit: 'L/D' },
  { field: 'stages', label: 'Equilibrium stages N', unit: 'stages' },
  { field: 'feedStage', label: 'Feed tray', unit: 'from top' },
  { field: 'columnDiameterM', label: 'Column diameter Dc', unit: 'm' },
  { field: 'traySpacingM', label: 'Tray spacing Ts', unit: 'm' },
  { field: 'weirHeightM', label: 'Weir height hw', unit: 'm' },
  { field: 'holeAreaFrac', label: 'Hole area Ah/Aa', unit: 'frac' },
];

export const SPEC_MIN_XD = 0.95;
export const SPEC_MAX_XB = 0.05;

export function compareDistillationRuns(
  baselineInput: DistillationInput,
  currentInput: DistillationInput,
): CompareResult {
  const baseline = solveDistillation(baselineInput);
  const current = solveDistillation(currentInput);

  const changedInputs: InputDelta[] = [];
  for (const meta of INPUT_META) {
    const defaultVal =
      meta.field in DEFAULT_TRAY_DESIGN
        ? DEFAULT_TRAY_DESIGN[meta.field as keyof typeof DEFAULT_TRAY_DESIGN]
        : 0;
    const bVal = baseline.inputs[meta.field] ?? defaultVal;
    const cVal = current.inputs[meta.field] ?? defaultVal;
    if (Math.abs(cVal - bVal) > 1e-9) {
      changedInputs.push({
        field: meta.field,
        label: meta.label,
        unit: meta.unit,
        baseline: bVal,
        current: cVal,
        delta: cVal - bVal,
      });
    }
  }

  const maxLen = Math.min(baseline.stages.length, current.stages.length);
  const stageDeltas: StageDelta[] = [];
  for (let i = 0; i < maxLen; i++) {
    const bSt = baseline.stages[i];
    const cSt = current.stages[i];
    stageDeltas.push({
      stageIndex: cSt.stageIndex,
      componentId: cSt.componentId,
      deltaX: cSt.x - bSt.x,
      deltaY: cSt.y - bSt.y,
      deltaTempC: cSt.tempC - bSt.tempC,
    });
  }

  const xDMet = current.feasible && current.xD >= SPEC_MIN_XD;
  const xBMet = current.feasible && current.xB <= SPEC_MAX_XB;

  return {
    baseline,
    current,
    changedInputs,
    deltaXD: current.xD - baseline.xD,
    deltaXB: current.xB - baseline.xB,
    deltaQcMW: current.QcMW - baseline.QcMW,
    deltaQrMW: current.QrMW - baseline.QrMW,
    deltaR: current.inputs.refluxRatio - baseline.inputs.refluxRatio,
    deltaQ: current.q - baseline.q,
    deltaRmin: current.Rmin - baseline.Rmin,
    deltaAnnualUtilityK: current.utilities.annualUtilityK - baseline.utilities.annualUtilityK,
    deltaFloodFrac:
      Math.max(current.hydraulics.maxJetFloodFrac, current.hydraulics.maxDowncomerBackupFrac) -
      Math.max(baseline.hydraulics.maxJetFloodFrac, baseline.hydraulics.maxDowncomerBackupFrac),
    deltaColumnDeltaPBar: current.hydraulics.columnDeltaPBar - baseline.hydraulics.columnDeltaPBar,
    deltaEfficiency: current.hydraulics.effectiveEfficiency - baseline.hydraulics.effectiveEfficiency,
    stageDeltas,
    specStatus: {
      xDTarget: SPEC_MIN_XD,
      xBTarget: SPEC_MAX_XB,
      xDMet,
      xBMet,
      bothMet: xDMet && xBMet,
    },
  };
}
