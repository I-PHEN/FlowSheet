'use client';

import { useMemo } from 'react';
import { PersistentStageViewport } from '@/components/three/PersistentStageProvider';
import { HERO_PRESETS_BY_FRAME, type HeroFrame, type StoryStepId } from '@/lib/cover/story';
import { BASELINE_PLANT_INPUT } from '@/lib/plant/schema';
import { resultToPlant3dStates, solvePlant } from '@/lib/plant/solver';
import { DEFAULT_OVERLAYS_3D, PLANT_BAY_MODEL_ENTRY } from '@/lib/three/types';

const HERO_OVERLAYS = { ...DEFAULT_OVERLAYS_3D, flowPath: true };

export interface HeroStageProps {
  step: StoryStepId;
  focusNonce: number;
  /** Camera framing that matches the current layout and screen shape. */
  frame: HeroFrame;
  paused: boolean;
  lowPower: boolean;
  onReady: () => void;
}

/**
 * Live connected-plant stage for the cover. Loaded lazily after first paint so
 * the plant solver and three.js never block the headline.
 */
export default function HeroStage({ step, focusNonce, frame, paused, lowPower, onReady }: HeroStageProps) {
  const result = useMemo(() => solvePlant(BASELINE_PLANT_INPUT), []);
  const plantState = useMemo(() => resultToPlant3dStates(result, step), [result, step]);

  return (
    <PersistentStageViewport
      model={PLANT_BAY_MODEL_ENTRY}
      preview
      paused={paused}
      hideDefaultLoader
      lowPower={lowPower}
      onReady={onReady}
      shellMode="cutaway"
      colorMode="temperature"
      overlays={HERO_OVERLAYS}
      plantState={plantState}
      cameraPresets={HERO_PRESETS_BY_FRAME[frame]}
      activePresetId={step}
      focusNonce={focusNonce}
    />
  );
}
