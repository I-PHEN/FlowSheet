import type { PlantResult } from '@/lib/engine/types';
import { REFERENCE_LAYOUT } from '@/lib/flowsheet/layout';
import type { NarrativeBeat, NarrativeCue, NarrativeScript } from './types';
import { REFERENCE_EXPLANATIONS } from './referenceVisuals';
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
  const groups = sentenceGroups(text, Math.min(spotlights.length, Math.max(3, spotlights.length)));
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
      title: 'A plant built around an unlikely reaction',
      text: `This entire sheet has one promise to keep: turn natural gas, steam, and air into liquid ammonia. The chemistry sounds simple - one nitrogen molecule meets three hydrogen molecules - but the molecules do not cooperate easily. We must first release hydrogen from methane, bring nitrogen in without poisoning the process, remove every contaminant the catalyst cannot tolerate, and then persuade the final reaction with heat, pressure, and patience. Read the sheet from left to right, then follow the long recycle line home. By the end, this design produces about ${production} tonnes of ammonia each day. The story is not a parade of equipment. It is a chain of obstacles, and every unit exists because the previous obstacle demanded an engineering answer.`,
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
      ref: { type: 'unit', id: 'M1' },
      title: 'The feed contract',
      text: `Everything downstream inherits what happens here. Natural gas arrives carrying methane, steam arrives carrying both heat and the oxygen needed to free hydrogen, and process air waits above the secondary reformer with the nitrogen we ultimately need. The mixer sets a steam-to-carbon ratio near three: enough steam to drive reforming and protect the catalyst from carbon, but not so much that the plant wastes energy heating water it does not need. This is the first quiet lesson of process design: a plant is already choosing its future at the inlet. A bad feed ratio does not stay at the mixer. It reappears later as catalyst damage, extra furnace duty, difficult separation, or lost production.`,
      spotlights: [
        { type: 'stream', id: 'S01' },
        { type: 'stream', id: 'S02' },
        { type: 'unit', id: 'M1' },
        { type: 'stream', id: 'S03' },
      ],
      visual: { kind: 'flow', note: 'Trace both feed lines into the mixer, then follow the mixed feed.' },
      music: { mood: 'building', intensity: 0.66 },
    },
    {
      id: 'make-hydrogen',
      purpose: 'transformation',
      ref: { type: 'unit', id: 'R1' },
      title: 'Breaking methane open',
      text: `Now the plant spends serious energy. Inside the primary reformer, methane and steam pass through catalyst-filled tubes while a furnace burns around them. The reforming reaction absorbs heat, so the plant must keep feeding the flame simply to keep the chemistry moving. At this design point the reformer duty is about ${duty} megawatts - the largest single thermal demand on the sheet. The hot gas then meets process air in the secondary reformer. A controlled amount of hydrogen burns, supplying heat for the remaining reforming while the air contributes nitrogen. This is the first great exchange in the story: burn a little valuable hydrogen now so the plant gains the temperature and nitrogen required to make far more ammonia later.`,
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
      title: 'Cleaning a gas the catalyst can trust',
      text: `The reformers made hydrogen, but they also left carbon monoxide, carbon dioxide, water, and traces of methane. None of those belong in the ammonia converter. First, two shift reactors turn carbon monoxide and steam into more hydrogen and carbon dioxide. The plant cools between the beds because the chemistry and the catalyst prefer different temperatures at different moments. A knockout drum drains condensed water. An amine system then captures carbon dioxide, and the methanator converts the last poisonous traces of carbon oxides into methane and water. Notice the pattern: every cleaning step solves one problem and creates the conditions for the next. Purification is not housekeeping after the important chemistry. Purification is what makes the important chemistry possible.`,
      spotlights: [
        { type: 'unit', id: 'R3' },
        { type: 'unit', id: 'R4' },
        { type: 'unit', id: 'A1' },
        { type: 'stream', id: 'S14' },
        { type: 'unit', id: 'R5' },
      ],
      visual: { kind: 'flow', note: 'Sweep through the purification train and briefly follow removed CO2.' },
      music: { mood: 'quiet', intensity: 0.5 },
    },
    {
      id: 'buy-pressure',
      purpose: 'pressure',
      ref: { type: 'unit', id: 'C1' },
      title: 'Buying leverage with pressure',
      text: `The gas is finally clean, but it is not yet persuasive. Ammonia formation reduces the number of gas molecules, so high pressure pushes equilibrium toward the product. The syngas compressor raises the make-up gas to roughly one hundred and fifty bar, spending about ${compressor} megawatts of shaft power at this operating point. Pressure is useful, never free. More pressure can improve conversion, but it also demands stronger vessels, heavier piping, and more compression. This compromise shaped the history of the Haber-Bosch process: chemistry supplied the possibility, while metallurgy and compression made industrial production real. The compressor is therefore not merely moving gas. It is purchasing chemical leverage, one costly bar at a time.`,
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
      title: 'The bargain inside the converter',
      text: `Here the plant finally performs the reaction named on the title block. Hydrogen and nitrogen meet an iron catalyst and release heat as ammonia forms. But the converter lives inside a contradiction. Higher temperature makes the reaction faster, while lower temperature favors more ammonia at equilibrium. Three catalyst beds negotiate that conflict. The gas reacts and heats up in one bed, then cooler gas trims the temperature before the next. Even after all this preparation, only about ${perPass} percent converts on one pass. That is not failure; it is the honest limit of the reaction. The design succeeds because it does not demand perfection from one encounter. It gives the unreacted gas another chance.`,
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
      title: 'The loop is patience made visible',
      text: `Cooling now does something a valve cannot: it changes phase. At high pressure the condensation train chills ammonia until it becomes liquid, while hydrogen and nitrogen remain mostly gaseous. The separator sends liquid product downward and returns the valuable gas overhead. A small purge deliberately removes argon and methane, because inert molecules would otherwise accumulate forever and slowly suffocate the loop. The circulator then drives the remaining gas around the long return line. Recycle flow is about ${recycle} times the fresh make-up flow. Follow that line across the bottom of the sheet: each lap offers another encounter with the catalyst, lifting overall conversion to about ${overall} percent without pretending the converter can defeat equilibrium in a single pass.`,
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
      title: 'One plant, one answer',
      text: `The product leaves here: about ${production} tonnes per day of liquid ammonia at roughly ${purity} percent purity by weight. Behind that single stream is the whole argument we have just followed - heat spent to free hydrogen, heat recovered before it escaped, contaminants removed to protect the catalyst, pressure purchased to shift equilibrium, cooling used to pull product away, and recycle used to turn modest per-pass conversion into a practical plant. The partial energy scope reported by this model is about ${energy} gigajoules per tonne. That number is not decoration; it is the bill for every compromise on the sheet. A flowsheet is a story written in matter and energy. When its balances close, every line has kept its promise.`,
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
    targetMinutes: [6, 8],
    wordCount,
    estimatedSeconds,
    steps,
  }, result, REFERENCE_LAYOUT);
}
