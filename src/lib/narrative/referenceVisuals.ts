import type { ExplanationInstruction } from './visuals/types';

export const REFERENCE_PURIFICATION_SPOTLIGHTS: ExplanationInstruction['anchor'][] = [
  { type: 'stream', id: 'S07' },
  { type: 'unit', id: 'R3' },
  { type: 'unit', id: 'R4' },
  { type: 'unit', id: 'V1' },
  { type: 'unit', id: 'A1' },
  { type: 'unit', id: 'R5' },
  { type: 'stream', id: 'S15' },
];

export const REFERENCE_EXPLANATIONS: Record<string, ExplanationInstruction> = {
  'promise-1': {
    preset: 'process-overview', anchor: { type: 'unit', id: 'M1' },
    refs: [
      { type: 'stream', id: 'S01' }, { type: 'stream', id: 'S02' },
      { type: 'stream', id: 'S24' }, { type: 'stream', id: 'S23' },
    ],
  },
  'promise-3': {
    preset: 'process-overview', anchor: { type: 'unit', id: 'M1' },
    refs: [{ type: 'stream', id: 'S01' }, { type: 'stream', id: 'S02' },
      { type: 'stream', id: 'S24' }, { type: 'stream', id: 'S23' }],
    metricIds: ['productionTpd'],
  },
  'feed-contract-1': {
    preset: 'mixing-ratio', anchor: { type: 'unit', id: 'M1' },
    refs: [{ type: 'stream', id: 'S01' }, { type: 'stream', id: 'S02' },
      { type: 'stream', id: 'S03' }],
    species: ['CH4', 'H2O'], label: 'MIXED FEED',
  },
  'feed-contract-2': {
    preset: 'heated-reaction', anchor: { type: 'unit', id: 'R1' },
    refs: [{ type: 'stream', id: 'S03' }, { type: 'stream', id: 'S04' }],
    species: ['CH4', 'H2O'], products: ['CO', 'H2'],
  },
  'feed-contract-3': {
    preset: 'process-overview', anchor: { type: 'unit', id: 'R2' },
    refs: [{ type: 'stream', id: 'S04' }], species: ['H2'],
  },
  'make-hydrogen-1': {
    preset: 'heated-reaction', anchor: { type: 'unit', id: 'R2' },
    refs: [{ type: 'stream', id: 'S04' }, { type: 'stream', id: 'S05' }, { type: 'stream', id: 'S06' }],
    species: ['H2', 'O2', 'N2'], products: ['H2O'],
  },
  'make-hydrogen-2': {
    preset: 'metric-payoff', anchor: { type: 'unit', id: 'R2' },
    metricIds: ['reformerDutyMW'],
  },
  'make-hydrogen-3': {
    preset: 'process-overview', anchor: { type: 'unit', id: 'R3' },
    refs: [{ type: 'stream', id: 'S06' }, { type: 'stream', id: 'S07' }], species: ['H2', 'N2'],
  },
  'protect-the-catalyst-1': {
    preset: 'selective-removal', anchor: { type: 'unit', id: 'R3' },
    refs: [{ type: 'stream', id: 'S07' }, { type: 'stream', id: 'S08' }],
    species: ['CO', 'H2O', 'CO2'],
  },
  'protect-the-catalyst-2': {
    preset: 'selective-removal', anchor: { type: 'unit', id: 'A1' },
    refs: [{ type: 'stream', id: 'S11' }, { type: 'stream', id: 'S14' }],
    species: ['CO', 'H2O', 'CO2'],
  },
  'protect-the-catalyst-3': {
    preset: 'selective-removal', anchor: { type: 'unit', id: 'R5' },
    refs: [{ type: 'stream', id: 'S13' }, { type: 'stream', id: 'S15' }],
    species: ['CO', 'CO2'],
  },
  'buy-pressure-2': {
    preset: 'compression', anchor: { type: 'unit', id: 'C1' },
    refs: [{ type: 'stream', id: 'S18' }],
    metricIds: ['syngasComprPowerMW'], label: '~150 bar',
  },
  'buy-pressure-3': {
    preset: 'process-overview', anchor: { type: 'unit', id: 'R6' },
    refs: [{ type: 'stream', id: 'S18' }, { type: 'stream', id: 'S20' }], species: ['H2', 'N2'],
  },
  'equilibrium-bargain-1': {
    preset: 'catalyst-beds', anchor: { type: 'unit', id: 'R6' },
    refs: [{ type: 'stream', id: 'S20' }, { type: 'stream', id: 'S21' }],
    species: ['H2', 'N2'], products: ['NH3'],
  },
  'equilibrium-bargain-3': {
    preset: 'catalyst-beds', anchor: { type: 'unit', id: 'R6' },
    refs: [{ type: 'stream', id: 'S20' }, { type: 'stream', id: 'S21' }],
    species: ['H2', 'N2'], products: ['NH3'], metricIds: ['perPassConv'],
  },
  'patience-made-visible-1': {
    preset: 'phase-separation', anchor: { type: 'unit', id: 'V3' },
    refs: [{ type: 'stream', id: 'S22' }, { type: 'stream', id: 'S24' }, { type: 'stream', id: 'S25' }],
    species: ['H2 + N2', 'NH3'],
  },
  'patience-made-visible-2': {
    preset: 'recycle-purge', anchor: { type: 'unit', id: 'SP1' },
    refs: [{ type: 'stream', id: 'S25' }, { type: 'stream', id: 'S26' }, { type: 'stream', id: 'S23' }],
    species: ['Ar', 'CH4', 'H2', 'N2'],
    purgeRef: { type: 'stream', id: 'S26' }, label: 'RECYCLE / PURGE',
  },
  'patience-made-visible-3': {
    preset: 'recycle-purge', anchor: { type: 'unit', id: 'C2' },
    refs: [{ type: 'stream', id: 'S25' }, { type: 'stream', id: 'S23' }],
    species: ['H2', 'N2'], metricIds: ['recycleMultiple', 'overallConv'],
  },
  'payoff-1': {
    preset: 'metric-payoff', anchor: { type: 'stream', id: 'S24' },
    metricIds: ['productionTpd', 'productPurityWt'],
  },
  'payoff-2': {
    preset: 'metric-payoff', anchor: { type: 'stream', id: 'S24' },
    metricIds: ['specificEnergyGJt'],
  },
  'payoff-3': {
    preset: 'process-overview', anchor: { type: 'stream', id: 'S24' },
    refs: [
      { type: 'stream', id: 'S04' }, { type: 'stream', id: 'S14' },
      { type: 'stream', id: 'S18' }, { type: 'stream', id: 'S24' },
      { type: 'stream', id: 'S23' },
    ],
  },
};
