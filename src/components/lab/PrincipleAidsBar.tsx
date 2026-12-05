'use client';

import { ArenaPrincipleAidsBar } from '@/components/arena/ArenaPrincipleAidsBar';
import type { ArenaColorOption, ArenaTeardownConfig } from '@/lib/arena/types';
import type { SpatialTarget } from '@/lib/three/spatialRegistry';
import type { ColorMode3D, ShellMode, StageOverlays3D } from '@/lib/three/types';

export const DISTILLATION_COLOR_OPTIONS: ArenaColorOption[] = [
  { id: 'realistic', label: 'REAL' },
  { id: 'composition', label: 'BENZENE %' },
  { id: 'temperature', label: 'TEMP °C' },
];

export const DISTILLATION_TEARDOWN_CONFIG: ArenaTeardownConfig = {
  title: '3-STAGE CAD TEARDOWN',
  stages: [
    { maxProgress: 0.05, label: 'Assembled' },
    { maxProgress: 0.38, label: 'Stage 1: Peel Catwalks' },
    { maxProgress: 0.72, label: 'Stage 2: Separate Auxiliaries' },
    { maxProgress: 1.0, label: 'Stage 3: Fan Out Sieve Trays' },
  ],
  presets: [
    { label: '0% CLOSE', value: 0 },
    { label: '55% AUX', value: 0.55 },
    { label: '100% ALL', value: 1.0 },
  ],
};

export interface PrincipleAidsBarProps {
  shellMode: ShellMode;
  onShellModeChange: (mode: ShellMode) => void;
  colorMode: ColorMode3D;
  onColorModeChange: (mode: ColorMode3D) => void;
  overlays: StageOverlays3D;
  onOverlaysChange: (next: StageOverlays3D) => void;
  hasSelectedPart: boolean;
  hasBaseline: boolean;
  viewingBaseline: boolean;
  onToggleViewingBaseline: () => void;
  drawerOpen?: boolean;
  spatialTargets?: SpatialTarget[];
  selectedPartId?: string | null;
  onSelectPart?: (partId: string) => void;
}

export function PrincipleAidsBar(props: PrincipleAidsBarProps) {
  return (
    <ArenaPrincipleAidsBar
      {...props}
      colorModeOptions={DISTILLATION_COLOR_OPTIONS}
      teardownConfig={DISTILLATION_TEARDOWN_CONFIG}
    />
  );
}
