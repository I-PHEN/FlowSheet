/**
 * Shared types for ProcessX's interactive 3D distillation column viewer.
 */

export type ShellMode = 'assembled' | 'cutaway' | 'glass';

export type ColorMode3D = 'realistic' | 'composition' | 'temperature';

export interface CameraPreset {
  id: string;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
  fov?: number;
}

export interface EquipmentPart3D {
  id: string;
  tag: string;
  title: string;
  summary: string;
  detail: string;
  equation?: string;
  presetId?: string;
}

export interface StageOverlays3D {
  flowPath: boolean;
  heatPath: boolean;
  isolate: boolean;
  explode: number; // 0..1 continuous 3-stage CAD teardown
}

export const DEFAULT_OVERLAYS_3D: StageOverlays3D = {
  flowPath: false,
  heatPath: false,
  isolate: false,
  explode: 0,
};

export interface ModelEntry {
  id: string;
  src?: string;
  component?: 'distillation-column';
  title: string;
  blurb: string;
  credit: string;
  dims: [number, number, number];
  cutaway?: boolean;
  cutawayCaption: string;
}

export const DISTILLATION_MODEL_ENTRY: ModelEntry = {
  id: 'distillation-column',
  component: 'distillation-column',
  title: 'Sieve-Tray Distillation Assembly (T-101 · E-102 · V-101 · E-103)',
  blurb:
    'A complete staged benzene–toluene separation system. Vapor rises through perforated sieve trays while reflux cascades over outlet weirs and downcomer aprons, coupled to overhead condenser E-102, reflux drum V-101, and TEMA-K kettle reboiler E-103.',
  credit: 'Procedural PBR distillation assembly · Slate-Petrol cladding · live PR-EOS / McCabe–Thiele stage state',
  dims: [3.15, 5.85, 1.85],
  cutaway: true,
  cutawayCaption: 'SECTIONED · SIEVE TRAYS · DOWNCOMERS · OVERHEAD CONDENSER · KETTLE REBOILER',
};

export interface Distill3dState {
  stages: number;
  feedStage: number;
  reflux: number;
  rmin: number;
  pinched: boolean;
  xD: number;
  xB: number;
  V: number;
  L: number;
  Vbar: number;
  Lbar: number;
  QcMW: number;
  QrMW: number;
  stageX: number[];
  stageY: number[];
  stageTempC: number[];
  heaterTC?: number;
  feedBenzene?: number;
}
