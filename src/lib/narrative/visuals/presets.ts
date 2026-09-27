import type { DomainPreset, ExplanationInstruction, ExplanationScene, VisualPrimitive } from './types';

export const SUPPORTED_PRESETS: readonly DomainPreset[] = [
  'process-overview',
  'mixing-ratio',
  'heated-reaction',
  'selective-removal',
  'compression',
  'catalyst-beds',
  'phase-separation',
  'recycle-purge',
  'metric-payoff',
];

export function expandExplanation(instruction: ExplanationInstruction): ExplanationScene {
  const { anchor, label } = instruction;
  const refs = instruction.refs ?? [];
  const species = instruction.species ?? [];
  const direction = instruction.direction ?? 'forward';
  const intensity = Math.max(0, Math.min(1, instruction.intensity ?? 1));
  const metrics: VisualPrimitive[] = (instruction.metricIds ?? []).map((metricId) => ({ kind: 'metric', anchor, metricId }));
  const flow: VisualPrimitive = { kind: 'particle-flow', refs, direction, species };
  let primitives: VisualPrimitive[];

  switch (instruction.preset) {
    case 'process-overview':
    case 'mixing-ratio':
      primitives = [flow, ...metrics];
      break;
    case 'heated-reaction':
      primitives = [
        { kind: 'heat', anchor, direction: 'in', intensity },
        { kind: 'reaction', anchor, species, intensity },
        flow,
      ];
      break;
    case 'selective-removal':
      primitives = [flow, { kind: 'capture', anchor, refs, species }];
      break;
    case 'compression':
      primitives = [{ kind: 'pressure', anchor, intensity }, ...metrics];
      break;
    case 'catalyst-beds':
      primitives = [
        { kind: 'reaction', anchor, species, intensity },
        { kind: 'heat', anchor, direction: 'out', intensity },
        ...metrics,
      ];
      break;
    case 'phase-separation':
      primitives = [{ kind: 'phase-change', anchor, refs, species }, flow];
      break;
    case 'recycle-purge':
      primitives = [{ kind: 'loop', refs }, flow, ...metrics];
      break;
    case 'metric-payoff':
      primitives = metrics;
      break;
    default: {
      const unhandled: never = instruction.preset;
      throw new Error(`Unsupported visual preset: ${unhandled}`);
    }
  }

  return { anchor, ...(label === undefined ? {} : { label }), primitives };
}
