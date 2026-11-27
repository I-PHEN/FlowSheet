import type { ExplanationInstruction } from './visuals/types';

export const FLASH_EXPLANATIONS: Record<string, ExplanationInstruction> = {
  'promise-1': {
    preset: 'process-overview',
    anchor: { type: 'unit', id: 'FEED' },
    refs: [
      { type: 'stream', id: 'S01' },
      { type: 'stream', id: 'S02' },
      { type: 'stream', id: 'S03' },
      { type: 'stream', id: 'S04' },
    ],
    species: ['H2', 'N2', 'NH3'],
  },
  'promise-2': {
    preset: 'process-overview',
    anchor: { type: 'unit', id: 'DRUM' },
    refs: [{ type: 'stream', id: 'S02' }, { type: 'stream', id: 'S04' }],
    species: ['NH3'],
  },
  'promise-3': {
    preset: 'metric-payoff',
    anchor: { type: 'unit', id: 'DRUM' },
    metricIds: ['liquidTpd'],
  },

  'feed-contract-1': {
    preset: 'mixing-ratio',
    anchor: { type: 'unit', id: 'FEED' },
    refs: [{ type: 'stream', id: 'S01' }],
    species: ['H2', 'N2', 'NH3'],
    label: '3:1 SYNGAS + NH3',
  },
  'feed-contract-2': {
    preset: 'compression',
    anchor: { type: 'unit', id: 'FEED' },
    refs: [{ type: 'stream', id: 'S01' }],
    label: '140 bar · GAS',
  },
  'feed-contract-3': {
    preset: 'process-overview',
    anchor: { type: 'stream', id: 'S01' },
    refs: [{ type: 'stream', id: 'S01' }],
    species: ['H2', 'N2', 'NH3'],
  },

  'chilling-step-1': {
    preset: 'phase-separation',
    anchor: { type: 'unit', id: 'CHILL' },
    refs: [{ type: 'stream', id: 'S01' }, { type: 'stream', id: 'S02' }],
    species: ['VAPOR', 'NH3 DROP'],
    label: 'SUBCOOL TO −20 °C',
  },
  'chilling-step-2': {
    preset: 'metric-payoff',
    anchor: { type: 'unit', id: 'CHILL' },
    metricIds: ['chillerDutyMW'],
  },
  'chilling-step-3': {
    preset: 'process-overview',
    anchor: { type: 'unit', id: 'CHILL' },
    refs: [{ type: 'stream', id: 'S02' }],
    species: ['NH3', 'H2'],
  },

  'equilibrium-split-1': {
    preset: 'phase-separation',
    anchor: { type: 'unit', id: 'DRUM' },
    refs: [
      { type: 'stream', id: 'S02' },
      { type: 'stream', id: 'S03' },
      { type: 'stream', id: 'S04' },
    ],
    species: ['H2 + N2', 'NH3'],
  },
  'equilibrium-split-2': {
    preset: 'process-overview',
    anchor: { type: 'unit', id: 'DRUM' },
    refs: [{ type: 'stream', id: 'S03' }],
    species: ['H2', 'N2'],
  },
  'equilibrium-split-3': {
    preset: 'metric-payoff',
    anchor: { type: 'unit', id: 'DRUM' },
    metricIds: ['nh3Recovery'],
  },

  'payoff-1': {
    preset: 'process-overview',
    anchor: { type: 'stream', id: 'S04' },
    refs: [
      { type: 'stream', id: 'S01' },
      { type: 'stream', id: 'S02' },
      { type: 'stream', id: 'S03' },
      { type: 'stream', id: 'S04' },
    ],
    species: ['NH3'],
  },
  'payoff-2': {
    preset: 'metric-payoff',
    anchor: { type: 'stream', id: 'S04' },
    metricIds: ['liquidPurity'],
  },
  'payoff-3': {
    preset: 'process-overview',
    anchor: { type: 'unit', id: 'DRUM' },
    refs: [{ type: 'stream', id: 'S03' }, { type: 'stream', id: 'S04' }],
  },
};
