import type { Focus } from '@/components/flowsheet/Diagram';
import type { Kpis } from '@/lib/engine/types';
import type { Tour, TourStep } from '@/lib/content/units';
import type { ExplanationInstruction } from './visuals/types';

export type StoryPurpose =
  | 'promise'
  | 'feed'
  | 'transformation'
  | 'purification'
  | 'pressure'
  | 'reaction'
  | 'recycle'
  | 'payoff';

export type NarrativeMetricKey = Extract<
  keyof Kpis,
  | 'productionTpd'
  | 'productPurityWt'
  | 'perPassConv'
  | 'overallConv'
  | 'recycleMultiple'
  | 'reformerDutyMW'
  | 'syngasComprPowerMW'
  | 'specificEnergyGJt'
>;

export interface NarrativeMetric {
  key: NarrativeMetricKey;
  label: string;
  raw: number;
  display: string;
}

/**
 * One semantic moment inside a narrated beat. The spoken text is still
 * generated as one audio file, but these cues give the picture an edit list:
 * as Orion reaches a thought, the camera, spotlight path, and music move with
 * that thought instead of following an unrelated timer.
 */
export interface NarrativeCue {
  id: string;
  text: string;
  focus: Focus[];
  camera: 'focus' | 'fit' | 'hold';
  musicIntensity?: number;
  explanation?: ExplanationInstruction;
}

export interface NarrativeBeat extends TourStep {
  id: string;
  purpose: StoryPurpose;
  spotlights: Focus[];
  cues: NarrativeCue[];
  metrics?: NarrativeMetric[];
  visual?: {
    kind: 'sheet' | 'flow' | 'unit' | 'loop' | 'product';
    note: string;
  };
  music: {
    mood: 'quiet' | 'building' | 'tense' | 'release';
    intensity: number;
  };
  estimatedSeconds: number;
}

export interface NarrativeScript extends Tour {
  mode: 'documentary';
  targetMinutes: [number, number];
  wordCount: number;
  estimatedSeconds: number;
  steps: NarrativeBeat[];
}

export function isNarrativeBeat(step: TourStep | undefined): step is NarrativeBeat {
  return Boolean(
    step &&
      'id' in step &&
      'purpose' in step &&
      'spotlights' in step &&
      Array.isArray((step as Partial<NarrativeBeat>).spotlights),
  );
}
