'use client';

import { resolveAnchorBox } from '@/lib/flowsheet/explanationGeometry';
import type { PlantLayout } from '@/lib/flowsheet/layout';
import type { NarrativeMetric } from '@/lib/narrative/types';
import type { ExplanationScene, VisualPrimitive } from '@/lib/narrative/visuals/types';
import type { Focus } from '@/components/flowsheet/Diagram';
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

type ActiveExplanationProps = Omit<ExplanationLayerProps, 'scene'> & { scene: ExplanationScene };

function safeScene(value: unknown, layout: PlantLayout): ExplanationScene | null {
  try {
    if (!value || typeof value !== 'object') return null;
    const scene = value as ExplanationScene;
    const focus = (ref: unknown): ref is Focus => !!ref && typeof ref === 'object' &&
      ((ref as Focus).type === 'unit' || (ref as Focus).type === 'stream') &&
      typeof (ref as Focus).id === 'string';
    const existingFocus = (ref: unknown): ref is Focus => focus(ref) && !!resolveAnchorBox(layout, ref);
    const refs = (items: unknown): items is Focus[] => Array.isArray(items) && items.every(existingFocus);
    const species = (items: unknown): items is string[] =>
      Array.isArray(items) && items.every((item) => typeof item === 'string');
    if (!existingFocus(scene.anchor) || !Array.isArray(scene.primitives)) return null;
    const valid = scene.primitives.every((item) => {
      if (!item || typeof item !== 'object') return false;
      const primitive = item as VisualPrimitive;
      switch (primitive.kind) {
        case 'particle-flow':
          return refs(primitive.refs) && species(primitive.species) &&
            (primitive.direction === 'forward' || primitive.direction === 'reverse');
        case 'loop':
          return refs(primitive.refs) &&
            (primitive.purgeRef === undefined || existingFocus(primitive.purgeRef));
        case 'reaction':
        case 'catalyst-beds':
          return existingFocus(primitive.anchor) && species(primitive.species) &&
            (primitive.products === undefined || species(primitive.products)) && Number.isFinite(primitive.intensity);
        case 'indicator':
          return existingFocus(primitive.anchor) && typeof primitive.label === 'string';
        case 'heat':
          return existingFocus(primitive.anchor) && (primitive.direction === 'in' || primitive.direction === 'out') &&
            Number.isFinite(primitive.intensity);
        case 'pressure':
          return existingFocus(primitive.anchor) && Number.isFinite(primitive.intensity);
        case 'capture':
        case 'phase-change':
          return existingFocus(primitive.anchor) && refs(primitive.refs) && species(primitive.species);
        case 'metric':
          return existingFocus(primitive.anchor) && typeof primitive.metricId === 'string';
        default:
          return false;
      }
    });
    return valid ? scene : null;
  } catch {
    return null;
  }
}

function ExplanationContent({ view, viewportPx, layout, scene, metrics, progress, reducedMotion }: ActiveExplanationProps) {
  if (!resolveAnchorBox(layout, scene.anchor)) return null;
  const scale = Math.max(0.001, Math.min(viewportPx.width / view.w, viewportPx.height / view.h));
  const paths = scene.primitives.filter((primitive) => primitive.kind === 'particle-flow' || primitive.kind === 'loop');
  const cutaways = scene.primitives.filter((primitive): primitive is Extract<VisualPrimitive, { anchor: unknown }> =>
    primitive.kind !== 'metric' && 'anchor' in primitive);
  const metricsToShow = scene.primitives.filter((primitive): primitive is Extract<VisualPrimitive, { kind: 'metric' }> => primitive.kind === 'metric');
  return <svg
      className="pointer-events-none absolute inset-0"
      viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
      preserveAspectRatio="xMidYMid meet"
      style={{ display: 'block', width: '100%', height: '100%' }}
      aria-hidden="true"
    >
      {paths.map((primitive, index) => <ProcessParticles
        key={index} layout={layout} refs={primitive.refs.filter((ref) => primitive.kind !== 'loop' || ref.id !== primitive.purgeRef?.id)}
        direction={primitive.kind === 'particle-flow' ? primitive.direction : 'forward'}
        progress={progress} reducedMotion={reducedMotion}
      />)}
      {paths.filter((primitive): primitive is Extract<VisualPrimitive, { kind: 'loop' }> =>
        primitive.kind === 'loop' && !!primitive.purgeRef).map((primitive, index) =>
        <ProcessParticles key={`purge-${index}`} layout={layout} refs={[primitive.purgeRef!]}
          direction="forward" progress={progress} reducedMotion={reducedMotion} color="var(--fs-warn)" />)}
      {cutaways.length > 0 && <UnitCutaway
        layout={layout} primitives={cutaways} view={view} viewportPx={viewportPx} scale={scale}
        progress={progress} reducedMotion={reducedMotion}
      />}
      {metricsToShow.map((primitive, index) => {
        const box = resolveAnchorBox(layout, primitive.anchor);
        return box && <MetricCallout key={index} box={box} metricId={primitive.metricId}
          metrics={metrics} index={index} view={view} scale={scale}
          viewportPx={viewportPx}
          progress={progress} reducedMotion={reducedMotion} />;
      })}
    </svg>;
}

export function ExplanationLayer(props: ExplanationLayerProps) {
  if (!props.scene) return null;
  return <ExplanationBoundary sceneKey={props.scene}>
    <SafeExplanationContent {...props} scene={props.scene} />
  </ExplanationBoundary>;
}

function SafeExplanationContent(props: ActiveExplanationProps) {
  const scene = safeScene(props.scene, props.layout);
  return scene ? <ExplanationContent {...props} scene={scene} /> : null;
}
