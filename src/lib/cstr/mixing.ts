import {
  getCoolantWaterProperties,
  getReactionMixtureProperties,
} from './properties';
import {
  CSTR_GEOMETRY,
  type CstrHeatTransferSummary,
  type CstrMixingSummary,
} from './schema';

export interface MixingAndHtInputs {
  rpm: number;
  bafflesInstalled: boolean;
  coolantFlowKgS: number;
  jacketFouling: number;
  tempC: number;
  jacketTempC: number;
  conversion: number;
}

/**
 * Active well-mixed volume fraction based on impeller speed and wall baffles.
 * Used directly by thermal evaluations to avoid recomputing full film/power numbers.
 */
export function computeEffectiveMixFrac(
  rpm: number,
  bafflesInstalled: boolean,
): number {
  const safeRpm = Math.max(0, rpm);
  const rpmMixFactor = 0.46 + 0.54 * (1 - Math.exp(-Math.pow(safeRpm / 38, 2.2)));
  const baffleMixPenalty = bafflesInstalled ? 1.0 : 0.90;
  return Math.max(0.46, Math.min(1.0, rpmMixFactor * baffleMixPenalty));
}

/**
 * Dual-stage impeller (6-blade Rushton + 4-blade 45-deg PBT) hydrodynamics,
 * power draw, Grenville-Nienow blend time, non-ideal dead-zone mixing penalty,
 * Chilton-Drew-Jebens agitated wall film coefficient hi, and spiral-baffle annular jacket ho / dPj.
 */
export function computeCstrMixingAndHeatTransfer(
  params: MixingAndHtInputs,
): {
  mixing: CstrMixingSummary;
  heatTransfer: CstrHeatTransferSummary;
} {
  const {
    rpm,
    bafflesInstalled,
    coolantFlowKgS,
    jacketFouling,
    tempC,
    jacketTempC,
    conversion,
  } = params;

  const mixProps = getReactionMixtureProperties(tempC, conversion);
  const cwProps = getCoolantWaterProperties(jacketTempC);

  const safeRpm = Math.max(0, rpm);
  const nRps = safeRpm / 60;
  const Di = CSTR_GEOMETRY.impellerDiameterM;
  const Dt = CSTR_GEOMETRY.tankDiameterM;
  const g = 9.81;

  const reynolds = (mixProps.rhoKgM3 * nRps * Di * Di) / mixProps.muPaS;
  const froude = (nRps * nRps * Di) / g;
  const tipSpeedMs = Math.PI * nRps * Di;

  let flowRegime: CstrMixingSummary['flowRegime'] = 'stagnant';
  if (safeRpm >= 1 && reynolds < 20) flowRegime = 'laminar';
  else if (safeRpm >= 1 && reynolds < 10_000) flowRegime = 'transitional';
  else if (reynolds >= 10_000) flowRegime = 'turbulent';

  // Dual-impeller power number (Rushton Np_turb ~ 5.0 + PBT Np_turb ~ 1.35)
  const npBaffledTurb = 6.35;
  const npTurb = bafflesInstalled ? npBaffledTurb : npBaffledTurb * 0.44;
  let powerNumber = 0;
  if (reynolds > 0.5) {
    const lamTerm = 70 / Math.max(1, reynolds);
    const transBlend = 1 - Math.exp(-reynolds / 1200);
    powerNumber = lamTerm + npTurb * transBlend;
  }

  const shaftPowerW =
    powerNumber * mixProps.rhoKgM3 * Math.pow(nRps, 3) * Math.pow(Di, 5);
  const shaftPowerKW = shaftPowerW / 1000;
  const motorPowerKW = shaftPowerKW > 0 ? shaftPowerKW / 0.88 + 0.12 : 0;
  const torqueNm = nRps > 1e-4 ? shaftPowerW / (2 * Math.PI * nRps) : 0;

  // Grenville & Nienow turbulent blend time theta_95 ~ 5.2 * (H/Dt) / (Np^(1/3) * N * (Di/Dt)^2)
  const dRatio = Di / Dt;
  const hOverD = CSTR_GEOMETRY.tangentHeightM / Dt;
  let blendTime95Sec = 3600;
  if (nRps > 0.02 && powerNumber > 0) {
    const baseTheta =
      (5.2 * hOverD) / (Math.pow(powerNumber, 1 / 3) * nRps * dRatio * dRatio);
    blendTime95Sec = bafflesInstalled ? baseTheta : baseTheta * 2.15;
  }
  blendTime95Sec = Math.min(3600, Math.max(2.0, blendTime95Sec));

  // Rankine / Nagata unbaffled vortex depth relative to tank diameter
  const rawVortexNorm = bafflesInstalled
    ? Math.min(0.14, 0.28 * froude)
    : Math.min(0.88, 0.14 + 1.85 * Math.pow(froude, 0.72));
  const vortexDepthNorm = safeRpm < 5 ? 0 : rawVortexNorm;
  const vortexDepthM = vortexDepthNorm * 0.55;

  // Non-ideal mixing active fraction: drops smoothly below ~50 RPM (dead zones form)
  // Unbaffled operation also degrades radial-axial turnover slightly
  const effectiveMixFrac = computeEffectiveMixFrac(safeRpm, bafflesInstalled);

  // Unmixed wall/feed-zone hotspot excess (°C) when agitation stalls
  const hotspotDeltaC =
    (1 - effectiveMixFrac) * 26.0 + (bafflesInstalled ? 0 : 3.5);

  const mixing: CstrMixingSummary = {
    rpm: safeRpm,
    impellerRps: nRps,
    reynolds,
    froude,
    powerNumber,
    shaftPowerKW,
    motorPowerKW,
    torqueNm,
    tipSpeedMs,
    blendTime95Sec,
    vortexDepthM,
    vortexDepthNorm,
    effectiveMixFrac,
    hotspotDeltaC,
    bafflesActive: bafflesInstalled,
    flowRegime,
  };

  // ---- Internal Vessel Wall Film Coefficient hi (Chilton-Drew-Jebens) ----
  const hiNatConv = 165.0; // Natural convection floor on tripped agitator (W/m^2*K)
  let hiForced = 0;
  if (reynolds > 5) {
    const cChilton = bafflesInstalled ? 0.74 : 0.54;
    const nuI = cChilton * Math.pow(reynolds, 2 / 3) * Math.pow(mixProps.pr, 1 / 3);
    hiForced = (nuI * mixProps.kWmK) / Dt;
  }
  const hiWm2K = Math.max(hiNatConv, hiForced);

  // ---- Helical Spiral-Baffle Annular Jacket Film ho & dPj ----
  // Spiral channel cross-section: gap (0.060 m) x pitch (0.28 m)
  const aChannel = CSTR_GEOMETRY.jacketGapM * CSTR_GEOMETRY.spiralPitchM;
  const dhChannel =
    (2 * CSTR_GEOMETRY.jacketGapM * CSTR_GEOMETRY.spiralPitchM) /
    (CSTR_GEOMETRY.jacketGapM + CSTR_GEOMETRY.spiralPitchM);
  const vJacket = Math.max(0.005, coolantFlowKgS / (cwProps.rhoKgM3 * aChannel));
  const reJacket = (cwProps.rhoKgM3 * vJacket * dhChannel) / cwProps.muPaS;

  // Dittus-Boelter / Sieder-Tate with helical curvature enhancement (1 + 3.5 * Dh / Dt)
  const helixBoost = 1 + 3.5 * (dhChannel / (Dt + CSTR_GEOMETRY.jacketGapM));
  let nuJacket = 4.36;
  if (reJacket > 2100) {
    nuJacket = 0.023 * Math.pow(reJacket, 0.8) * Math.pow(cwProps.pr, 0.38) * helixBoost;
  } else {
    nuJacket = Math.max(4.36, 1.86 * Math.pow(reJacket * cwProps.pr * 0.05, 1 / 3) * helixBoost);
  }
  const hoWm2K = Math.max(220, (nuJacket * cwProps.kWmK) / dhChannel);

  // Spiral path length ~ 6.2 turns * pi * 1.46 m ~ 28.4 m
  const spiralLengthM = 28.4;
  const fDarcy =
    reJacket > 2300
      ? 0.3164 / Math.pow(reJacket, 0.25)
      : 64 / Math.max(10, reJacket);
  const jacketDpKPa =
    (fDarcy * (spiralLengthM / dhChannel) * 0.5 * cwProps.rhoKgM3 * vJacket * vJacket) /
      1000 +
    0.8 * 0.5 * cwProps.rhoKgM3 * vJacket * vJacket * 0.004;

  // ---- Overall Heat Transfer Coefficient U & Thermal Resistances ----
  const rInternal = 1 / hiWm2K;
  const rWall = CSTR_GEOMETRY.wallThicknessM / CSTR_GEOMETRY.wallThermalK;
  const rFouling = Math.max(0, jacketFouling);
  const rJacket = 1 / hoWm2K;

  const rClean = rInternal + rWall + rJacket;
  const rTotal = rClean + rFouling;
  const uCleanWm2K = 1 / rClean;
  const uOverallWm2K = 1 / rTotal;
  const uaKWPerK = (uOverallWm2K * CSTR_GEOMETRY.jacketAreaM2) / 1000;
  const foulingCleanlinessPct = (uOverallWm2K / uCleanWm2K) * 100;

  const heatTransfer: CstrHeatTransferSummary = {
    hiWm2K,
    hoWm2K,
    uCleanWm2K,
    uOverallWm2K,
    uaKWPerK,
    jacketVelocityMs: vJacket,
    jacketDpKPa,
    jacketOutletTempC: jacketTempC, // Updated cleanly by solver using Qj / (mj*cpj)
    foulingCleanlinessPct,
    resistances: {
      internalFilmPct: (rInternal / rTotal) * 100,
      wallPct: (rWall / rTotal) * 100,
      foulingPct: (rFouling / rTotal) * 100,
      jacketFilmPct: (rJacket / rTotal) * 100,
      rInternal,
      rWall,
      rFouling,
      rJacket,
      rTotal,
    },
  };

  return { mixing, heatTransfer };
}
