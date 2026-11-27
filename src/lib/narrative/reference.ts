import type { PlantResult } from '@/lib/engine/types';
import { REFERENCE_LAYOUT } from '@/lib/flowsheet/layout';
import type { NarrativeBeat, NarrativeCue, NarrativeScript } from './types';
import { REFERENCE_EXPLANATIONS, REFERENCE_PURIFICATION_SPOTLIGHTS } from './referenceVisuals';
import { assertValidNarrative } from './validate';

const words = (text: string): number => text.trim().split(/\s+/).filter(Boolean).length;

function secondsFor(text: string): number {
  return Math.round((words(text) / 130) * 60);
}

function sentenceGroups(text: string, count: number): string[] {
  // A sentence boundary needs terminal punctuation followed by a capital;
  // decimals such as 795.7 and abbreviations therefore stay intact.
  const sentences = text.split(/(?<=[.!?])\s+(?=[A-Z])/).map((sentence) => sentence.trim());
  const groups: string[] = [];
  for (let index = 0; index < count; index++) {
    const start = Math.floor((index * sentences.length) / count);
    const end = Math.floor(((index + 1) * sentences.length) / count);
    groups.push(sentences.slice(start, Math.max(start + 1, end)).join(' '));
  }
  return groups;
}

/** The prose and spotlight order are authored together; this helper turns
 * those decisions into an edit list without duplicating the narration. */
function makeCues(
  beatId: string,
  text: string,
  spotlights: NarrativeBeat['spotlights'],
  kind: NonNullable<NarrativeBeat['visual']>['kind'],
  baseIntensity: number,
): NarrativeCue[] {
  // The overview film has three readable cinematic cuts per component: what
  // it is, why it matters, and where the material goes next.
  const groups = sentenceGroups(text, 3);
  return groups.map((cueText, index) => {
    const wide = kind === 'sheet' || kind === 'loop' || kind === 'product';
    const growingPath = kind === 'flow' || kind === 'loop';
    return {
      id: `${beatId}-${index + 1}`,
      text: cueText,
      focus: wide && !growingPath
        ? spotlights
        : growingPath
          ? spotlights.slice(0, index + 1)
          : [spotlights[Math.min(index, spotlights.length - 1)]],
      camera: wide ? 'fit' : index === 0 ? 'hold' : 'focus',
      musicIntensity: Math.max(0, Math.min(1, baseIntensity + (index / Math.max(1, groups.length - 1) - 0.5) * 0.12)),
    };
  });
}

export function makeReferenceNarrative(result: PlantResult): NarrativeScript {
  const k = result.kpis;
  const production = k.productionTpd.toFixed(1);
  const purity = (k.productPurityWt * 100).toFixed(1);
  const perPass = (k.perPassConv * 100).toFixed(1);
  const overall = (k.overallConv * 100).toFixed(1);
  const recycle = k.recycleMultiple.toFixed(1);
  const duty = k.reformerDutyMW.toFixed(1);
  const compressor = k.syngasComprPowerMW.toFixed(1);
  const energy = k.specificEnergyGJt.toFixed(1);

  const raw: Array<Omit<NarrativeBeat, 'estimatedSeconds' | 'cues'>> = [
    {
      id: 'promise',
      purpose: 'promise',
      ref: { type: 'unit', id: 'M1' },
      framing: 'fit',
      title: 'One journey to ammonia',
      text: `This plant turns natural gas, steam, and air into liquid ammonia. Every major unit solves one problem before the gas moves on. We start at the feed mixer, preparing material for the primary reformer.`,
      spotlights: [
        { type: 'unit', id: 'M1' },
        { type: 'unit', id: 'R6' },
        { type: 'stream', id: 'S24' },
        { type: 'stream', id: 'S23' },
      ],
      metrics: [{ key: 'productionTpd', label: 'DESIGN OUTPUT', raw: k.productionTpd, display: `${production} t/d` }],
      visual: { kind: 'sheet', note: 'Open on the complete process sheet and establish the left-to-right journey.' },
      music: { mood: 'quiet', intensity: 0.58 },
    },
    {
      id: 'feed-contract',
      purpose: 'feed',
      ref: { type: 'unit', id: 'R1' },
      title: 'The primary reformer',
      text: `The primary reformer heats methane and steam over catalyst-filled tubes. It frees hydrogen because ammonia cannot be made directly from methane. The hot synthesis gas moves to the secondary reformer, where air adds nitrogen.`,
      spotlights: [
        { type: 'unit', id: 'M1' },
        { type: 'stream', id: 'S03' },
        { type: 'unit', id: 'R1' },
        { type: 'stream', id: 'S04' },
      ],
      visual: { kind: 'flow', note: 'Trace both feed lines into the mixer, then follow the mixed feed.' },
      music: { mood: 'building', intensity: 0.66 },
    },
    {
      id: 'make-hydrogen',
      purpose: 'transformation',
      ref: { type: 'unit', id: 'R2' },
      title: 'The secondary reformer',
      text: `The secondary reformer mixes process air with the hot gas. A controlled reaction supplies heat and brings nitrogen into the recipe, using about ${duty} megawatts. Next, the shift reactors and cleanup train remove catalyst poisons.`,
      spotlights: [
        { type: 'unit', id: 'R1' },
        { type: 'stream', id: 'S04' },
        { type: 'unit', id: 'R2' },
        { type: 'stream', id: 'S06' },
        { type: 'unit', id: 'E1' },
      ],
      metrics: [{ key: 'reformerDutyMW', label: 'REFORMER DUTY', raw: k.reformerDutyMW, display: `${duty} MW` }],
      visual: { kind: 'flow', note: 'Move from primary to secondary reforming and land on heat recovery.' },
      music: { mood: 'tense', intensity: 0.8 },
    },
    {
      id: 'protect-the-catalyst',
      purpose: 'purification',
      ref: { type: 'unit', id: 'R3' },
      title: 'The purification train',
      text: `The purification train removes carbon oxides, water, and other catalyst poisons. It also recovers more hydrogen, protecting the converter and preserving yield. The clean gas goes next to the syngas compressor.`,
      spotlights: REFERENCE_PURIFICATION_SPOTLIGHTS,
      visual: { kind: 'flow', note: 'Sweep through the purification train and briefly follow removed CO2.' },
      music: { mood: 'quiet', intensity: 0.5 },
    },
    {
      id: 'buy-pressure',
      purpose: 'pressure',
      ref: { type: 'unit', id: 'C1' },
      title: 'The syngas compressor',
      text: `The syngas compressor raises clean hydrogen and nitrogen to about one hundred and fifty bar. Pressure favors ammonia formation, though it costs about ${compressor} megawatts. The compressed gas enters the ammonia converter next.`,
      spotlights: [
        { type: 'unit', id: 'C1' },
        { type: 'stream', id: 'S18' },
        { type: 'unit', id: 'M2' },
        { type: 'unit', id: 'E3' },
      ],
      metrics: [{ key: 'syngasComprPowerMW', label: 'COMPRESSION', raw: k.syngasComprPowerMW, display: `${compressor} MW` }],
      visual: { kind: 'unit', note: 'Hold on the compressor, then reveal the high-pressure synthesis loop.' },
      music: { mood: 'building', intensity: 0.7 },
    },
    {
      id: 'equilibrium-bargain',
      purpose: 'reaction',
      ref: { type: 'unit', id: 'R6' },
      title: 'The ammonia converter',
      text: `The ammonia converter passes hydrogen and nitrogen over three iron catalyst beds. Cooling between beds controls reaction heat, while equilibrium limits one-pass conversion to ${perPass} percent. The mixture travels to the condensation train next.`,
      spotlights: [
        { type: 'stream', id: 'S20' },
        { type: 'unit', id: 'R6' },
        { type: 'stream', id: 'S21' },
        { type: 'unit', id: 'E2' },
      ],
      metrics: [{ key: 'perPassConv', label: 'PER PASS', raw: k.perPassConv, display: `${perPass}%` }],
      visual: { kind: 'unit', note: 'Dive into the converter, then follow hot effluent toward cooling.' },
      music: { mood: 'tense', intensity: 0.84 },
    },
    {
      id: 'patience-made-visible',
      purpose: 'recycle',
      ref: { type: 'stream', id: 'S23' },
      framing: 'fit',
      title: 'The separator and recycle loop',
      text: `The separator cools the mixture until ammonia becomes liquid. Product leaves, a small purge removes inert gas, and the circulator returns valuable gas. Recycle reaches ${recycle} times fresh feed, lifting overall conversion to ${overall} percent.`,
      spotlights: [
        { type: 'unit', id: 'E2' },
        { type: 'unit', id: 'V3' },
        { type: 'unit', id: 'SP1' },
        { type: 'unit', id: 'C2' },
        { type: 'stream', id: 'S23' },
      ],
      metrics: [
        { key: 'recycleMultiple', label: 'RECYCLE / MAKE-UP', raw: k.recycleMultiple, display: `${recycle}x` },
        { key: 'overallConv', label: 'OVERALL CONVERSION', raw: k.overallConv, display: `${overall}%` },
      ],
      visual: { kind: 'loop', note: 'Show the whole recycle circuit and keep its moving material visible.' },
      music: { mood: 'building', intensity: 0.76 },
    },
    {
      id: 'payoff',
      purpose: 'payoff',
      ref: { type: 'stream', id: 'S24' },
      framing: 'fit',
      title: 'The ammonia payoff',
      text: `The plant produces about ${production} tonnes of liquid ammonia each day at roughly ${purity} percent purity. Heat, cleaning, pressure, cooling, and recycle make that stream practical at about ${energy} gigajoules per tonne. You now have the big picture; select any unit to explore it in depth.`,
      spotlights: [
        { type: 'stream', id: 'S24' },
        { type: 'unit', id: 'V3' },
        { type: 'stream', id: 'S23' },
      ],
      metrics: [
        { key: 'productionTpd', label: 'AMMONIA', raw: k.productionTpd, display: `${production} t/d` },
        { key: 'productPurityWt', label: 'PURITY', raw: k.productPurityWt, display: `${purity}%` },
        { key: 'specificEnergyGJt', label: 'ENERGY', raw: k.specificEnergyGJt, display: `${energy} GJ/t` },
      ],
      visual: { kind: 'product', note: 'Land wide with product, recycle, and the complete sheet visible together.' },
      music: { mood: 'release', intensity: 0.64 },
    },
  ];

  const steps: NarrativeBeat[] = raw.map((beat) => ({
    ...beat,
    cues: makeCues(beat.id, beat.text, beat.spotlights, beat.visual?.kind ?? 'unit', beat.music.intensity)
      .map((cue) => {
        const explanation = REFERENCE_EXPLANATIONS[cue.id];
        return explanation ? { ...cue, explanation } : cue;
      }),
    estimatedSeconds: secondsFor(`${beat.title}. ${beat.text}`),
  }));
  const wordCount = steps.reduce((sum, beat) => sum + words(`${beat.title}. ${beat.text}`), 0);
  const estimatedSeconds = steps.reduce((sum, beat) => sum + beat.estimatedSeconds, 0);

  return assertValidNarrative({
    id: 'reference-documentary',
    chip: 'Walk me through the plant',
    title: 'How the plant keeps its promise',
    mode: 'documentary',
    targetMinutes: [1.5, 2.5],
    wordCount,
    estimatedSeconds,
    steps,
  }, result, REFERENCE_LAYOUT);
}
