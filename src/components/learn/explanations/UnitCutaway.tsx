import { C } from '@/lib/design/tokens';
import { openSide, resolveAnchorBox, type AnchorBox } from '@/lib/flowsheet/explanationGeometry';
import type { PlantLayout } from '@/lib/flowsheet/layout';
import type { VisualPrimitive } from '@/lib/narrative/visuals/types';

type CutawayPrimitive = Extract<VisualPrimitive, { anchor: unknown }>;

interface Props {
  layout: PlantLayout;
  primitives: CutawayPrimitive[];
  view: { x: number; y: number; w: number; h: number };
  viewportPx: { width: number; height: number };
  scale: number;
  progress: number;
  reducedMotion: boolean;
}

function SymbolRow({ primitive, y, progress }: { primitive: CutawayPrimitive; y: number; progress: number }) {
  const species = 'species' in primitive ? primitive.species.slice(0, 2).join(' + ') : '';
  const fade = 0.35 + progress * 0.65;
  switch (primitive.kind) {
    case 'reaction':
      return <g transform={`translate(0 ${y})`}>
        <text x={0} y={0} fontSize={11} fontWeight={600} style={{ fill: C.ink }}>REACTION</text>
        <text x={-8 * progress} y={17} fontSize={9} opacity={1 - 0.65 * progress} style={{ fill: C.inkSoft }}>{species || 'FEED'}</text>
        <text x={67} y={17} fontSize={10} style={{ fill: C.ink }}>→</text>
        <text x={83 + 8 * (1 - progress)} y={17} fontSize={9} opacity={0.25 + 0.75 * progress} style={{ fill: C.gas }}>{primitive.products?.join(' + ') || 'OUT'}</text>
      </g>;
    case 'catalyst-beds':
      return <g transform={`translate(0 ${y})`}>
        <text x={0} y={0} fontSize={10} fontWeight={600} style={{ fill: C.ink }}>CATALYST</text>
        {[0, 1, 2].map((bed) => <g key={bed} transform={`translate(${bed * 43} 7)`}>
          <rect width={30} height={13} fill="none" strokeWidth={1.5} style={{ stroke: bed / 3 <= progress ? C.warn : C.inkFaint }} />
          <text x={2} y={10} fontSize={7} style={{ fill: C.ink }}>BED {bed + 1}</text>
          {bed < 2 && <text x={31} y={10} fontSize={9} style={{ fill: C.gas }}>↓</text>}
        </g>)}
        <text x={0} y={32} fontSize={8} style={{ fill: C.inkSoft }}>{species} → {primitive.products?.join(' + ') || 'OUT'}</text>
        <text x={95} y={32} fontSize={8} style={{ fill: C.gas }}>COOL</text>
      </g>;
    case 'heat':
      return <g transform={`translate(0 ${y})`} opacity={fade}>
        <text x={0} y={0} fontSize={11} fontWeight={600} style={{ fill: C.ink }}>HEAT {primitive.direction === 'in' ? 'IN' : 'OUT'}</text>
        {[0, 1, 2].map((i) => <line key={i} x1={i * 10} y1={12} x2={i * 10 + 6} y2={21} strokeWidth={2 + primitive.intensity} style={{ stroke: C.warn }} />)}
      </g>;
    case 'pressure':
      return <g transform={`translate(0 ${y})`}>
        <text x={0} y={0} fontSize={11} fontWeight={600} style={{ fill: C.ink }}>PRESSURE</text>
        <text x={75} y={0} fontSize={9} style={{ fill: C.gas }}>{primitive.label ?? ''}</text>
        <rect x={0} y={10} width={126} height={16} fill="none" strokeWidth={1} style={{ stroke: C.inkFaint }} />
        {[0, 1, 2, 3, 4].map((i) => <circle key={i} cx={8 + i * (27 - progress * 4)} cy={18} r={2.4} style={{ fill: C.gas }} />)}
        <path d={`M 0 32 H ${126 * progress}`} strokeWidth={2 + primitive.intensity} style={{ stroke: C.gas }} />
      </g>;
    case 'indicator':
      return <g transform={`translate(0 ${y})`} opacity={fade}>
        <text x={0} y={8} fontSize={11} fontWeight={600} style={{ fill: C.ink }}>{primitive.label}</text>
      </g>;
    case 'capture':
      return <g transform={`translate(0 ${y})`} opacity={fade}>
        <text x={0} y={0} fontSize={11} fontWeight={600} style={{ fill: C.ink }}>CAPTURE</text>
        <path d="M 0 15 H 24 L 19 10 M 24 15 L 19 20 M 24 15 L 43 24" fill="none" strokeWidth={1.5} style={{ stroke: C.utility }} />
        <text x={50} y={25} fontSize={9} style={{ fill: C.inkSoft }}>{species}</text>
      </g>;
    case 'phase-change':
      return <g transform={`translate(0 ${y})`} opacity={fade}>
        <text x={0} y={0} fontSize={11} fontWeight={600} style={{ fill: C.ink }}>PHASE SPLIT</text>
        <circle cx={6} cy={15} r={2} style={{ fill: C.gas }} />
        <circle cx={14} cy={12} r={2} style={{ fill: C.gas }} />
        <circle cx={22} cy={17} r={2} style={{ fill: C.gas }} />
        <path d="M 32 13 H 50 M 44 9 L 50 13 L 44 17 M 44 18 L 50 22 L 44 26" fill="none" strokeWidth={1.4} style={{ stroke: C.inkSoft }} />
        <text x={59} y={17} fontSize={9} style={{ fill: C.inkSoft }}>{primitive.species[0] ?? 'VAPOR'}</text>
        <text x={59} y={29} fontSize={9} style={{ fill: C.inkSoft }}>{primitive.species[1] ?? 'LIQUID'}</text>
      </g>;
  }
}

export function UnitCutaway({ layout, primitives, view, viewportPx, scale, progress, reducedMotion }: Props) {
  const groups = new Map<string, { box: AnchorBox; primitives: CutawayPrimitive[] }>();
  for (const primitive of primitives) {
    const box = resolveAnchorBox(layout, primitive.anchor);
    if (!box) continue;
    const key = `${primitive.anchor.type}:${primitive.anchor.id}`;
    const group = groups.get(key);
    if (group) group.primitives.push(primitive);
    else groups.set(key, { box, primitives: [primitive] });
  }
  if (groups.size === 0) return null;
  const visible = reducedMotion ? 1 : Math.max(0, Math.min(1, progress));
  const margin = 24;
  const safeBottomWorld = view.y + view.h - (76 / Math.max(1, viewportPx.height)) * view.h;
  return <g opacity={visible} aria-hidden="true">
    {[...groups].map(([key, { box, primitives: groupPrimitives }]) => {
      const side = openSide(layout, box);
      const width = 150 / scale;
      const height = (groupPrimitives.length * 46 + 8) / scale;
      const gap = 18 / scale;
      const minX = view.x + margin;
      const maxX = view.x + view.w - margin - width;
      const minY = view.y + margin;
      const maxY = safeBottomWorld - margin - height;
      if (maxX < minX || maxY < minY) return null;
      const sideY = Math.max(minY, Math.min(box.y + box.h / 2 - height / 2, maxY));
      const sideOrder = side === 'left' ? ['left', 'right'] : ['right', 'left'];
      const sideX = sideOrder.map((choice) => choice === 'left'
        ? box.x - width - gap : box.x + box.w + gap).find((candidate) => candidate >= minX && candidate <= maxX);
      const aboveX = Math.max(minX, Math.min(box.x + box.w / 2 - width / 2, maxX));
      const aboveY = box.y - height - gap;
      const placement = sideX === undefined
        ? aboveY >= minY && aboveY <= maxY ? { x: aboveX, y: aboveY } : null
        : { x: sideX, y: sideY };
      if (!placement) return null;
      return <g key={key} data-explanation-cutaway="" transform={`translate(${placement.x} ${placement.y}) scale(${1 / scale})`}>
        <rect width={150} height={groupPrimitives.length * 46 + 8} fill={C.canvas} opacity={0.94} />
        <line x1={0} y1={0} x2={128} y2={0} strokeWidth={1} style={{ stroke: C.inkFaint }} />
        {groupPrimitives.map((primitive, index) => <SymbolRow key={index} primitive={primitive} y={18 + index * 46} progress={visible} />)}
      </g>;
    })}
  </g>;
}
