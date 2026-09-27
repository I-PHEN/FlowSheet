import type { Focus } from '@/components/flowsheet/Diagram';
import { pointAt } from './geom';
import type { PlantLayout } from './layout';

export interface AnchorBox { x: number; y: number; w: number; h: number }

export function resolveStreamPath(layout: PlantLayout, focus: Focus): Array<[number, number]> | null {
  if (focus.type !== 'stream') return null;
  return layout.streams.find((stream) => stream.id === focus.id)?.pts ?? null;
}

export function resolveAnchorBox(layout: PlantLayout, focus: Focus): AnchorBox | null {
  if (focus.type === 'unit') {
    const unit = layout.units.find((item) => item.id === focus.id);
    return unit ? { x: unit.x, y: unit.y, w: unit.w, h: unit.h } : null;
  }
  const path = resolveStreamPath(layout, focus);
  if (!path?.length) return null;
  const midpoint = pointAt(path, 0.5);
  return { x: midpoint.x - 16, y: midpoint.y - 16, w: 32, h: 32 };
}

export function openSide(layout: PlantLayout, box: AnchorBox): 'left' | 'right' | 'above' {
  const left = box.x;
  const right = layout.canvas.w - box.x - box.w;
  if (Math.max(left, right) < 240) return 'above';
  return left >= right ? 'left' : 'right';
}
