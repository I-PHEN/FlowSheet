import type { Focus } from '@/components/flowsheet/Diagram';
import { toSpoken } from '@/lib/audio/spoken';
import type { NarrativeBeat, NarrativeCue } from './types';

export interface NarrativeCueWindow extends NarrativeCue {
  start: number;
  end: number;
}

export interface ActiveCueState {
  cue: NarrativeCueWindow;
  cueProgress: number;
}

const spokenWords = (text: string): number =>
  Math.max(1, toSpoken(text).trim().split(/\s+/).filter(Boolean).length);

/** Map the authored cue list onto the exact 0..1 narration clock. */
export function buildCueTimeline(beat: NarrativeBeat): NarrativeCueWindow[] {
  if (!beat.cues.length) return [];
  const weights = beat.cues.map((cue, index) =>
    spokenWords(cue.text) + (index === 0 ? spokenWords(beat.title) : 0),
  );
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let cursor = 0;
  return beat.cues.map((cue, index) => {
    const start = cursor / total;
    cursor += weights[index];
    return { ...cue, start, end: index === beat.cues.length - 1 ? 1 : cursor / total };
  });
}

export function resolveActiveCue(beat: NarrativeBeat, progress: number): ActiveCueState | null {
  const p = Math.max(0, Math.min(1, progress));
  const timeline = buildCueTimeline(beat);
  const cue = timeline.find((item) => p >= item.start && (p < item.end || item.end === 1)) ?? timeline.at(-1);
  if (!cue) return null;
  return { cue, cueProgress: Math.max(0, Math.min(1, (p - cue.start) / (cue.end - cue.start))) };
}

export function activeNarrativeCue(beat: NarrativeBeat, progress: number): NarrativeCueWindow | null {
  return resolveActiveCue(beat, progress)?.cue ?? null;
}

export function activeSpotlights(beat: NarrativeBeat, progress: number): Focus[] {
  return activeNarrativeCue(beat, progress)?.focus ?? beat.spotlights;
}
