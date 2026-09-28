import type { Focus } from '@/components/flowsheet/Diagram';

export type DomainPreset =
  | 'process-overview'
  | 'mixing-ratio'
  | 'heated-reaction'
  | 'selective-removal'
  | 'compression'
  | 'catalyst-beds'
  | 'phase-separation'
  | 'recycle-purge'
  | 'metric-payoff';

export interface ExplanationInstruction {
  preset: DomainPreset;
  anchor: Focus;
  refs?: Focus[];
  species?: string[];
  products?: string[];
  metricIds?: string[];
  purgeRef?: Focus;
  direction?: 'forward' | 'reverse';
  intensity?: number;
  label?: string;
}

export type VisualPrimitive =
  | { kind: 'particle-flow'; refs: Focus[]; direction: 'forward' | 'reverse'; species: string[] }
  | { kind: 'reaction'; anchor: Focus; species: string[]; products?: string[]; intensity: number }
  | { kind: 'catalyst-beds'; anchor: Focus; species: string[]; products?: string[]; intensity: number }
  | { kind: 'heat'; anchor: Focus; direction: 'in' | 'out'; intensity: number }
  | { kind: 'pressure'; anchor: Focus; intensity: number; label?: string }
  | { kind: 'indicator'; anchor: Focus; label: string }
  | { kind: 'capture'; anchor: Focus; refs: Focus[]; species: string[] }
  | { kind: 'phase-change'; anchor: Focus; refs: Focus[]; species: string[] }
  | { kind: 'loop'; refs: Focus[]; purgeRef?: Focus }
  | { kind: 'metric'; anchor: Focus; metricId: string };

export interface ExplanationScene {
  anchor: Focus;
  label?: string;
  primitives: VisualPrimitive[];
}
