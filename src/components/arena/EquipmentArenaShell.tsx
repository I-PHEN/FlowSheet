'use client';

import { useSyncExternalStore, type ReactNode } from 'react';
import { Box, Crosshair, Flag, Laptop, X } from 'lucide-react';
import { C } from '@/lib/design/tokens';
import type { ProbePin } from '@/lib/three/probe';
import type { CameraPreset } from '@/lib/three/types';
import { ArenaBottomDock } from './ArenaBottomDock';
import { ArenaHeader, type ArenaHeaderProps } from './ArenaHeader';
import { ProbeReadingsPanel } from './ProbeReadingsPanel';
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
  captionSlot?: ReactNode;
  phaseLegendSlot?: ReactNode;
  copilotSlot?: ReactNode;
  cameraPresets: CameraPreset[];
  activePresetId: string;
  onSelectPreset: (presetId: string) => void;
  /** Spatial probe controls; omit to hide the Probe button. */
  probe?: {
    active: boolean;
    count: number;
    onToggle: () => void;
    onClear: () => void;
    /** e.g. "Click the column to drop a probe." */
    hint: string;
    pins: ProbePin[];
    onRemove: (id: string) => void;
    onAsk?: () => void;
  };
  /** Mission list and the active mission card. */
  missions?: {
    done: number;
    total: number;
    open: boolean;
    onToggle: () => void;
    panel: ReactNode;
  };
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
  captionSlot,
  phaseLegendSlot,
  copilotSlot,
  cameraPresets,
  activePresetId,
  onSelectPreset,
  probe,
  missions,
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
          belowBarSlot={
            !inspectorOpen && !headerProps.cinemaMode ? (
              <div className="pointer-events-none flex flex-col items-start gap-2">
                <div className="pointer-events-none flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onOpenInspector}
                    className="glass focus-ring hover-band pointer-events-auto hidden items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-semibold md:inline-flex"
                    style={{ color: C.textPrimary }}
                  >
                    <Box className="h-3.5 w-3.5" aria-hidden="true" />
                    Inspector
                  </button>
                  {probe && (
                    <button
                      type="button"
                      onClick={probe.onToggle}
                      aria-pressed={probe.active}
                      title="Drop pins on the equipment to read live values"
                      className="glass focus-ring hover-band pointer-events-auto inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-semibold"
                      style={{
                        color: probe.active ? C.accentPrimary : C.textPrimary,
                        boxShadow: probe.active ? `inset 0 0 0 1.5px ${C.accentPrimary}` : undefined,
                      }}
                    >
                      <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
                      {probe.active ? 'Probing' : 'Probe'}
                    </button>
                  )}
                  {missions && (
                    <button
                      type="button"
                      onClick={missions.onToggle}
                      aria-pressed={missions.open}
                      className="glass focus-ring hover-band pointer-events-auto inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-semibold"
                      style={{
                        color: missions.open ? C.accentPrimary : C.textPrimary,
                        boxShadow: missions.open ? `inset 0 0 0 1.5px ${C.accentPrimary}` : undefined,
                      }}
                    >
                      <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                      Missions
                      <span className="text-[12px] font-medium tabular-nums" style={{ color: C.textMuted }}>
                        {missions.done}/{missions.total}
                      </span>
                    </button>
                  )}
                  {probe && probe.count > 0 && (
                    <button
                      type="button"
                      onClick={probe.onClear}
                      className="glass focus-ring hover-band pointer-events-auto inline-flex items-center rounded-full px-3 py-2 text-[12.5px] font-medium"
                      style={{ color: C.textSecondary }}
                    >
                      Clear pins
                    </button>
                  )}
                </div>
                {missions?.open && missions.panel}
                {probe && (
                  <ProbeReadingsPanel
                    pins={probe.pins}
                    onRemove={probe.onRemove}
                    onAsk={probe.onAsk}
                    compact={Boolean(missions?.open)}
                  />
                )}
              </div>
            ) : undefined
          }
        />

        {probe?.active && !headerProps.cinemaMode && (
          <div className="pointer-events-none absolute inset-x-0 top-[152px] z-30 flex justify-center px-3 md:top-[76px]">
            <div
              className={`glass rounded-full px-3.5 py-1.5 text-center text-[12.5px] font-medium ${
                probe.count > 0 ? 'hidden md:block' : ''
              }`}
              style={{ color: C.textPrimary }}
              role="status"
            >
              {probe.count === 0
                ? probe.hint
                : probe.count === 1
                  ? 'Drop a second pin to compare the two spots.'
                  : 'A new pin replaces the oldest. Readings follow the controls live.'}
            </div>
          </div>
        )}

        {workbenchSlot}

        {inspectorSlot}

        <ArenaBottomDock
          drawerOpen={headerProps.drawerOpen}
          captionSlot={captionSlot}
          phaseLegendSlot={phaseLegendSlot}
          copilotSlot={copilotSlot}
          cameraPresets={cameraPresets}
          activePresetId={activePresetId}
          onSelectPreset={onSelectPreset}
        />
      </main>
    </div>
  );
}
