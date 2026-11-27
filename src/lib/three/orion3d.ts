/**
 * Shared contract, Turton utility economics, action sanitizer, and
 * grounded deterministic fallback director for Live 3D Orion.
 */

import type { ColorMode3D, Distill3dState, ShellMode } from './types';

export type Orion3dModelId = 'distillation-column' | 'shell-and-tube';

export interface Orion3dSpecPatch {
  reflux?: number;
  stages?: number;
  feedStage?: number;
  heaterT?: number;
  zBenzene?: number;
}

export interface Orion3dActions {
  cameraPreset?: string;
  shellMode?: ShellMode;
  colorMode?: ColorMode3D;
  highlightPart?: string | null;
  specPatch?: Orion3dSpecPatch;
  openSliders?: boolean;
  resetSpec?: boolean;
}

export interface Orion3dEquation {
  title: string;
  formula: string;
  note?: string;
}

export interface Orion3dBeat {
  id: string;
  title: string;
  spoken: string;
  equation?: Orion3dEquation;
  actions?: Orion3dActions;
}

export interface Orion3dEconomics {
  steamCostPerHr: number;
  cwCostPerHr: number;
  totalUtilityPerHr: number;
  annualUtilityK: number;
  estColumnCapexK: number;
}

export interface Orion3dRequest {
  prompt: string;
  modelId: Orion3dModelId;
  mode?: 'live' | 'ask';
  unitTag?: string;
  unitName?: string;
  clickedPart?: string | null;
  history?: Array<{ role: 'user' | 'orion'; text: string }>;
  liveState?: {
    shellMode?: ShellMode;
    colorMode?: ColorMode3D;
    distill?: Distill3dState;
  };
}

export interface Orion3dResponse {
  beats: Orion3dBeat[];
  provider: 'gemini' | 'zai' | 'deterministic';
  economics?: Orion3dEconomics;
}

export const DISTILL_PRESETS = ['overview', 'trays', 'feed', 'condenser', 'reboiler'] as const;
export const DISTILL_PART_IDS = ['trays', 'feed', 'condenser', 'drum', 'reboiler', 'tower'] as const;

export const HX_PRESETS = ['overview', 'bundle', 'baffles', 'channel'] as const;
export const HX_PART_IDS = ['bundle', 'baffles', 'bonnet', 'nozzles'] as const;

const SHELL_MODES: readonly ShellMode[] = ['assembled', 'cutaway', 'glass'];
const COLOR_MODES: readonly ColorMode3D[] = ['realistic', 'composition', 'temperature'];

/** Undergraduate Turton LP-steam / CW utility cost and bare-module CAPEX estimate. */
export function computeDistillEconomics(d: Distill3dState): Orion3dEconomics {
  const steamCostPerHr = Math.max(0, d.QrMW) * 50.58; // ~$14.05/GJ * 3.6 GJ/MWh
  const cwCostPerHr = Math.max(0, d.QcMW) * 1.27; // ~$0.354/GJ * 3.6 GJ/MWh
  const totalUtilityPerHr = steamCostPerHr + cwCostPerHr;
  const annualUtilityK = (totalUtilityPerHr * 8000) / 1000;
  const estColumnCapexK = Math.round(
    280 + d.stages * 26 + Math.sqrt(Math.max(50, d.Vbar)) * 8.5,
  );
  return {
    steamCostPerHr,
    cwCostPerHr,
    totalUtilityPerHr,
    annualUtilityK,
    estColumnCapexK,
  };
}

function cleanSpoken(raw: string): string {
  const plain = raw
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[*`#_]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (plain.length <= 260) return plain;
  const cut = plain.slice(0, 260);
  const stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  if (stop > 90) return cut.slice(0, stop + 1);
  return `${cut.slice(0, 248).trimEnd()}.`;
}

function clampNum(v: unknown, min: number, max: number, roundInt = false): number | undefined {
  if (typeof v !== 'number' || !Number.isFinite(v)) return undefined;
  const clamped = Math.max(min, Math.min(max, v));
  return roundInt ? Math.round(clamped) : clamped;
}

export function sanitizeOrion3dBeats(
  raw: unknown,
  modelId: Orion3dModelId,
): Orion3dBeat[] | null {
  if (!raw || typeof raw !== 'object') return null;
  const arr = (raw as { beats?: unknown }).beats;
  if (!Array.isArray(arr) || arr.length === 0) return null;

  const validPresets: readonly string[] =
    modelId === 'distillation-column' ? DISTILL_PRESETS : HX_PRESETS;
  const validParts: readonly string[] =
    modelId === 'distillation-column' ? DISTILL_PART_IDS : HX_PART_IDS;

  const out: Orion3dBeat[] = [];
  for (let i = 0; i < Math.min(4, arr.length); i++) {
    const item = arr[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const spoken = typeof obj.spoken === 'string' ? cleanSpoken(obj.spoken) : '';
    if (!spoken) continue;

    const title =
      typeof obj.title === 'string' && obj.title.trim().length > 0
        ? obj.title.trim().slice(0, 72)
        : `Beat ${i + 1}`;
    const id =
      typeof obj.id === 'string' && obj.id.trim().length > 0
        ? obj.id.trim().slice(0, 40)
        : `beat-${i + 1}`;

    let equation: Orion3dEquation | undefined;
    if (obj.equation && typeof obj.equation === 'object') {
      const eq = obj.equation as Record<string, unknown>;
      const eqTitle = typeof eq.title === 'string' ? eq.title.trim().slice(0, 64) : '';
      const eqFormula = typeof eq.formula === 'string' ? eq.formula.trim().slice(0, 110) : '';
      const eqNote = typeof eq.note === 'string' ? eq.note.trim().slice(0, 120) : undefined;
      if (eqTitle && eqFormula) {
        equation = { title: eqTitle, formula: eqFormula, ...(eqNote ? { note: eqNote } : {}) };
      }
    }

    let actions: Orion3dActions | undefined;
    if (obj.actions && typeof obj.actions === 'object') {
      const a = obj.actions as Record<string, unknown>;
      const next: Orion3dActions = {};

      if (typeof a.cameraPreset === 'string' && validPresets.includes(a.cameraPreset)) {
        next.cameraPreset = a.cameraPreset;
      }
      if (typeof a.shellMode === 'string' && (SHELL_MODES as readonly string[]).includes(a.shellMode)) {
        next.shellMode = a.shellMode as ShellMode;
      }
      if (
        modelId === 'distillation-column' &&
        typeof a.colorMode === 'string' &&
        (COLOR_MODES as readonly string[]).includes(a.colorMode)
      ) {
        next.colorMode = a.colorMode as ColorMode3D;
      }
      if (a.highlightPart === null) {
        next.highlightPart = null;
      } else if (typeof a.highlightPart === 'string' && validParts.includes(a.highlightPart)) {
        next.highlightPart = a.highlightPart;
      }

      if (modelId === 'distillation-column' && a.specPatch && typeof a.specPatch === 'object') {
        const sp = a.specPatch as Record<string, unknown>;
        const patch: Orion3dSpecPatch = {};
        const reflux = clampNum(sp.reflux, 0.4, 6.0);
        const stages = clampNum(sp.stages, 6, 20, true);
        let feedStage = clampNum(sp.feedStage, 2, 19, true);
        const heaterT = clampNum(sp.heaterT, 25, 160);
        const zBenzene = clampNum(sp.zBenzene, 0.25, 0.65);

        if (stages !== undefined && feedStage !== undefined) {
          feedStage = Math.min(stages - 1, feedStage);
        }
        if (reflux !== undefined) patch.reflux = Number(reflux.toFixed(2));
        if (stages !== undefined) patch.stages = stages;
        if (feedStage !== undefined) patch.feedStage = feedStage;
        if (heaterT !== undefined) patch.heaterT = Number(heaterT.toFixed(1));
        if (zBenzene !== undefined) patch.zBenzene = Number(zBenzene.toFixed(3));
        if (Object.keys(patch).length > 0) {
          next.specPatch = patch;
          if (typeof a.openSliders !== 'boolean') next.openSliders = true;
        }
      }

      if (typeof a.openSliders === 'boolean') next.openSliders = a.openSliders;
      if (modelId === 'distillation-column' && a.resetSpec === true) next.resetSpec = true;

      if (Object.keys(next).length > 0) actions = next;
    }

    out.push({
      id,
      title,
      spoken,
      ...(equation ? { equation } : {}),
      ...(actions ? { actions } : {}),
    });
  }

  return out.length > 0 ? out : null;
}

const DEFAULT_DISTILL_STATE: Distill3dState = {
  stages: 14,
  feedStage: 7,
  reflux: 2.5,
  rmin: 1.71,
  pinched: false,
  xD: 0.97,
  xB: 0.0515,
  Vbar: 700,
  L: 542,
  QcMW: 6.37,
  QrMW: 5.98,
  stageX: [],
  stageT: [362, 394],
  heaterTC: 103,
  feedBenzene: 0.45,
};

/** Offline / rate-limit fallback director strictly grounded in live values. */
export function buildDeterministicOrion3d(req: Orion3dRequest): Orion3dResponse {
  const prompt = req.prompt.toLowerCase();
  const clicked = req.clickedPart ?? null;

  if (req.modelId === 'shell-and-tube') {
    const targetPart =
      clicked ??
      (prompt.includes('bundle') || prompt.includes('tube')
        ? 'bundle'
        : prompt.includes('baffle') || prompt.includes('cross')
          ? 'baffles'
          : prompt.includes('bonnet') || prompt.includes('head') || prompt.includes('clean')
            ? 'bonnet'
            : prompt.includes('nozzle') || prompt.includes('counter')
              ? 'nozzles'
              : null);

    if (/equation|formula|lmtd|math|heat transfer/.test(prompt)) {
      return {
        provider: 'deterministic',
        beats: [
          {
            id: 'hx-eq-1',
            title: 'Governing Heat Transfer Rate',
            spoken:
              'Every TEMA shell-and-tube exchanger balances overall conductance U, copper tube area A, and log-mean temperature difference delta-T LM.',
            equation: {
              title: 'Design Rate Equation',
              formula: 'Q = U · A · ΔT_lm',
              note: 'Higher turbulence on baffles raises U without adding steel.',
            },
            actions: { cameraPreset: 'bundle', shellMode: 'cutaway', highlightPart: 'bundle' },
          },
          {
            id: 'hx-eq-2',
            title: 'Counter-Current Baffled Cross-Flow',
            spoken:
              'Segmental baffles force shell fluid back and forth across the triangular bundle, maximizing delta-T LM from end to end.',
            equation: {
              title: 'Log-Mean Temperature Difference',
              formula: 'ΔT_lm = (ΔT_1 − ΔT_2) / ln(ΔT_1 / ΔT_2)',
              note: 'Nozzles enter counter-current for highest driving force.',
            },
            actions: { cameraPreset: 'baffles', shellMode: 'cutaway', highlightPart: 'baffles' },
          },
        ],
      };
    }

    if (targetPart === 'bundle') {
      return {
        provider: 'deterministic',
        beats: [
          {
            id: 'hx-bundle-1',
            title: 'Triangular Copper Tube Bundle',
            spoken:
              'You are looking inside the copper tube bundle arranged on a triangular pitch, which packs about fifteen percent more surface area into the shell.',
            equation: {
              title: 'Overall Duty',
              formula: 'Q = U · (π · D_o · L · N_tubes) · ΔT_lm',
            },
            actions: { cameraPreset: 'bundle', shellMode: 'cutaway', highlightPart: 'bundle' },
          },
        ],
      };
    }

    if (targetPart === 'baffles') {
      return {
        provider: 'deterministic',
        beats: [
          {
            id: 'hx-baffles-1',
            title: 'Segmental Baffles & Cross-Flow',
            spoken:
              'These alternating steel baffles block straight bypass along the shell wall and drive turbulent cross-flow over the copper tubes.',
            equation: {
              title: 'Shell Energy Balance',
              formula: 'Q = ṁ_shell · C_p · (T_in − T_out)',
            },
            actions: { cameraPreset: 'baffles', shellMode: 'cutaway', highlightPart: 'baffles' },
          },
        ],
      };
    }

    if (targetPart === 'bonnet') {
      return {
        provider: 'deterministic',
        beats: [
          {
            id: 'hx-bonnet-1',
            title: 'Bolted Channel Head & Tubesheet',
            spoken:
              'The eighteen-bolt channel bonnet distributes tube-side flow cleanly into the drilled tubesheet and unbolts during maintenance for tube brushing.',
            equation: {
              title: 'Tube-Side Velocity Check',
              formula: 'u_tube = 4 · V̇ / (N_tubes · π · D_i²)',
            },
            actions: { cameraPreset: 'channel', shellMode: 'cutaway', highlightPart: 'bonnet' },
          },
        ],
      };
    }

    return {
      provider: 'deterministic',
      beats: [
        {
          id: 'hx-tour-1',
          title: 'Shell-and-Tube Overview',
          spoken:
            'Two isolated streams trade heat continuously inside this TEMA-AES exchanger, entering through color-coded green shell and red tube nozzles.',
          equation: {
            title: 'Heat Exchanger Rate Law',
            formula: 'Q = U · A · ΔT_lm',
          },
          actions: { cameraPreset: 'overview', shellMode: 'cutaway', highlightPart: 'nozzles' },
        },
        {
          id: 'hx-tour-2',
          title: 'Copper Tube Bundle',
          spoken:
            'Inside the cut shell, high-conductivity copper tubes provide large heat-transfer area per cubic meter while drilled tubesheets keep fluids strictly separate.',
          actions: { cameraPreset: 'bundle', shellMode: 'cutaway', highlightPart: 'bundle' },
        },
        {
          id: 'hx-tour-3',
          title: 'Segmental Baffles & Channel Bonnet',
          spoken:
            'Six alternating baffles force shell fluid across the tubes repeatedly, while the bolted front channel lets operators clean fouling anytime.',
          equation: {
            title: 'Counter-Current LMTD',
            formula: 'ΔT_lm = (ΔT_1 − ΔT_2) / ln(ΔT_1 / ΔT_2)',
          },
          actions: { cameraPreset: 'baffles', shellMode: 'cutaway', highlightPart: 'baffles' },
        },
      ],
    };
  }

  // ---- Distillation Column Assembly ----
  const d = req.liveState?.distill ?? DEFAULT_DISTILL_STATE;
  const economics = computeDistillEconomics(d);
  const topC = d.stageT.length > 0 ? d.stageT[0] - 273.15 : 89;
  const botC = d.stageT.length > 0 ? d.stageT[d.stageT.length - 1] - 273.15 : 121;
  const xDPct = (d.xD * 100).toFixed(1);
  const xBPct = (d.xB * 100).toFixed(2);
  const pinchReflux = Math.max(0.5, Number((d.rmin - 0.35).toFixed(2)));
  const recoverReflux = Math.min(5.5, Number(Math.max(2.5, d.rmin * 1.45).toFixed(2)));

  if (/pinch|rmin|minimum reflux/.test(prompt)) {
    return {
      provider: 'deterministic',
      economics,
      beats: [
        {
          id: 'distill-pinch-1',
          title: 'Operating Reflux vs. Minimum Rmin',
          spoken: `Right now reflux ratio R is ${d.reflux.toFixed(2)} against minimum reflux ${d.rmin.toFixed(2)}. Watch closely as we drop R below Rmin live.`,
          equation: {
            title: 'Minimum Reflux (Underwood / Pinch)',
            formula: 'R_min = (x_D − y_P) / (y_P − x_P)',
            note: 'Pinch occurs where operating lines touch the q-line on the equilibrium curve.',
          },
          actions: {
            cameraPreset: 'trays',
            shellMode: 'cutaway',
            colorMode: 'composition',
            highlightPart: 'trays',
          },
        },
        {
          id: 'distill-pinch-2',
          title: 'Live Pinch Demonstration',
          spoken: `Dropping reflux to ${pinchReflux.toFixed(2)} collapses boilup flow. An infinite number of trays could not meet ${xDPct} percent purity here.`,
          equation: {
            title: 'Infeasible Rectifying Slope',
            formula: `R = ${pinchReflux.toFixed(2)} < R_min = ${d.rmin.toFixed(2)} → PINCHED`,
          },
          actions: {
            cameraPreset: 'trays',
            shellMode: 'cutaway',
            colorMode: 'composition',
            highlightPart: 'trays',
            openSliders: true,
            specPatch: { reflux: pinchReflux },
          },
        },
        {
          id: 'distill-pinch-3',
          title: 'Recovering Separation',
          spoken: `Raising reflux back up to ${recoverReflux.toFixed(2)} opens the gap between operating and equilibrium curves so vapor and liquid re-establish clean separation.`,
          actions: {
            cameraPreset: 'overview',
            shellMode: 'cutaway',
            colorMode: 'composition',
            highlightPart: null,
            openSliders: true,
            specPatch: { reflux: recoverReflux },
          },
        },
      ],
    };
  }

  if (/cost|money|steam|capex|opex|economic|bill/.test(prompt)) {
    return {
      provider: 'deterministic',
      economics,
      beats: [
        {
          id: 'distill-econ-1',
          title: 'Steam & Cooling Water Utilities (OPEX)',
          spoken: `At ${d.QrMW.toFixed(2)} megawatts of reboiler duty, kettle E-103 burns roughly ${Math.round(economics.steamCostPerHr)} dollars per hour in steam, or ${economics.annualUtilityK.toFixed(0)} thousand dollars per year.`,
          equation: {
            title: 'Hourly Utility Bill (Turton)',
            formula: `Steam $${economics.steamCostPerHr.toFixed(0)}/h + CW $${economics.cwCostPerHr.toFixed(1)}/h = $${economics.totalUtilityPerHr.toFixed(0)}/h`,
            note: 'Reboiler steam accounts for over 97% of column operating cost.',
          },
          actions: {
            cameraPreset: 'reboiler',
            shellMode: 'cutaway',
            colorMode: 'temperature',
            highlightPart: 'reboiler',
          },
        },
        {
          id: 'distill-econ-2',
          title: 'Capital vs. Reflux Tradeoff',
          spoken: `This ${d.stages}-stage vessel represents roughly ${economics.estColumnCapexK} thousand dollars in installed capital. Adding stages cuts reflux energy, trading steel CAPEX against steam OPEX.`,
          equation: {
            title: 'Total Annualized Cost',
            formula: `TAC ≈ CAPEX ($${economics.estColumnCapexK}k) / n + OPEX ($${economics.annualUtilityK.toFixed(0)}k/yr)`,
          },
          actions: {
            cameraPreset: 'overview',
            shellMode: 'cutaway',
            colorMode: 'composition',
            highlightPart: 'tower',
          },
        },
      ],
    };
  }

  if (/equation|formula|math|mccabe|thiele|fenske/.test(prompt)) {
    return {
      provider: 'deterministic',
      economics,
      beats: [
        {
          id: 'distill-eq-1',
          title: 'Stage Vapor-Liquid Equilibrium',
          spoken:
            'Every tray solves constant relative volatility equilibrium between rising vapor and descending benzene-toluene liquid.',
          equation: {
            title: 'Equilibrium Stage Law',
            formula: 'y_n = α·x_n / [1 + (α − 1)·x_n]',
          },
          actions: {
            cameraPreset: 'trays',
            shellMode: 'cutaway',
            colorMode: 'composition',
            highlightPart: 'trays',
          },
        },
        {
          id: 'distill-eq-2',
          title: 'McCabe–Thiele Operating Lines',
          spoken: `Reflux ratio ${d.reflux.toFixed(2)} sets the rectifying operating slope R over R plus one, governing how fast benzene enriches up to ${xDPct} percent.`,
          equation: {
            title: 'Rectifying Operating Line',
            formula: 'y = [R / (R + 1)]·x + x_D / (R + 1)',
          },
          actions: {
            cameraPreset: 'condenser',
            shellMode: 'cutaway',
            colorMode: 'composition',
            highlightPart: 'drum',
          },
        },
        {
          id: 'distill-eq-3',
          title: 'Thermal Profile & Energy Closure',
          spoken: `Temperatures climb from ${topC.toFixed(0)} Celsius overhead to ${botC.toFixed(0)} Celsius in the sump as heavy toluene concentrates downward.`,
          equation: {
            title: 'Overall Energy Balance',
            formula: 'Q_r = D·h_D + B·h_B + Q_c − F·h_F',
          },
          actions: {
            cameraPreset: 'reboiler',
            shellMode: 'cutaway',
            colorMode: 'temperature',
            highlightPart: 'reboiler',
          },
        },
      ],
    };
  }

  const targetPart =
    clicked ??
    (prompt.includes('reboiler') || prompt.includes('boil')
      ? 'reboiler'
      : prompt.includes('condenser')
        ? 'condenser'
        : prompt.includes('drum') || prompt.includes('reflux')
          ? 'drum'
          : prompt.includes('feed') || prompt.includes('sparger') || /\bq\b/.test(prompt)
            ? 'feed'
            : prompt.includes('tray') || prompt.includes('sieve') || prompt.includes('downcomer')
              ? 'trays'
              : prompt.includes('temp') || prompt.includes('heat') || prompt.includes('hot')
                ? 'tower'
                : null);

  if (targetPart === 'reboiler') {
    return {
      provider: 'deterministic',
      economics,
      beats: [
        {
          id: 'part-reb-1',
          title: 'Kettle Reboiler E-103',
          spoken: `Inside kettle E-103, plant steam inside copper U-tubes boils bottoms liquid at ${botC.toFixed(0)} Celsius, supplying ${d.QrMW.toFixed(2)} megawatts and driving ${d.Vbar.toFixed(0)} kilomoles per hour of vapor back up the column.`,
          equation: {
            title: 'Reboiler Heat Balance',
            formula: `Q_r = ${d.QrMW.toFixed(2)} MW ($${economics.steamCostPerHr.toFixed(0)}/h steam)`,
          },
          actions: {
            cameraPreset: 'reboiler',
            shellMode: 'cutaway',
            colorMode: 'temperature',
            highlightPart: 'reboiler',
          },
        },
      ],
    };
  }

  if (targetPart === 'condenser' || targetPart === 'drum') {
    return {
      provider: 'deterministic',
      economics,
      beats: [
        {
          id: 'part-cond-1',
          title: 'Condenser E-102 & Reflux Drum V-101',
          spoken: `Condenser E-102 removes ${d.QcMW.toFixed(2)} megawatts into cooling water at ${topC.toFixed(0)} Celsius. Drum V-101 splits condensate so ${d.L.toFixed(0)} kilomoles per hour returns as reflux.`,
          equation: {
            title: 'Reflux & Condenser Load',
            formula: `Q_c = (R + 1)·D·λ = ${d.QcMW.toFixed(2)} MW,   R = ${d.reflux.toFixed(2)}`,
          },
          actions: {
            cameraPreset: 'condenser',
            shellMode: 'cutaway',
            colorMode: 'composition',
            highlightPart: targetPart,
          },
        },
      ],
    };
  }

  if (targetPart === 'feed') {
    return {
      provider: 'deterministic',
      economics,
      beats: [
        {
          id: 'part-feed-1',
          title: `Feed Nozzle at Stage ${d.feedStage}`,
          spoken: `Preheated benzene-toluene enters tray ${d.feedStage} through this green sparger. Placing the feed at the optimal stage maximizes rectifying and stripping efficiency.`,
          equation: {
            title: 'Feed Thermal Quality (q)',
            formula: 'q = (H_V − H_F) / (H_V − H_L)',
          },
          actions: {
            cameraPreset: 'feed',
            shellMode: 'cutaway',
            colorMode: 'composition',
            highlightPart: 'feed',
          },
        },
      ],
    };
  }

  if (targetPart === 'trays') {
    return {
      provider: 'deterministic',
      economics,
      beats: [
        {
          id: 'part-trays-1',
          title: 'Perforated Sieve Trays & Downcomers',
          spoken: `On each of these ${d.stages} sieve trays, rising vapor bubbles strip volatile benzene upward while liquid cascades over outlet weirs down to the next deck, shifting distillate to ${xDPct} percent and bottoms to ${xBPct} percent.`,
          equation: {
            title: 'Tray Equilibrium Stage',
            formula: 'y_n = α·x_n / [1 + (α − 1)·x_n]',
          },
          actions: {
            cameraPreset: 'trays',
            shellMode: 'cutaway',
            colorMode: 'composition',
            highlightPart: 'trays',
          },
        },
      ],
    };
  }

  if (targetPart === 'tower') {
    return {
      provider: 'deterministic',
      economics,
      beats: [
        {
          id: 'part-tower-1',
          title: 'Temperature & Pressure Gradient',
          spoken: `Switching to the temperature map shows the tower climbing from ${topC.toFixed(0)} Celsius at the top to ${botC.toFixed(0)} Celsius at the sump because higher pressure and heavier toluene raise boiling point.`,
          equation: {
            title: 'Fenske Minimum Stages',
            formula: 'N_min = ln[(x_D/(1−x_D))·((1−x_B)/x_B)] / ln(α)',
          },
          actions: {
            cameraPreset: 'overview',
            shellMode: 'cutaway',
            colorMode: 'temperature',
            highlightPart: 'tower',
          },
        },
      ],
    };
  }

  // Default: full 4-beat guided architectural & thermodynamic walkthrough
  return {
    provider: 'deterministic',
    economics,
    beats: [
      {
        id: 'walk-1',
        title: 'Complete Staged Distillation Loop',
        spoken: `Welcome to column T-101. This ${d.stages}-stage tower separates benzene overhead to ${xDPct} percent purity while rejecting heavy toluene out the bottoms at ${xBPct} percent benzene.`,
        equation: {
          title: 'Counter-Current Separation',
          formula: `Stages N = ${d.stages},   Feed Tray = ${d.feedStage},   R = ${d.reflux.toFixed(2)}`,
        },
        actions: {
          cameraPreset: 'overview',
          shellMode: 'cutaway',
          colorMode: 'composition',
          highlightPart: 'tower',
        },
      },
      {
        id: 'walk-2',
        title: 'Sieve Trays & Rising Bubbles',
        spoken:
          'Inside the cutaway shell, vapor bubbles up through sieve holes on every deck while condensed liquid zigzags down alternating weirs and downcomer aprons.',
        equation: {
          title: 'Equilibrium Partitioning',
          formula: 'y_n = α·x_n / [1 + (α − 1)·x_n]',
        },
        actions: {
          cameraPreset: 'trays',
          shellMode: 'cutaway',
          colorMode: 'composition',
          highlightPart: 'trays',
        },
      },
      {
        id: 'walk-3',
        title: 'Condenser E-102 & Reflux Drum V-101',
        spoken: `Overhead vapor condenses against cooling water in E-102, shedding ${d.QcMW.toFixed(2)} megawatts, then splits in V-101 to send ${d.L.toFixed(0)} kilomoles per hour of cold reflux back down the tower.`,
        equation: {
          title: 'Condenser & Reflux Ratio',
          formula: `Q_c = (R + 1)·D·λ = ${d.QcMW.toFixed(2)} MW`,
        },
        actions: {
          cameraPreset: 'condenser',
          shellMode: 'cutaway',
          colorMode: 'composition',
          highlightPart: 'drum',
        },
      },
      {
        id: 'walk-4',
        title: 'Kettle Reboiler E-103 & Steam Cost',
        spoken: `At the base, steam coils inside kettle reboiler E-103 supply ${d.QrMW.toFixed(2)} megawatts of boilup at about ${Math.round(economics.steamCostPerHr)} dollars per hour, completing the thermal recycle loop.`,
        equation: {
          title: 'Energy & Steam Balance',
          formula: `Q_r = ${d.QrMW.toFixed(2)} MW (~$${economics.steamCostPerHr.toFixed(0)}/h LP steam)`,
        },
        actions: {
          cameraPreset: 'reboiler',
          shellMode: 'cutaway',
          colorMode: 'temperature',
          highlightPart: 'reboiler',
        },
      },
    ],
  };
}

/**
 * Sub-millisecond local fast-path for direct live hardware commands
 * (slider settings, view/cutaway modes, colormaps, camera focus, reset).
 * Yields to the LLM for any conceptual question ("why", "how", "explain", etc.).
 */
export function tryFastLocalCommand(req: Orion3dRequest): Orion3dResponse | null {
  const raw = req.prompt.trim();
  const p = raw.toLowerCase();

  // Always let LLM (or pinch demo) answer conceptual / analytical questions
  if (
    /\b(why|how|explain|what happens|what if|compare|difference|walk|tour|cost|steam|capex|opex|equation|formula|mccabe|fenske|pinch|mean|tell me)\b/.test(
      p,
    ) ||
    p.split(/\s+/).length > 12
  ) {
    return null;
  }

  const d = req.liveState?.distill ?? DEFAULT_DISTILL_STATE;
  const economics =
    req.modelId === 'distillation-column' ? computeDistillEconomics(d) : undefined;

  // Shell mode commands (both distillation and shell-and-tube)
  if (/\b(glass|transparent|see[- ]?through)\b/.test(p)) {
    return {
      provider: 'deterministic',
      ...(economics ? { economics } : {}),
      beats: [
        {
          id: 'fast-glass',
          title: 'Borosilicate Glass Shell',
          spoken: 'Switched to borosilicate glass view so you can watch the internal vapor and liquid streams clearly.',
          actions: { shellMode: 'glass', highlightPart: null },
        },
      ],
    };
  }
  if (/\b(cutaway|cut open|section view|slice)\b/.test(p)) {
    return {
      provider: 'deterministic',
      ...(economics ? { economics } : {}),
      beats: [
        {
          id: 'fast-cutaway',
          title: 'Cutaway Section View',
          spoken: 'Cutaway mode is active so we can see directly inside the working trays and baffles.',
          actions: { shellMode: 'cutaway', highlightPart: null },
        },
      ],
    };
  }
  if (/\b(assembled|solid shell|close shell)\b/.test(p)) {
    return {
      provider: 'deterministic',
      ...(economics ? { economics } : {}),
      beats: [
        {
          id: 'fast-assembled',
          title: 'Assembled External View',
          spoken: 'Shell closed into full assembled view.',
          actions: { shellMode: 'assembled', highlightPart: null },
        },
      ],
    };
  }

  if (req.modelId === 'distillation-column') {
    // Design point reset
    if (/\b(reset|base case|design point)\b/.test(p)) {
      return {
        provider: 'deterministic',
        economics,
        beats: [
          {
            id: 'fast-reset',
            title: 'Reset to Design Point',
            spoken: 'Restored all column levers to the 14-stage, reflux 2.5 design point.',
            actions: {
              resetSpec: true,
              openSliders: false,
              cameraPreset: 'overview',
              shellMode: 'cutaway',
              colorMode: 'composition',
              highlightPart: 'tower',
            },
          },
        ],
      };
    }

    // Colormap toggles
    if (/\b(temp|temperature|thermal|heat map)\b/.test(p)) {
      return {
        provider: 'deterministic',
        economics,
        beats: [
          {
            id: 'fast-temp',
            title: 'Temperature Gradient Map',
            spoken: 'Switched trays to the thermal gradient map—cooler benzene at the top, hotter toluene below.',
            actions: { colorMode: 'temperature', highlightPart: 'trays' },
          },
        ],
      };
    }
    if (/\b(composition|benzene map|mol %|concentration)\b/.test(p)) {
      return {
        provider: 'deterministic',
        economics,
        beats: [
          {
            id: 'fast-comp',
            title: 'Benzene Composition Map',
            spoken: 'Switched to the benzene composition map showing overhead enrichment.',
            actions: { colorMode: 'composition', highlightPart: 'trays' },
          },
        ],
      };
    }
    if (/\brealistic\b/.test(p)) {
      return {
        provider: 'deterministic',
        economics,
        beats: [
          {
            id: 'fast-real',
            title: 'Realistic Fluid Appearance',
            spoken: 'Switched to natural liquid coloring.',
            actions: { colorMode: 'realistic', highlightPart: null },
          },
        ],
      };
    }

    // Slider drawer visibility
    if (/\b(open|show)\b.*\b(sliders?|levers?|controls?)\b/.test(p)) {
      return {
        provider: 'deterministic',
        economics,
        beats: [
          {
            id: 'fast-sliders-open',
            title: 'Operating Levers Open',
            spoken: 'Here are the live column sliders. Tell me any value you want me to dial in.',
            actions: { openSliders: true },
          },
        ],
      };
    }
    if (/\b(close|hide)\b.*\b(sliders?|levers?|controls?)\b/.test(p)) {
      return {
        provider: 'deterministic',
        economics,
        beats: [
          {
            id: 'fast-sliders-close',
            title: 'Operating Levers Hidden',
            spoken: 'Tucked the operating sliders away for a clear 3D view.',
            actions: { openSliders: false },
          },
        ],
      };
    }

    // Direct numeric slider controls
    const mReflux = p.match(/\breflux\b(?:\s+ratio)?(?:\s+(?:to|at|=))?\s*(\d+(?:\.\d+)?)/);
    if (mReflux) {
      const val = Number(Math.max(0.4, Math.min(6.0, Number(mReflux[1]))).toFixed(2));
      const pinchedNow = val < d.rmin;
      return {
        provider: 'deterministic',
        economics,
        beats: [
          {
            id: 'fast-reflux',
            title: `Reflux Set to ${val.toFixed(2)}`,
            spoken: pinchedNow
              ? `Set reflux ratio to ${val.toFixed(2)}, which is below R-min ${d.rmin.toFixed(2)}, so watch the trays pinch.`
              : `Set reflux ratio to ${val.toFixed(2)}. Watch how the separation profile and duties respond live.`,
            actions: {
              cameraPreset: 'trays',
              shellMode: 'cutaway',
              colorMode: 'composition',
              highlightPart: 'trays',
              openSliders: true,
              specPatch: { reflux: val },
            },
          },
        ],
      };
    }

    const mFeedTray = p.match(/\bfeed\s*(?:stage|tray)\b(?:\s+(?:to|at|=))?\s*(\d+)/);
    if (mFeedTray) {
      const maxT = Math.max(2, Math.round(d.stages) - 1);
      const val = Math.max(2, Math.min(maxT, Math.round(Number(mFeedTray[1]))));
      return {
        provider: 'deterministic',
        economics,
        beats: [
          {
            id: 'fast-feed-tray',
            title: `Feed Moved to Tray ${val}`,
            spoken: `Moved the green feed nozzle to tray ${val} and updated the tray composition gradient.`,
            actions: {
              cameraPreset: 'feed',
              shellMode: 'cutaway',
              highlightPart: 'feed',
              openSliders: true,
              specPatch: { feedStage: val },
            },
          },
        ],
      };
    }

    const mStages = p.match(/\b(?:stages?|trays?)\b(?:\s+(?:to|at|=))?\s*(\d+)/);
    if (mStages) {
      const val = Math.max(6, Math.min(20, Math.round(Number(mStages[1]))));
      return {
        provider: 'deterministic',
        economics,
        beats: [
          {
            id: 'fast-stages',
            title: `Column Stages Set to ${val}`,
            spoken: `Adjusted the tower to ${val} equilibrium stages. Notice the extra tray spacing and bottom purity response.`,
            actions: {
              cameraPreset: 'overview',
              shellMode: 'cutaway',
              highlightPart: 'trays',
              openSliders: true,
              specPatch: { stages: val },
            },
          },
        ],
      };
    }

    const mTemp = p.match(/\b(?:feed\s*)?(?:temp|temperature|heater)\b(?:\s+(?:to|at|=))?\s*(\d+(?:\.\d+)?)/);
    if (mTemp) {
      const val = Math.max(25, Math.min(160, Math.round(Number(mTemp[1]))));
      return {
        provider: 'deterministic',
        economics,
        beats: [
          {
            id: 'fast-heater',
            title: `Feed Temp Set to ${val} °C`,
            spoken: `Preheater outlet is now ${val} degrees Celsius, shifting feed quality q and reboiler load.`,
            actions: {
              cameraPreset: 'feed',
              shellMode: 'cutaway',
              highlightPart: 'feed',
              openSliders: true,
              specPatch: { heaterT: val },
            },
          },
        ],
      };
    }

    const mBenz = p.match(/\b(?:feed\s*)?benzene\b(?:\s+(?:to|at|=))?\s*(\d+(?:\.\d+)?)\s*%?/);
    if (mBenz) {
      let numVal = Number(mBenz[1]);
      if (numVal > 1) numVal /= 100;
      const val = Number(Math.max(0.25, Math.min(0.65, numVal)).toFixed(2));
      return {
        provider: 'deterministic',
        economics,
        beats: [
          {
            id: 'fast-benzene',
            title: `Feed Benzene Set to ${Math.round(val * 100)}%`,
            spoken: `Adjusted feed benzene fraction to ${Math.round(val * 100)} mole percent.`,
            actions: {
              cameraPreset: 'overview',
              shellMode: 'cutaway',
              colorMode: 'composition',
              highlightPart: 'feed',
              openSliders: true,
              specPatch: { zBenzene: val },
            },
          },
        ],
      };
    }

    // Short camera focus directives ("look at reboiler", "show condenser", "zoom to feed")
    if (/\b(?:show|focus|look|zoom|go|inspect|view)\b/.test(p)) {
      if (/\breboiler\b/.test(p)) {
        return {
          provider: 'deterministic',
          economics,
          beats: [
            {
              id: 'fast-cam-reb',
              title: 'Kettle Reboiler E-103',
              spoken: `Focusing on kettle reboiler E-103, supplying ${d.QrMW.toFixed(2)} megawatts of boilup steam heat.`,
              actions: { cameraPreset: 'reboiler', shellMode: 'cutaway', highlightPart: 'reboiler' },
            },
          ],
        };
      }
      if (/\b(?:condenser|overhead)\b/.test(p)) {
        return {
          provider: 'deterministic',
          economics,
          beats: [
            {
              id: 'fast-cam-cond',
              title: 'Overhead Condenser E-102',
              spoken: `Zoomed in on condenser E-102, removing ${d.QcMW.toFixed(2)} megawatts into cooling water.`,
              actions: { cameraPreset: 'condenser', shellMode: 'cutaway', highlightPart: 'condenser' },
            },
          ],
        };
      }
      if (/\b(?:drum|reflux drum)\b/.test(p)) {
        return {
          provider: 'deterministic',
          economics,
          beats: [
            {
              id: 'fast-cam-drum',
              title: 'Reflux Drum V-101',
              spoken: `Here is reflux drum V-101 returning ${d.L.toFixed(0)} kilomoles per hour back to tray one.`,
              actions: { cameraPreset: 'condenser', shellMode: 'cutaway', highlightPart: 'drum' },
            },
          ],
        };
      }
      if (/\b(?:feed)\b/.test(p)) {
        return {
          provider: 'deterministic',
          economics,
          beats: [
            {
              id: 'fast-cam-feed',
              title: `Feed Nozzle · Stage ${d.feedStage}`,
              spoken: `Focused on the green feed sparger entering tray ${d.feedStage}.`,
              actions: { cameraPreset: 'feed', shellMode: 'cutaway', highlightPart: 'feed' },
            },
          ],
        };
      }
      if (/\b(?:trays?|inside|sieve)\b/.test(p)) {
        return {
          provider: 'deterministic',
          economics,
          beats: [
            {
              id: 'fast-cam-trays',
              title: 'Sieve Tray Stack',
              spoken: 'Focused on the sieve decks and downcomers where vapor and liquid exchange benzene.',
              actions: { cameraPreset: 'trays', shellMode: 'cutaway', highlightPart: 'trays' },
            },
          ],
        };
      }
      if (/\b(?:overview|all|whole|reset view)\b/.test(p)) {
        return {
          provider: 'deterministic',
          economics,
          beats: [
            {
              id: 'fast-cam-over',
              title: 'Full Tower Overview',
              spoken: 'Stepping back for a full view of column T-101 and its condenser and reboiler loop.',
              actions: { cameraPreset: 'overview', highlightPart: null },
            },
          ],
        };
      }
    }
  } else if (/\b(?:show|focus|look|zoom|go|inspect|view)\b/.test(p)) {
    if (/\bbundle|tubes?\b/.test(p)) {
      return {
        provider: 'deterministic',
        beats: [
          {
            id: 'fast-hx-bundle',
            title: 'Copper Tube Bundle',
            spoken: 'Zoomed in on the triangular copper tube bundle.',
            actions: { cameraPreset: 'bundle', shellMode: 'cutaway', highlightPart: 'bundle' },
          },
        ],
      };
    }
    if (/\bbaffles?\b/.test(p)) {
      return {
        provider: 'deterministic',
        beats: [
          {
            id: 'fast-hx-baffles',
            title: 'Segmental Baffles',
            spoken: 'Focused on the alternating baffles driving shell cross-flow.',
            actions: { cameraPreset: 'baffles', shellMode: 'cutaway', highlightPart: 'baffles' },
          },
        ],
      };
    }
    if (/\bbonnet|channel|bolts?\b/.test(p)) {
      return {
        provider: 'deterministic',
        beats: [
          {
            id: 'fast-hx-bonnet',
            title: 'Bolted Channel Bonnet',
            spoken: 'Focused on the eighteen-bolt removable channel bonnet.',
            actions: { cameraPreset: 'channel', highlightPart: 'bonnet' },
          },
        ],
      };
    }
    if (/\boverview|all|whole\b/.test(p)) {
      return {
        provider: 'deterministic',
        beats: [
          {
            id: 'fast-hx-over',
            title: 'Exchanger Overview',
            spoken: 'Stepping back to frame the full TEMA-AES heat exchanger.',
            actions: { cameraPreset: 'overview', highlightPart: null },
          },
        ],
      };
    }
  }

  return null;
}
