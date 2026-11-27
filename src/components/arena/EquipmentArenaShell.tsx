'use client';

import type { ReactNode } from 'react';
import { Box } from 'lucide-react';
import { C } from '@/lib/design/tokens';
import type { CameraPreset } from '@/lib/three/types';
import { ArenaBottomDock } from './ArenaBottomDock';
import { ArenaHeader, type ArenaHeaderProps } from './ArenaHeader';
import {
  ArenaPrincipleAidsBar,
  type ArenaPrincipleAidsBarProps,
} from './ArenaPrincipleAidsBar';

export interface EquipmentArenaShellProps {
  stageSlot: ReactNode;
  headerProps: ArenaHeaderProps;
  principleAidsProps: Omit<ArenaPrincipleAidsBarProps, 'drawerOpen'>;
  workbenchSlot: ReactNode;
  inspectorSlot: ReactNode;
  inspectorOpen: boolean;
  onOpenInspector: () => void;
  copilotSlot?: ReactNode;
  cameraPresets: CameraPreset[];
  activePresetId: string;
  onSelectPreset: (presetId: string) => void;
}

/**
 * ProcessX 5-Zone 3D Equipment Arena Shell.
 * Shared layout contract for Distillation (T-101), Shell & Tube (E-100), and WebXR bays.
 */
export function EquipmentArenaShell({
  stageSlot,
  headerProps,
  principleAidsProps,
  workbenchSlot,
  inspectorSlot,
  inspectorOpen,
  onOpenInspector,
  copilotSlot,
  cameraPresets,
  activePresetId,
  onSelectPreset,
}: EquipmentArenaShellProps) {
  return (
    <div className="relative flex h-dvh flex-col overflow-hidden" style={{ backgroundColor: C.bgBase }}>
      <main className="relative min-h-0 flex-1">
        {stageSlot}

        <ArenaHeader {...headerProps} />

        <ArenaPrincipleAidsBar {...principleAidsProps} drawerOpen={headerProps.drawerOpen} />

        {workbenchSlot}

        {inspectorSlot}

        {!inspectorOpen && (
          <div className="absolute left-3 top-[142px] z-20 flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenInspector}
              className="glass focus-ring hover-band inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 font-mono text-[10.5px] font-bold tracking-[0.1em]"
              style={{ color: C.textPrimary }}
            >
              <Box className="h-3.5 w-3.5" aria-hidden="true" />
              INSPECTOR
            </button>
          </div>
        )}

        <ArenaBottomDock
          drawerOpen={headerProps.drawerOpen}
          copilotSlot={copilotSlot}
          cameraPresets={cameraPresets}
          activePresetId={activePresetId}
          onSelectPreset={onSelectPreset}
        />
      </main>
    </div>
  );
}
