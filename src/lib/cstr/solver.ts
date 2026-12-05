import { computeCstrMixingAndHeatTransfer, computeEffectiveMixFrac } from './mixing';
import {
  computeEvaporativeCoolingKW,
  computeVesselPressureAndRelief,
  getCoolantWaterProperties,
  getReactionMixtureProperties,
  KINETICS_PO,
  reactionRateConstant,
} from './properties';
import {
  CSTR_GEOMETRY,
  type CstrDynamicPoint,
  type CstrDynamicState,
  type CstrHeatTransferSummary,
  type CstrInput,
  type CstrMixingSummary,
  type CstrResult,
  type CstrSafetyRegime,
  type CstrSafetySummary,
  type CstrSteadyStateRoot,
  type CstrVanHeerdenPoint,
  type CstrWarningCode,
} from './schema';

const MIN_COOLANT_KG_S = 0.05;
const MAX_COOLANT_KG_S = 12.0;
const NOMINAL_FEED_M3S = 0.0080;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Exact Fogler spiral-jacket effectiveness: eps = 1 - exp(-NTU).
 */
export function jacketEffectiveness(ntu: number): number {
  const safeNtu = Math.max(0, ntu);
  if (safeNtu < 1e-6) return safeNtu - 0.5 * safeNtu * safeNtu;
  return 1 - Math.exp(-safeNtu);
}

/**
 * Exact spiral-jacket profile factor gamma(NTU) such that:
 *   C_j * dT_j/dt = UA*(T - T_j) - m_j*Cp_j*gamma(NTU)*(T_j - T_{j,in})
 * recovers Fogler's exact steady-state Q_j = m_j*Cp_j*(1 - exp(-NTU))*(T - T_{j,in})
 * to machine precision with zero steady-to-dynamic jump and guarantees T_{j,out} <= T.
 */
export function jacketProfileGamma(ntu: number): number {
  const safeNtu = Math.max(0, ntu);
  if (safeNtu < 1e-4) return 2.0 - safeNtu / 3.0;
  const eps = 1 - Math.exp(-safeNtu);
  const denom = 1 - eps / safeNtu;
  return clamp(eps / Math.max(1e-12, denom), 1.0, 2.0);
}

export function coolantFlowToValveOpening(coolantFlowKgS: number): number {
  return clamp(
    (coolantFlowKgS - MIN_COOLANT_KG_S) / (MAX_COOLANT_KG_S - MIN_COOLANT_KG_S),
    0,
    1,
  );
}

export function valveOpeningToCoolantFlow(opening: number): number {
  return (
    MIN_COOLANT_KG_S + clamp(opening, 0, 1) * (MAX_COOLANT_KG_S - MIN_COOLANT_KG_S)
  );
}

interface EvaluatedAtT {
  tempC: number;
  jacketTempC: number;
  jacketOutletTempC: number;
  concMolM3: number;
  conversion: number;
  rateMolM3S: number;
  tauEffSec: number;
  damkohler: number;
  adiabaticTempRiseK: number;
  qGenKW: number;
  qRemKW: number;
  qSensibleFeedKW: number;
  qJacketKW: number;
  qShaftKW: number;
  qEvapKW: number;
  residualKW: number;
  mixing: CstrMixingSummary;
  heatTransfer: CstrHeatTransferSummary;
  safety: CstrSafetySummary;
}

function classifySafetyRegime(
  tempC: number,
  safety: Omit<CstrSafetySummary, 'regime'>,
  isExtinguished: boolean,
): CstrSafetyRegime {
  if (safety.psvLiftFrac > 0.01) return 'relief_venting';
  if (safety.boilIntensity > 0.04 || safety.superheatC > 0.1) return 'boiling';
  if (tempC >= 95.0) return 'runaway';
  if (tempC > CSTR_GEOMETRY.specTempMaxC) return 'elevated';
  if (isExtinguished || tempC < 45.0) return 'extinguished';
  return 'normal';
}

function evaluateThermalAtT(
  tempC: number,
  input: CstrInput,
  rpm: number,
  coolantFlowKgS: number,
  includeBubblePoint = false,
  jacketPasses = 2,
): EvaluatedAtT {
  const k = reactionRateConstant(tempC);
  const effectiveMixFrac = computeEffectiveMixFrac(rpm, input.bafflesInstalled);
  const vEff = CSTR_GEOMETRY.volumeM3 * effectiveMixFrac;
  const tauEffSec = vEff / input.feedFlowM3s;
  const damkohler = tauEffSec * k;
  const conversion = damkohler / (1 + damkohler);
  const concMolM3 = input.feedConcMolM3 * (1 - conversion);
  const rateMolM3S = k * concMolM3;

  const mixProps = getReactionMixtureProperties(tempC, conversion);
  const qGenKW =
    (input.feedFlowM3s * input.feedConcMolM3 * conversion * KINETICS_PO.exothermJMol) / 1000;
  const qSensibleFeedKW =
    (input.feedFlowM3s * mixProps.rhoKgM3 * mixProps.cpJKgK * (tempC - input.feedTempC)) /
    1000;
  const adiabaticTempRiseK =
    (input.feedConcMolM3 * KINETICS_PO.exothermJMol) / (mixProps.rhoKgM3 * mixProps.cpJKgK);

  // Fixed-point iteration on jacket mean temperature for water property accuracy
  const passes = Math.max(1, jacketPasses);
  let tjMean = input.coolantInletTempC + 0.3 * (tempC - input.coolantInletTempC);
  let mixing!: CstrMixingSummary;
  let heatTransfer!: CstrHeatTransferSummary;
  let qJacketKW = 0;
  let jacketOutletTempC = input.coolantInletTempC;

  for (let pass = 0; pass < passes; pass++) {
    const res = computeCstrMixingAndHeatTransfer({
      rpm,
      bafflesInstalled: input.bafflesInstalled,
      coolantFlowKgS,
      jacketFouling: input.jacketFouling,
      tempC,
      jacketTempC: tjMean,
      conversion,
    });
    mixing = res.mixing;
    heatTransfer = res.heatTransfer;

    const cwProps = getCoolantWaterProperties(tjMean);
    const capRateKWPerK = (coolantFlowKgS * cwProps.cpJKgK) / 1000;
    const uaKWPerK = Math.max(1e-6, heatTransfer.uaKWPerK);
    const ntu = uaKWPerK / Math.max(1e-6, capRateKWPerK);
    const eps = jacketEffectiveness(ntu);

    qJacketKW = capRateKWPerK * eps * (tempC - input.coolantInletTempC);
    tjMean = tempC - qJacketKW / uaKWPerK;
    jacketOutletTempC = input.coolantInletTempC + qJacketKW / Math.max(1e-6, capRateKWPerK);
  }

  heatTransfer = {
    ...heatTransfer,
    jacketOutletTempC,
  };

  const psvInfo = computeVesselPressureAndRelief(
    tempC,
    concMolM3,
    input.feedConcMolM3,
    includeBubblePoint,
  );
  const qEvapKW = computeEvaporativeCoolingKW(psvInfo.psvVentKgS, tempC, conversion);
  const qShaftKW = mixing.shaftPowerKW;

  const qRemKW = qSensibleFeedKW + qJacketKW + qEvapKW;
  const residualKW = qGenKW + qShaftKW - qRemKW;

  const safetyBase = {
    ...psvInfo,
    qEvapKW,
  };
  const regime = classifySafetyRegime(tempC, safetyBase, conversion < 0.25 && tempC < 45);

  return {
    tempC,
    jacketTempC: tjMean,
    jacketOutletTempC,
    concMolM3,
    conversion,
    rateMolM3S,
    tauEffSec,
    damkohler,
    adiabaticTempRiseK,
    qGenKW,
    qRemKW,
    qSensibleFeedKW,
    qJacketKW,
    qShaftKW,
    qEvapKW,
    residualKW,
    mixing,
    heatTransfer,
    safety: {
      ...safetyBase,
      regime,
    },
  };
}

function bisectTemperatureRoot(
  tLo: number,
  tHi: number,
  fLo: number,
  input: CstrInput,
  rpm: number,
  coolantFlowKgS: number,
): number {
  let lo = tLo;
  let hi = tHi;
  let flo = fLo;
  for (let i = 0; i < 38; i++) {
    const mid = 0.5 * (lo + hi);
    const fmid = evaluateThermalAtT(mid, input, rpm, coolantFlowKgS).residualKW;
    if (Math.abs(fmid) < 1e-10 || hi - lo < 1e-10) {
      return mid;
    }
    if ((flo >= 0 && fmid >= 0) || (flo <= 0 && fmid <= 0)) {
      lo = mid;
      flo = fmid;
    } else {
      hi = mid;
    }
  }
  return 0.5 * (lo + hi);
}

function findSteadyStateRoots(
  input: CstrInput,
  rpm: number,
  coolantFlowKgS: number,
): CstrSteadyStateRoot[] {
  const tMin = 6.0;
  const tMax = 162.0;
  const gridSteps = 120;
  const dt = (tMax - tMin) / gridSteps;

  const rawTemps: number[] = [];
  let prevT = tMin;
  let prevF = evaluateThermalAtT(prevT, input, rpm, coolantFlowKgS).residualKW;

  for (let i = 1; i <= gridSteps; i++) {
    const curT = tMin + i * dt;
    const curF = evaluateThermalAtT(curT, input, rpm, coolantFlowKgS).residualKW;
    if (Math.abs(prevF) < 1e-7) {
      rawTemps.push(prevT);
    } else if ((prevF > 0 && curF < 0) || (prevF < 0 && curF > 0)) {
      rawTemps.push(bisectTemperatureRoot(prevT, curT, prevF, input, rpm, coolantFlowKgS));
    }
    prevT = curT;
    prevF = curF;
  }

  // Deduplicate close roots
  const uniqueTemps: number[] = [];
  for (const t of rawTemps) {
    if (uniqueTemps.length === 0 || Math.abs(t - uniqueTemps[uniqueTemps.length - 1]) > 0.2) {
      uniqueTemps.push(t);
    }
  }

  if (uniqueTemps.length === 0) {
    // Fallback global scan minimum |residual|
    let bestT = 75.0;
    let bestAbs = Infinity;
    for (let i = 0; i <= 120; i++) {
      const t = tMin + (i / 120) * (tMax - tMin);
      const val = Math.abs(evaluateThermalAtT(t, input, rpm, coolantFlowKgS).residualKW);
      if (val < bestAbs) {
        bestAbs = val;
        bestT = t;
      }
    }
    uniqueTemps.push(bestT);
  }

  return uniqueTemps.map((t, idx) => {
    const ev = evaluateThermalAtT(t, input, rpm, coolantFlowKgS);
    const eps = 0.05;
    const fPlus = evaluateThermalAtT(t + eps, input, rpm, coolantFlowKgS).residualKW;
    const fMinus = evaluateThermalAtT(t - eps, input, rpm, coolantFlowKgS).residualKW;
    const slope = (fPlus - fMinus) / (2 * eps);
    const stable = slope < 0;

    let label: CstrSteadyStateRoot['label'];
    if (!stable) {
      label = 'saddle';
    } else if (uniqueTemps.length >= 3) {
      label = idx === 0 ? 'extinguished' : 'ignited';
    } else {
      label = ev.conversion < 0.25 && t < 45.0 ? 'extinguished' : 'ignited';
    }

    return {
      tempC: t,
      conversion: ev.conversion,
      concMolM3: ev.concMolM3,
      qGenKW: ev.qGenKW,
      qRemKW: ev.qRemKW,
      stable,
      label,
    };
  });
}

function buildVanHeerdenCurve(
  input: CstrInput,
  rpm: number,
  coolantFlowKgS: number,
): CstrVanHeerdenPoint[] {
  const n = 64;
  const tStart = 12.0;
  const tEnd = 148.0;
  const curve: CstrVanHeerdenPoint[] = [];
  for (let i = 0; i < n; i++) {
    const t = tStart + (i / (n - 1)) * (tEnd - tStart);
    const ev = evaluateThermalAtT(t, input, rpm, coolantFlowKgS, false, 1);
    curve.push({
      tempC: t,
      qGenKW: ev.qGenKW + ev.qShaftKW,
      qRemKW: ev.qRemKW,
      conversion: ev.conversion,
    });
  }
  return curve;
}

function solveAutoPidCoolantFlow(input: CstrInput): {
  coolantFlowKgS: number;
  saturated: boolean;
} {
  const tsp = input.tempSetpointC;
  const fMinCooling = evaluateThermalAtT(tsp, input, input.agitatorRpm, MIN_COOLANT_KG_S).residualKW;
  const fMaxCooling = evaluateThermalAtT(tsp, input, input.agitatorRpm, MAX_COOLANT_KG_S).residualKW;

  if (fMaxCooling > 0) {
    return { coolantFlowKgS: MAX_COOLANT_KG_S, saturated: true };
  }
  if (fMinCooling < 0) {
    return { coolantFlowKgS: MIN_COOLANT_KG_S, saturated: true };
  }

  let lo = MIN_COOLANT_KG_S;
  let hi = MAX_COOLANT_KG_S;
  for (let i = 0; i < 36; i++) {
    const mid = 0.5 * (lo + hi);
    const fmid = evaluateThermalAtT(tsp, input, input.agitatorRpm, mid).residualKW;
    if (Math.abs(fmid) < 1e-8) {
      return { coolantFlowKgS: mid, saturated: false };
    }
    if (fmid > 0) {
      // Need more cooling
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return { coolantFlowKgS: 0.5 * (lo + hi), saturated: false };
}

function collectWarnings(
  ev: EvaluatedAtT,
  input: CstrInput,
  coolantFlowActualKgS: number,
  oscillationAmpC: number,
  valveSaturated: boolean,
): CstrWarningCode[] {
  const warnings: CstrWarningCode[] = [];
  if (ev.safety.regime === 'extinguished' || (ev.tempC < 45 && ev.conversion < 0.3)) {
    warnings.push('EXTINGUISHED_BRANCH');
  }
  if (ev.tempC > CSTR_GEOMETRY.specTempMaxC) {
    warnings.push('HIGH_TEMPERATURE');
  }
  if (ev.tempC >= 95.0) {
    warnings.push('THERMAL_RUNAWAY');
  }
  if (ev.safety.boilIntensity > 0.04) {
    warnings.push('NUCLEATE_BOILING');
  }
  if (ev.safety.psvLiftFrac > 0.01) {
    warnings.push('PSV_RELIEF_OPEN');
  }
  if (ev.mixing.rpm < 20) {
    warnings.push('AGITATOR_TRIP');
  }
  if (!input.bafflesInstalled && (ev.mixing.vortexDepthNorm > 0.35 || ev.mixing.rpm >= 60)) {
    warnings.push('UNBAFFLED_VORTEX');
  }
  if (ev.heatTransfer.resistances.foulingPct >= 35.0) {
    warnings.push('JACKET_FOULING_HIGH');
  }
  if (
    valveSaturated ||
    (input.controlMode === 'auto_pid' &&
      (coolantFlowActualKgS <= MIN_COOLANT_KG_S + 0.02 ||
        coolantFlowActualKgS >= MAX_COOLANT_KG_S - 0.05))
  ) {
    warnings.push('VALVE_SATURATED');
  }
  if (ev.conversion < CSTR_GEOMETRY.specMinConversion) {
    warnings.push('LOW_CONVERSION');
  }
  const analyticalAggressivePid =
    input.controlMode === 'auto_pid' && (input.pidKc >= 1.1 && input.pidTauISec <= 18);
  if (oscillationAmpC > 1.0 || analyticalAggressivePid) {
    warnings.push('PID_OSCILLATION');
  }
  return warnings;
}

function checkInSpec(ev: EvaluatedAtT, warnings: CstrWarningCode[]): boolean {
  return (
    ev.tempC >= CSTR_GEOMETRY.specTempMinC &&
    ev.tempC <= CSTR_GEOMETRY.specTempMaxC &&
    ev.conversion >= CSTR_GEOMETRY.specMinConversion &&
    ev.safety.vesselPressureBar <= CSTR_GEOMETRY.specMaxPressureBar &&
    warnings.length === 0
  );
}

// Bounded LRU cache for deterministic steady-state solves
const CACHE_LIMIT = 256;
const _steadyCache = new Map<string, CstrResult>();

function makeInputCacheKey(input: CstrInput): string {
  return [
    input.feedFlowM3s.toFixed(6),
    input.feedConcMolM3.toFixed(2),
    input.feedTempC.toFixed(3),
    input.coolantFlowKgS.toFixed(4),
    input.coolantInletTempC.toFixed(3),
    input.agitatorRpm.toFixed(2),
    input.jacketFouling.toFixed(6),
    input.bafflesInstalled ? '1' : '0',
    input.controlMode,
    input.tempSetpointC.toFixed(3),
    input.pidKc.toFixed(3),
    input.pidTauISec.toFixed(2),
    input.branchPreference,
  ].join('|');
}

export function solveCstrSteadyState(rawInput: CstrInput): CstrResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const key = makeInputCacheKey(rawInput);
  const cached = _steadyCache.get(key);
  if (cached) {
    // Refresh LRU order
    _steadyCache.delete(key);
    _steadyCache.set(key, cached);
    return cached;
  }

  let coolantFlowActualKgS = rawInput.coolantFlowKgS;
  let valveSaturated = false;

  if (rawInput.controlMode === 'auto_pid') {
    const pidSteady = solveAutoPidCoolantFlow(rawInput);
    coolantFlowActualKgS = pidSteady.coolantFlowKgS;
    valveSaturated = pidSteady.saturated;
  }

  const roots = findSteadyStateRoots(rawInput, rawInput.agitatorRpm, coolantFlowActualKgS);
  const stableRoots = roots
    .map((r, idx) => ({ r, idx }))
    .filter(({ r }) => r.stable);

  let activeRootIndex = 0;
  if (stableRoots.length > 0) {
    activeRootIndex =
      rawInput.branchPreference === 'extinguished'
        ? stableRoots[0].idx
        : stableRoots[stableRoots.length - 1].idx;
  }

  // In auto_pid, prefer the root nearest tempSetpointC if within reach and ignited branch chosen
  if (rawInput.controlMode === 'auto_pid' && rawInput.branchPreference === 'ignited' && !valveSaturated) {
    let bestIdx = activeRootIndex;
    let bestDist = Infinity;
    roots.forEach((r, idx) => {
      if (r.stable) {
        const d = Math.abs(r.tempC - rawInput.tempSetpointC);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = idx;
        }
      }
    });
    activeRootIndex = bestIdx;
  }

  const chosenTemp = roots[activeRootIndex]?.tempC ?? 74.0;
  const ev = evaluateThermalAtT(chosenTemp, rawInput, rawInput.agitatorRpm, coolantFlowActualKgS, true);
  const vanHeerdenCurve = buildVanHeerdenCurve(rawInput, rawInput.agitatorRpm, coolantFlowActualKgS);

  const f0Ca0 = rawInput.feedFlowM3s * rawInput.feedConcMolM3;
  const vEff = CSTR_GEOMETRY.volumeM3 * ev.mixing.effectiveMixFrac;
  const massBalanceRelErr =
    Math.abs(f0Ca0 - rawInput.feedFlowM3s * ev.concMolM3 - vEff * ev.rateMolM3S) /
    Math.max(1e-9, f0Ca0);
  const energyBalanceRelErr =
    Math.abs(ev.residualKW) / Math.max(1, ev.qGenKW + ev.qShaftKW, ev.qRemKW);

  const tvOpeningPct = coolantFlowToValveOpening(coolantFlowActualKgS) * 100;
  const fvOpeningPct = clamp((rawInput.feedFlowM3s / NOMINAL_FEED_M3S) * 100, 5, 100);
  const warnings = collectWarnings(ev, rawInput, coolantFlowActualKgS, 0, valveSaturated);
  const inSpec = checkInSpec(ev, warnings);

  const elapsedMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;

  const result: CstrResult = {
    inputs: { ...rawInput },
    isDynamicSnapshot: false,
    dynamicTimeSec: 0,
    tempC: ev.tempC,
    measuredTempC: ev.tempC,
    jacketTempC: ev.jacketTempC,
    jacketOutletTempC: ev.jacketOutletTempC,
    concMolM3: ev.concMolM3,
    conversion: ev.conversion,
    rateMolM3S: ev.rateMolM3S,
    residenceTimeSec: ev.tauEffSec,
    damkohler: ev.damkohler,
    adiabaticTempRiseK: ev.adiabaticTempRiseK,
    qGenKW: ev.qGenKW,
    qRemKW: ev.qRemKW,
    qSensibleFeedKW: ev.qSensibleFeedKW,
    qJacketKW: ev.qJacketKW,
    qShaftKW: ev.qShaftKW,
    qNetKW: ev.residualKW,
    coolantFlowActualKgS,
    tv100OpeningPct: tvOpeningPct,
    pidOutputPct: tvOpeningPct,
    fv100OpeningPct: fvOpeningPct,
    actualRpm: rawInput.agitatorRpm,
    oscillationAmpC: 0,
    mixing: ev.mixing,
    heatTransfer: ev.heatTransfer,
    safety: ev.safety,
    roots,
    activeRootIndex,
    vanHeerdenCurve,
    massBalanceRelErr,
    energyBalanceRelErr,
    warnings,
    inSpec,
    solveTimeMs: elapsedMs,
  };

  if (_steadyCache.size >= CACHE_LIMIT) {
    const oldestKey = _steadyCache.keys().next().value;
    if (oldestKey !== undefined) _steadyCache.delete(oldestKey);
  }
  _steadyCache.set(key, result);
  return result;
}

// =============================================================================
// REAL-TIME DYNAMIC ODE + PID CONTROLLER (4TH-ORDER RUNGE-KUTTA)
// =============================================================================

export function createDynamicStateFromResult(result: CstrResult): CstrDynamicState {
  const tv0 = clamp(result.tv100OpeningPct / 100, 0, 1);
  return {
    timeSec: 0,
    concMolM3: result.concMolM3,
    tempC: result.tempC,
    jacketTempC: result.jacketTempC,
    measuredTempC: result.tempC,
    actualRpm: result.actualRpm,
    tv100Opening: tv0,
    jacketFlowStage1: tv0,
    jacketFlowStage2: tv0,
    valveBias: tv0,
    pidIntegral: 0,
    lastErrorC: 0,
    lastTempSampleSec: 0,
    recentTempsC: [result.tempC],
  };
}

interface OdeRates {
  dConc: number;
  dTemp: number;
  dJacket: number;
  dMeas: number;
  dRpm: number;
  dValve: number;
  dFlowStage1: number;
  dFlowStage2: number;
  dIntegral: number;
}

function evaluateDynamicRates(
  conc: number,
  tempC: number,
  jacketTempC: number,
  measuredTempC: number,
  actualRpm: number,
  tv100Opening: number,
  jacketFlowStage1: number,
  jacketFlowStage2: number,
  pidIntegral: number,
  valveBias: number,
  input: CstrInput,
  timeSec: number,
): OdeRates {
  const safeConc = clamp(conc, 0, input.feedConcMolM3 * 1.05);
  const safeTemp = clamp(tempC, 2.0, 210.0);
  const safeJacket = clamp(jacketTempC, 2.0, 200.0);
  const safeRpm = clamp(actualRpm, 0, 240);
  const safeValve = clamp(tv100Opening, 0, 1);
  const safeStage1 = clamp(jacketFlowStage1, 0, 1);
  const safeStage2 = clamp(jacketFlowStage2, 0, 1);

  const conv = clamp(1 - safeConc / Math.max(1, input.feedConcMolM3), 0, 1);
  const coolantFlowKgS =
    input.controlMode === 'auto_pid'
      ? valveOpeningToCoolantFlow(safeStage2)
      : input.coolantFlowKgS;

  const { mixing, heatTransfer } = computeCstrMixingAndHeatTransfer({
    rpm: safeRpm,
    bafflesInstalled: input.bafflesInstalled,
    coolantFlowKgS,
    jacketFouling: input.jacketFouling,
    tempC: safeTemp,
    jacketTempC: safeJacket,
    conversion: conv,
  });

  const vEff = CSTR_GEOMETRY.volumeM3 * mixing.effectiveMixFrac;
  const k = reactionRateConstant(safeTemp);
  const rate = k * safeConc;
  const mixProps = getReactionMixtureProperties(safeTemp, conv);
  const cwProps = getCoolantWaterProperties(safeJacket);

  // Species molar balance: dCA/dt = (F0/Veff)*(CA0 - CA) - k(T)*CA
  const dConc = (input.feedFlowM3s / vEff) * (input.feedConcMolM3 - safeConc) - rate;

  // Instantaneous heat generation & removal terms (kW)
  const qGenKW = (vEff * rate * KINETICS_PO.exothermJMol) / 1000;
  const qShaftKW = mixing.shaftPowerKW;
  const qSensibleFeedKW =
    (input.feedFlowM3s * mixProps.rhoKgM3 * mixProps.cpJKgK * (safeTemp - input.feedTempC)) /
    1000;
  const qJacketKW = heatTransfer.uaKWPerK * (safeTemp - safeJacket);

  const psvInfo = computeVesselPressureAndRelief(safeTemp, safeConc, input.feedConcMolM3, false);
  const qEvapKW = computeEvaporativeCoolingKW(psvInfo.psvVentKgS, safeTemp, conv);

  const qNetKW = qGenKW + qShaftKW - qSensibleFeedKW - qJacketKW - qEvapKW;
  const dTemp = (qNetKW * 1000) / CSTR_GEOMETRY.thermalMassCapJPerK;

  // Exact profile-matched jacket thermal ODE
  const capRateKWPerK = (coolantFlowKgS * cwProps.cpJKgK) / 1000;
  const ntu = heatTransfer.uaKWPerK / Math.max(1e-6, capRateKWPerK);
  const gamma = jacketProfileGamma(ntu);
  const qJacketSweepKW = capRateKWPerK * gamma * (safeJacket - input.coolantInletTempC);
  const dJacket = ((qJacketKW - qJacketSweepKW) * 1000) / CSTR_GEOMETRY.jacketCapJPerK;

  // TT-100 thermowell 8 s sensor lag
  const dMeas = (safeTemp - measuredTempC) / 8.0;

  // Motor/impeller mechanical coasting lag (4 s)
  const dRpm = (input.agitatorRpm - safeRpm) / 4.0;

  // TV-100 pneumatic actuator + PI controller with anti-windup
  let tvCommand = coolantFlowToValveOpening(input.coolantFlowKgS);
  let dIntegral = 0;

  if (input.controlMode === 'auto_pid') {
    // Tiny realistic thermowell turbulence noise (0.04 °C) so unstable high-gain loops naturally hunt
    const sensorRipple = 0.04 * Math.sin(0.31 * timeSec);
    const err = measuredTempC + sensorRipple - input.tempSetpointC;
    const rawCmd = valveBias + input.pidKc * err + pidIntegral;
    tvCommand = clamp(rawCmd, 0, 1);

    const satHi = rawCmd >= 1.0 && err > 0;
    const satLo = rawCmd <= 0.0 && err < 0;
    if (!satHi && !satLo) {
      dIntegral = (input.pidKc / Math.max(1, input.pidTauISec)) * err;
    }
  } else {
    dIntegral = -pidIntegral * 0.25;
  }

  const dValve = (tvCommand - safeValve) / 3.0;
  const dFlowStage1 = (safeValve - safeStage1) / 10.0;
  const dFlowStage2 = (safeStage1 - safeStage2) / 10.0;

  return {
    dConc,
    dTemp,
    dJacket,
    dMeas,
    dRpm,
    dValve,
    dFlowStage1,
    dFlowStage2,
    dIntegral,
  };
}

function rk4Substep(state: CstrDynamicState, input: CstrInput, h: number): CstrDynamicState {
  const {
    concMolM3: c0,
    tempC: t0,
    jacketTempC: j0,
    measuredTempC: m0,
    actualRpm: r0,
    tv100Opening: v0,
    jacketFlowStage1: f10,
    jacketFlowStage2: f20,
    valveBias: b0,
    pidIntegral: i0,
    timeSec: tm0,
  } = state;

  const k1 = evaluateDynamicRates(c0, t0, j0, m0, r0, v0, f10, f20, i0, b0, input, tm0);
  const k2 = evaluateDynamicRates(
    c0 + 0.5 * h * k1.dConc,
    t0 + 0.5 * h * k1.dTemp,
    j0 + 0.5 * h * k1.dJacket,
    m0 + 0.5 * h * k1.dMeas,
    r0 + 0.5 * h * k1.dRpm,
    v0 + 0.5 * h * k1.dValve,
    f10 + 0.5 * h * k1.dFlowStage1,
    f20 + 0.5 * h * k1.dFlowStage2,
    i0 + 0.5 * h * k1.dIntegral,
    b0,
    input,
    tm0 + 0.5 * h,
  );
  const k3 = evaluateDynamicRates(
    c0 + 0.5 * h * k2.dConc,
    t0 + 0.5 * h * k2.dTemp,
    j0 + 0.5 * h * k2.dJacket,
    m0 + 0.5 * h * k2.dMeas,
    r0 + 0.5 * h * k2.dRpm,
    v0 + 0.5 * h * k2.dValve,
    f10 + 0.5 * h * k2.dFlowStage1,
    f20 + 0.5 * h * k2.dFlowStage2,
    i0 + 0.5 * h * k2.dIntegral,
    b0,
    input,
    tm0 + 0.5 * h,
  );
  const k4 = evaluateDynamicRates(
    c0 + h * k3.dConc,
    t0 + h * k3.dTemp,
    j0 + h * k3.dJacket,
    m0 + h * k3.dMeas,
    r0 + h * k3.dRpm,
    v0 + h * k3.dValve,
    f10 + h * k3.dFlowStage1,
    f20 + h * k3.dFlowStage2,
    i0 + h * k3.dIntegral,
    b0,
    input,
    tm0 + h,
  );

  const cNext = clamp(
    c0 + (h / 6) * (k1.dConc + 2 * k2.dConc + 2 * k3.dConc + k4.dConc),
    0,
    input.feedConcMolM3,
  );
  const tNext = clamp(
    t0 + (h / 6) * (k1.dTemp + 2 * k2.dTemp + 2 * k3.dTemp + k4.dTemp),
    2.0,
    200.0,
  );
  const jNext = clamp(
    j0 + (h / 6) * (k1.dJacket + 2 * k2.dJacket + 2 * k3.dJacket + k4.dJacket),
    2.0,
    190.0,
  );
  const mNext = clamp(
    m0 + (h / 6) * (k1.dMeas + 2 * k2.dMeas + 2 * k3.dMeas + k4.dMeas),
    2.0,
    200.0,
  );
  const rNext = clamp(
    r0 + (h / 6) * (k1.dRpm + 2 * k2.dRpm + 2 * k3.dRpm + k4.dRpm),
    0,
    240,
  );
  const vNext = clamp(
    v0 + (h / 6) * (k1.dValve + 2 * k2.dValve + 2 * k3.dValve + k4.dValve),
    0,
    1,
  );
  const f1Next = clamp(
    f10 + (h / 6) * (k1.dFlowStage1 + 2 * k2.dFlowStage1 + 2 * k3.dFlowStage1 + k4.dFlowStage1),
    0,
    1,
  );
  const f2Next = clamp(
    f20 + (h / 6) * (k1.dFlowStage2 + 2 * k2.dFlowStage2 + 2 * k3.dFlowStage2 + k4.dFlowStage2),
    0,
    1,
  );
  const iNext = clamp(
    i0 + (h / 6) * (k1.dIntegral + 2 * k2.dIntegral + 2 * k3.dIntegral + k4.dIntegral),
    -2.5,
    2.5,
  );

  const nextTime = tm0 + h;
  let nextRecent = state.recentTempsC;
  let nextSampleSec = state.lastTempSampleSec;
  if (nextTime - state.lastTempSampleSec >= 2.0 - 1e-6) {
    nextSampleSec = nextTime;
    nextRecent =
      state.recentTempsC.length >= 80
        ? [...state.recentTempsC.slice(state.recentTempsC.length - 79), tNext]
        : [...state.recentTempsC, tNext];
  }

  return {
    timeSec: nextTime,
    concMolM3: cNext,
    tempC: tNext,
    jacketTempC: jNext,
    measuredTempC: mNext,
    actualRpm: rNext,
    tv100Opening: vNext,
    jacketFlowStage1: input.controlMode === 'manual' ? vNext : f1Next,
    jacketFlowStage2: input.controlMode === 'manual' ? vNext : f2Next,
    valveBias: input.controlMode === 'manual' ? vNext : b0,
    pidIntegral: input.controlMode === 'manual' ? 0 : iNext,
    lastErrorC: mNext - input.tempSetpointC,
    lastTempSampleSec: nextSampleSec,
    recentTempsC: nextRecent,
  };
}

export function stepCstrDynamic(
  state: CstrDynamicState,
  input: CstrInput,
  dtSec: number,
): CstrDynamicState {
  const safeDt = Math.max(0, Math.min(60, dtSec));
  if (safeDt <= 1e-6) return state;

  const subSteps = Math.max(1, Math.ceil(safeDt / 0.5));
  const h = safeDt / subSteps;
  let cur = state;
  for (let i = 0; i < subSteps; i++) {
    cur = rk4Substep(cur, input, h);
  }
  return cur;
}

function computeOscillationAmpC(recentTemps: number[]): number {
  if (recentTemps.length < 8) return 0;
  let minT = Infinity;
  let maxT = -Infinity;
  for (let i = 0; i < recentTemps.length; i++) {
    if (recentTemps[i] < minT) minT = recentTemps[i];
    if (recentTemps[i] > maxT) maxT = recentTemps[i];
  }
  return Math.max(0, maxT - minT);
}

export function buildResultFromDynamicState(
  state: CstrDynamicState,
  input: CstrInput,
): CstrResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const conv = clamp(1 - state.concMolM3 / Math.max(1, input.feedConcMolM3), 0, 1);
  const coolantFlowActualKgS =
    input.controlMode === 'auto_pid'
      ? valveOpeningToCoolantFlow(state.jacketFlowStage2)
      : input.coolantFlowKgS;

  const { mixing, heatTransfer: rawHt } = computeCstrMixingAndHeatTransfer({
    rpm: state.actualRpm,
    bafflesInstalled: input.bafflesInstalled,
    coolantFlowKgS: coolantFlowActualKgS,
    jacketFouling: input.jacketFouling,
    tempC: state.tempC,
    jacketTempC: state.jacketTempC,
    conversion: conv,
  });

  const vEff = CSTR_GEOMETRY.volumeM3 * mixing.effectiveMixFrac;
  const tauEffSec = vEff / input.feedFlowM3s;
  const k = reactionRateConstant(state.tempC);
  const damkohler = tauEffSec * k;
  const rateMolM3S = k * state.concMolM3;
  const mixProps = getReactionMixtureProperties(state.tempC, conv);
  const cwProps = getCoolantWaterProperties(state.jacketTempC);

  const qGenKW = (vEff * rateMolM3S * KINETICS_PO.exothermJMol) / 1000;
  const qShaftKW = mixing.shaftPowerKW;
  const qSensibleFeedKW =
    (input.feedFlowM3s * mixProps.rhoKgM3 * mixProps.cpJKgK * (state.tempC - input.feedTempC)) /
    1000;
  const qJacketKW = rawHt.uaKWPerK * (state.tempC - state.jacketTempC);

  const capRateKWPerK = (coolantFlowActualKgS * cwProps.cpJKgK) / 1000;
  const ntu = rawHt.uaKWPerK / Math.max(1e-6, capRateKWPerK);
  const gamma = jacketProfileGamma(ntu);
  const jacketOutletTempC =
    input.coolantInletTempC + gamma * (state.jacketTempC - input.coolantInletTempC);

  const heatTransfer: CstrHeatTransferSummary = {
    ...rawHt,
    jacketOutletTempC,
  };

  const psvInfo = computeVesselPressureAndRelief(
    state.tempC,
    state.concMolM3,
    input.feedConcMolM3,
  );
  const qEvapKW = computeEvaporativeCoolingKW(psvInfo.psvVentKgS, state.tempC, conv);
  const qRemKW = qSensibleFeedKW + qJacketKW + qEvapKW;
  const qNetKW = qGenKW + qShaftKW - qRemKW;

  const safetyBase = { ...psvInfo, qEvapKW };
  const regime = classifySafetyRegime(state.tempC, safetyBase, conv < 0.25 && state.tempC < 45);
  const safety: CstrSafetySummary = { ...safetyBase, regime };

  const roots = findSteadyStateRoots(input, state.actualRpm, coolantFlowActualKgS);
  const vanHeerdenCurve = buildVanHeerdenCurve(input, state.actualRpm, coolantFlowActualKgS);
  let activeRootIndex = 0;
  let bestDist = Infinity;
  roots.forEach((r, idx) => {
    const d = Math.abs(r.tempC - state.tempC);
    if (d < bestDist) {
      bestDist = d;
      activeRootIndex = idx;
    }
  });

  const adiabaticTempRiseK =
    (input.feedConcMolM3 * KINETICS_PO.exothermJMol) / (mixProps.rhoKgM3 * mixProps.cpJKgK);

  const f0Ca0 = input.feedFlowM3s * input.feedConcMolM3;
  const massBalanceRelErr =
    Math.abs(f0Ca0 - input.feedFlowM3s * state.concMolM3 - vEff * rateMolM3S) /
    Math.max(1e-9, f0Ca0);
  const energyBalanceRelErr =
    Math.abs(qNetKW) / Math.max(1, qGenKW + qShaftKW, qRemKW);

  const oscillationAmpC = computeOscillationAmpC(state.recentTempsC);
  const tv100OpeningPct =
    input.controlMode === 'auto_pid'
      ? state.tv100Opening * 100
      : coolantFlowToValveOpening(coolantFlowActualKgS) * 100;
  const fv100OpeningPct = clamp((input.feedFlowM3s / NOMINAL_FEED_M3S) * 100, 5, 100);

  const evalShim: EvaluatedAtT = {
    tempC: state.tempC,
    jacketTempC: state.jacketTempC,
    jacketOutletTempC,
    concMolM3: state.concMolM3,
    conversion: conv,
    rateMolM3S,
    tauEffSec,
    damkohler,
    adiabaticTempRiseK,
    qGenKW,
    qRemKW,
    qSensibleFeedKW,
    qJacketKW,
    qShaftKW,
    qEvapKW,
    residualKW: qNetKW,
    mixing,
    heatTransfer,
    safety,
  };

  const warnings = collectWarnings(
    evalShim,
    input,
    coolantFlowActualKgS,
    oscillationAmpC,
    false,
  );
  const inSpec = checkInSpec(evalShim, warnings);
  const elapsedMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;

  return {
    inputs: { ...input },
    isDynamicSnapshot: true,
    dynamicTimeSec: state.timeSec,
    tempC: state.tempC,
    measuredTempC: state.measuredTempC,
    jacketTempC: state.jacketTempC,
    jacketOutletTempC,
    concMolM3: state.concMolM3,
    conversion: conv,
    rateMolM3S,
    residenceTimeSec: tauEffSec,
    damkohler,
    adiabaticTempRiseK,
    qGenKW,
    qRemKW,
    qSensibleFeedKW,
    qJacketKW,
    qShaftKW,
    qNetKW,
    coolantFlowActualKgS,
    tv100OpeningPct,
    pidOutputPct: state.tv100Opening * 100,
    fv100OpeningPct,
    actualRpm: state.actualRpm,
    oscillationAmpC,
    mixing,
    heatTransfer,
    safety,
    roots,
    activeRootIndex,
    vanHeerdenCurve,
    massBalanceRelErr,
    energyBalanceRelErr,
    warnings,
    inSpec,
    solveTimeMs: elapsedMs,
  };
}

/**
 * Generates a fast 20-minute (1200 s) RK4 step-response preview trajectory
 * from a realistic disturbance (+3 °C thermal pulse) so the TRENDS tab always
 * illustrates system stability, thermal lag, or PID hunting even in Steady-State mode.
 */
export function simulateTransientPreview(
  input: CstrInput,
  durationSec = 1200,
  sampleStepSec = 20,
): CstrDynamicPoint[] {
  const steady = solveCstrSteadyState(input);
  let dyn = createDynamicStateFromResult(steady);

  // Apply realistic small step perturbation depending on mode
  if (input.controlMode === 'auto_pid') {
    dyn = {
      ...dyn,
      tempC: clamp(steady.tempC + 3.0, 15, 165),
      measuredTempC: steady.tempC,
      recentTempsC: [steady.tempC + 3.0],
    };
  } else {
    // Gentle +4 °C perturbation shows attraction to stable branch or runaway divergence
    dyn = {
      ...dyn,
      tempC: clamp(steady.tempC + 4.0, 15, 165),
      measuredTempC: clamp(steady.tempC + 4.0, 15, 165),
      recentTempsC: [steady.tempC + 4.0],
    };
  }

  const pts: CstrDynamicPoint[] = [];
  const totalSteps = Math.max(1, Math.round(durationSec / sampleStepSec));

  for (let i = 0; i <= totalSteps; i++) {
    const conv = clamp(1 - dyn.concMolM3 / Math.max(1, input.feedConcMolM3), 0, 1);
    const psv = computeVesselPressureAndRelief(dyn.tempC, dyn.concMolM3, input.feedConcMolM3);
    const coolantFlow =
      input.controlMode === 'auto_pid'
        ? valveOpeningToCoolantFlow(dyn.tv100Opening)
        : input.coolantFlowKgS;
    const { heatTransfer } = computeCstrMixingAndHeatTransfer({
      rpm: dyn.actualRpm,
      bafflesInstalled: input.bafflesInstalled,
      coolantFlowKgS: coolantFlow,
      jacketFouling: input.jacketFouling,
      tempC: dyn.tempC,
      jacketTempC: dyn.jacketTempC,
      conversion: conv,
    });
    const cwProps = getCoolantWaterProperties(dyn.jacketTempC);
    const capRate = (coolantFlow * cwProps.cpJKgK) / 1000;
    const gamma = jacketProfileGamma(heatTransfer.uaKWPerK / Math.max(1e-6, capRate));
    const tjOut = input.coolantInletTempC + gamma * (dyn.jacketTempC - input.coolantInletTempC);

    pts.push({
      timeSec: dyn.timeSec,
      tempC: dyn.tempC,
      jacketTempC: dyn.jacketTempC,
      jacketOutletTempC: tjOut,
      conversionPct: conv * 100,
      pressureBar: psv.vesselPressureBar,
      tv100Pct: coolantFlowToValveOpening(coolantFlow) * 100,
    });

    if (i < totalSteps) {
      dyn = stepCstrDynamic(dyn, input, sampleStepSec);
    }
  }

  return pts;
}
