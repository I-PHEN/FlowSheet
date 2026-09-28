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
  const products = instruction.products;
  const direction = instruction.direction ?? 'forward';
  const requested = instruction.intensity;
  const intensity = Math.max(0, Math.min(1, requested === undefined || !Number.isFinite(requested) ? 1 : requested));
  const metrics: VisualPrimitive[] = (instruction.metricIds ?? []).map((metricId) => ({ kind: 'metric', anchor, metricId }));
  const flow: VisualPrimitive = { kind: 'particle-flow', refs, direction, species };
  let primitives: VisualPrimitive[];

  switch (instruction.preset) {
    case 'process-overview':
      primitives = [flow, ...metrics];
      break;
    case 'mixing-ratio':
      primitives = [flow, ...(label ? [{ kind: 'indicator' as const, anchor, label }] : []), ...metrics];
      break;
    case 'heated-reaction':
      primitives = [
        { kind: 'heat', anchor, direction: 'in', intensity },
        { kind: 'reaction', anchor, species, ...(products ? { products } : {}), intensity },
        flow,
      ];
      break;
    case 'selective-removal':
      primitives = [flow, { kind: 'capture', anchor, refs, species }];
      break;
    case 'compression':
      primitives = [{ kind: 'pressure', anchor, intensity, ...(label ? { label } : {}) }, ...metrics];
      break;
    case 'catalyst-beds':
      primitives = [
        { kind: 'catalyst-beds', anchor, species, ...(products ? { products } : {}), intensity },
        { kind: 'heat', anchor, direction: 'out', intensity },
        ...metrics,
      ];
      break;
    case 'phase-separation':
      primitives = [{ kind: 'phase-change', anchor, refs, species }, flow, ...metrics];
      break;
    case 'recycle-purge':
      primitives = [{ kind: 'loop', refs, ...(instruction.purgeRef ? { purgeRef: instruction.purgeRef } : {}) },
        ...(label ? [{ kind: 'indicator' as const, anchor, label }] : []), flow, ...metrics];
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
