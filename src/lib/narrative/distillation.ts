import type { PlantResult } from '@/lib/engine/types';
import { DISTILLATION_LAYOUT } from '@/lib/flowsheet/distillationLayout';
import type { NarrativeBeat, NarrativeCue, NarrativeScript } from './types';
import { DISTILLATION_EXPLANATIONS } from './distillationVisuals';
import { assertValidNarrative } from './validate';

const words = (text: string): number => text.trim().split(/\s+/).filter(Boolean).length;

function secondsFor(text: string): number {
  return Math.round((words(text) / 130) * 60);
}

function sentenceGroups(text: string, count: number): string[] {
  const sentences = text.split(/(?<=[.!?])\s+(?=[A-Z])/).map((sentence) => sentence.trim());
  const groups: string[] = [];
  for (let index = 0; index < count; index++) {
    const start = Math.floor((index * sentences.length) / count);
    const end = Math.floor(((index + 1) * sentences.length) / count);
    groups.push(sentences.slice(start, Math.max(start + 1, end)).join(' '));
  }
  return groups;
}

interface AuthoredBeat {
  id: string;
  purpose: NarrativeBeat['purpose'];
  ref: NarrativeBeat['ref'];
  framing?: 'fit' | 'unit';
  title: string;
  text: string;
  spotlights: NarrativeBeat['spotlights'];
  metrics?: NarrativeBeat['metrics'];
  visual?: NarrativeBeat['visual'];
  music: NarrativeBeat['music'];
  cues: Array<{
    id: string;
    text: string;
    focus: NarrativeBeat['spotlights'];
    camera: 'fit' | 'focus';
    musicIntensity: number;
  }>;
}

export function makeDistillationNarrative(result: PlantResult): NarrativeScript {
  const k = result.kpis;
  const production = (k.productionTpd ?? 0).toFixed(0);
  const purity = ((k.xD ?? 0.97) * 100).toFixed(1);
  const recovery = ((k.benzeneRecovery ?? 0.93) * 100).toFixed(1);
  const qVal = (k.q ?? 0.88).toFixed(2);
  const alphaVal = (k.alpha ?? 2.26).toFixed(2);
  const rminVal = (k.rmin ?? 1.71).toFixed(2);
  const condDuty = (k.condenserMW ?? 6.4).toFixed(1);
  const rebDuty = (k.reboilerMW ?? 6.0).toFixed(1);

  const authoredBeats: AuthoredBeat[] = [
    {
      id: 'promise',
      purpose: 'promise',
      ref: { type: 'unit', id: 'FEED' },
      framing: 'fit',
      title: 'The distillation challenge',
      text: `This flowsheet separates a liquid mixture of benzene and toluene into ninety-seven percent pure products. A single flash drum would barely separate liquids with boiling points thirty-one degrees apart. The tower stacks fourteen stages to multiply that difference into pure product.`,
      spotlights: [
        { type: 'unit', id: 'FEED' },
        { type: 'unit', id: 'COLUMN' },
        { type: 'stream', id: 'S03' },
      ],
      cues: [
        {
          id: 'promise-1',
          text: 'This flowsheet separates a liquid mixture of benzene and toluene into ninety-seven percent pure products.',
          focus: [{ type: 'unit', id: 'FEED' }],
          camera: 'fit',
          musicIntensity: 0.52,
        },
        {
          id: 'promise-2',
          text: 'A single flash drum would barely separate liquids with boiling points thirty-one degrees apart.',
          focus: [{ type: 'unit', id: 'COLUMN' }],
          camera: 'fit',
          musicIntensity: 0.56,
        },
        {
          id: 'promise-3',
          text: 'The tower stacks fourteen stages to multiply that difference into pure product.',
          focus: [{ type: 'stream', id: 'S03' }],
          camera: 'fit',
          musicIntensity: 0.60,
        },
      ],
      metrics: [
        {
          key: 'productionTpd',
          label: 'BENZENE DISTILLATE',
          raw: k.productionTpd,
          display: `${production} t/d`,
        },
      ],
      visual: { kind: 'sheet', note: 'Open wide on the entire distillation plant drawing.' },
      music: { mood: 'quiet', intensity: 0.56 },
    },
    {
      id: 'feed-conditioning',
      purpose: 'feed',
      ref: { type: 'unit', id: 'HEATER' },
      framing: 'unit',
      title: 'Thermal feed conditioning',
      text: `The feed preheater warms the incoming mixture to one hundred and three degrees Celsius. This sets the feed thermal condition q, delivering liquid right at its bubble point. Thermal conditioning protects the column from wasting stages on heating cold liquid.`,
      spotlights: [
        { type: 'unit', id: 'HEATER' },
        { type: 'stream', id: 'S02' },
        { type: 'unit', id: 'COLUMN' },
      ],
      cues: [
        {
          id: 'feed-conditioning-1',
          text: 'The feed preheater warms the incoming mixture to one hundred and three degrees Celsius.',
          focus: [{ type: 'unit', id: 'HEATER' }],
          camera: 'focus',
          musicIntensity: 0.62,
        },
        {
          id: 'feed-conditioning-2',
          text: 'This sets the feed thermal condition q, delivering liquid right at its bubble point.',
          focus: [{ type: 'stream', id: 'S02' }],
          camera: 'focus',
          musicIntensity: 0.66,
        },
        {
          id: 'feed-conditioning-3',
          text: 'Thermal conditioning protects the column from wasting stages on heating cold liquid.',
          focus: [{ type: 'unit', id: 'COLUMN' }],
          camera: 'focus',
          musicIntensity: 0.68,
        },
      ],
      metrics: [
        {
          key: 'q',
          label: 'FEED CONDITION q',
          raw: k.q ?? 0.88,
          display: `${qVal}`,
        },
      ],
      visual: { kind: 'flow', note: 'Trace from feed preheater to column inlet.' },
      music: { mood: 'building', intensity: 0.65 },
    },
    {
      id: 'staged-separation',
      purpose: 'transformation',
      ref: { type: 'unit', id: 'COLUMN' },
      framing: 'unit',
      title: 'Fourteen equilibrium stages',
      text: `Inside the column, vapor bubbles up through fourteen trays while condensed liquid trickles down. On each tray, light benzene vaporizes upward while heavy toluene condenses downward. This continuous countercurrent flash concentrates benzene in the rectifying section above the feed.`,
      spotlights: [
        { type: 'unit', id: 'COLUMN' },
        { type: 'stream', id: 'S05' },
      ],
      cues: [
        {
          id: 'staged-separation-1',
          text: 'Inside the column, vapor bubbles up through fourteen trays while condensed liquid trickles down.',
          focus: [{ type: 'unit', id: 'COLUMN' }],
          camera: 'focus',
          musicIntensity: 0.74,
        },
        {
          id: 'staged-separation-2',
          text: 'On each tray, light benzene vaporizes upward while heavy toluene condenses downward.',
          focus: [{ type: 'unit', id: 'COLUMN' }],
          camera: 'focus',
          musicIntensity: 0.78,
        },
        {
          id: 'staged-separation-3',
          text: 'This continuous countercurrent flash concentrates benzene in the rectifying section above the feed.',
          focus: [{ type: 'stream', id: 'S05' }],
          camera: 'focus',
          musicIntensity: 0.80,
        },
      ],
      metrics: [
        {
          key: 'alpha',
          label: 'VOLATILITY α (PR)',
          raw: k.alpha ?? 2.26,
          display: `${alphaVal}`,
        },
      ],
      visual: { kind: 'unit', note: 'Zoom into the distillation column to show vapor-liquid counterflow.' },
      music: { mood: 'tense', intensity: 0.78 },
    },
    {
      id: 'overhead-condenser',
      purpose: 'purification',
      ref: { type: 'unit', id: 'COND' },
      framing: 'unit',
      title: 'Total overhead condensation',
      text: `The condenser receives hot overhead vapor and cools it completely into saturated liquid. It removes about six megawatts of latent heat to liquefy every molecule. Without total condensation, overhead product cannot be pumped back as liquid reflux.`,
      spotlights: [
        { type: 'unit', id: 'COND' },
        { type: 'stream', id: 'S07' },
      ],
      cues: [
        {
          id: 'overhead-condenser-1',
          text: 'The condenser receives hot overhead vapor and cools it completely into saturated liquid.',
          focus: [{ type: 'unit', id: 'COND' }],
          camera: 'focus',
          musicIntensity: 0.60,
        },
        {
          id: 'overhead-condenser-2',
          text: 'It removes about six megawatts of latent heat to liquefy every molecule.',
          focus: [{ type: 'unit', id: 'COND' }],
          camera: 'focus',
          musicIntensity: 0.64,
        },
        {
          id: 'overhead-condenser-3',
          text: 'Without total condensation, overhead product cannot be pumped back as liquid reflux.',
          focus: [{ type: 'stream', id: 'S07' }],
          camera: 'focus',
          musicIntensity: 0.65,
        },
      ],
      metrics: [
        {
          key: 'condenserMW',
          label: 'CONDENSER DUTY',
          raw: k.condenserMW ?? 6.4,
          display: `${condDuty} MW`,
        },
      ],
      visual: { kind: 'flow', note: 'Follow overhead vapor into condenser and condensate into reflux drum.' },
      music: { mood: 'quiet', intensity: 0.62 },
    },
    {
      id: 'reflux-loop',
      purpose: 'recycle',
      ref: { type: 'unit', id: 'RDRUM' },
      framing: 'unit',
      title: 'The secret of reflux',
      text: `The reflux drum collects condensate and splits it between distillate product and reflux. Poured back onto the top tray, reflux washes down the ascending vapor to achieve ninety-seven percent purity. The reflux ratio R is the master control lever of every industrial tower.`,
      spotlights: [
        { type: 'unit', id: 'RDRUM' },
        { type: 'stream', id: 'S06' },
      ],
      cues: [
        {
          id: 'reflux-loop-1',
          text: 'The reflux drum collects condensate and splits it between distillate product and reflux.',
          focus: [{ type: 'unit', id: 'RDRUM' }],
          camera: 'focus',
          musicIntensity: 0.70,
        },
        {
          id: 'reflux-loop-2',
          text: 'Poured back onto the top tray, reflux washes down the ascending vapor to achieve ninety-seven percent purity.',
          focus: [{ type: 'stream', id: 'S06' }],
          camera: 'focus',
          musicIntensity: 0.74,
        },
        {
          id: 'reflux-loop-3',
          text: 'The reflux ratio R is the master control lever of every industrial tower.',
          focus: [{ type: 'unit', id: 'RDRUM' }],
          camera: 'focus',
          musicIntensity: 0.76,
        },
      ],
      metrics: [
        {
          key: 'rmin',
          label: 'MIN REFLUX Rmin',
          raw: k.rmin ?? 1.71,
          display: `${rminVal}`,
        },
      ],
      visual: { kind: 'loop', note: 'Highlight the reflux stream flowing back onto the top tray.' },
      music: { mood: 'building', intensity: 0.74 },
    },
    {
      id: 'reboiler-engine',
      purpose: 'reaction',
      ref: { type: 'unit', id: 'REB' },
      framing: 'unit',
      title: 'The reboiler engine',
      text: `At the bottom, the kettle reboiler boils part of the toluene-rich liquid into rising vapor. This boilup ascends through every tray, stripping out the last traces of benzene. Operating duties reflect the true thermodynamic cost of running the separation.`,
      spotlights: [
        { type: 'unit', id: 'REB' },
        { type: 'stream', id: 'S09' },
      ],
      cues: [
        {
          id: 'reboiler-engine-1',
          text: 'At the bottom, the kettle reboiler boils part of the toluene-rich liquid into rising vapor.',
          focus: [{ type: 'unit', id: 'REB' }],
          camera: 'focus',
          musicIntensity: 0.78,
        },
        {
          id: 'reboiler-engine-2',
          text: 'This boilup ascends through every tray, stripping out the last traces of benzene.',
          focus: [{ type: 'stream', id: 'S09' }],
          camera: 'focus',
          musicIntensity: 0.82,
        },
        {
          id: 'reboiler-engine-3',
          text: 'Operating duties reflect the true thermodynamic cost of running the separation.',
          focus: [{ type: 'unit', id: 'REB' }],
          camera: 'focus',
          musicIntensity: 0.84,
        },
      ],
      metrics: [
        {
          key: 'reboilerMW',
          label: 'REBOILER DUTY',
          raw: k.reboilerMW ?? 6.0,
          display: `${rebDuty} MW`,
        },
      ],
      visual: { kind: 'unit', note: 'Inspect the reboiler and rising boilup vapor entering the column base.' },
      music: { mood: 'tense', intensity: 0.82 },
    },
    {
      id: 'payoff',
      purpose: 'payoff',
      ref: { type: 'stream', id: 'S03' },
      framing: 'fit',
      title: 'Purity, recovery, and operate mode',
      text: `The plant delivers over four hundred tonnes per day of benzene at ninety-seven percent purity. Overall recovery captures over ninety-three percent of the incoming benzene with crisp element balance. Switch to Operate mode to feel the tower pinch, or inspect the equipment in three dimensions.`,
      spotlights: [
        { type: 'stream', id: 'S03' },
        { type: 'stream', id: 'S04' },
        { type: 'unit', id: 'COLUMN' },
      ],
      cues: [
        {
          id: 'payoff-1',
          text: 'The plant delivers over four hundred tonnes per day of benzene at ninety-seven percent purity.',
          focus: [{ type: 'stream', id: 'S03' }],
          camera: 'fit',
          musicIntensity: 0.65,
        },
        {
          id: 'payoff-2',
          text: 'Overall recovery captures over ninety-three percent of the incoming benzene with crisp element balance.',
          focus: [{ type: 'stream', id: 'S04' }],
          camera: 'fit',
          musicIntensity: 0.62,
        },
        {
          id: 'payoff-3',
          text: 'Switch to Operate mode to feel the tower pinch, or inspect the equipment in three dimensions.',
          focus: [{ type: 'unit', id: 'COLUMN' }],
          camera: 'fit',
          musicIntensity: 0.58,
        },
      ],
      metrics: [
        {
          key: 'xD',
          label: 'BENZENE PURITY',
          raw: k.xD ?? 0.97,
          display: `${purity}%`,
          displayScale: 100,
        },
        {
          key: 'benzeneRecovery',
          label: 'BENZENE RECOVERY',
          raw: k.benzeneRecovery ?? 0.93,
          display: `${recovery}%`,
          displayScale: 100,
        },
      ],
      visual: { kind: 'product', note: 'Land wide on both product streams and the full flowsheet.' },
      music: { mood: 'release', intensity: 0.65 },
    },
  ];

  const steps: NarrativeBeat[] = authoredBeats.map((beat) => ({
    id: beat.id,
    purpose: beat.purpose,
    ref: beat.ref,
    framing: beat.framing,
    title: beat.title,
    text: beat.text,
    spotlights: beat.spotlights,
    metrics: beat.metrics,
    visual: beat.visual,
    music: beat.music,
    cues: beat.cues.map((cue) => {
      const explanation = DISTILLATION_EXPLANATIONS[cue.id];
      return explanation ? { ...cue, explanation } : cue;
    }),
    estimatedSeconds: secondsFor(`${beat.title}. ${beat.text}`),
  }));

  const wordCount = steps.reduce((sum, beat) => sum + words(`${beat.title}. ${beat.text}`), 0);
  const estimatedSeconds = steps.reduce((sum, beat) => sum + beat.estimatedSeconds, 0);

  return assertValidNarrative(
    {
      id: 'distillation-documentary',
      chip: 'Walk me through it',
      title: 'How repeated flashes achieve ninety-seven percent purity',
      mode: 'documentary',
      targetMinutes: [1.5, 2.5],
      wordCount,
      estimatedSeconds,
      steps,
    },
    result,
    DISTILLATION_LAYOUT,
  );
}
