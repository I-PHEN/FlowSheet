/**
 * 3D model registry — maps flowsheet unit kinds and plant routes to
 * procedural Three.js engineering assemblies.
 */

import type { FlowGraph } from '@/lib/engine/graph';
import { getUnitType, resolveSpecs } from '@/lib/engine/registry';
import { glyphFor } from '@/lib/flowsheet/glyphs';
import { compileGraphToPlantLayout } from '@/lib/flowsheet/graphLayout';
import type { UnitKind, UnitNode } from '@/lib/flowsheet/layout';
import { UNIT_MAP } from '@/lib/flowsheet/layout';
import { FLASH_UNIT_MAP } from '@/lib/flowsheet/flashLayout';
import { DISTILL_UNIT_MAP } from '@/lib/flowsheet/distillationLayout';
import type { DistillSpec } from '@/lib/plants/distillation';
import type { PlantRecord } from '@/lib/projects/record';

export interface ModelEntry {
  /** stable id, used in URLs and logs */
  id: string;
  /** public path to the GLB (procedural models omit this) */
  src?: string;
  /** procedural model to render instead of a GLB */
  component?: 'shell-and-tube' | 'distillation-column';
  /** display name */
  title: string;
  /** one-paragraph plain-language description shown in the viewer */
  blurb: string;
  /** where the geometry came from (attribution) */
  credit: string;
  /** overall bounding size in metres, [x, y, z] */
  dims: [number, number, number];
  /** the model supports assembled / cutaway / glass inspection */
  cutaway?: boolean;
  /** caption describing internal hardware revealed when sectioned */
  cutawayCaption: string;
}

export const SHELL_AND_TUBE: ModelEntry = {
  id: 'shell-and-tube',
  component: 'shell-and-tube',
  title: 'Shell-and-Tube Heat Exchanger (TEMA-AES)',
  blurb:
    'The workhorse of every chemical plant. One fluid flows through a triangular-pitch bundle ' +
    'of parallel copper tubes anchored between two drilled tubesheets; another fluid flows across ' +
    'the outside of those tubes, guided back and forth by segmental baffles. Heat transfers through ' +
    'the tube walls without the two streams ever mixing.',
  credit: 'Procedural PBR industrial assembly · brushed stainless shell · copper tube bundle · bolted bonnet',
  dims: [0.82, 1.08, 3.24],
  cutaway: true,
  cutawayCaption: 'SECTIONED · COPPER TUBE BUNDLE · SEGMENTAL BAFFLES · DRILLED TUBESHEETS',
};

export const DISTILLATION_COLUMN: ModelEntry = {
  id: 'distillation-column',
  component: 'distillation-column',
  title: 'Sieve-Tray Distillation Assembly (T-101 · E-102 · V-101 · E-103)',
  blurb:
    'A complete staged separation system separating benzene and toluene. Vapor rises through ' +
    'perforated sieve trays while reflux cascades over outlet weirs and downcomer aprons. ' +
    'Overhead vapor condenses in E-102, splits into reflux and product in V-101, and bottoms ' +
    'reboils against steam U-tubes inside the TEMA-K kettle reboiler E-103.',
  credit: 'Procedural PBR distillation assembly · live stage hydraulics · overhead condenser · kettle reboiler',
  dims: [3.15, 5.85, 1.85],
  cutaway: true,
  cutawayCaption: 'SECTIONED · SIEVE TRAYS · DOWNCOMERS · OVERHEAD CONDENSER · KETTLE REBOILER',
};

/** unit kinds that have real 3D mechanical models */
const MODEL_BY_KIND: Partial<Record<UnitKind, ModelEntry>> = {
  hex: SHELL_AND_TUBE,
  heater: SHELL_AND_TUBE,
  chiller: SHELL_AND_TUBE,
  condenser: SHELL_AND_TUBE,
  reboiler: SHELL_AND_TUBE,
  dcolumn: DISTILLATION_COLUMN,
};

export function modelForKind(kind: UnitKind): ModelEntry | null {
  return MODEL_BY_KIND[kind] ?? null;
}

/** does this unit kind have a 3D model? */
export function hasModel(kind: UnitKind | undefined): boolean {
  return !!kind && kind in MODEL_BY_KIND;
}

export interface PlantMeta {
  id: string;
  title: string;
  home: string;
  unitMap: Record<string, UnitNode>;
}

export const PLANTS: Record<string, PlantMeta> = {
  reference: {
    id: 'reference',
    title: 'Steam-Methane Reforming Plant',
    home: '/plant/reference',
    unitMap: UNIT_MAP,
  },
  flash: {
    id: 'flash',
    title: 'Flash Drum Plant',
    home: '/plant/flash',
    unitMap: FLASH_UNIT_MAP,
  },
  distillation: {
    id: 'distillation',
    title: 'Distillation Column Plant',
    home: '/plant/distillation',
    unitMap: DISTILL_UNIT_MAP,
  },
};

export function resolveUnit(
  plantId: string,
  unitId: string,
): { plant: PlantMeta; node: UnitNode } | null {
  const plant = PLANTS[plantId];
  if (!plant) return null;
  const direct = plant.unitMap[unitId];
  if (direct) return { plant, node: direct };
  const lower = unitId.trim().toLowerCase();
  const byTag = Object.values(plant.unitMap).find(
    (u) => u.id.toLowerCase() === lower || u.tag.toLowerCase() === lower,
  );
  return byTag ? { plant, node: byTag } : null;
}

export interface Resolved3dTarget {
  plant: PlantMeta;
  node: UnitNode;
  model: ModelEntry | null;
  initialPresetId: string;
}

export function extractDistillSpecFromGraph(
  graph: FlowGraph,
  unitId: string,
): Partial<DistillSpec> | null {
  const col = graph.units.find(
    (u) => u.id === unitId && u.type === 'distillation-column',
  );
  if (!col) return null;

  const colSpecs = resolveSpecs(col);
  const spec: Partial<DistillSpec> = {};
  if (typeof colSpecs.stages === 'number') spec.stages = colSpecs.stages;
  if (typeof colSpecs.feedStage === 'number') spec.feedStage = colSpecs.feedStage;
  if (typeof colSpecs.reflux === 'number') spec.reflux = colSpecs.reflux;
  if (typeof colSpecs.xD === 'number') spec.xD = colSpecs.xD;

  const feedUnit = graph.units.find((u) => u.type === 'column-feed');
  if (feedUnit) {
    const fSpecs = resolveSpecs(feedUnit);
    if (typeof fSpecs.flow === 'number') spec.feedFlow = fSpecs.flow;
    if (typeof fSpecs.zLight === 'number') spec.zBenzene = fSpecs.zLight;
    if (typeof fSpecs.T === 'number') spec.feedT = fSpecs.T;
    if (typeof fSpecs.P === 'number') spec.feedP = fSpecs.P;
  }

  const heaterUnit = graph.units.find((u) => u.type === 'feed-heater');
  if (heaterUnit) {
    const hSpecs = resolveSpecs(heaterUnit);
    if (typeof hSpecs.outletT === 'number') spec.heaterT = hSpecs.outletT;
  }

  return spec;
}

/**
 * Resolves a saved PlantRecord dynamically by compiling its FlowGraph to the
 * shared PlantLayout ground truth and extracting live distillation specs.
 */
export function resolveUnit3dFromRecord(
  rec: PlantRecord,
  unitId: string,
): { target: Resolved3dTarget; distillSpec: Partial<DistillSpec> | null } | null {
  let decodedUnit = unitId;
  try {
    decodedUnit = decodeURIComponent(unitId);
  } catch {
    decodedUnit = unitId;
  }

  const layout = compileGraphToPlantLayout(rec.graph, { title: rec.name });
  const unitMap: Record<string, UnitNode> = {};
  for (const n of layout.units) unitMap[n.id] = n;

  const lower = decodedUnit.trim().toLowerCase();
  const node =
    unitMap[decodedUnit] ??
    layout.units.find(
      (n) => n.id.toLowerCase() === lower || n.tag.toLowerCase() === lower,
    );
  if (!node) return null;

  const plant: PlantMeta = {
    id: `p-${rec.id}`,
    title: rec.name,
    home: `/plant/p/${encodeURIComponent(rec.id)}`,
    unitMap,
  };

  return {
    target: {
      plant,
      node,
      model: modelForKind(node.kind),
      initialPresetId: 'overview',
    },
    distillSpec: extractDistillSpecFromGraph(rec.graph, node.id),
  };
}

/** Build a deep-link from any FlowGraph unit into /plant/[plant]/3d/[unit]. */
export function buildUnit3dHref(
  graph: FlowGraph,
  unitId: string,
  plantId?: string,
): string {
  const u = graph.units.find((x) => x.id === unitId);
  const kind = u ? glyphFor(u.type) : 'hex';
  const def = u ? getUnitType(u.type) : undefined;
  const plantRouteId = plantId ? `p-${encodeURIComponent(plantId)}` : 'builder';

  const qs = new URLSearchParams({
    kind,
    tag: unitId,
    name: def?.name ?? 'Process Unit',
  });

  if (u && u.type === 'distillation-column') {
    const ds = extractDistillSpecFromGraph(graph, u.id);
    if (ds) {
      if (ds.stages !== undefined) qs.set('stages', String(ds.stages));
      if (ds.feedStage !== undefined) qs.set('feedStage', String(ds.feedStage));
      if (ds.reflux !== undefined) qs.set('reflux', String(ds.reflux));
      if (ds.xD !== undefined) qs.set('xD', String(ds.xD));
      if (ds.feedFlow !== undefined) qs.set('feedFlow', String(ds.feedFlow));
      if (ds.zBenzene !== undefined) qs.set('zBenzene', String(ds.zBenzene));
      if (ds.heaterT !== undefined) qs.set('heaterT', String(ds.heaterT));
    }
  }

  return `/plant/${plantRouteId}/3d/${encodeURIComponent(unitId)}?${qs.toString()}`;
}

/**
 * Resolves prebuilt plants, distillation loop sub-units (by id OR tag such as T-101),
 * and saved/AI-built plants (`p-<id>` or `builder`) passed via query params.
 */
export function resolveUnit3d(
  plantId: string,
  unitId: string,
  query?: { kind?: string | null; tag?: string | null; name?: string | null },
): Resolved3dTarget | null {
  let decodedUnit = unitId;
  try {
    decodedUnit = decodeURIComponent(unitId);
  } catch {
    decodedUnit = unitId;
  }

  if (plantId === 'builder' || plantId.startsWith('p-')) {
    const savedId = plantId.startsWith('p-') ? plantId.slice(2) : '';
    const home = savedId ? `/plant/p/${encodeURIComponent(savedId)}` : '/plant/builder';
    const rawKind = (query?.kind ?? 'hex') as UnitKind;
    const tag = query?.tag || decodedUnit;
    const label = (query?.name || 'Process Unit').toUpperCase();
    const plant: PlantMeta = {
      id: plantId,
      title: savedId ? 'Saved Plant Design' : 'AI Plant Builder',
      home,
      unitMap: {},
    };
    const node: UnitNode = {
      id: decodedUnit,
      tag,
      label,
      x: 0,
      y: 0,
      w: 64,
      h: 56,
      kind: rawKind,
    };
    return {
      plant,
      node,
      model: modelForKind(rawKind),
      initialPresetId: 'overview',
    };
  }

  const base = resolveUnit(plantId, decodedUnit);
  if (!base) return null;

  if (
    plantId === 'distillation' &&
    (base.node.id === 'COLUMN' ||
      base.node.id === 'COND' ||
      base.node.id === 'RDRUM' ||
      base.node.id === 'REB')
  ) {
    const initialPresetId =
      base.node.id === 'COND' || base.node.id === 'RDRUM'
        ? 'condenser'
        : base.node.id === 'REB'
          ? 'reboiler'
          : 'overview';
    return {
      ...base,
      model: DISTILLATION_COLUMN,
      initialPresetId,
    };
  }

  return {
    ...base,
    model: modelForKind(base.node.kind),
    initialPresetId: 'overview',
  };
}
