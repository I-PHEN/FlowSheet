'use client';

import { useSyncExternalStore, type ReactNode } from 'react';
import { Box, Laptop, X } from 'lucide-react';
import { C } from '@/lib/design/tokens';
import type { CameraPreset } from '@/lib/three/types';
import { ArenaBottomDock } from './ArenaBottomDock';
import { ArenaHeader, type ArenaHeaderProps } from './ArenaHeader';
import {
  ArenaPrincipleAidsBar,
  type ArenaPrincipleAidsBarProps,
} from './ArenaPrincipleAidsBar';

const LAPTOP_TIP_KEY = 'processx_laptop_tip_v1';
const tipListeners = new Set<() => void>();

function readLaptopTipDismissed(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.sessionStorage.getItem(LAPTOP_TIP_KEY) === '1';
  } catch {
    return false;
  }
}

function subscribeLaptopTip(cb: () => void): () => void {
  tipListeners.add(cb);
  return () => tipListeners.delete(cb);
}

function dismissLaptopTip(): void {
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(LAPTOP_TIP_KEY, '1');
    } catch {
      // ignore storage quirks
    }
  }
  tipListeners.forEach((cb) => cb());
}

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
  const tipDismissed = useSyncExternalStore(
    subscribeLaptopTip,
    readLaptopTipDismissed,
    () => true,
  );

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden" style={{ backgroundColor: C.bgBase }}>
      <main className="relative min-h-0 flex-1">
        {stageSlot}

        <ArenaHeader {...headerProps} />

        <ArenaPrincipleAidsBar
          {...principleAidsProps}
          drawerOpen={headerProps.drawerOpen}
          lowPower={headerProps.lowPower}
          onToggleLowPower={headerProps.onToggleLowPower}
          onOpenFeedback={headerProps.onOpenFeedback}
        />

        {!tipDismissed && (
          <div
            className="glass pointer-events-auto absolute right-3 top-[56px] z-20 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[9.5px] font-bold tracking-[0.06em] md:hidden"
            style={{ color: C.textSecondary }}
          >
            <Laptop className="h-3 w-3 shrink-0" style={{ color: C.accentPrimary }} aria-hidden="true" />
            <span>Best on laptop · Eco 3D</span>
            <button
              type="button"
              onClick={dismissLaptopTip}
              aria-label="Dismiss desktop recommendation tip"
              className="focus-ring rounded-full p-0.5"
              style={{ color: C.textMuted }}
            >
              <X className="h-2.5 w-2.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {workbenchSlot}

        {inspectorSlot}

        {!inspectorOpen && (
          <div className="pointer-events-none absolute left-3 top-[104px] z-20 hidden items-center gap-2 md:flex">
            <button
              type="button"
              onClick={onOpenInspector}
              className="glass focus-ring hover-band pointer-events-auto inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 font-mono text-[10.5px] font-bold tracking-[0.1em]"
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
