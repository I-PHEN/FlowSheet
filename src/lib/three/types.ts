/**
 * Shared types for FlowSheet's interactive 3D educational equipment viewer.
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

export interface Distill3dState {
  stages: number;
  feedStage: number;
  reflux: number;
  rmin: number;
  pinched: boolean;
  xD: number;
  xB: number;
  Vbar: number;
  L: number;
  QcMW: number;
  QrMW: number;
  stageX: number[];
  stageT: number[];
  heaterTC?: number;
  feedBenzene?: number;
}
