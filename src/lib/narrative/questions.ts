import type { Focus } from '@/components/flowsheet/Diagram';
import type { PlantResult } from '@/lib/engine/types';
import type { NarrativeBeat } from './types';

export interface QuestionContextInput {
  question: string;
  beat: NarrativeBeat;
  selectedRef: Focus | null;
  result: PlantResult;
  learnerLevel: 'beginner' | 'intermediate' | 'advanced';
  plantName?: string;
  familyId?: string;
  availableRefs?: { units: string[]; streams: string[] };
  unitSummaries?: string[];
}

function finiteKpiSummary(result: PlantResult): string {
  const k = result.kpis as unknown as Record<string, unknown>;
  const parts: string[] = [];
  const pushNum = (key: string, label: string, scale = 1, digits = 1, unit = '') => {
    const val = k[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      parts.push(`${label}: ${(val * scale).toFixed(digits)}${unit}`);
    }
  };
  pushNum('productionTpd', 'production', 1, 1, ' t/d');
  pushNum('liquidTpd', 'liquid product', 1, 1, ' t/d');
  pushNum('distillateTpd', 'distillate', 1, 1, ' t/d');
  pushNum('xD', 'distillate purity', 100, 1, ' mol%');
  pushNum('xB', 'bottoms light key', 100, 2, ' mol%');
  pushNum('liquidPurity', 'liquid purity', 100, 1, ' mol%');
  pushNum('productPurityWt', 'purity', 100, 1, ' wt%');
  pushNum('nh3Recovery', 'NH3 recovery', 100, 1, '%');
  pushNum('benzeneRecovery', 'benzene recovery', 100, 1, '%');
  pushNum('vaporFraction', 'vapor fraction', 100, 1, '%');
  pushNum('rmin', 'Rmin', 1, 2, '');
  pushNum('perPassConv', 'per-pass conversion', 100, 1, '%');
  pushNum('overallConv', 'overall conversion', 100, 1, '%');
  pushNum('condenserMW', 'condenser duty', 1, 2, ' MW');
  pushNum('reboilerMW', 'reboiler duty', 1, 2, ' MW');
  pushNum('chillerDutyMW', 'chiller duty', 1, 2, ' MW');
  pushNum('reformerDutyMW', 'reformer duty', 1, 1, ' MW');
  return parts.length > 0 ? parts.join(', ') : `${Object.keys(result.units).length} solved units`;
}

export function buildQuestionContext(input: QuestionContextInput): string {
  const { question, beat, selectedRef, result, learnerLevel } = input;
  const k = result.kpis;
  const selected = selectedRef ? `${selectedRef.type} ${selectedRef.id}` : 'nothing selected';

  if ((!input.familyId || input.familyId === 'ammonia') && !input.unitSummaries) {
    return [
      'You are Orion, the single guide inside FlowSheet.',
      `Learner level: ${learnerLevel}.`,
      `Current documentary beat: ${beat.title}.`,
      `Beat purpose: ${beat.purpose}.`,
      `Current focus: ${selected}.`,
      `Solved plant: ${k.productionTpd.toFixed(1)} t/d ammonia, ${(k.productPurityWt * 100).toFixed(1)} wt% purity, ${(k.perPassConv * 100).toFixed(1)}% per-pass conversion, ${(k.overallConv * 100).toFixed(1)}% overall conversion, ${k.recycleMultiple.toFixed(1)}x recycle/make-up, ${k.reformerDutyMW.toFixed(1)} MW reformer duty, ${k.syngasComprPowerMW.toFixed(1)} MW syngas compression.`,
      `Question: ${question.trim()}`,
      'Answer in 2-4 concise sentences. Ground every numerical claim in the solved values above. Explain the process cause and effect, not just the equipment name. Do not propose edits or mutate the plant.',
    ].join('\n');
  }

  const lines = [
    'You are Orion, the single guide inside Flowsheet.',
    `Plant: ${input.plantName || 'Process Flowsheet'}${input.familyId ? ` (family: ${input.familyId})` : ''}.`,
    `Learner level: ${learnerLevel}.`,
    `Current documentary beat: ${beat.title}.`,
    `Beat purpose: ${beat.purpose}.`,
    `Current focus: ${selected}.`,
    `Solved plant KPIs: ${finiteKpiSummary(result)}.`,
  ];
  if (input.unitSummaries && input.unitSummaries.length > 0) {
    lines.push(`Solved equipment:\n  ${input.unitSummaries.slice(0, 12).join('\n  ')}`);
  }
  if (input.availableRefs) {
    lines.push(
      `Valid focus IDs — units: [${input.availableRefs.units.join(', ')}]; streams: [${input.availableRefs.streams.join(', ')}].`,
    );
  }
  lines.push(
    `Question: ${question.trim()}`,
    'Answer in 2-4 concise sentences. Ground every numerical claim in the solved values above. Choose a focus object ONLY from the valid focus IDs above (or null). Do not propose edits or mutate the plant.',
  );
  return lines.join('\n');
}

export function sanitizeQuestionAnswer(value: unknown): { answer: string; focus: Focus | null } | null {
  if (!value || typeof value !== 'object') return null;
  const obj = value as Record<string, unknown>;
  if (typeof obj.answer !== 'string' || obj.answer.trim().length < 10) return null;
  let focus: Focus | null = null;
  if (obj.focus && typeof obj.focus === 'object') {
    const f = obj.focus as Record<string, unknown>;
    if ((f.type === 'unit' || f.type === 'stream') && typeof f.id === 'string') {
      focus = { type: f.type, id: f.id };
    }
  }
  return { answer: obj.answer.trim().slice(0, 900), focus };
}

function firstExistingRef(
  result: PlantResult,
  availableRefs: { units: string[]; streams: string[] } | undefined,
  candidates: Array<{ type: 'unit' | 'stream'; id: string }>,
  fallback: Focus,
): Focus {
  for (const c of candidates) {
    if (c.type === 'unit') {
      if (availableRefs ? availableRefs.units.includes(c.id) : Boolean(result.units[c.id])) return c;
    } else {
      if (availableRefs ? availableRefs.streams.includes(c.id) : Boolean(result.streams[c.id])) return c;
    }
  }
  return fallback;
}

export function fallbackQuestionAnswer(
  input: QuestionContextInput,
): { answer: string; focus: Focus | null } {
  const question = input.question.toLowerCase();
  const result = input.result;
  const k = result.kpis;
  const kAny = k as unknown as Record<string, unknown>;
  const defaultFocus = input.selectedRef ?? input.beat.ref;
  const refs = input.availableRefs;

  const hasAmmoniaS23 = Boolean(result.streams.S23) && (!refs || refs.streams.includes('S23'));
  const hasAmmoniaSP1 = Boolean(result.units.SP1) && (!refs || refs.units.includes('SP1'));
  const hasAmmoniaC1 = Boolean(result.units.C1) && (!refs || refs.units.includes('C1'));
  const hasAmmoniaR1 = Boolean(result.units.R1) && (!refs || refs.units.includes('R1'));
  const hasAmmoniaR6 = Boolean(result.units.R6) && (!refs || refs.units.includes('R6'));

  // Reference Ammonia paths (preserved verbatim when those IDs exist)
  if (/recycl|loop|single pass|per.pass/.test(question) && hasAmmoniaS23) {
    return {
      answer:
        `Only ${(k.perPassConv * 100).toFixed(1)}% of the synthesis gas converts on one trip through the reactor, so throwing the rest away would waste valuable hydrogen and nitrogen. ` +
        `The recycle loop sends that unreacted gas around again, lifting overall conversion to ${(k.overallConv * 100).toFixed(1)}% while fresh feed keeps entering.`,
      focus: { type: 'stream', id: 'S23' },
    };
  }
  if (/purge|inert|argon|methane build|accumul/.test(question) && hasAmmoniaSP1) {
    return {
      answer:
        'Recycle also returns gases that cannot become ammonia, so those inerts would accumulate on every lap and crowd out the reacting hydrogen and nitrogen. The purge removes a small controlled fraction of the loop, trading a little reactant loss for stable composition and operation.',
      focus: { type: 'unit', id: 'SP1' },
    };
  }
  if (/pressure|compress|bar/.test(question) && hasAmmoniaC1) {
    return {
      answer:
        `Ammonia formation reduces the number of gas molecules, so high pressure favors the product side of the equilibrium and lets the converter do useful work in a compact volume. ` +
        `In this solved plant, preparing the synthesis gas for that loop takes ${k.syngasComprPowerMW.toFixed(1)} MW of compression power.`,
      focus: { type: 'unit', id: 'C1' },
    };
  }
  if (/heat|reform|furnace|steam|energy/.test(question) && hasAmmoniaR1) {
    return {
      answer:
        `The reformer must supply enough heat to break methane and steam into synthesis gas; this solve requires ${k.reformerDutyMW.toFixed(1)} MW of reformer duty. ` +
        'That is why heat recovery matters: useful heat leaving hot process sections can reduce how much fresh fuel the plant must burn.',
      focus: { type: 'unit', id: 'R1' },
    };
  }
  if (/catal|converter|reactor|equilibrium|ammonia form/.test(question) && hasAmmoniaR6) {
    return {
      answer:
        `The catalyst makes the nitrogen-hydrogen reaction fast enough to be practical, but it cannot remove the equilibrium limit. ` +
        `This converter therefore reaches ${(k.perPassConv * 100).toFixed(1)}% conversion per pass, then relies on cooling, separation, and recycle to turn repeated passes into ${(k.overallConv * 100).toFixed(1)}% overall conversion.`,
      focus: { type: 'unit', id: 'R6' },
    };
  }

  // Distillation paths (prebuilt & AI-built columns)
  const colEntry = Object.values(result.units).find((u) => /distill|column|fractionat/i.test(u.name));
  if (input.familyId === 'distillation' || colEntry) {
    const colFocus = firstExistingRef(
      result,
      refs,
      [
        { type: 'unit', id: 'COLUMN' },
        ...(colEntry ? [{ type: 'unit' as const, id: colEntry.id }] : []),
      ],
      defaultFocus,
    );
    const xD = typeof kAny.xD === 'number' ? kAny.xD : null;
    const xB = typeof kAny.xB === 'number' ? kAny.xB : null;
    const rmin = typeof kAny.rmin === 'number' ? kAny.rmin : null;
    const condMW = typeof kAny.condenserMW === 'number' ? kAny.condenserMW : null;
    const rebMW = typeof kAny.reboilerMW === 'number' ? kAny.reboilerMW : null;

    if (/reflux|purity|rmin|pinch|stage|tray/.test(question)) {
      const xdText = xD !== null ? `${(xD * 100).toFixed(1)}%` : 'target';
      const xbText = xB !== null ? `${(xB * 100).toFixed(2)}%` : 'lean';
      const rmText = rmin !== null ? ` against Rmin = ${rmin.toFixed(2)}` : '';
      return {
        answer:
          `Raising reflux returns more condensed overhead liquid down the trays, enriching benzene toward ${xdText} distillate and leaning bottoms toward ${xbText} benzene${rmText}. The tradeoff is higher internal vapor boilup and utility load in both the condenser and reboiler.`,
        focus: colFocus,
      };
    }
    if (/condens|reboil|duty|energy|steam|heat|cool/.test(question)) {
      const duties =
        condMW !== null && rebMW !== null
          ? `condenser duty is ${condMW.toFixed(2)} MW and reboiler duty is ${rebMW.toFixed(2)} MW`
          : 'utility duties scale directly with internal vapor rate (R + 1)·D';
      const targetId = /reboil|steam/.test(question)
        ? firstExistingRef(result, refs, [{ type: 'unit', id: 'REB' }, colFocus], colFocus)
        : firstExistingRef(result, refs, [{ type: 'unit', id: 'COND' }, colFocus], colFocus);
      return {
        answer:
          `In this solved column, ${duties}. The reboiler vaporizes heavy liquid at the sump while the condenser removes that latent heat overhead to generate internal reflux and distillate product.`,
        focus: targetId,
      };
    }
    if (/feed|preheat|q\b|thermal/.test(question)) {
      const feedUnit = firstExistingRef(
        result,
        refs,
        [{ type: 'unit', id: 'HEATER' }, { type: 'unit', id: 'E-101' }, colFocus],
        colFocus,
      );
      return {
        answer:
          'Preheating the feed toward its bubble point sets thermal condition q near 1, supplying saturated liquid right at the optimal feed stage so rectifying and stripping stages aren’t wasted simply warming subcooled feed.',
        focus: feedUnit,
      };
    }
  }

  // Flash separation paths
  const drumEntry = Object.values(result.units).find((u) => /flash|drum|separator/i.test(u.name));
  if (input.familyId === 'flash' || drumEntry) {
    const chillFocus = firstExistingRef(
      result,
      refs,
      [{ type: 'unit', id: 'CHILL' }, { type: 'unit', id: 'E-101' }],
      defaultFocus,
    );
    const drumFocus = firstExistingRef(
      result,
      refs,
      [{ type: 'unit', id: 'DRUM' }, ...(drumEntry ? [{ type: 'unit' as const, id: drumEntry.id }] : [])],
      defaultFocus,
    );
    const rec = typeof kAny.nh3Recovery === 'number' ? `${(kAny.nh3Recovery * 100).toFixed(1)}%` : null;
    const pur = typeof kAny.liquidPurity === 'number' ? `${(kAny.liquidPurity * 100).toFixed(1)}%` : null;
    const vf = typeof kAny.vaporFraction === 'number' ? `${(kAny.vaporFraction * 100).toFixed(1)}%` : null;
    const duty = typeof kAny.chillerDutyMW === 'number' ? `${Math.abs(kAny.chillerDutyMW).toFixed(2)} MW` : null;

    if (/chill|cool|temp|cold|duty|energy/.test(question)) {
      return {
        answer:
          `Chilling the high-pressure gas lowers equilibrium K-values so heavier condensable species drop into the liquid phase${duty ? ` (removing ${duty} of heat)` : ''}. ${rec ? `At this temperature, ${rec} of feed ammonia is recovered as liquid.` : ''}`.trim(),
        focus: chillFocus,
      };
    }
    if (/flash|drum|vapor|liquid|phase|split|purity|recover/.test(question)) {
      return {
        answer:
          `Inside the flash vessel, vapor and liquid reach single-stage equilibrium at operating temperature and pressure: light gases escape overhead${vf ? ` (${vf} vapor fraction)` : ''} while condensed product drains from the boot${pur ? ` at ${pur} purity` : ''}.`,
        focus: drumFocus,
      };
    }
  }

  // General fallback referencing explicit unit/stream metrics from the active plant
  for (const unit of Object.values(result.units)) {
    if (question.includes(unit.id.toLowerCase()) || question.includes(unit.name.toLowerCase())) {
      const mText = unit.metrics
        .slice(0, 2)
        .map((m) => `${m.label}: ${m.value}`)
        .join(', ');
      return {
        answer: mText
          ? `${unit.id} (${unit.name}) operates at ${mText} in the current converged solution.`
          : `${unit.id} (${unit.name}) processes material cleanly in the current converged flowsheet.`,
        focus: { type: 'unit', id: unit.id },
      };
    }
  }

  const conciseBeat = input.beat.text.split(/(?<=[.!?])\s+/).slice(0, 2).join(' ');
  return {
    answer: conciseBeat.slice(0, 700),
    focus: defaultFocus,
  };
}
