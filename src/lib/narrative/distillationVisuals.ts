import type { ExplanationInstruction } from './visuals/types';

export const DISTILLATION_EXPLANATIONS: Record<string, ExplanationInstruction> = {
  'promise-1': {
    preset: 'process-overview',
    anchor: { type: 'unit', id: 'FEED' },
    refs: [
      { type: 'stream', id: 'S01' },
      { type: 'stream', id: 'S02' },
      { type: 'stream', id: 'S03' },
      { type: 'stream', id: 'S04' },
    ],
    species: ['C6H6', 'C7H8'],
  },
  'promise-2': {
    preset: 'process-overview',
    anchor: { type: 'unit', id: 'COLUMN' },
    refs: [
      { type: 'stream', id: 'S02' },
      { type: 'stream', id: 'S05' },
      { type: 'stream', id: 'S06' },
      { type: 'stream', id: 'S09' },
      { type: 'stream', id: 'S08' },
    ],
    species: ['C6H6', 'C7H8'],
  },
  'promise-3': {
    preset: 'process-overview',
    anchor: { type: 'unit', id: 'COLUMN' },
    refs: [
      { type: 'stream', id: 'S03' },
      { type: 'stream', id: 'S04' },
    ],
    metricIds: ['productionTpd'],
  },

  'feed-conditioning-1': {
    preset: 'mixing-ratio',
    anchor: { type: 'unit', id: 'FEED' },
    refs: [{ type: 'stream', id: 'S01' }],
    species: ['C6H6', 'C7H8'],
    label: 'BINARY FEED',
  },
  'feed-conditioning-2': {
    preset: 'process-overview',
    anchor: { type: 'unit', id: 'HEATER' },
    refs: [{ type: 'stream', id: 'S01' }, { type: 'stream', id: 'S02' }],
    species: ['C6H6', 'C7H8'],
    label: 'PREHEATING TO 103 °C',
  },
  'feed-conditioning-3': {
    preset: 'metric-payoff',
    anchor: { type: 'unit', id: 'HEATER' },
    metricIds: ['q'],
  },

  'staged-separation-1': {
    preset: 'phase-separation',
    anchor: { type: 'unit', id: 'COLUMN' },
    refs: [
      { type: 'stream', id: 'S02' },
      { type: 'stream', id: 'S05' },
      { type: 'stream', id: 'S08' },
    ],
    species: ['C6H6', 'C7H8'],
  },
  'staged-separation-2': {
    preset: 'process-overview',
    anchor: { type: 'unit', id: 'COLUMN' },
    refs: [{ type: 'stream', id: 'S05' }, { type: 'stream', id: 'S06' }],
    species: ['C6H6'],
  },
  'staged-separation-3': {
    preset: 'metric-payoff',
    anchor: { type: 'unit', id: 'COLUMN' },
    metricIds: ['alpha'],
  },

  'overhead-condenser-1': {
    preset: 'phase-separation',
    anchor: { type: 'unit', id: 'COND' },
    refs: [{ type: 'stream', id: 'S05' }, { type: 'stream', id: 'S07' }],
    species: ['VAPOR', 'LIQUID'],
    label: 'TOTAL CONDENSATION',
  },
  'overhead-condenser-2': {
    preset: 'metric-payoff',
    anchor: { type: 'unit', id: 'COND' },
    metricIds: ['condenserMW'],
  },
  'overhead-condenser-3': {
    preset: 'process-overview',
    anchor: { type: 'unit', id: 'COND' },
    refs: [{ type: 'stream', id: 'S07' }],
    species: ['C6H6'],
  },

  'reflux-loop-1': {
    preset: 'recycle-purge',
    anchor: { type: 'unit', id: 'RDRUM' },
    refs: [
      { type: 'stream', id: 'S07' },
      { type: 'stream', id: 'S06' },
      { type: 'stream', id: 'S03' },
    ],
    purgeRef: { type: 'stream', id: 'S03' },
    label: 'REFLUX / PRODUCT',
  },
  'reflux-loop-2': {
    preset: 'process-overview',
    anchor: { type: 'unit', id: 'RDRUM' },
    refs: [{ type: 'stream', id: 'S06' }],
    species: ['C6H6'],
  },
  'reflux-loop-3': {
    preset: 'metric-payoff',
    anchor: { type: 'unit', id: 'RDRUM' },
    metricIds: ['rmin'],
  },

  'reboiler-engine-1': {
    preset: 'phase-separation',
    anchor: { type: 'unit', id: 'REB' },
    refs: [{ type: 'stream', id: 'S08' }, { type: 'stream', id: 'S09' }],
    species: ['VAPOR', 'LIQUID'],
    label: 'KETTLE BOILUP',
  },
  'reboiler-engine-2': {
    preset: 'metric-payoff',
    anchor: { type: 'unit', id: 'REB' },
    metricIds: ['reboilerMW'],
  },
  'reboiler-engine-3': {
    preset: 'process-overview',
    anchor: { type: 'unit', id: 'REB' },
    refs: [{ type: 'stream', id: 'S09' }],
    species: ['C7H8'],
  },

  'payoff-1': {
    preset: 'process-overview',
    anchor: { type: 'unit', id: 'COLUMN' },
    refs: [{ type: 'stream', id: 'S03' }, { type: 'stream', id: 'S04' }],
  },
  'payoff-2': {
    preset: 'metric-payoff',
    anchor: { type: 'unit', id: 'COLUMN' },
    metricIds: ['xD', 'benzeneRecovery'],
  },
  'payoff-3': {
    preset: 'process-overview',
    anchor: { type: 'unit', id: 'COLUMN' },
    refs: [
      { type: 'stream', id: 'S01' },
      { type: 'stream', id: 'S02' },
      { type: 'stream', id: 'S03' },
      { type: 'stream', id: 'S04' },
    ],
  },
};
