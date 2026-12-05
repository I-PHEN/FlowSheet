import type { LiquidProps } from './properties';
import {
  type BellDelawareSummary,
  HX_GEOMETRY,
  type HeatExchangerInput,
  type TubeHydraulicsSummary,
} from './schema';

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Tube-side convective heat transfer (Gnielinski / Hausen-Sieder-Tate)
 * and Darcy-Weisbach + return-header pressure drop.
 */
export function computeTubeSide(
  input: HeatExchangerInput,
  coldProps: LiquidProps,
  effectivePasses: 1 | 2,
): { tubeSide: TubeHydraulicsSummary; areaActiveM2: number } {
  const { tubeOdM, tubeIdM, tubeLengthM, totalTubes } = HX_GEOMETRY;
  const activeFrac = clamp(1 - input.pluggedTubePct / 100, 0.35, 1.0);
  const activeTubes = Math.max(24, Math.round(totalTubes * activeFrac));
  const areaActiveM2 = activeTubes * Math.PI * tubeOdM * tubeLengthM;
  const tubesPerPass = activeTubes / effectivePasses;

  const tubeCrossSection = Math.PI * 0.25 * tubeIdM * tubeIdM;
  const flowAreaM2 = tubesPerPass * tubeCrossSection;
  const vTubeMs = input.mColdKgS / (coldProps.rhoKgM3 * flowAreaM2);
  const reTube = Math.max(120, (coldProps.rhoKgM3 * vTubeMs * tubeIdM) / coldProps.muPaS);
  const prTube = coldProps.pr;

  // Petukhov smooth-tube Darcy friction factor for turbulent regime; 64/Re for laminar
  const lnRe = Math.log(Math.max(reTube, 3000));
  const fTurb = Math.pow(0.79 * lnRe - 1.64, -2);
  const fLam = 64 / reTube;
  const fSmoothBlend = clamp((reTube - 2100) / 900, 0, 1);
  const frictionFactor = reTube >= 3000 ? fTurb : reTube <= 2100 ? fLam : fLam * (1 - fSmoothBlend) + fTurb * fSmoothBlend;

  // Gnielinski Nusselt correlation (valid Re >= 2300..5e6, blended cleanly across 2100..3000)
  const reGnielinski = Math.max(2300, reTube);
  const f8 = frictionFactor / 8;
  const prTerm = 1 + 12.7 * Math.sqrt(f8) * (Math.pow(prTube, 2 / 3) - 1);
  const entranceFactor = 1 + Math.pow(tubeIdM / tubeLengthM, 2 / 3);
  const nuTurb = ((f8 * (reGnielinski - 1000) * prTube) / prTerm) * entranceFactor;
  const gz = (reTube * prTube * tubeIdM) / tubeLengthM;
  const nuLam = 3.66 + (0.0668 * gz) / (1 + 0.04 * Math.pow(Math.max(0.1, gz), 2 / 3));

  const nuTube =
    reTube >= 3000
      ? nuTurb
      : reTube <= 2100
        ? nuLam
        : nuLam * (1 - fSmoothBlend) + nuTurb * fSmoothBlend;

  const hiWm2K = (nuTube * coldProps.kWmK) / tubeIdM;

  // Darcy-Weisbach along each pass + pass turnaround / header losses (K_turn = 4.0 per pass)
  // Plus progressive inlet fouling-plugging constriction loss when tubes are plugged
  const plugFactor = 1 + Math.pow(clamp(input.pluggedTubePct / 100, 0, 0.65), 2) * 1.4;
  const dynHead = 0.5 * coldProps.rhoKgM3 * vTubeMs * vTubeMs;
  const straightTerm = effectivePasses * frictionFactor * (tubeLengthM / tubeIdM);
  const returnTerm = 4.0 * effectivePasses;
  const deltaPTubeKPa = ((straightTerm + returnTerm) * plugFactor * dynHead) / 1000;

  return {
    tubeSide: {
      activeTubes,
      effectivePasses,
      tubesPerPass: Number(tubesPerPass.toFixed(1)),
      reTube,
      prTube,
      vTubeMs,
      frictionFactor,
      nuTube,
      hiWm2K,
      deltaPTubeKPa,
    },
    areaActiveM2,
  };
}

/**
 * Simplified Bell-Delaware shell-side method (Taborek / Wolverine Data Book)
 * for single-phase segmental-baffle cross-flow with explicit Jc, Jl, Jb, Jr, Js factors.
 */
export function computeBellDelaware(
  input: HeatExchangerInput,
  hotProps: LiquidProps,
  activeTubes: number,
): BellDelawareSummary {
  const { shellIdM, bundleOtlM, tubeOdM, tubePitchM, tubeLengthM, totalTubes, sealingStripPairs } =
    HX_GEOMETRY;

  const nBaffles = input.baffleCount;
  const baffleSpacingM = tubeLengthM / (nBaffles + 1);
  const cutFrac = clamp(input.baffleCutPct / 100, 0.15, 0.45);

  // Cross-flow area Sm at bundle centerline (Shell-to-bundle clearance + tube-row gaps)
  const bundleBypassGap = shellIdM - bundleOtlM;
  const tubeFieldGap = bundleOtlM * ((tubePitchM - tubeOdM) / tubePitchM);
  const crossFlowAreaM2 = baffleSpacingM * (bundleBypassGap + tubeFieldGap);

  const gs = input.mHotKgS / crossFlowAreaM2;
  const vShellMs = gs / hotProps.rhoKgM3;
  const reShell = Math.max(80, (tubeOdM * gs) / hotProps.muPaS);
  const prShell = hotProps.pr;

  // Ideal tube bank Colburn j_i and Fanning friction f_i (30-deg staggered triangular, Pt/do = 1.333)
  const jIdeal = 0.321 * Math.pow(reShell, -0.388) + 0.0011;
  const fIdeal = 1.45 * Math.pow(reShell, -0.15);
  const hIdealWm2K = jIdeal * hotProps.cpJKgK * gs * Math.pow(prShell, -2 / 3);

  // 1) Jc: Segmental baffle cut configuration factor (optimum ~20-26% cut)
  const cutExcess = Math.max(0, cutFrac - 0.25);
  const cutTight = Math.max(0, 0.2 - cutFrac);
  const Jc = clamp(1.04 - 1.45 * cutExcess - 0.65 * cutTight, 0.54, 1.06);

  // 2) Jl: Shell-to-baffle & tube-to-baffle leakage area fraction effect
  const effActiveRatio = clamp(activeTubes / totalTubes, 0.4, 1.0);
  const sSb = Math.PI * shellIdM * 0.0022 * (1 - cutFrac * 0.6);
  const sTb = activeTubes * effActiveRatio * Math.PI * tubeOdM * 0.00042 * (1 - cutFrac * 0.5);
  const leakageRatio = (sSb + sTb) / Math.max(1e-4, crossFlowAreaM2);
  const Jl = clamp(Math.exp(-1.15 * leakageRatio) * (1 - 0.35 * Math.max(0, cutFrac - 0.30)), 0.52, 0.96);

  // 3) Jb: Bundle-to-shell bypass stream effect (amplified when baffle spacing is wide / cut is large)
  const sBypass = baffleSpacingM * bundleBypassGap;
  const spacingBypassPenalty = Math.max(0, baffleSpacingM / shellIdM - 1.05);
  const Fbp = clamp(
    sBypass / crossFlowAreaM2 + 0.28 * spacingBypassPenalty + 0.35 * cutExcess,
    0.12,
    0.58,
  );
  const nRowsCross = Math.max(4, Math.round((bundleOtlM * (1 - 2 * cutFrac)) / (tubePitchM * 0.866)));
  const rss = clamp(sealingStripPairs / Math.max(6, nRowsCross), 0, 0.25);
  const Jb = clamp(Math.exp(-1.35 * Fbp * (1 - Math.pow(2 * rss, 1 / 3))), 0.48, 0.94);

  // 4) Jr: Laminar-transition correction (1.0 for Re_s >= 1000)
  const Jr = reShell >= 1000 ? 1.0 : clamp(0.75 + 0.25 * (reShell / 1000), 0.75, 1.0);

  // 5) Js: End-baffle nozzle zone spacing factor
  const Js = clamp(0.95 - 0.04 * (12 / (nBaffles + 2)), 0.84, 0.98);

  const hoWm2K = hIdealWm2K * Jc * Jl * Jb * Jr * Js;

  // Bell-Delaware shell-side pressure drop (cross-flow + window + 2 end zones + DN80 nozzles)
  const dynShell = (gs * gs) / (2 * hotProps.rhoKgM3);
  const dpIdealCross = 4 * fIdeal * nRowsCross * dynShell;
  const rBypassDp = clamp(Math.exp(-1.8 * Fbp), 0.38, 0.96);
  const rLeakageDp = clamp(Math.exp(-0.9 * leakageRatio), 0.55, 0.97);

  // Window area Sw and ideal window ΔPw
  const theta = 2 * Math.acos(clamp(1 - 2 * cutFrac, -0.95, 0.95));
  const segArea = 0.125 * shellIdM * shellIdM * (theta - Math.sin(theta));
  const tubeWindowBlock = activeTubes * (cutFrac * 0.82) * Math.PI * 0.25 * tubeOdM * tubeOdM;
  const sw = Math.max(0.008, segArea - tubeWindowBlock);
  const gw = input.mHotKgS / sw;
  const gWindowGeom = Math.sqrt(Math.max(1, gs * gw));
  const nRowsWindow = Math.max(1.5, 0.8 * Math.round((shellIdM * cutFrac) / (tubePitchM * 0.866)));
  const dpIdealWindow = (2 + 0.6 * nRowsWindow) * ((gWindowGeom * gWindowGeom) / (2 * hotProps.rhoKgM3));

  const dpCrossTotal = (nBaffles - 1) * dpIdealCross * rBypassDp * rLeakageDp;
  const dpWindowTotal = nBaffles * dpIdealWindow * rLeakageDp;
  const dpEndZones = 2 * dpIdealCross * (1 + nRowsWindow / Math.max(1, nRowsCross)) * rBypassDp;
  // DN65 (62 mm ID) shell nozzle entrance/exit head loss
  const nozzleArea = Math.PI * 0.25 * 0.062 * 0.062;
  const vNozzle = input.mHotKgS / (hotProps.rhoKgM3 * nozzleArea);
  const dpNozzles = 2.4 * 0.5 * hotProps.rhoKgM3 * vNozzle * vNozzle;

  const deltaPShellKPa = (dpCrossTotal + dpWindowTotal + dpEndZones + dpNozzles) / 1000;

  return {
    reShell,
    prShell,
    vShellMs,
    crossFlowAreaM2,
    baffleSpacingM,
    jIdeal,
    hIdealWm2K,
    Jc,
    Jl,
    Jb,
    Jr,
    Js,
    bypassFraction: Fbp,
    hoWm2K,
    deltaPShellKPa,
  };
}
