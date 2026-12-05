import type { CameraPreset } from '@/lib/three/types';

export function getHeatExchangerPresets(): CameraPreset[] {
  return [
    {
      id: 'overview',
      label: 'Overview',
      position: [2.25, 1.28, 2.32],
      target: [0, 0.64, 0],
      fov: 35,
    },
    {
      id: 'bundle',
      label: 'Tube Bundle',
      position: [1.18, 0.76, 1.52],
      target: [0, 0.64, 0.42],
      fov: 32,
    },
    {
      id: 'baffles',
      label: 'Baffles',
      position: [1.42, 0.68, -0.05],
      target: [0, 0.64, -0.05],
      fov: 30,
    },
    {
      id: 'bonnet',
      label: 'Front Head',
      position: [0.96, 0.74, 2.08],
      target: [0.02, 0.64, 1.32],
      fov: 30,
    },
    {
      id: 'nozzles',
      label: 'Shell Nozzles',
      position: [-2.15, 1.25, -2.05],
      target: [0, 0.56, 0],
      fov: 36,
    },
    {
      id: 'teardown',
      label: 'Teardown',
      position: [3.25, 1.72, 3.05],
      target: [0, 0.74, 0.35],
      fov: 38,
    },
  ];
}
