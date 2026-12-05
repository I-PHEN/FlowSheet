export type LabMode = 'guide' | 'lab' | 'autopsy' | 'quiz';

export type WorkbenchTab = 'operate' | 'mccabe' | 'hydraulics' | 'provenance';

export const TIER_STYLE = {
  literature: {
    label: 'Literature',
    color: 'var(--status-success)',
    bg: 'rgba(22, 101, 52, 0.12)',
    border: 'rgba(22, 101, 52, 0.28)',
  },
  eos_correlation: {
    label: 'PR-EOS / Corr',
    color: 'var(--status-running)',
    bg: 'rgba(42, 92, 148, 0.12)',
    border: 'rgba(42, 92, 148, 0.28)',
  },
  idealization: {
    label: 'Idealization',
    color: 'var(--status-warning)',
    bg: 'rgba(180, 83, 9, 0.12)',
    border: 'rgba(180, 83, 9, 0.28)',
  },
} as const;
