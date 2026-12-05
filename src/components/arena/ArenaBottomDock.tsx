'use client';

import type { ReactNode } from 'react';
import { C } from '@/lib/design/tokens';
import type { CameraPreset } from '@/lib/three/types';

export interface ArenaBottomDockProps {
  drawerOpen: boolean;
  captionSlot?: ReactNode;
  phaseLegendSlot?: ReactNode;
  copilotSlot?: ReactNode;
  cameraPresets: CameraPreset[];
  activePresetId: string;
  onSelectPreset: (presetId: string) => void;
}

/**
 * Canonical centered bottom dock across every ProcessX 3D equipment lab:
 * Optional blur-free Cinema Caption + Phase Legend + Voice-first Gibbs copilot stacked cleanly over Camera Preset Rail.
 */
export function ArenaBottomDock({
  drawerOpen,
  captionSlot,
  phaseLegendSlot,
  copilotSlot,
  cameraPresets,
  activePresetId,
  onSelectPreset,
}: ArenaBottomDockProps) {
  return (
    <div
      className={`pointer-events-none absolute bottom-3 left-3 z-30 flex flex-col items-center gap-1 ${
        drawerOpen ? 'md:right-[368px] xl:right-[388px]' : 'right-3'
      }`}
    >
      {captionSlot}
      {phaseLegendSlot}
      {copilotSlot}

      {cameraPresets.length > 0 && (
        <div
          className="glass no-scrollbar pointer-events-auto flex max-w-[calc(100vw-24px)] items-center overflow-x-auto rounded-full font-mono text-[9.5px] font-extrabold tracking-[0.06em] sm:text-[10px] sm:tracking-[0.08em]"
          role="group"
          aria-label="Camera presets"
        >
          {cameraPresets.map((p, idx) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelectPreset(p.id)}
              aria-pressed={activePresetId === p.id}
              className={`focus-ring shrink-0 whitespace-nowrap px-2.5 py-1 transition-colors sm:px-3 ${idx > 0 ? 'border-l' : ''}`}
              style={{
                borderColor: C.glassBorder,
                backgroundColor: activePresetId === p.id ? C.bgElevated : 'transparent',
                color: activePresetId === p.id ? C.textPrimary : C.textSecondary,
              }}
            >
              {p.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
