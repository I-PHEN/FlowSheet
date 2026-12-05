import { CSTR_GEOMETRY } from './schema';

/** Gas constant J / (mol * K) */
export const R_GAS = 8.3144626;

/**
 * Fogler Ch. 11/12 acid-catalyzed propylene oxide hydrolysis kinetics (0.05 wt% H2SO4):
 * k(T) = A * exp(-Ea / (R * T_K))
 * A = 8.48e12 h^-1 = 2.3555556e9 s^-1, Ea = 75,360 J/mol, ΔH_rxn = -84,666 J/mol.
 */
export const KINETICS_PO = {
  preExponentialS: 8.48e12 / 3600,
  activationEnergyJMol: 75_360,
  deltaHRxnJMol: -84_666,
  exothermJMol: 84_666,
} as const;

export interface FluidProperties {
  rhoKgM3: number;
  cpJKgK: number;
  muPaS: number;
  kWmK: number;
  pr: number;
  deltaHVapJKg: number;
}

export function reactionRateConstant(tempC: number): number {
  const tk = Math.max(250, Math.min(500, tempC + 273.15));
  return (
    KINETICS_PO.preExponentialS *
    Math.exp(-KINETICS_PO.activationEnergyJMol / (R_GAS * tk))
  );
}

/**
 * Aqueous-methanol Propylene Oxide / Propylene Glycol reaction mixture physical properties.
 * Temperature-dependent viscosity follows Andrade fit; density and Cp account for conversion.
 */
export function getReactionMixtureProperties(
  tempC: number,
  conversion = 0.85,
): FluidProperties {
  const tc = Math.max(0, Math.min(180, tempC));
  const x = Math.max(0, Math.min(1, conversion));
  // Mild density rise from PO+MeOH+H2O feed toward PG product, gentle thermal expansion
  const rhoKgM3 = 935.0 + 18.0 * x - 0.55 * (tc - 25.0);
  const cpJKgK = 2950.0 + 120.0 * x + 1.4 * (tc - 25.0);
  // Andrade viscosity: ~0.92 mPa*s at 20C down to ~0.46 mPa*s at 75C
  const muPaS = Math.max(
    0.00022,
    0.00018 * Math.exp(1020 / (tc + 273.15) - 2.02) * (1 + 0.14 * x),
  );
  const kWmK = 0.36 + 0.00045 * (tc - 25.0);
  const pr = (cpJKgK * muPaS) / kWmK;
  const deltaHVapJKg = 865_000; // Weighted methanol/PO/water latent heat J/kg
  return { rhoKgM3, cpJKgK, muPaS, kWmK, pr, deltaHVapJKg };
}

export function getCoolantWaterProperties(tempC: number): FluidProperties {
  const tc = Math.max(2, Math.min(120, tempC));
  const rhoKgM3 = 1001.5 - 0.28 * tc - 0.0022 * tc * tc;
  const cpJKgK = 4184.0;
  const muPaS = 2.414e-5 * Math.pow(10, 247.8 / (tc + 273.15 - 140.0));
  const kWmK = 0.569 + 0.00178 * tc - 6.8e-6 * tc * tc;
  const pr = (cpJKgK * muPaS) / kWmK;
  return { rhoKgM3, cpJKgK, muPaS, kWmK, pr, deltaHVapJKg: 2_257_000 };
}

/**
 * Antoine saturation pressure in bar: log10(P_mmHg) = A - B / (T_C + C).
 */
function antoineBar(a: number, b: number, c: number, tempC: number): number {
  const denom = Math.max(40, tempC + c);
  const pMmHg = Math.pow(10, a - b / denom);
  return (pMmHg / 750.0617);
}

/**
 * Computes bubble-point vapor pressure (bar) of the PO / Methanol / Water / PG reacting mixture.
 * Includes non-ideal activity enhancement on volatile PO/MeOH so:
 *  - Normal production (~75 C) sits well below P0 = 2.0 bar (subcooled liquid)
 *  - Runaway (~101-106 C) crosses P0 = 2.0 bar and initiates nucleate boiling
 *  - Severe runaway (> 116-124 C) crosses PSV-100 setpoint (3.6 bar) and vents relief vapor.
 */
export function computeMixtureVaporPressureBar(
  tempC: number,
  concMolM3: number,
  feedConcMolM3: number,
): number {
  const tc = Math.max(0, Math.min(200, tempC));
  const conv = Math.max(0, Math.min(1, 1 - concMolM3 / Math.max(1, feedConcMolM3)));
  // Approximate liquid mole fractions (PO + MeOH co-solvent + H2O -> PG)
  const xPo = Math.max(0.001, 0.11 * (1 - conv));
  const xMeoh = 0.30;
  const xPg = 0.11 * conv;
  const xH2o = Math.max(0.25, 1 - xPo - xMeoh - xPg);

  // NIST Antoine parameters (mmHg, deg C)
  const pPo = antoineBar(7.0144, 1086.369, 228.59, tc); // Tb = 34.2 C
  const pMeoh = antoineBar(8.08097, 1582.271, 239.726, tc); // Tb = 64.7 C
  const pH2o = antoineBar(8.07131, 1730.63, 233.426, tc); // Tb = 100.0 C
  const pPg = antoineBar(8.9545, 2692.19, 255.0, tc); // Tb = 188.2 C

  // Positive deviation gamma for PO/MeOH in aqueous mixture (~1.45 / 1.28)
  return 1.45 * xPo * pPo + 1.28 * xMeoh * pMeoh + xH2o * pH2o + xPg * pPg;
}

/**
 * Solves mixture bubble point temperature (°C) at vessel operating pressure via bisection.
 */
export function computeBubblePointC(
  pressureBar: number,
  concMolM3: number,
  feedConcMolM3: number,
): number {
  let lo = 25.0;
  let hi = 175.0;
  for (let i = 0; i < 32; i++) {
    const mid = 0.5 * (lo + hi);
    const pv = computeMixtureVaporPressureBar(mid, concMolM3, feedConcMolM3);
    if (pv < pressureBar) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return 0.5 * (lo + hi);
}

/**
 * Computes vessel operating pressure (bar) with nitrogen pad blanket + PSV-100 spring relief clamping.
 */
export function computeVesselPressureAndRelief(
  tempC: number,
  concMolM3: number,
  feedConcMolM3: number,
  includeBubblePoint = true,
): {
  vaporPressureBar: number;
  vesselPressureBar: number;
  bubblePointC: number;
  superheatC: number;
  boilIntensity: number;
  psvLiftFrac: number;
  psvVentKgS: number;
} {
  const vaporPressureBar = computeMixtureVaporPressureBar(tempC, concMolM3, feedConcMolM3);
  const p0 = CSTR_GEOMETRY.normalBlanketPressureBar;
  // Unrelieved static pressure rises above blanket pressure once vapor pressure exceeds P0
  const rawPressure = Math.max(p0, vaporPressureBar);
  const pSet = CSTR_GEOMETRY.psvSetPressureBar;
  const pFull = CSTR_GEOMETRY.psvFullOpenBar;

  let psvLiftFrac = 0;
  let vesselPressureBar = rawPressure;
  let psvVentKgS = 0;

  if (rawPressure > pSet) {
    const overP = rawPressure - pSet;
    psvLiftFrac = Math.max(0, Math.min(1, overP / Math.max(0.2, pFull - pSet)));
    // Relief valve regulates accumulation between Pset and ~MAWP
    vesselPressureBar = pSet + overP * 0.35;
    // API 520 proportional vapor mass discharge (up to ~1.4 kg/s full lift)
    psvVentKgS = 1.45 * Math.pow(psvLiftFrac, 1.15);
  }

  if (!includeBubblePoint) {
    return {
      vaporPressureBar,
      vesselPressureBar,
      bubblePointC: 0,
      superheatC: 0,
      boilIntensity: 0,
      psvLiftFrac,
      psvVentKgS,
    };
  }

  const bubblePointC = computeBubblePointC(vesselPressureBar, concMolM3, feedConcMolM3);
  const superheatC = tempC - bubblePointC;
  const boilIntensity = Math.max(
    0,
    Math.min(1, (vaporPressureBar - p0 + 0.08) / 1.4 + Math.max(0, superheatC) / 14),
  );

  return {
    vaporPressureBar,
    vesselPressureBar,
    bubblePointC,
    superheatC: Math.max(0, superheatC),
    boilIntensity: vaporPressureBar >= p0 - 0.05 ? boilIntensity : 0,
    psvLiftFrac,
    psvVentKgS,
  };
}

/**
 * Computes evaporative relief latent heat removal rate (kW) during PSV vapor venting.
 */
export function computeEvaporativeCoolingKW(
  psvVentKgS: number,
  tempC: number,
  conversion: number,
): number {
  if (psvVentKgS <= 0) return 0;
  const props = getReactionMixtureProperties(tempC, conversion);
  return (psvVentKgS * props.deltaHVapJKg) / 1000;
}
