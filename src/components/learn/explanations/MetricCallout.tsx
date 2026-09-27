import { C } from '@/lib/design/tokens';
import type { AnchorBox } from '@/lib/flowsheet/explanationGeometry';
import type { NarrativeMetric } from '@/lib/narrative/types';

const REVEAL_AT = 0.72;

export function formatMetricAtProgress(display: string, progress: number): string {
  const p = Math.max(0, Math.min(1, progress));
  const matches = [...display.matchAll(/\d[\d,]*(?:\.\d+)?/g)];
  const match = matches.at(-1);
  if (!match || match.index === undefined) return p >= REVEAL_AT ? display : '';
  if (p === 1) return display;
  const number = Number(match[0].replaceAll(',', ''));
  if (!Number.isFinite(number)) return p >= REVEAL_AT ? display : '';
  const decimals = match[0].split('.')[1]?.length ?? 0;
  const eased = 1 - (1 - p) ** 3;
  const value = new Intl.NumberFormat('en-US', {
    useGrouping: match[0].includes(','), minimumFractionDigits: decimals, maximumFractionDigits: decimals,
  }).format(number * eased);
  return display.slice(0, match.index) + value + display.slice(match.index + match[0].length);
}

interface Props {
  box: AnchorBox;
  metricId: string;
  metrics: NarrativeMetric[];
  index: number;
  view: { x: number; y: number; w: number; h: number };
  viewportPx: { width: number; height: number };
  scale: number;
  progress: number;
  reducedMotion: boolean;
}

export function MetricCallout({ box, metricId, metrics, index, view, viewportPx, scale, progress, reducedMotion }: Props) {
  const metric = metrics.find((item) => String(item.key) === metricId);
  if (!metric) return null;
  const value = formatMetricAtProgress(metric.display, reducedMotion ? 1 : progress);
  if (!value) return null;
  const pad = 12 / scale;
  const safeBottomWorld = view.y + view.h - (76 / Math.max(1, viewportPx.height)) * view.h;
  const maxX = view.x + view.w - 170 / scale - pad;
  const maxY = safeBottomWorld - 24 / scale;
  if (maxX < view.x + pad || maxY < view.y + 28 / scale) return null;
  const x = Math.max(view.x + pad, Math.min(box.x + box.w / 2, maxX));
  const y = Math.max(view.y + 28 / scale, Math.min(box.y - 18 / scale - index * 42 / scale, maxY));
  return <g transform={`translate(${x} ${y}) scale(${1 / scale})`} aria-label={`${metric.label}: ${value}`}>
    <line x1={0} y1={4} x2={18} y2={4} strokeWidth={1} style={{ stroke: C.inkFaint }} />
    <text x={24} y={7} fontSize={11} fontWeight={600} style={{ fill: C.ink }}>{value}</text>
    <text x={24} y={20} fontSize={9} style={{ fill: C.inkSoft }}>{metric.label}</text>
  </g>;
}
