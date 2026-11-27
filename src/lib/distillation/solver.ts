import { I, N_SP, SP, SPECIES, type Moles } from '@/lib/engine/species';
import { prEnthalpyDep, prFugacityBinary } from '@/lib/engine/pr';
import { enthalpyRate, fracs, total } from '@/lib/engine/thermo';
import { flashPT } from '@/lib/engine/flash';
import provenanceCatalogJson from '@/data/distillation/provenance.json';
import type {
  DistillationInput,
  DistillationResult,
  McCabeThieleData,
  PointXY,
  ProvenanceCatalog,
  SolverWarning,
  StageState,
  StaircaseStep,
} from './schema';

const provenanceCatalog = provenanceCatalogJson as ProvenanceCatalog;

export const COLUMN_DP_BAR = 0.15;
const STEAM_COST_PER_GJ = 17.7;
const CW_COST_PER_GJ = 0.38;
const OPERATING_HOURS_PER_YEAR = 8400;

const spAt = (i: number) => SP[SPECIES[i]];

export function formatStageComponentId(stageIndex: number, totalStages: number): string {
  if (stageIndex >= totalStages) return 'reboiler';
  return `tray_${String(stageIndex).padStart(2, '0')}`;
}

function binaryMoles(flow: number, xLight: number, iLight: number, iHeavy: number): Moles {
  const n = new Array(N_SP).fill(0);
  n[iLight] = flow * xLight;
  n[iHeavy] = flow * (1 - xLight);
  return n;
}

function massFlowKgH(n: Moles): number {
  let sum = 0;
  for (let i = 0; i < N_SP; i++) {
    sum += n[i] * SP[SPECIES[i]].mw;
  }
  return sum;
}

function wilsonKPair(iLight: number, iHeavy: number, T: number, P: number): [number, number] {
  const k = (s: (typeof SP)[(typeof SPECIES)[number]]) =>
    (s.pc / P) * Math.exp(5.373 * (1 + s.omega) * (1 - s.tc / T));
  return [k(spAt(iLight)), k(spAt(iHeavy))];
}

function kPairPR(
  iLight: number,
  iHeavy: number,
  xLight: number,
  T: number,
  P: number,
): [number, number] {
  const xH = 1 - xLight;
  let [kL, kH] = wilsonKPair(iLight, iHeavy, T, P);
  for (let it = 0; it < 10; it++) {
    const yL = kL * xLight;
    const yH = kH * xH;
    const sy = yL + yH;
    if (sy <= 1e-12) break;
    const yFracL = yL / sy;
    const [fvL, fvH] = prFugacityBinary(iLight, iHeavy, yFracL, T, P, 'vapor');
    const [flL, flH] = prFugacityBinary(iLight, iHeavy, xLight, T, P, 'liquid');
    const kLn = Math.exp(flL - fvL);
    const kHn = Math.exp(flH - fvH);
    const done = Math.abs(kLn / kL - 1) < 1e-9 && Math.abs(kHn / kH - 1) < 1e-9;
    kL = kLn;
    kH = kHn;
    if (done) break;
  }
  return [kL, kH];
}

function wilsonBubbleT(iLight: number, iHeavy: number, xLight: number, P: number): number {
  const sL = spAt(iLight);
  const sH = spAt(iHeavy);
  const cL = 5.373 * (1 + sL.omega);
  const cH = 5.373 * (1 + sH.omega);
  let T = 360;
  for (let it = 0; it < 6; it++) {
    const kL = (sL.pc / P) * Math.exp(cL * (1 - sL.tc / T));
    const kH = (sH.pc / P) * Math.exp(cH * (1 - sH.tc / T));
    const s = xLight * kL + (1 - xLight) * kH;
    const invT2 = 1 / (T * T);
    const ds = xLight * kL * cL * sL.tc * invT2 + (1 - xLight) * kH * cH * sH.tc * invT2;
    if (!(ds > 1e-12) || !(s > 1e-30)) break;
    const dT = Math.log(s) / (ds / s);
    T = Math.max(180, Math.min(720, T - Math.max(-40, Math.min(40, dT))));
    if (Math.abs(dT) < 1e-4) break;
  }
  return T;
}

function wilsonDewT(iLight: number, iHeavy: number, yLight: number, P: number): number {
  const sL = spAt(iLight);
  const sH = spAt(iHeavy);
  const cL = 5.373 * (1 + sL.omega);
  const cH = 5.373 * (1 + sH.omega);
  let T = 370;
  for (let it = 0; it < 6; it++) {
    const kL = (sL.pc / P) * Math.exp(cL * (1 - sL.tc / T));
    const kH = (sH.pc / P) * Math.exp(cH * (1 - sH.tc / T));
    const s = yLight / kL + (1 - yLight) / kH;
    const invT2 = 1 / (T * T);
    const ds = -(yLight / kL) * cL * sL.tc * invT2 - ((1 - yLight) / kH) * cH * sH.tc * invT2;
    if (!(ds < -1e-12) || !(s > 1e-30)) break;
    const dT = Math.log(s) / (ds / s);
    T = Math.max(180, Math.min(720, T - Math.max(-40, Math.min(40, dT))));
    if (Math.abs(dT) < 1e-4) break;
  }
  return T;
}

function bubbleTPair(
  iLight: number,
  iHeavy: number,
  xLight: number,
  P: number,
  TGuess?: number,
): number {
  const fBubble = (T: number) => {
    const [kL, kH] = kPairPR(iLight, iHeavy, xLight, T, P);
    return Math.log(Math.max(1e-30, kL * xLight + kH * (1 - xLight)));
  };
  let T0 = TGuess ?? wilsonBubbleT(iLight, iHeavy, xLight, P);
  let T1 = T0 < 735 ? T0 + 1.5 : T0 - 1.5;
  let f0 = fBubble(T0);
  let f1 = fBubble(T1);
  for (let k = 0; k < 10; k++) {
    if (Math.abs(f1) < 1e-8 || Math.abs(T1 - T0) < 1e-6) return T1;
    const df = f1 - f0;
    if (Math.abs(df) < 1e-14) break;
    const step = Math.max(-25, Math.min(25, (-f1 * (T1 - T0)) / df));
    const T2 = Math.max(180, Math.min(720, T1 + step));
    T0 = T1;
    f0 = f1;
    T1 = T2;
    f1 = fBubble(T1);
  }
  if (Math.abs(f1) < 1e-6) return T1;

  let lo = 200;
  let hi = 700;
  for (let k = 0; k < 48; k++) {
    const mid = 0.5 * (lo + hi);
    if (fBubble(mid) > 0) hi = mid;
    else lo = mid;
  }
  return 0.5 * (lo + hi);
}

function dewTPair(
  iLight: number,
  iHeavy: number,
  yLight: number,
  P: number,
  TGuess?: number,
): number {
  const fDew = (T: number) => {
    const [kL, kH] = kPairPR(iLight, iHeavy, yLight, T, P);
    return Math.log(Math.max(1e-30, yLight / kL + (1 - yLight) / kH));
  };
  let T0 = TGuess ?? wilsonDewT(iLight, iHeavy, yLight, P);
  let T1 = T0 < 735 ? T0 + 1.5 : T0 - 1.5;
  let f0 = fDew(T0);
  let f1 = fDew(T1);
  for (let k = 0; k < 10; k++) {
    if (Math.abs(f1) < 1e-8 || Math.abs(T1 - T0) < 1e-6) return T1;
    const df = f1 - f0;
    if (Math.abs(df) < 1e-14) break;
    const step = Math.max(-25, Math.min(25, (-f1 * (T1 - T0)) / df));
    const T2 = Math.max(180, Math.min(720, T1 + step));
    T0 = T1;
    f0 = f1;
    T1 = T2;
    f1 = fDew(T1);
  }
  if (Math.abs(f1) < 1e-6) return T1;

  let lo = 200;
  let hi = 700;
  for (let k = 0; k < 48; k++) {
    const mid = 0.5 * (lo + hi);
    if (fDew(mid) > 0) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

function hMol(n: Moles, T: number, P: number, phase: 'vapor' | 'liquid'): number {
  const t = total(n);
  if (t <= 0) return 0;
  return enthalpyRate(n, T) / t + prEnthalpyDep(fracs(n), T, P, phase);
}

function cpPair(iLight: number, iHeavy: number, xLight: number): number {
  const a = spAt(iLight);
  const b = spAt(iHeavy);
  const T = 350;
  return xLight * (a.cpA + a.cpB * T) + (1 - xLight) * (b.cpA + b.cpB * T);
}

/**
 * Computes the minimum reflux ratio Rmin at a given distillate purity xD using
 * the q-line / equilibrium curve pinch intersection.
 */
function computeRminAtXD(
  xD: number,
  zF: number,
  q: number,
  alpha: number,
  yEq: (x: number) => number,
): { Rmin: number; xPinch: number; yPinch: number } {
  let xP = zF;
  let yP = yEq(zF);
  if (Math.abs(q - 1) > 1e-9) {
    const ql = (x: number) => (q / (q - 1)) * x - zF / (q - 1);
    const f = (x: number) => ql(x) - yEq(x);
    const crossingUp = f(0) < 0;
    let lo = 0;
    let hi = 1;
    for (let k = 0; k < 60; k++) {
      const mid = 0.5 * (lo + hi);
      if ((f(mid) > 0) === crossingUp) hi = mid;
      else lo = mid;
    }
    xP = 0.5 * (lo + hi);
    yP = yEq(xP);
  }
  if (xP >= xD) {
    // At low achieved xD, q-line intersection lies to the right of xD
    return { Rmin: 0.05, xPinch: xP, yPinch: yP };
  }
  const mMin = (xD - yP) / Math.max(1e-9, xD - xP);
  const Rmin = Math.max(0.05, mMin / Math.max(1e-9, 1 - mMin));
  return { Rmin, xPinch: xP, yPinch: yP };
}

/**
 * Evaluates Rating-Mode bidirectional shooting to feed stage nf:
 * - Rectifying steps top-down from y_1 = xD to tray nf-1, predicting vapor y_nf(top).
 * - Stripping steps bottom-up from reboiler x_N = xB to tray nf, giving y_nf(bot) = yEq(x_nf).
 * This eliminates exponential floating-point amplification in stiff stripping pinches (Lbar/Vbar >> 1).
 * Returns h = y_nf(top) - y_nf(bot), which is strictly increasing in xD.
 */
function evaluateBidirectional(
  xD: number,
  params: {
    F: number;
    zF: number;
    D: number;
    B: number;
    R: number;
    Lbar: number;
    Vbar: number;
    N: number;
    nf: number;
    yEq: (x: number) => number;
    xEq: (y: number) => number;
  },
): {
  h: number;
  reversed: boolean;
  undershot: boolean;
  rectX: number[];
  rectY: number[];
  stripX: number[];
  stripY: number[];
} {
  const { F, zF, D, B, R, Lbar, Vbar, N, nf, yEq, xEq } = params;
  const xB = (F * zF - D * xD) / B;
  const mR = R / (R + 1);
  const bR = xD / (R + 1);

  // 1. Rectifying top-down: stages 1 .. nf - 1
  const rectX: number[] = [];
  const rectY: number[] = [];
  let y = xD;
  for (let s = 1; s < nf; s++) {
    const x = xEq(y);
    rectX.push(x);
    rectY.push(y);
    const yNext = mR * x + bR;
    if (yNext > y + 1e-15) {
      return { h: 1 + (xD - zF), reversed: true, undershot: false, rectX, rectY, stripX: [], stripY: [] };
    }
    if (yNext <= 0) {
      return { h: -1 - xB, reversed: false, undershot: true, rectX, rectY, stripX: [], stripY: [] };
    }
    y = yNext;
  }
  const yNfTop = y;

  // 2. Stripping bottom-up: stages N down to nf
  const stripCount = N - nf + 1;
  const stripX = new Array<number>(stripCount);
  const stripY = new Array<number>(stripCount);
  let xCur = xB;
  let yCur = yEq(xCur);
  stripX[stripCount - 1] = xCur;
  stripY[stripCount - 1] = yCur;
  for (let idx = stripCount - 2; idx >= 0; idx--) {
    const xPrev = (Vbar * yCur + B * xB) / Lbar;
    if (xPrev >= 1) {
      return { h: -1 - xB, reversed: false, undershot: true, rectX, rectY, stripX, stripY };
    }
    if (xPrev < xCur - 1e-15) {
      return { h: 1 + (xD - zF), reversed: true, undershot: false, rectX, rectY, stripX, stripY };
    }
    xCur = xPrev;
    yCur = yEq(xCur);
    stripX[idx] = xCur;
    stripY[idx] = yCur;
  }
  const yNfBot = stripY[0];

  return {
    h: yNfTop - yNfBot,
    reversed: false,
    undershot: false,
    rectX,
    rectY,
    stripX,
    stripY,
  };
}

function solveRatingXD(params: {
  F: number;
  zF: number;
  D: number;
  B: number;
  R: number;
  Lbar: number;
  Vbar: number;
  N: number;
  nf: number;
  yEq: (x: number) => number;
  xEq: (y: number) => number;
}): {
  xD: number;
  residual: number;
  converged: boolean;
  rectX: number[];
  rectY: number[];
  stripX: number[];
  stripY: number[];
} {
  const xDMin = params.zF;
  const xDMax = Math.min(1, (params.F * params.zF) / params.D);
  let lo = xDMin + 1e-13;
  let hi = xDMax - 1e-13;
  if (hi <= lo) {
    const ev = evaluateBidirectional(xDMin, params);
    return { xD: xDMin, residual: Math.abs(ev.h), converged: false, rectX: ev.rectX, rectY: ev.rectY, stripX: ev.stripX, stripY: ev.stripY };
  }

  let mid = 0.5 * (lo + hi);
  let fMid = evaluateBidirectional(mid, params);
  for (let iter = 0; iter < 84; iter++) {
    mid = 0.5 * (lo + hi);
    if (mid === lo || mid === hi) break;
    fMid = evaluateBidirectional(mid, params);
    if (!fMid.reversed && !fMid.undershot && Math.abs(fMid.h) < 1e-14) {
      return {
        xD: mid,
        residual: Math.abs(fMid.h),
        converged: true,
        rectX: fMid.rectX,
        rectY: fMid.rectY,
        stripX: fMid.stripX,
        stripY: fMid.stripY,
      };
    }
    if (fMid.h < 0) lo = mid;
    else hi = mid;
  }
  fMid = evaluateBidirectional(mid, params);
  return {
    xD: mid,
    residual: Math.abs(fMid.h),
    converged: !fMid.reversed && !fMid.undershot && Math.abs(fMid.h) < 1e-6,
    rectX: fMid.rectX,
    rectY: fMid.rectY,
    stripX: fMid.stripX,
    stripY: fMid.stripY,
  };
}

const SOLVER_CACHE_MAX = 48;
const solverCache = new Map<string, DistillationResult>();

export function solveDistillation(input: DistillationInput): DistillationResult {
  const N = Math.round(input.stages);
  const nf = Math.max(2, Math.min(N - 1, Math.round(input.feedStage)));
  const F = input.feedFlow;
  const zF = input.zFeed;
  const TFeed = input.feedTempC + 273.15;
  const PtopBar = input.feedPressureBar;
  const Ptop = PtopBar * 1e5;
  const PbotBar = PtopBar + COLUMN_DP_BAR;
  const Pbot = PbotBar * 1e5;
  const df = input.distillateFrac;
  const R = input.refluxRatio;

  const cacheKey = `${F}|${zF}|${input.feedTempC}|${PtopBar}|${df}|${R}|${N}|${nf}`;
  const cached = solverCache.get(cacheKey);
  if (cached) return cached;

  const iLight = I.C6H6;
  const iHeavy = I.C7H8;
  const nFeed = binaryMoles(F, zF, iLight, iHeavy);

  // Relative volatility & feed thermal quality via Peng-Robinson EOS
  const Tbub = bubbleTPair(iLight, iHeavy, zF, Ptop);
  const Tdew = dewTPair(iLight, iHeavy, zF, Ptop);
  const [kLb, kHb] = kPairPR(iLight, iHeavy, zF, Tbub, Ptop);
  const alpha = Math.max(1.05, kLb / kHb);
  const yEq = (x: number) => (alpha * x) / (1 + (alpha - 1) * x);
  const xEq = (y: number) => y / Math.max(1e-12, alpha - (alpha - 1) * y);

  const fl = flashPT(nFeed, TFeed, Ptop);
  const lambda = Math.max(
    5e3,
    hMol(binaryMoles(1, zF, iLight, iHeavy), Tbub, Ptop, 'vapor') -
      hMol(binaryMoles(1, zF, iLight, iHeavy), Tbub, Ptop, 'liquid'),
  );
  const cpF = cpPair(iLight, iHeavy, zF);
  let q: number;
  if (fl.twoPhase) {
    q = 1 - fl.beta;
  } else if (fl.beta === 0) {
    q = 1 + (cpF * Math.max(0, Tbub - TFeed)) / lambda;
  } else {
    q = -(cpF * Math.max(0, TFeed - Tdew)) / lambda;
  }

  const D = df * F;
  const B = F - D;
  const L = R * D;
  const V = (R + 1) * D;
  const Lbar = L + q * F;
  const Vbar = V - (1 - q) * F;
  const xDMaxMassBalance = Math.min(1, zF / df);

  const assumptions = provenanceCatalog.entries
    .filter((e) => e.tier === 'idealization')
    .map((e) => e.label);
  const limitations = provenanceCatalog.limitations.map((l) => l.phenomenon);
  const provenanceIds = provenanceCatalog.entries.map((e) => e.id);

  const warnings: SolverWarning[] = [];

  if (!(Vbar > 1e-6) || !(Lbar > 1e-6)) {
    warnings.push({
      code: 'INFEASIBLE_INTERNAL_FLOWS',
      severity: 'error',
      message: `Infeasible internal stripping traffic (L̄=${Lbar.toFixed(1)} kmol/h, V̄=${Vbar.toFixed(1)} kmol/h). Raise reflux ratio R, increase D/F, or lower feed temperature.`,
    });
    const fallbackStages: StageState[] = Array.from({ length: N }, (_, idx) => {
      const s = idx + 1;
      const frac = N > 1 ? idx / (N - 1) : 1;
      return {
        stageIndex: s,
        componentId: formatStageComponentId(s, N),
        section: s === N ? 'reboiler' : s < nf ? 'rectifying' : s === nf ? 'feed' : 'stripping',
        x: zF,
        y: yEq(zF),
        tempC: Tbub - 273.15,
        pressureBar: PtopBar + frac * COLUMN_DP_BAR,
      };
    });
    const out: DistillationResult = {
      modelVersion: provenanceCatalog.modelVersion,
      feasible: false,
      pinched: true,
      inputs: { ...input, stages: N, feedStage: nf },
      D,
      B,
      L,
      V,
      Lbar: Math.max(0, Lbar),
      Vbar: Math.max(0, Vbar),
      boilupRatio: 0,
      xD: zF,
      xB: zF,
      yB: yEq(zF),
      xDMaxMassBalance,
      benzeneRecovery: df,
      distillateTpd: (massFlowKgH(binaryMoles(D, zF, iLight, iHeavy)) * 24) / 1000,
      bottomsTpd: (massFlowKgH(binaryMoles(B, zF, iLight, iHeavy)) * 24) / 1000,
      alpha,
      q,
      Rmin: 0.05,
      Nmin: 0,
      optimalFeedStage: nf,
      TtopC: Tbub - 273.15,
      TbotC: Tbub - 273.15,
      TdewTopC: Tdew - 273.15,
      TdewBotC: Tdew - 273.15,
      QcMW: 0,
      QrMW: 0,
      utilities: { steamCostPerHr: 0, cwCostPerHr: 0, annualUtilityK: 0 },
      stages: fallbackStages,
      mccabeThiele: buildMcCabeThiele({
        yEq,
        zF,
        q,
        xD: zF,
        xB: zF,
        R,
        Lbar: Math.max(1e-6, Lbar),
        Vbar: Math.max(1e-6, Vbar),
        N,
        nf,
        stages: fallbackStages,
        pinchPoint: null,
      }),
      diagnostics: {
        overallBalanceError: Math.abs(F - (D + B)) / F,
        componentBalanceError: 0,
        energyBalanceError: 0,
        maxStageBalanceError: 0,
        warnings,
      },
      assumptions,
      limitations,
      provenanceIds,
    };
    return out;
  }

  const solved = solveRatingXD({ F, zF, D, B, R, Lbar, Vbar, N, nf, yEq, xEq });
  const xD = Math.max(zF, Math.min(xDMaxMassBalance, solved.xD));
  const xB = Math.max(0, Math.min(1, (F * zF - D * xD) / B));
  const yB = yEq(xB);

  // Optimal feed stage scan across candidate trays 2..N-1
  let optimalFeedStage = nf;
  let bestXD = xD;
  for (let cand = 2; cand <= N - 1; cand++) {
    if (cand === nf) continue;
    const res = solveRatingXD({ F, zF, D, B, R, Lbar, Vbar, N, nf: cand, yEq, xEq });
    if (res.converged && res.xD > bestXD + 1e-6) {
      bestXD = res.xD;
      optimalFeedStage = cand;
    }
  }

  // Stage-by-stage profile from the converged bidirectional meet-in-the-middle solution
  const mR = R / (R + 1);
  const bR = xD / (R + 1);
  const mS = Lbar / Vbar;
  const bS = -(B / Vbar) * xB;

  const xStageArr: number[] = [...solved.rectX, ...solved.stripX];
  const yStageArr: number[] = [...solved.rectY, ...solved.stripY];

  const stages: StageState[] = [];
  const staircase: StaircaseStep[] = [];
  let prevTempK: number | undefined;
  let minStageDelta = Infinity;
  let maxStageBalanceError = 0;

  for (let s = 1; s <= N; s++) {
    const idx = s - 1;
    const yClamped = Math.max(0, Math.min(1, yStageArr[idx] ?? xB));
    const xStage = Math.max(0, Math.min(1, xStageArr[idx] ?? xB));
    const frac = N > 1 ? idx / (N - 1) : 1;
    const PsBar = PtopBar + frac * COLUMN_DP_BAR;
    const PsPa = PsBar * 1e5;
    const TsK = bubbleTPair(iLight, iHeavy, xStage, PsPa, prevTempK);
    prevTempK = TsK;

    const section: StageState['section'] =
      s === N ? 'reboiler' : s < nf ? 'rectifying' : s === nf ? 'feed' : 'stripping';
    const componentId = formatStageComponentId(s, N);

    stages.push({
      stageIndex: s,
      componentId,
      section,
      x: xStage,
      y: yClamped,
      tempC: TsK - 273.15,
      pressureBar: PsBar,
    });

    const yNextRaw = s < N ? (yStageArr[idx + 1] ?? xB) : xB;
    const yNext = Math.max(0, Math.min(1, yNextRaw));
    if (s < N) {
      minStageDelta = Math.min(minStageDelta, Math.abs(yClamped - yNext));
    }
    staircase.push({
      stageIndex: s,
      componentId,
      x: xStage,
      y: yClamped,
      fromY: yClamped,
      toNextY: yNext,
      section,
    });
  }
  void mR;
  void bR;
  void mS;
  void bS;

  // Direct stage-by-stage light-key component conservation check
  for (let s = 1; s <= N; s++) {
    const idx = s - 1;
    const xOut = xStageArr[idx];
    const yOut = yStageArr[idx];
    let rateIn = 0;
    let rateOut = 0;
    if (s === 1) {
      // Total condenser returns reflux liquid x_0 = xD at rate L
      rateIn = V * yStageArr[1] + L * xD;
      rateOut = V * yOut + L * xOut;
    } else if (s < nf) {
      rateIn = V * yStageArr[idx + 1] + L * xStageArr[idx - 1];
      rateOut = V * yOut + L * xOut;
    } else if (s === nf) {
      rateIn = Vbar * yStageArr[idx + 1] + L * xStageArr[idx - 1] + F * zF;
      rateOut = V * yOut + Lbar * xOut;
    } else if (s < N) {
      rateIn = Vbar * yStageArr[idx + 1] + Lbar * xStageArr[idx - 1];
      rateOut = Vbar * yOut + Lbar * xOut;
    } else {
      // Partial reboiler: liquid from tray N-1 splits into boilup Vbar*yN and bottoms B*xN
      rateIn = Lbar * xStageArr[idx - 1];
      rateOut = Vbar * yOut + B * xOut;
    }
    const scale = Math.max(1, F * zF);
    maxStageBalanceError = Math.max(maxStageBalanceError, Math.abs(rateIn - rateOut) / scale);
  }

  // Top & bottom saturation temperatures + PR enthalpy balance
  const Ttop = bubbleTPair(iLight, iHeavy, xD, Ptop);
  const Tbot = bubbleTPair(iLight, iHeavy, xB, Pbot);
  const TdewTop = dewTPair(iLight, iHeavy, xD, Ptop);
  const TdewBot = dewTPair(iLight, iHeavy, yB, Pbot);

  const nD = binaryMoles(D, xD, iLight, iHeavy);
  const nB = binaryMoles(B, xB, iLight, iHeavy);
  const nV = binaryMoles(V, xD, iLight, iHeavy);
  const hD = hMol(nD, Ttop, Ptop, 'liquid');
  const hB = hMol(nB, Tbot, Pbot, 'liquid');
  const hVtop = hMol(nV, TdewTop, Ptop, 'vapor');
  const hFeed = fl.twoPhase
    ? fl.beta * hMol(fl.vapor, TFeed, Ptop, 'vapor') +
      (1 - fl.beta) * hMol(fl.liquid, TFeed, Ptop, 'liquid')
    : hMol(nFeed, TFeed, Ptop, fl.beta === 0 ? 'liquid' : 'vapor');

  const QcKJh = V * (hVtop - hD);
  const QrKJh = D * hD + B * hB + QcKJh - F * hFeed;
  const QcMW = QcKJh / 3.6e6;
  const QrMW = QrKJh / 3.6e6;

  const steamCostPerHr = Math.max(0, QrMW * 3.6) * STEAM_COST_PER_GJ;
  const cwCostPerHr = Math.max(0, QcMW * 3.6) * CW_COST_PER_GJ;
  const annualUtilityK = ((steamCostPerHr + cwCostPerHr) * OPERATING_HOURS_PER_YEAR) / 1000;

  const overallBalanceError = Math.abs(F - (D + B)) / Math.max(1e-9, F);
  const componentBalanceError = Math.abs(F * zF - (D * xD + B * xB)) / Math.max(1e-9, F * zF);
  const energyIn = F * hFeed + QrKJh;
  const energyOut = D * hD + B * hB + QcKJh;
  const energyBalanceError = Math.abs(energyIn - energyOut) / Math.max(1, Math.abs(QrKJh), Math.abs(QcKJh));

  const { Rmin, xPinch, yPinch } = computeRminAtXD(xD, zF, q, alpha, yEq);
  const Nmin =
    xB > 1e-9 && xD < 1 - 1e-9
      ? Math.log((xD / (1 - xD)) * ((1 - xB) / xB)) / Math.log(alpha)
      : 0;

  const nearPinch = R / Math.max(1e-6, Rmin) < 1.12 || minStageDelta < 0.008;
  const pinched = !solved.converged || (nearPinch && xD < 0.92);

  if (xDMaxMassBalance < 0.95) {
    warnings.push({
      code: 'MASS_BALANCE_CEILING',
      severity: 'error',
      message: `Component balance caps distillate purity at ${(xDMaxMassBalance * 100).toFixed(1)}% (z_F / (D/F) = ${zF.toFixed(2)} / ${df.toFixed(3)}). Lower distillate draw fraction D/F to reach 95%+ purity.`,
    });
  }
  if (pinched) {
    warnings.push({
      code: 'PINCH_ZONE',
      severity: 'warning',
      message: `Operating close to equilibrium pinch near x=${xPinch.toFixed(2)} (R=${R.toFixed(2)}, Rmin=${Rmin.toFixed(2)}). Additional stages yield diminishing gains.`,
    });
  } else if (nearPinch) {
    warnings.push({
      code: 'NEAR_PINCH',
      severity: 'warning',
      message: `Tight reflux margin (R/Rmin = ${(R / Math.max(1e-6, Rmin)).toFixed(2)}). Small disturbances can push separation off-spec.`,
    });
  }
  if (R < 1.35 && xD < 0.95 && xDMaxMassBalance >= 0.95) {
    warnings.push({
      code: 'LOW_REFLUX_MARGIN',
      severity: 'warning',
      message: `Reflux ratio R=${R.toFixed(2)} is flattening the rectifying operating line (slope ${(R / (R + 1)).toFixed(3)}), reducing overhead enrichment.`,
    });
  }
  if (Math.abs(nf - optimalFeedStage) >= 2 && bestXD - xD > 0.004) {
    warnings.push({
      code: 'SUBOPTIMAL_FEED_STAGE',
      severity: 'warning',
      message: `Feed tray ${nf} is mismatched for current composition; tray ${optimalFeedStage} lifts distillate purity to ${(bestXD * 100).toFixed(1)}%.`,
    });
  }
  if (q > 1.15) {
    warnings.push({
      code: 'COLD_FEED_HIGH_DUTY',
      severity: 'info',
      message: `Subcooled feed (q=${q.toFixed(2)} at ${input.feedTempC.toFixed(0)} °C) shifts sensible heating onto kettle reboiler E-103 (Qr=${QrMW.toFixed(2)} MW).`,
    });
  } else if (q < 0) {
    warnings.push({
      code: 'SUPERHEATED_FEED',
      severity: 'info',
      message: `Superheated vapor feed (q=${q.toFixed(2)}) reduces stripping liquid traffic L̄ and raises condenser load.`,
    });
  }

  const mccabeThiele = buildMcCabeThiele({
    yEq,
    zF,
    q,
    xD,
    xB,
    R,
    Lbar,
    Vbar,
    N,
    nf,
    stages,
    pinchPoint: nearPinch ? { x: xPinch, y: yPinch } : null,
    staircaseOverride: staircase,
  });

  const out: DistillationResult = {
    modelVersion: provenanceCatalog.modelVersion,
    feasible: true,
    pinched,
    inputs: { ...input, stages: N, feedStage: nf },
    D,
    B,
    L,
    V,
    Lbar,
    Vbar,
    boilupRatio: B > 1e-9 ? Vbar / B : 0,
    xD,
    xB,
    yB,
    xDMaxMassBalance,
    benzeneRecovery: zF > 1e-9 ? (D * xD) / (F * zF) : 0,
    distillateTpd: (massFlowKgH(nD) * 24) / 1000,
    bottomsTpd: (massFlowKgH(nB) * 24) / 1000,
    alpha,
    q,
    Rmin,
    Nmin,
    optimalFeedStage,
    TtopC: Ttop - 273.15,
    TbotC: Tbot - 273.15,
    TdewTopC: TdewTop - 273.15,
    TdewBotC: TdewBot - 273.15,
    QcMW,
    QrMW,
    utilities: {
      steamCostPerHr,
      cwCostPerHr,
      annualUtilityK,
    },
    stages,
    mccabeThiele,
    diagnostics: {
      overallBalanceError,
      componentBalanceError,
      energyBalanceError,
      maxStageBalanceError,
      warnings,
    },
    assumptions,
    limitations,
    provenanceIds,
  };

  if (solverCache.size >= SOLVER_CACHE_MAX) {
    const oldest = solverCache.keys().next().value;
    if (oldest !== undefined) solverCache.delete(oldest);
  }
  solverCache.set(cacheKey, out);
  return out;
}

function buildMcCabeThiele(args: {
  yEq: (x: number) => number;
  zF: number;
  q: number;
  xD: number;
  xB: number;
  R: number;
  Lbar: number;
  Vbar: number;
  N: number;
  nf: number;
  stages: StageState[];
  pinchPoint: PointXY | null;
  staircaseOverride?: StaircaseStep[];
}): McCabeThieleData {
  const { yEq, zF, q, xD, xB, R, Lbar, Vbar, stages, pinchPoint, staircaseOverride } = args;
  const equilibriumCurve: PointXY[] = [];
  for (let i = 0; i <= 60; i++) {
    const x = i / 60;
    equilibriumCurve.push({ x, y: yEq(x) });
  }

  const mR = R / (R + 1);
  const bR = xD / (R + 1);
  const mS = Lbar / Vbar;
  const bS = -(1 - mS) * xB; // since y_strip(xB) = (Lbar/Vbar)*xB - (B/Vbar)*xB = ((Lbar-B)/Vbar)*xB = xB -> wait: Lbar - B = Vbar!

  // Exact intersection of rectifying line and q-line (also equals stripping intersection by mass balance)
  let qIntX = zF;
  let qIntY = mR * zF + bR;
  if (Math.abs(q - 1) > 1e-9) {
    const mQ = q / (q - 1);
    const bQ = -zF / (q - 1);
    if (Math.abs(mQ - mR) > 1e-9) {
      qIntX = (bR - bQ) / (mQ - mR);
      qIntY = mR * qIntX + bR;
    }
  }
  const qClampX = Math.max(0, Math.min(1, qIntX));
  const qClampY = Math.max(0, Math.min(1, qIntY));

  const staircase: StaircaseStep[] =
    staircaseOverride ??
    stages.map((st) => ({
      stageIndex: st.stageIndex,
      componentId: st.componentId,
      x: st.x,
      y: st.y,
      fromY: st.y,
      toNextY: st.y,
      section: st.section,
    }));

  // Suppress unused warning on bS via exact stripping evaluation at xB and qClampX
  void bS;
  const yStripAtQ = Math.max(0, Math.min(1, (Lbar / Vbar) * qClampX - ((Lbar - Vbar) / Vbar) * xB));

  return {
    equilibriumCurve,
    diagonal: [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ],
    qLine: [
      { x: zF, y: zF },
      { x: qClampX, y: qClampY },
    ],
    rectifyingLine: [
      { x: xD, y: xD },
      { x: qClampX, y: qClampY },
    ],
    strippingLine: [
      { x: xB, y: xB },
      { x: qClampX, y: yStripAtQ },
    ],
    qIntersection: { x: qClampX, y: qClampY },
    staircase,
    pinchPoint,
  };
}
