/**
 * Temperature-dependent liquid thermophysical property correlations (Perry's / Yaws / NIST).
 *
 * Scope:
 *  - Pressurized liquid Toluene at ~4 bar (shell-side process fluid, 20–165 °C)
 *  - Liquid Cooling Water at ~3.5 bar (tube-side utility fluid, 5–95 °C)
 */

export interface LiquidProps {
  rhoKgM3: number;
  cpJKgK: number;
  muPaS: number;
  kWmK: number;
  pr: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function getTolueneProperties(tempC: number): LiquidProps {
  const T = clamp(tempC, 20, 165);
  const TK = T + 273.15;

  // Liquid density (kg/m^3): ~867 at 20 °C, ~795 at 95 °C, ~735 at 155 °C
  const rhoKgM3 = clamp(884.5 - 0.915 * T - 0.00028 * T * T, 680, 880);

  // Specific heat capacity Cp (J/(kg*K)): ~1700 at 20 °C, ~1965 at 95 °C, ~2140 at 150 °C
  const cpJKgK = clamp(1635 + 3.45 * T, 1650, 2300);

  // Dynamic viscosity (Pa*s): Andrade correlation fitted to NIST liquid toluene
  // ~5.9e-4 Pa*s at 20 °C, ~2.8e-4 at 95 °C, ~1.9e-4 at 140 °C
  const muPaS = clamp(1.72e-5 * Math.exp(1038.0 / TK), 1.4e-4, 9.0e-4);

  // Thermal conductivity (W/(m*K)): ~0.132 at 20 °C, ~0.114 at 95 °C
  const kWmK = clamp(0.1372 - 0.000245 * T, 0.09, 0.145);

  const pr = (cpJKgK * muPaS) / kWmK;
  return { rhoKgM3, cpJKgK, muPaS, kWmK, pr };
}

export function getWaterProperties(tempC: number): LiquidProps {
  const T = clamp(tempC, 5, 95);
  const TK = T + 273.15;

  // Liquid water density (kg/m^3)
  const rhoKgM3 = clamp(1000.5 - 0.055 * T - 0.0036 * T * T, 955, 1002);

  // Specific heat capacity Cp (J/(kg*K))
  const cpJKgK = clamp(4212 - 1.55 * T + 0.0175 * T * T, 4170, 4225);

  // Dynamic viscosity (Pa*s): Vogel-Fulcher fit (~1.00e-3 at 20 °C, ~6.82e-4 at 38 °C, ~3.55e-4 at 80 °C)
  const muPaS = clamp(2.414e-5 * Math.pow(10, 247.8 / (TK - 140.0)), 2.5e-4, 1.6e-3);

  // Thermal conductivity (W/(m*K)): ~0.60 at 20 °C, ~0.628 at 38 °C, ~0.67 at 80 °C
  const kWmK = clamp(0.569 + 0.00188 * T - 7.8e-6 * T * T, 0.56, 0.69);

  const pr = (cpJKgK * muPaS) / kWmK;
  return { rhoKgM3, cpJKgK, muPaS, kWmK, pr };
}
