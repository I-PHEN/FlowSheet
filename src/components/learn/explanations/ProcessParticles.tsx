import type { Focus } from '@/components/flowsheet/Diagram';
import { C } from '@/lib/design/tokens';
import { pointAt } from '@/lib/flowsheet/geom';
import { resolveStreamPath } from '@/lib/flowsheet/explanationGeometry';
import type { PlantLayout } from '@/lib/flowsheet/layout';

interface Props {
  layout: PlantLayout;
  refs: Focus[];
  direction: 'forward' | 'reverse';
  progress: number;
  reducedMotion: boolean;
  color?: string;
}

export function ProcessParticles({ layout, refs, direction, progress, reducedMotion, color = C.gas }: Props) {
  const phase = Math.max(0, Math.min(1, progress));
  return <g aria-hidden="true">
    {refs.map((ref, refIndex) => {
      const path = resolveStreamPath(layout, ref);
      if (!path || path.length < 2) return null;
      const count = reducedMotion ? 3 : 5;
      return <g key={`${ref.type}:${ref.id}:${refIndex}`}>
        {Array.from({ length: count }, (_, index) => {
          const fraction = reducedMotion ? (index + 1) / 4 : (phase + index / count) % 1;
          const at = pointAt(path, direction === 'reverse' ? 1 - fraction : fraction);
          const angle = at.angle + (direction === 'reverse' ? Math.PI : 0);
          const wing = 5;
          const backX = at.x - Math.cos(angle) * wing;
          const backY = at.y - Math.sin(angle) * wing;
          return reducedMotion
            ? <path key={index} d={`M ${backX - Math.sin(angle) * 3} ${backY + Math.cos(angle) * 3} L ${at.x} ${at.y} L ${backX + Math.sin(angle) * 3} ${backY - Math.cos(angle) * 3}`} fill="none" strokeWidth={1.5} style={{ stroke: color }} />
            : <g key={index}>
                <circle cx={at.x} cy={at.y} r={2.7} style={{ fill: color }} />
                <path d={`M ${backX - Math.sin(angle) * 2} ${backY + Math.cos(angle) * 2} L ${at.x} ${at.y} L ${backX + Math.sin(angle) * 2} ${backY - Math.cos(angle) * 2}`} fill="none" strokeWidth={1} style={{ stroke: C.paper }} />
              </g>;
        })}
      </g>;
    })}
  </g>;
}
