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

/** A hold keeps the most recent camera edit, even when seeking directly into it. */
export function cameraAtProgress(beat: NarrativeBeat, progress: number):
  { kind: 'fit' } | { kind: 'fly'; ref: Focus } {
  const active = resolveActiveCue(beat, progress)?.cue;
  const cues = buildCueTimeline(beat);
  for (let i = cues.findIndex((cue) => cue.id === active?.id); i >= 0; i--) {
    const cue = cues[i];
    if (cue.camera === 'fit') return { kind: 'fit' };
    if (cue.camera === 'focus' && cue.focus[0]) return { kind: 'fly', ref: cue.focus[0] };
  }
  return beat.framing === 'fit' ? { kind: 'fit' } : { kind: 'fly', ref: beat.ref };
}
