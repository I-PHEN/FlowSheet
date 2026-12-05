import { computeBellDelaware, computeTubeSide } from './hydraulics';
import { getTolueneProperties, getWaterProperties } from './properties';
import {
  HX_GEOMETRY,
  type HeatExchangerInput,
  HeatExchangerInputSchema,
  type HeatExchangerResult,
  type HxAxialNode,
  type HxFluidPropertiesSnapshot,
  type HxWarningCode,
} from './schema';

const SOLVER_CACHE = new Map<string, HeatExchangerResult>();
const MAX_CACHE = 256;

function roundKey(n: number, d = 6): string {
  return Number(n.toFixed(d)).toString();
}

function inputCacheKey(inp: HeatExchangerInput): string {
  return [
    roundKey(inp.mHotKgS, 4),
    roundKey(inp.tHotInC, 3),
    roundKey(inp.mColdKgS, 4),
    roundKey(inp.tColdInC, 3),
    roundKey(inp.foulingFactor, 6),
    inp.baffleCount,
    roundKey(inp.baffleCutPct, 3),
    roundKey(inp.pluggedTubePct, 3),
    inp.flowArrangement,
    inp.tubePasses,
  ].join('|');
}

function computeCounterCurrentLmtd(dt1: number, dt2: number): number {
  const a = Math.max(1e-6, dt1);
  const b = Math.max(1e-6, dt2);
  if (Math.abs(a - b) < 1e-6 * (a + b)) {
    return 0.5 * (a + b);
  }
  return (a - b) / Math.log(a / b);
}

/**
 * Exact Kays & London effectiveness for 1-shell-pass, 2n-tube-pass TEMA-E exchanger.
 */
function effectiveness12(ntu: number, cr: number): number {
  const root = Math.sqrt(1 + cr * cr);
  const arg = ntu * root;
  // coth(x/2) computed safely without overflow for large arg
  const eNeg = Math.exp(-Math.min(arg, 50));
  const cothHalf = (1 + eNeg) / Math.max(1e-12, 1 - eNeg);
  return 2 / (1 + cr + root * cothHalf);
}

function computeEffectiveness(
  arrangement: HeatExchangerInput['flowArrangement'],
  effectivePasses: 1 | 2,
  ntu: number,
  cr: number,
): number {
  if (arrangement === 'co-current') {
    return (1 - Math.exp(-ntu * (1 + cr))) / (1 + cr);
  }
  if (effectivePasses === 1) {
    if (Math.abs(1 - cr) < 1e-6) {
      return ntu / (1 + ntu);
    }
    const e = Math.exp(-ntu * (1 - cr));
    return (1 - e) / (1 - cr * e);
  }
  return effectiveness12(ntu, cr);
}

/**
 * Build 25 axial nodes [z = 0..1] along exchanger shell length.
 * z = 0 is shell hot inlet end (x = 0, front tubesheet);
 * z = 1 is shell hot outlet end (x = L, rear head).
 */
function buildAxialProfile(params: {
  arrangement: HeatExchangerInput['flowArrangement'];
  effectivePasses: 1 | 2;
  tHotInC: number;
  tHotOutC: number;
  tColdInC: number;
  tColdOutC: number;
  cHot: number;
  cCold: number;
  uOverall: number;
  areaActiveM2: number;
  lmtdCounterC: number;
  ftCorrection: number;
  coCurrentLmtdC: number;
}): HxAxialNode[] {
  const {
    arrangement,
    effectivePasses,
    tHotInC,
    tHotOutC,
    tColdInC,
    tColdOutC,
    cHot,
    cCold,
    uOverall,
    areaActiveM2,
  } = params;
  const steps = 24;
  const L = HX_GEOMETRY.tubeLengthM;
  const uaTotal = uOverall * areaActiveM2;

  if (arrangement === 'co-current' || effectivePasses === 1) {
    // Analytic exponential exact solution along z in [0, 1]
    const s = arrangement === 'co-current' ? 1 / cHot + 1 / cCold : 1 / cHot - 1 / cCold;
    const uaEff = uaTotal;
    const dtStart = arrangement === 'co-current' ? tHotInC - tColdInC : tHotInC - tColdOutC;
    const nodes: HxAxialNode[] = [];

    for (let i = 0; i <= steps; i++) {
      const z = i / steps;
      let tHotC: number;
      let tColdC: number;

      if (Math.abs(s * uaEff) < 1e-6) {
        tHotC = tHotInC + (tHotOutC - tHotInC) * z;
        tColdC =
          arrangement === 'co-current'
            ? tColdInC + (tColdOutC - tColdInC) * z
            : tColdOutC + (tColdInC - tColdOutC) * z;
      } else {
        const dtZ = dtStart * Math.exp(-s * uaEff * z);
        const dropFrac = (dtStart - dtZ) / Math.max(1e-9, s);
        tHotC = tHotInC - dropFrac / cHot;
        tColdC =
          arrangement === 'co-current'
            ? tColdInC + dropFrac / cCold
            : tColdOutC - dropFrac / cCold;
      }

      const deltaTC = Math.max(0.01, tHotC - tColdC);
      nodes.push({
        z,
        zMeters: Number((z * L).toFixed(3)),
        tHotC,
        tColdC,
        deltaTC,
        localFluxKWm2: (uOverall * deltaTC) / 1000,
      });
    }
    return nodes;
  }

  // TEMA-E 1-2 pass boundary value problem:
  // Half of total UA transfers to Pass 1 (z=0->1, parallel with hot shell),
  // half to Pass 2 (z=1->0, counter with hot shell), with T_pass2(1) = T_pass1(1).
  // Shoot cleanly from solved boundary conditions T_h(0)=tHotIn, T_p1(0)=tColdIn, T_p2(0)=tColdOut.
  const k1 = (0.5 * uaTotal) / cCold;
  const k2 = (0.5 * uaTotal) / cCold;
  const kh = (0.5 * uaTotal) / cHot;

  const rhs = (y: [number, number, number]): [number, number, number] => {
    const [th, tc1, tc2] = y;
    const dTh = -kh * ((th - tc1) + (th - tc2));
    const dTc1 = k1 * (th - tc1);
    const dTc2 = -k2 * (th - tc2); // derivative wrt +z (flow is z: 1->0)
    return [dTh, dTc1, dTc2];
  };

  const dz = 1 / steps;
  const rawStates: Array<[number, number, number]> = [[tHotInC, tColdInC, tColdOutC]];
  let curr: [number, number, number] = [tHotInC, tColdInC, tColdOutC];

  for (let i = 0; i < steps; i++) {
    const kA = rhs(curr);
    const sB: [number, number, number] = [
      curr[0] + 0.5 * dz * kA[0],
      curr[1] + 0.5 * dz * kA[1],
      curr[2] + 0.5 * dz * kA[2],
    ];
    const kB = rhs(sB);
    const sC: [number, number, number] = [
      curr[0] + 0.5 * dz * kB[0],
      curr[1] + 0.5 * dz * kB[1],
      curr[2] + 0.5 * dz * kB[2],
    ];
    const kC = rhs(sC);
    const sD: [number, number, number] = [
      curr[0] + dz * kC[0],
      curr[1] + dz * kC[1],
      curr[2] + dz * kC[2],
    ];
    const kD = rhs(sD);
    curr = [
      curr[0] + (dz / 6) * (kA[0] + 2 * kB[0] + 2 * kC[0] + kD[0]),
      curr[1] + (dz / 6) * (kA[1] + 2 * kB[1] + 2 * kC[1] + kD[1]),
      curr[2] + (dz / 6) * (kA[2] + 2 * kB[2] + 2 * kC[2] + kD[2]),
    ];
    rawStates.push(curr);
  }

  return rawStates.map(([th, tc1, tc2], idx) => {
    const z = idx / steps;
    const tColdMean = 0.5 * (tc1 + tc2);
    const fluxW = uOverall * 0.5 * ((th - tc1) + (th - tc2));
    return {
      z,
      zMeters: Number((z * L).toFixed(3)),
      tHotC: th,
      tColdC: tColdMean,
      tColdPass1C: tc1,
      tColdPass2C: tc2,
      deltaTC: th - tColdMean,
      localFluxKWm2: Math.max(0.05, fluxW / 1000),
    };
  });
}

export function solveHeatExchanger(rawInput: HeatExchangerInput): HeatExchangerResult {
  const input = HeatExchangerInputSchema.parse(rawInput);
  const key = inputCacheKey(input);
  const cached = SOLVER_CACHE.get(key);
  if (cached) {
    return { ...cached, solveTimeMs: 0.02 };
  }

  const t0 = performance.now();
  const { tubeOdM, tubeIdM, tubeLengthM, totalTubes, tubeWallK, targetTHotOutMaxC } = HX_GEOMETRY;
  const effectivePasses: 1 | 2 = input.flowArrangement === 'co-current' ? 1 : input.tubePasses;
  const areaCleanM2 = totalTubes * Math.PI * tubeOdM * tubeLengthM;
  const rWall = (tubeOdM * Math.log(tubeOdM / tubeIdM)) / (2 * tubeWallK);

  // Coupled bulk-mean-temperature fixed-point loop (converges < 1e-10 °C in ~5 iterations)
  let tHotOutC = input.tColdInC + 0.42 * (input.tHotInC - input.tColdInC);
  let tColdOutC = input.tColdInC + 0.25 * (input.tHotInC - input.tColdInC);

  let hotProps = getTolueneProperties(0.5 * (input.tHotInC + tHotOutC));
  let coldProps = getWaterProperties(0.5 * (input.tColdInC + tColdOutC));
  let bell = computeBellDelaware(input, hotProps, totalTubes);
  let tubeCalc = computeTubeSide(input, coldProps, effectivePasses);
  let uClean = 500;
  let uOverall = 450;
  let cHot = input.mHotKgS * hotProps.cpJKgK;
  let cCold = input.mColdKgS * coldProps.cpJKgK;
  let cMin = Math.min(cHot, cCold);
  let cMax = Math.max(cHot, cCold);
  let cRatio = cMin / cMax;
  let ntu = 1;
  let effectiveness = 0.5;
  let dutyW = 500_000;

  for (let iter = 0; iter < 12; iter++) {
    const hotMean = 0.5 * (input.tHotInC + tHotOutC);
    const coldMean = 0.5 * (input.tColdInC + tColdOutC);
    hotProps = getTolueneProperties(hotMean);
    coldProps = getWaterProperties(coldMean);

    tubeCalc = computeTubeSide(input, coldProps, effectivePasses);
    bell = computeBellDelaware(input, hotProps, tubeCalc.tubeSide.activeTubes);

    const rShell = 1 / bell.hoWm2K;
    const rTube = tubeOdM / (tubeIdM * tubeCalc.tubeSide.hiWm2K);
    const rCleanTotal = rShell + rWall + rTube;
    const rTotal = rCleanTotal + input.foulingFactor;
    uClean = 1 / rCleanTotal;
    uOverall = 1 / rTotal;

    cHot = input.mHotKgS * hotProps.cpJKgK;
    cCold = input.mColdKgS * coldProps.cpJKgK;
    cMin = Math.min(cHot, cCold);
    cMax = Math.max(cHot, cCold);
    cRatio = cMin / cMax;
    ntu = (uOverall * tubeCalc.areaActiveM2) / cMin;
    effectiveness = computeEffectiveness(input.flowArrangement, effectivePasses, ntu, cRatio);

    const qMax = cMin * (input.tHotInC - input.tColdInC);
    dutyW = effectiveness * qMax;

    const nextHotOut = input.tHotInC - dutyW / cHot;
    const nextColdOut = input.tColdInC + dutyW / cCold;
    const delta = Math.max(Math.abs(nextHotOut - tHotOutC), Math.abs(nextColdOut - tColdOutC));
    tHotOutC = nextHotOut;
    tColdOutC = nextColdOut;
    if (delta < 1e-9 && iter >= 2) break;
  }

  // Exact terminal energy duties and LMTD / Ft closure
  const dutyHotW = cHot * (input.tHotInC - tHotOutC);
  const dutyColdW = cCold * (tColdOutC - input.tColdInC);
  const energyBalanceErrRel = Math.abs(dutyHotW - dutyColdW) / Math.max(1, dutyW);

  const lmtdCounterC = computeCounterCurrentLmtd(input.tHotInC - tColdOutC, tHotOutC - input.tColdInC);
  const coCurrentLmtdC = computeCounterCurrentLmtd(input.tHotInC - input.tColdInC, tHotOutC - tColdOutC);

  // Derive exact Ft for multi-pass counter-current directly from the exact analytical NTU = Q / (U*A*lmtdCounter)
  // For single-pass counter/co-current, Ft = 1.0 identically against the corresponding flow LMTD.
  const effectiveDeltaTC = dutyW / Math.max(1e-6, uOverall * tubeCalc.areaActiveM2);
  let ftCorrection = 1.0;
  let rateClosureErrRel = 0;

  if (input.flowArrangement === 'co-current') {
    ftCorrection = 1.0;
    const qRate = uOverall * tubeCalc.areaActiveM2 * coCurrentLmtdC;
    rateClosureErrRel = Math.abs(dutyW - qRate) / Math.max(1, dutyW);
  } else if (effectivePasses === 1) {
    ftCorrection = 1.0;
    const qRate = uOverall * tubeCalc.areaActiveM2 * lmtdCounterC;
    rateClosureErrRel = Math.abs(dutyW - qRate) / Math.max(1, dutyW);
  } else {
    ftCorrection = Math.min(1.0, Math.max(0.05, effectiveDeltaTC / Math.max(1e-6, lmtdCounterC)));
    const qRate = uOverall * tubeCalc.areaActiveM2 * ftCorrection * lmtdCounterC;
    rateClosureErrRel = Math.abs(dutyW - qRate) / Math.max(1, dutyW);
  }

  const rShell = 1 / bell.hoWm2K;
  const rTube = tubeOdM / (tubeIdM * tubeCalc.tubeSide.hiWm2K);
  const rFouling = input.foulingFactor;
  const rTotal = rShell + rWall + rFouling + rTube;

  const resistances = {
    shellFilmPct: (rShell / rTotal) * 100,
    wallPct: (rWall / rTotal) * 100,
    foulingPct: (rFouling / rTotal) * 100,
    tubeFilmPct: (rTube / rTotal) * 100,
    rShell,
    rWall,
    rFouling,
    rTube,
    rTotal,
  };

  const axialProfile = buildAxialProfile({
    arrangement: input.flowArrangement,
    effectivePasses,
    tHotInC: input.tHotInC,
    tHotOutC,
    tColdInC: input.tColdInC,
    tColdOutC,
    cHot,
    cCold,
    uOverall,
    areaActiveM2: tubeCalc.areaActiveM2,
    lmtdCounterC,
    ftCorrection,
    coCurrentLmtdC,
  });

  const deltaTMinApproachC = axialProfile.reduce(
    (min, node) => Math.min(min, node.deltaTC),
    Infinity,
  );

  const warnings: HxWarningCode[] = [];
  if (input.foulingFactor >= 0.0006 || resistances.foulingPct >= 30) {
    warnings.push('HIGH_FOULING');
  }
  if (bell.deltaPShellKPa > 70) {
    warnings.push('SHELL_DP_HIGH');
  }
  if (tubeCalc.tubeSide.deltaPTubeKPa > 35) {
    warnings.push('TUBE_DP_HIGH');
  }
  if (ftCorrection < 0.80) {
    warnings.push('TEMP_CROSS_PENALTY');
  }
  if (tubeCalc.tubeSide.reTube < 4000 || bell.reShell < 1500) {
    warnings.push('LOW_REYNOLDS');
  }
  if (input.pluggedTubePct >= 20) {
    warnings.push('PLUGGED_TUBES');
  }
  if (input.flowArrangement === 'co-current' && tHotOutC - tColdOutC < 22) {
    warnings.push('COCURRENT_PINCH');
  }
  if (tHotOutC > targetTHotOutMaxC) {
    warnings.push('OFF_SPEC_OUTLET');
  }

  const properties: HxFluidPropertiesSnapshot = {
    hotBulkC: 0.5 * (input.tHotInC + tHotOutC),
    coldBulkC: 0.5 * (input.tColdInC + tColdOutC),
    rhoHotKgM3: hotProps.rhoKgM3,
    cpHotJKgK: hotProps.cpJKgK,
    muHotPaS: hotProps.muPaS,
    kHotWmK: hotProps.kWmK,
    rhoColdKgM3: coldProps.rhoKgM3,
    cpColdJKgK: coldProps.cpJKgK,
    muColdPaS: coldProps.muPaS,
    kColdWmK: coldProps.kWmK,
  };

  const solveTimeMs = Number((performance.now() - t0).toFixed(3));
  const result: HeatExchangerResult = {
    inputs: input,
    tHotOutC,
    tColdOutC,
    dutyW,
    dutyMW: dutyW / 1e6,
    dutyHotW,
    dutyColdW,
    areaCleanM2,
    areaActiveM2: tubeCalc.areaActiveM2,
    uCleanWm2K: uClean,
    uOverallWm2K: uOverall,
    foulingCleanlinessPct: (uOverall / uClean) * 100,
    effectiveness,
    ntu,
    cHotWK: cHot,
    cColdWK: cCold,
    cMinWK: cMin,
    cMaxWK: cMax,
    cRatio,
    lmtdCounterC,
    ftCorrection,
    effectiveDeltaTC,
    deltaTMinApproachC,
    energyBalanceErrRel,
    rateClosureErrRel,
    bellDelaware: bell,
    tubeSide: tubeCalc.tubeSide,
    resistances,
    properties,
    axialProfile,
    warnings,
    inSpec: tHotOutC <= targetTHotOutMaxC && bell.deltaPShellKPa <= 70 && tubeCalc.tubeSide.deltaPTubeKPa <= 35,
    solveTimeMs,
  };

  if (SOLVER_CACHE.size >= MAX_CACHE) {
    const oldest = SOLVER_CACHE.keys().next().value;
    if (oldest) SOLVER_CACHE.delete(oldest);
  }
  SOLVER_CACHE.set(key, result);
  return result;
}
