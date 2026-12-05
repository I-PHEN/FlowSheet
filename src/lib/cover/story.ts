import type { CameraPreset } from '@/lib/three/types';

export type StoryStepId = 'overview' | 'r100' | 'e100' | 't101';

export const STORY_STEPS: StoryStepId[] = ['overview', 'r100', 'e100', 't101'];

/**
 * Hero camera poses for the full-bleed cover stage (1 world unit = 1 m, see
 * PLANT_BAY_MODEL_ENTRY). Wide screens keep each unit between ~45% and ~90% of
 * the width so the copy on the left and the step rail on the right stay clear.
 * Fitted with a projection search, then checked by screenshot at 1440×900.
 */
export const HERO_CAMERA_PRESETS: CameraPreset[] = [
  { id: 'overview', label: 'Full Plant', position: [-16.48, 6.87, 11.89], target: [-6.5, 3.0, 0], fov: 38 },
  { id: 'r100', label: 'R-100 Reactor', position: [-10.88, 3.18, 7.91], target: [-8.0, 2.0, 0], fov: 40 },
  { id: 'e100', label: 'E-100 Cooler', position: [-6.85, 3.71, 6.66], target: [-3.0, 1.5, 0], fov: 36 },
  { id: 't101', label: 'T-101 Column', position: [-1.14, 4.25, 10.0], target: [2.5, 2.75, 0], fov: 40 },
];

/**
 * Squarer landscape screens (iPad landscape, 4:3 and 5:4 monitors) give the copy
 * more of the width, so the units sit further right and a little smaller.
 */
export const HERO_CAMERA_PRESETS_NARROW: CameraPreset[] = [
  { id: 'overview', label: 'Full Plant', position: [-21.78, 8.07, 11.33], target: [-8.99, 3.73, 0], fov: 38 },
  { id: 'r100', label: 'R-100 Reactor', position: [-12.25, 4.03, 7.52], target: [-8.14, 2.21, 0], fov: 40 },
  { id: 'e100', label: 'E-100 Cooler', position: [-9.05, 3.43, 6.5], target: [-3.59, 1.58, 0], fov: 36 },
  { id: 't101', label: 'T-101 Column', position: [-2.8, 4.71, 9.25], target: [2.09, 2.87, 0], fov: 40 },
];

/**
 * Below the lg breakpoint the copy sits at the bottom of the screen, so these
 * poses put each unit in the top ~45% of a phone-shaped (390×844) frame.
 */
export const HERO_CAMERA_PRESETS_PORTRAIT: CameraPreset[] = [
  { id: 'overview', label: 'Full Plant', position: [-24.76, 11.32, 18.1], target: [-0.94, -4.67, 0], fov: 50 },
  { id: 'r100', label: 'R-100 Reactor', position: [-12.28, 0.67, 9.47], target: [-5.43, -0.14, 0], fov: 50 },
  { id: 'e100', label: 'E-100 Cooler', position: [-5.58, 1.99, 10.98], target: [-0.48, -1.3, 0], fov: 50 },
  { id: 't101', label: 'T-101 Column', position: [-3.51, 0.97, 12.86], target: [5.34, -0.12, 0], fov: 50 },
];

/** Which framing the cover uses; mirrors the poster media queries in globals.css. */
export type HeroFrame = 'wide' | 'narrow' | 'portrait';

export const HERO_FRAME_QUERIES = {
  portrait: '(max-width: 1023px)',
  narrow: '(min-width: 1024px) and (max-aspect-ratio: 3/2)',
} as const;

export const HERO_PRESETS_BY_FRAME: Record<HeroFrame, CameraPreset[]> = {
  wide: HERO_CAMERA_PRESETS,
  narrow: HERO_CAMERA_PRESETS_NARROW,
  portrait: HERO_CAMERA_PRESETS_PORTRAIT,
};

export interface CoverStats {
  conversionPct: number;
  reactorTempC: number;
  dutyKW: number;
  coolerOutC: number;
  pgKgH: number;
  floodPct: number;
}

export interface CoverCase {
  id: string;
  caseNumber: string;
  severity: 'critical' | 'high' | 'moderate';
  title: string;
  symptom: string;
}
