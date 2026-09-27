'use client';

import { resolveAnchorBox } from '@/lib/flowsheet/explanationGeometry';
import type { PlantLayout } from '@/lib/flowsheet/layout';
import type { NarrativeMetric } from '@/lib/narrative/types';
import type { ExplanationScene, VisualPrimitive } from '@/lib/narrative/visuals/types';
import { ExplanationBoundary } from './ExplanationBoundary';
import { MetricCallout } from './MetricCallout';
import { ProcessParticles } from './ProcessParticles';
import { UnitCutaway } from './UnitCutaway';

export interface ExplanationLayerProps {
  view: { x: number; y: number; w: number; h: number };
  viewportPx: { width: number; height: number };
  layout: PlantLayout;
  scene: ExplanationScene | null;
  metrics: NarrativeMetric[];
  progress: number;
  reducedMotion: boolean;
}

export function ExplanationLayer({ view, viewportPx, layout, scene, metrics, progress, reducedMotion }: ExplanationLayerProps) {
  if (!scene || !resolveAnchorBox(layout, scene.anchor)) return null;
  const scale = Math.max(0.001, Math.min(viewportPx.width / view.w, viewportPx.height / view.h));
  const paths = scene.primitives.filter((primitive) => primitive.kind === 'particle-flow' || primitive.kind === 'loop');
  const cutaways = scene.primitives.filter((primitive): primitive is Extract<VisualPrimitive, { anchor: unknown }> =>
    primitive.kind !== 'metric' && 'anchor' in primitive);
  const metricsToShow = scene.primitives.filter((primitive): primitive is Extract<VisualPrimitive, { kind: 'metric' }> => primitive.kind === 'metric');
  return <ExplanationBoundary sceneKey={JSON.stringify(scene)}>
    <svg
      className="pointer-events-none absolute inset-0"
      viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
      preserveAspectRatio="xMidYMid meet"
      style={{ display: 'block', width: '100%', height: '100%' }}
      aria-hidden="true"
    >
      {paths.map((primitive, index) => <ProcessParticles
        key={index} layout={layout} refs={primitive.refs}
        direction={primitive.kind === 'particle-flow' ? primitive.direction : 'forward'}
        progress={progress} reducedMotion={reducedMotion}
      />)}
      {cutaways.length > 0 && <UnitCutaway
        layout={layout} box={resolveAnchorBox(layout, cutaways[0].anchor)!}
        primitives={cutaways} view={view} scale={scale}
        progress={progress} reducedMotion={reducedMotion}
      />}
      {metricsToShow.map((primitive, index) => {
        const box = resolveAnchorBox(layout, primitive.anchor);
        return box && <MetricCallout key={index} box={box} metricId={primitive.metricId}
          metrics={metrics} index={index} view={view} scale={scale}
          progress={progress} reducedMotion={reducedMotion} />;
      })}
    </svg>
  </ExplanationBoundary>;
}
