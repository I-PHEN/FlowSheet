import type { Focus } from '@/components/flowsheet/Diagram';
import type { PlantResult } from '@/lib/engine/types';
import type { NarrativeBeat } from './types';

export interface QuestionContextInput {
  question: string;
  beat: NarrativeBeat;
  selectedRef: Focus | null;
  result: PlantResult;
  learnerLevel: 'beginner' | 'intermediate' | 'advanced';
}

export function buildQuestionContext(input: QuestionContextInput): string {
  const { question, beat, selectedRef, result, learnerLevel } = input;
  const k = result.kpis;
  const selected = selectedRef ? `${selectedRef.type} ${selectedRef.id}` : 'nothing selected';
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

export function fallbackQuestionAnswer(
  input: QuestionContextInput,
): { answer: string; focus: Focus | null } {
  const question = input.question.toLowerCase();
  const k = input.result.kpis;

  if (/recycl|loop|single pass|per.pass/.test(question)) {
    return {
      answer:
        `Only ${(k.perPassConv * 100).toFixed(1)}% of the synthesis gas converts on one trip through the reactor, so throwing the rest away would waste valuable hydrogen and nitrogen. ` +
        `The recycle loop sends that unreacted gas around again, lifting overall conversion to ${(k.overallConv * 100).toFixed(1)}% while fresh feed keeps entering.`,
      focus: { type: 'stream', id: 'S23' },
    };
  }
  if (/purge|inert|argon|methane build|accumul/.test(question)) {
    return {
      answer:
        'Recycle also returns gases that cannot become ammonia, so those inerts would accumulate on every lap and crowd out the reacting hydrogen and nitrogen. The purge removes a small controlled fraction of the loop, trading a little reactant loss for stable composition and operation.',
      focus: { type: 'unit', id: 'SP1' },
    };
  }
  if (/pressure|compress|bar/.test(question)) {
    return {
      answer:
        `Ammonia formation reduces the number of gas molecules, so high pressure favors the product side of the equilibrium and lets the converter do useful work in a compact volume. ` +
        `In this solved plant, preparing the synthesis gas for that loop takes ${k.syngasComprPowerMW.toFixed(1)} MW of compression power.`,
      focus: { type: 'unit', id: 'C1' },
    };
  }
  if (/heat|reform|furnace|steam|energy/.test(question)) {
    return {
      answer:
        `The reformer must supply enough heat to break methane and steam into synthesis gas; this solve requires ${k.reformerDutyMW.toFixed(1)} MW of reformer duty. ` +
        'That is why heat recovery matters: useful heat leaving hot process sections can reduce how much fresh fuel the plant must burn.',
      focus: { type: 'unit', id: 'R1' },
    };
  }
  if (/catal|converter|reactor|equilibrium|ammonia form/.test(question)) {
    return {
      answer:
        `The catalyst makes the nitrogen-hydrogen reaction fast enough to be practical, but it cannot remove the equilibrium limit. ` +
        `This converter therefore reaches ${(k.perPassConv * 100).toFixed(1)}% conversion per pass, then relies on cooling, separation, and recycle to turn repeated passes into ${(k.overallConv * 100).toFixed(1)}% overall conversion.`,
      focus: { type: 'unit', id: 'R6' },
    };
  }

  const conciseBeat = input.beat.text.split(/(?<=[.!?])\s+/).slice(0, 2).join(' ');
  return {
    answer: conciseBeat.slice(0, 700),
    focus: input.selectedRef ?? input.beat.ref,
  };
}
