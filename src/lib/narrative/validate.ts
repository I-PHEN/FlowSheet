import type { PlantResult } from '@/lib/engine/types';
import type { PlantLayout } from '@/lib/flowsheet/layout';
import type { NarrativeScript } from './types';
import { expandExplanation, SUPPORTED_PRESETS } from './visuals/presets';

export type NarrativeIssueCode =
  | 'unknown-reference'
  | 'duplicate-purpose'
  | 'duplicate-text'
  | 'duration'
  | 'invalid-beat-duration'
  | 'invalid-metric-value'
  | 'metric-mismatch'
  | 'empty-beat'
  | 'story-shape'
  | 'missing-explanation'
  | 'unknown-visual-preset'
  | 'unknown-visual-reference'
  | 'unknown-visual-metric'
  | 'invalid-visual-intensity';

export interface NarrativeIssue {
  code: NarrativeIssueCode;
  beatId?: string;
  message: string;
}

export function validateNarrative(
  script: NarrativeScript,
  result: PlantResult,
  layout: PlantLayout,
): { ok: boolean; issues: NarrativeIssue[] } {
  const issues: NarrativeIssue[] = [];
  const units = new Set(layout.units.map((unit) => unit.id));
  const streams = new Set(layout.streams.map((stream) => stream.id));
  const purposes = new Set<string>();
  const texts = new Set<string>();

  if (script.id === 'reference-documentary' && script.steps.length !== 8) {
    issues.push({ code: 'story-shape', message: `the reference documentary must contain 8 beats, found ${script.steps.length}` });
  }

  for (const beat of script.steps) {
    if (!Number.isFinite(beat.estimatedSeconds) || beat.estimatedSeconds <= 0) {
      issues.push({ code: 'invalid-beat-duration', beatId: beat.id, message: `${beat.id} has invalid duration` });
    }
    if (!beat.title.trim() || beat.text.trim().length < 40 || beat.spotlights.length === 0) {
      issues.push({ code: 'empty-beat', beatId: beat.id, message: `${beat.id} is missing story or choreography content` });
    }
    if (purposes.has(beat.purpose)) {
      issues.push({ code: 'duplicate-purpose', beatId: beat.id, message: `${beat.purpose} is used more than once` });
    }
    purposes.add(beat.purpose);
    const normalized = beat.text.toLowerCase().replace(/\s+/g, ' ').trim();
    if (texts.has(normalized)) {
      issues.push({ code: 'duplicate-text', beatId: beat.id, message: `${beat.id} repeats an earlier narration` });
    }
    texts.add(normalized);

    if (beat.cues.length < 3 || beat.cues.map((cue) => cue.text).join(' ') !== beat.text) {
      issues.push({ code: 'story-shape', beatId: beat.id, message: `${beat.id} has an incomplete semantic cue track` });
    }
    if (script.id === 'reference-documentary' && !beat.cues.some((cue) => cue.explanation)) {
      issues.push({ code: 'missing-explanation', beatId: beat.id, message: `${beat.id} has no explanation cue` });
    }
    for (const ref of [beat.ref, ...beat.spotlights, ...beat.cues.flatMap((cue) => cue.focus)]) {
      const known = ref.type === 'unit' ? units.has(ref.id) : streams.has(ref.id);
      if (!known) {
        issues.push({ code: 'unknown-reference', beatId: beat.id, message: `${ref.type} ${ref.id} is not on the reference sheet` });
      }
    }
    const beatMetricIds = new Set((beat.metrics ?? []).map((metric) => String(metric.key)));
    for (const cue of beat.cues) {
      const instruction = cue.explanation;
      if (!instruction) continue;

      const knownPreset = SUPPORTED_PRESETS.includes(instruction.preset);
      if (!knownPreset) {
        issues.push({ code: 'unknown-visual-preset', beatId: beat.id, message: `${instruction.preset} is not a supported visual preset` });
      }
      for (const ref of [instruction.anchor, ...(instruction.refs ?? []), ...(instruction.purgeRef ? [instruction.purgeRef] : [])]) {
        const known = ref.type === 'unit' ? units.has(ref.id) : ref.type === 'stream' && streams.has(ref.id);
        if (!known) {
          issues.push({ code: 'unknown-visual-reference', beatId: beat.id, message: `${ref.type} ${ref.id} is not on the supplied layout` });
        }
      }
      for (const metricId of instruction.metricIds ?? []) {
        if (!beatMetricIds.has(metricId)) {
          issues.push({ code: 'unknown-visual-metric', beatId: beat.id, message: `${metricId} is not declared on ${beat.id}` });
        }
      }
      if (instruction.intensity !== undefined && (!Number.isFinite(instruction.intensity) || instruction.intensity < 0 || instruction.intensity > 1)) {
        issues.push({ code: 'invalid-visual-intensity', beatId: beat.id, message: `${beat.id} has visual intensity outside 0..1` });
      }
      if (knownPreset) expandExplanation(instruction);
    }
    for (const metric of beat.metrics ?? []) {
      const actual: unknown = Reflect.get(result.kpis, metric.key);
      if (!Number.isFinite(metric.raw)) {
        issues.push({ code: 'invalid-metric-value', beatId: beat.id, message: `${metric.key} has a nonfinite value` });
      }
      if (typeof actual !== 'number' || !Number.isFinite(actual) || !Number.isFinite(metric.raw) ||
        Math.abs(actual - metric.raw) > Math.max(1e-9, Math.abs(actual) * 1e-8)) {
        issues.push({ code: 'metric-mismatch', beatId: beat.id, message: `${metric.key} does not match the solved result` });
      }
      const visible = Number(metric.display.match(/-?\d+(?:\.\d+)?/)?.[0]);
      const scale = metric.displayScale ?? (['productPurityWt', 'perPassConv', 'overallConv'].includes(metric.key) ? 100 : 1);
      const expected = metric.raw * scale;
      if (!Number.isFinite(scale) || scale <= 0 || !Number.isFinite(expected) || !Number.isFinite(visible) ||
        Math.abs(visible - expected) > Math.max(0.11, Math.abs(expected) * 0.002)) {
        issues.push({ code: 'metric-mismatch', beatId: beat.id, message: `${metric.key} display does not match its solved value` });
      }
    }
  }

  if (!Number.isFinite(script.estimatedSeconds) || script.estimatedSeconds < 90 || script.estimatedSeconds > 150) {
    issues.push({ code: 'duration', message: `estimated runtime ${script.estimatedSeconds}s is outside 90-150 seconds` });
  }
  if (
    script.steps[0]?.purpose !== 'promise' ||
    script.steps.at(-1)?.purpose !== 'payoff' ||
    script.steps[0]?.framing !== 'fit' ||
    script.steps.at(-1)?.framing !== 'fit'
  ) {
    issues.push({ code: 'story-shape', message: 'the documentary must open with the promise and land wide on the payoff' });
  }

  return { ok: issues.length === 0, issues };
}

export function assertValidNarrative(
  script: NarrativeScript,
  result: PlantResult,
  layout: PlantLayout,
): NarrativeScript {
  const validation = validateNarrative(script, result, layout);
  if (!validation.ok) {
    throw new Error(`Narrative validation failed: ${validation.issues.map((issue) => issue.message).join('; ')}`);
  }
  return script;
}
