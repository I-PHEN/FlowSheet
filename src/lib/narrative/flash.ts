import type { PlantResult } from '@/lib/engine/types';
import { FLASH_LAYOUT } from '@/lib/flowsheet/flashLayout';
import type { NarrativeBeat, NarrativeScript } from './types';
import { FLASH_EXPLANATIONS } from './flashVisuals';
import { assertValidNarrative } from './validate';

const words = (text: string): number => text.trim().split(/\s+/).filter(Boolean).length;

function secondsFor(text: string): number {
  return Math.max(12, Math.round((words(text) / 130) * 60));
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

export function makeFlashNarrative(result: PlantResult): NarrativeScript {
  const k = result.kpis;
  const liquidTpd = k.liquidTpd ?? 0;
  const chillerDutyMW = k.chillerDutyMW ?? 0;
  const nh3Recovery = k.nh3Recovery ?? 0;
  const liquidPurity = k.liquidPurity ?? 0;

  const authoredBeats: AuthoredBeat[] = [
    {
      id: 'promise',
      purpose: 'promise',
      ref: { type: 'unit', id: 'FEED' },
      framing: 'fit',
      title: 'One stream becomes two',
      text: 'This beginner flowsheet takes a single compressed synthesis gas mixture and splits out pure liquid ammonia without any reaction. Cooling and phase equilibrium do all the separating work across three connected units. Everything in the big synthesis loop later starts right here.',
      spotlights: [
        { type: 'unit', id: 'FEED' },
        { type: 'unit', id: 'CHILL' },
        { type: 'unit', id: 'DRUM' },
        { type: 'stream', id: 'S04' },
      ],
      cues: [
        {
          id: 'promise-1',
          text: 'This beginner flowsheet takes a single compressed synthesis gas mixture and splits out pure liquid ammonia without any reaction.',
          focus: [{ type: 'unit', id: 'FEED' }, { type: 'stream', id: 'S01' }],
          camera: 'fit',
          musicIntensity: 0.52,
        },
        {
          id: 'promise-2',
          text: 'Cooling and phase equilibrium do all the separating work across three connected units.',
          focus: [{ type: 'unit', id: 'CHILL' }, { type: 'unit', id: 'DRUM' }],
          camera: 'fit',
          musicIntensity: 0.56,
        },
        {
          id: 'promise-3',
          text: 'Everything in the big synthesis loop later starts right here.',
          focus: [{ type: 'stream', id: 'S04' }],
          camera: 'fit',
          musicIntensity: 0.60,
        },
      ],
      metrics: [
        {
          key: 'liquidTpd',
          label: 'LIQUID AMMONIA',
          raw: liquidTpd,
          display: `${liquidTpd.toFixed(1)} t/d`,
        },
      ],
      visual: { kind: 'sheet', note: 'Open wide across the three-unit flash flowsheet.' },
      music: { mood: 'quiet', intensity: 0.55 },
    },
    {
      id: 'feed-contract',
      purpose: 'feed',
      ref: { type: 'unit', id: 'FEED' },
      framing: 'unit',
      title: 'The battery-limit feed',
      text: 'Synthesis gas arrives at thirty degrees Celsius and one hundred forty bar carrying hydrogen, nitrogen, inerts, and ammonia vapor. At this high pressure and temperature, the mixture is still completely single-phase gas. Stream one carries every molecule forward into thermal conditioning.',
      spotlights: [
        { type: 'unit', id: 'FEED' },
        { type: 'stream', id: 'S01' },
      ],
      cues: [
        {
          id: 'feed-contract-1',
          text: 'Synthesis gas arrives at thirty degrees Celsius and one hundred forty bar carrying hydrogen, nitrogen, inerts, and ammonia vapor.',
          focus: [{ type: 'unit', id: 'FEED' }],
          camera: 'focus',
          musicIntensity: 0.60,
        },
        {
          id: 'feed-contract-2',
          text: 'At this high pressure and temperature, the mixture is still completely single-phase gas.',
          focus: [{ type: 'unit', id: 'FEED' }],
          camera: 'focus',
          musicIntensity: 0.62,
        },
        {
          id: 'feed-contract-3',
          text: 'Stream one carries every molecule forward into thermal conditioning.',
          focus: [{ type: 'stream', id: 'S01' }],
          camera: 'focus',
          musicIntensity: 0.64,
        },
      ],
      visual: { kind: 'flow', note: 'Inspect incoming gas entering stream one.' },
      music: { mood: 'building', intensity: 0.62 },
    },
    {
      id: 'chilling-step',
      purpose: 'transformation',
      ref: { type: 'unit', id: 'CHILL' },
      framing: 'unit',
      title: 'Cold enough to rain',
      text: 'The refrigerated chiller pulls heat from the gas until the outlet drops to minus twenty degrees Celsius. As thermal energy leaves, ammonia crosses its dew point and forms a two-phase mist ready to settle. Refrigeration is never free, and every megawatt of duty appears on the scorecard.',
      spotlights: [
        { type: 'unit', id: 'CHILL' },
        { type: 'stream', id: 'S02' },
      ],
      cues: [
        {
          id: 'chilling-step-1',
          text: 'The refrigerated chiller pulls heat from the gas until the outlet drops to minus twenty degrees Celsius.',
          focus: [{ type: 'unit', id: 'CHILL' }],
          camera: 'focus',
          musicIntensity: 0.70,
        },
        {
          id: 'chilling-step-2',
          text: 'As thermal energy leaves, ammonia crosses its dew point and forms a two-phase mist ready to settle.',
          focus: [{ type: 'unit', id: 'CHILL' }],
          camera: 'focus',
          musicIntensity: 0.74,
        },
        {
          id: 'chilling-step-3',
          text: 'Refrigeration is never free, and every megawatt of duty appears on the scorecard.',
          focus: [{ type: 'stream', id: 'S02' }],
          camera: 'focus',
          musicIntensity: 0.76,
        },
      ],
      metrics: [
        {
          key: 'chillerDutyMW',
          label: 'CHILLER DUTY',
          raw: chillerDutyMW,
          display: `${chillerDutyMW.toFixed(2)} MW`,
        },
      ],
      visual: { kind: 'unit', note: 'Zoom onto the chiller condensing ammonia out of the gas.' },
      music: { mood: 'tense', intensity: 0.74 },
    },
    {
      id: 'equilibrium-split',
      purpose: 'purification',
      ref: { type: 'unit', id: 'DRUM' },
      framing: 'unit',
      title: 'The phase split inside the drum',
      text: 'Inside the vertical flash drum, the cold two-phase stream slows down so gravity can separate gas from liquid. Light hydrogen and nitrogen escape out the overhead vapor pipe while heavy liquid ammonia drains from the boot. Nothing reacts here, because volatility differences alone complete the separation.',
      spotlights: [
        { type: 'unit', id: 'DRUM' },
        { type: 'stream', id: 'S03' },
        { type: 'stream', id: 'S04' },
      ],
      cues: [
        {
          id: 'equilibrium-split-1',
          text: 'Inside the vertical flash drum, the cold two-phase stream slows down so gravity can separate gas from liquid.',
          focus: [{ type: 'unit', id: 'DRUM' }],
          camera: 'focus',
          musicIntensity: 0.78,
        },
        {
          id: 'equilibrium-split-2',
          text: 'Light hydrogen and nitrogen escape out the overhead vapor pipe while heavy liquid ammonia drains from the boot.',
          focus: [{ type: 'stream', id: 'S03' }],
          camera: 'focus',
          musicIntensity: 0.80,
        },
        {
          id: 'equilibrium-split-3',
          text: 'Nothing reacts here, because volatility differences alone complete the separation.',
          focus: [{ type: 'stream', id: 'S04' }],
          camera: 'focus',
          musicIntensity: 0.82,
        },
      ],
      metrics: [
        {
          key: 'nh3Recovery',
          label: 'NH3 RECOVERY',
          raw: nh3Recovery,
          display: `${(nh3Recovery * 100).toFixed(1)}%`,
          displayScale: 100,
        },
      ],
      visual: { kind: 'unit', note: 'Show vapor-liquid phase separation inside V-101.' },
      music: { mood: 'tense', intensity: 0.80 },
    },
    {
      id: 'payoff',
      purpose: 'payoff',
      ref: { type: 'stream', id: 'S04' },
      framing: 'fit',
      title: 'Pure liquid out, operate live',
      text: 'Stream four delivers high-purity liquid ammonia while stream three returns unreacted gas and dissolved inerts. Every composition and flow rate comes directly from Peng-Robinson vapor-liquid equilibrium. Switch to Operate mode whenever you are ready to sweep the chiller temperature and pressure yourself.',
      spotlights: [
        { type: 'stream', id: 'S03' },
        { type: 'stream', id: 'S04' },
        { type: 'unit', id: 'DRUM' },
      ],
      cues: [
        {
          id: 'payoff-1',
          text: 'Stream four delivers high-purity liquid ammonia while stream three returns unreacted gas and dissolved inerts.',
          focus: [{ type: 'stream', id: 'S04' }],
          camera: 'fit',
          musicIntensity: 0.68,
        },
        {
          id: 'payoff-2',
          text: 'Every composition and flow rate comes directly from Peng-Robinson vapor-liquid equilibrium.',
          focus: [{ type: 'unit', id: 'DRUM' }],
          camera: 'fit',
          musicIntensity: 0.62,
        },
        {
          id: 'payoff-3',
          text: 'Switch to Operate mode whenever you are ready to sweep the chiller temperature and pressure yourself.',
          focus: [{ type: 'unit', id: 'CHILL' }],
          camera: 'fit',
          musicIntensity: 0.56,
        },
      ],
      metrics: [
        {
          key: 'liquidPurity',
          label: 'LIQUID PURITY',
          raw: liquidPurity,
          display: `${(liquidPurity * 100).toFixed(1)}%`,
          displayScale: 100,
        },
      ],
      visual: { kind: 'product', note: 'Pull back wide across the solved Flash sheet.' },
      music: { mood: 'release', intensity: 0.60 },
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
      const explanation = FLASH_EXPLANATIONS[cue.id];
      return explanation ? { ...cue, explanation } : cue;
    }),
    estimatedSeconds: secondsFor(`${beat.title}. ${beat.text}`),
  }));

  const wordCount = steps.reduce((sum, beat) => sum + words(`${beat.title}. ${beat.text}`), 0);
  const estimatedSeconds = steps.reduce((sum, beat) => sum + beat.estimatedSeconds, 0);

  return assertValidNarrative(
    {
      id: 'flash-documentary',
      chip: 'Walk me through it',
      title: 'One stream becomes two',
      mode: 'documentary',
      targetMinutes: [1.5, 2.5],
      wordCount,
      estimatedSeconds,
      steps,
    },
    result,
    FLASH_LAYOUT,
  );
}
