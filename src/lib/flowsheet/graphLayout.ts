/**
 * graphLayout — common flowsheet layout ground truth.
 *
 * Deterministically compiles any engine `FlowGraph` into a textbook `PlantLayout`
 * consumed identically by `<Diagram>`, `<FlowLayer>`, `<ExplanationLayer>`,
 * `<LiveBadgeLayer>`, `BuildCanvas`, and `ProjectsGrid` thumbnails.
 */

import { C } from '@/lib/design/tokens';
import type { FlowGraph, GraphUnit, StreamEdge as GraphStream } from '@/lib/engine/graph';
import { getUnitType } from '@/lib/engine/registry';
import { getFamily } from '@/lib/families';
import { glyphFor, inkInsetsFor } from './glyphs';
import { pointAt, polyLen } from './geom';
import type { Band, PlantLayout, StreamEdge, TitleBlock, UnitKind, UnitNode } from './layout';
import { buildGrid, routeStream, type RRect, type Segment } from './route';

/** Textbook ISO/Turton symbol boxes scaled cleanly on the sheet. */
export const KIND_BOX: Record<UnitKind, { w: number; h: number }> = {
  source: { w: 56, h: 44 },
  mixer: { w: 60, h: 48 },
  splitter: { w: 60, h: 48 },
  hex: { w: 64, h: 56 },
  condenser: { w: 64, h: 56 },
  chiller: { w: 64, h: 56 },
  heater: { w: 64, h: 56 },
  reboiler: { w: 80, h: 56 },
  compressor: { w: 68, h: 58 },
  drum: { w: 74, h: 52 },
  vdrum: { w: 76, h: 112 },
  reactor: { w: 62, h: 82 },
  secondary: { w: 92, h: 112 },
  furnace: { w: 132, h: 106 },
  column: { w: 70, h: 136 },
  converter: { w: 92, h: 164 },
  dcolumn: { w: 88, h: 220 },
};

const TAG_PREFIX: Record<UnitKind, string> = {
  source: 'F',
  mixer: 'M',
  splitter: 'SP',
  hex: 'E',
  condenser: 'E',
  chiller: 'E',
  heater: 'E',
  reboiler: 'E',
  compressor: 'K',
  drum: 'V',
  vdrum: 'V',
  reactor: 'R',
  secondary: 'R',
  furnace: 'R',
  column: 'C',
  converter: 'R',
  dcolumn: 'T',
};

const PAD_X = 72;
const PAD_TOP = 56;
const PAD_BOTTOM = 68;
const CORRIDOR_X = 112;
const LABEL_RESERVE_Y = 58;
const INTRA_ROW_GAP = 54;
const BAND_HEADER_H = 54;
const BAND_RECYCLE_GAP = 72;
const SINK_CLEARANCE_RIGHT = 190;
const TITLE_W = 180;
const TITLE_H = 96;
const ASPECT_MIN = 0.9;
const ASPECT_MAX = 2.6;
const ASPECT_DEFAULT = 1.85;

function unitSizeFor(type: string): { kind: UnitKind; w: number; h: number } {
  const kind = glyphFor(type);
  const sz = KIND_BOX[kind] ?? { w: 68, h: 64 };
  return { kind, w: sz.w, h: sz.h };
}

function cleanUpperLabel(raw: string, maxLen: number): string {
  const s = raw
    .toUpperCase()
    .replace(/[^A-Z0-9 \u00b7\u2013\-/]/g, '')
    .trim();
  if (s.length <= maxLen) return s;
  return `${s.slice(0, maxLen - 1).trimEnd()}…`;
}

function computeDepths(units: GraphUnit[], streams: GraphStream[]): Map<string, number> {
  const preds = new Map<string, Set<string>>();
  const succs = new Map<string, Set<string>>();
  for (const u of units) {
    preds.set(u.id, new Set());
    succs.set(u.id, new Set());
  }
  for (const s of streams) {
    if (s.to && s.to.unit !== s.from.unit) {
      preds.get(s.to.unit)?.add(s.from.unit);
      succs.get(s.from.unit)?.add(s.to.unit);
    }
  }

  const depth = new Map<string, number>();
  const queue: string[] = [];
  for (const u of units) {
    if ((preds.get(u.id)?.size ?? 0) === 0) {
      depth.set(u.id, 0);
      queue.push(u.id);
    }
  }
  while (queue.length > 0) {
    const cur = queue.shift()!;
    const d = depth.get(cur) ?? 0;
    for (const next of succs.get(cur) ?? []) {
      const nd = d + 1;
      if ((depth.get(next) ?? Infinity) > nd) {
        depth.set(next, nd);
        queue.push(next);
      }
    }
  }
  for (const u of units) {
    if (!depth.has(u.id)) depth.set(u.id, 0);
  }
  return depth;
}

/** 4-pass Sugiyama barycenter ordering within depth columns to minimize stream crossings. */
function orderDepthColumns(
  byDepth: Map<number, GraphUnit[]>,
  depths: Map<string, number>,
  maxDepth: number,
  streams: GraphStream[],
): void {
  const neighbors = new Map<string, string[]>();
  for (const list of byDepth.values()) {
    for (const u of list) neighbors.set(u.id, []);
  }
  for (const s of streams) {
    if (!s.to || s.to.unit === s.from.unit || s.implicit) continue;
    neighbors.get(s.from.unit)?.push(s.to.unit);
    neighbors.get(s.to.unit)?.push(s.from.unit);
  }

  const buildRowPos = () => {
    const pos = new Map<string, number>();
    for (const list of byDepth.values()) {
      list.forEach((u, i) => pos.set(u.id, i));
    }
    return pos;
  };

  for (let pass = 0; pass < 4; pass++) {
    const forward = pass % 2 === 0;
    const pos = buildRowPos();
    const dStart = forward ? 1 : maxDepth - 1;
    const dEnd = forward ? maxDepth + 1 : -1;
    const step = forward ? 1 : -1;

    for (let d = dStart; d !== dEnd; d += step) {
      const list = byDepth.get(d);
      if (!list || list.length <= 1) continue;
      const refD = forward ? d - 1 : d + 1;
      const origOrder = new Map(list.map((u, i) => [u.id, i]));

      const bary = new Map<string, number>();
      for (const u of list) {
        const adj = neighbors.get(u.id) ?? [];
        const adjImmediate = adj.filter((nid) => depths.get(nid) === refD);
        const refSet =
          adjImmediate.length > 0
            ? adjImmediate
            : adj.filter((nid) =>
                forward ? (depths.get(nid) ?? 0) < d : (depths.get(nid) ?? 0) > d,
              );
        if (refSet.length === 0) {
          bary.set(u.id, pos.get(u.id) ?? 0);
        } else {
          const sum = refSet.reduce((acc, nid) => acc + (pos.get(nid) ?? 0), 0);
          bary.set(u.id, sum / refSet.length);
        }
      }

      list.sort((a, b) => {
        const diff = (bary.get(a.id) ?? 0) - (bary.get(b.id) ?? 0);
        if (Math.abs(diff) > 1e-6) return diff;
        return (origOrder.get(a.id) ?? 0) - (origOrder.get(b.id) ?? 0);
      });
    }
  }
}

function chooseBandCount(cols: number, avgColH: number, targetAspect: number): number {
  if (cols <= 5) return 1;
  let best = 1;
  let bestScore = Infinity;
  const maxBands = Math.min(cols, 4);
  for (let b = 1; b <= maxBands; b++) {
    const bandCols = Math.ceil(cols / b);
    if (b > 1 && bandCols < 3) continue;
    const estW = PAD_X * 2 + bandCols * 184 + SINK_CLEARANCE_RIGHT;
    const estH = PAD_TOP + PAD_BOTTOM + b * (avgColH + BAND_HEADER_H) + (b - 1) * BAND_RECYCLE_GAP + 60;
    const score = Math.abs(Math.log(estW / estH / targetAspect));
    if (score < bestScore) {
      bestScore = score;
      best = b;
    }
  }
  return best;
}

function adjustTerminals(
  pts: Array<[number, number]>,
  slotA: RRect,
  unitA: UnitNode,
  insetsA: [number, number],
  slotB: RRect | null,
  unitB: UnitNode | null,
  insetsB: [number, number] | null,
): Array<[number, number]> {
  if (pts.length < 2) return pts;
  const out = pts.map((p) => [p[0], p[1]] as [number, number]);
  const scaleAX = unitA.w / 96;
  const inAL = insetsA[0] * scaleAX;
  const inAR = insetsA[1] * scaleAX;

  const first = out[0];
  if (Math.abs(first[0] - (slotA.x + slotA.w)) < 1.5) first[0] = unitA.x + unitA.w - inAR;
  else if (Math.abs(first[0] - slotA.x) < 1.5) first[0] = unitA.x + inAL;
  if (Math.abs(first[1] - (slotA.y + slotA.h)) < 1.5) first[1] = unitA.y + unitA.h;
  else if (Math.abs(first[1] - slotA.y) < 1.5) first[1] = unitA.y;

  if (slotB && unitB && insetsB) {
    const scaleBX = unitB.w / 96;
    const inBL = insetsB[0] * scaleBX;
    const inBR = insetsB[1] * scaleBX;
    const last = out[out.length - 1];
    if (Math.abs(last[0] - slotB.x) < 1.5) last[0] = unitB.x + inBL;
    else if (Math.abs(last[0] - (slotB.x + slotB.w)) < 1.5) last[0] = unitB.x + unitB.w - inBR;
    if (Math.abs(last[1] - slotB.y) < 1.5) last[1] = unitB.y;
    else if (Math.abs(last[1] - (slotB.y + slotB.h)) < 1.5) last[1] = unitB.y + unitB.h;
  }

  return out;
}

function longestSegmentFrac(pts: Array<[number, number]>): { frac: number; len: number; horizontal: boolean } {
  const total = polyLen(pts);
  if (total <= 1e-6 || pts.length < 2) return { frac: 0.5, len: 0, horizontal: true };
  let acc = 0;
  let bestMid = total * 0.5;
  let bestLen = -1;
  let bestHoriz = true;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i][0] - pts[i - 1][0];
    const dy = pts[i][1] - pts[i - 1][1];
    const segLen = Math.hypot(dx, dy);
    if (segLen > bestLen) {
      bestLen = segLen;
      bestMid = acc + segLen * 0.5;
      bestHoriz = Math.abs(dx) >= Math.abs(dy);
    }
    acc += segLen;
  }
  return {
    frac: Math.max(0.12, Math.min(0.88, bestMid / total)),
    len: bestLen,
    horizontal: bestHoriz,
  };
}

export interface CompileLayoutOpts {
  /** target container width/height aspect (defaults to landscape 1.85) */
  stageAspect?: number;
  /** human sheet title for the drafting title block */
  title?: string;
}

export function compileGraphToPlantLayout(
  graph: FlowGraph,
  opts: CompileLayoutOpts = {},
): PlantLayout {
  const family = getFamily(graph.family);
  const rawTitle =
    opts.title?.trim() ||
    (graph.family ? `${family.name} Plant` : 'Process Plant');
  const titleStr = cleanUpperLabel(rawTitle, 20) || 'PROCESS PLANT';

  if (graph.units.length === 0) {
    const canvas = { w: 900, h: 360 };
    const sheet = { x: 12, y: 12, w: canvas.w - 24, h: canvas.h - 24 };
    return {
      canvas,
      sheet,
      zones: [],
      zoneDividers: [],
      titleBlock: {
        x: sheet.x + sheet.w - TITLE_W - 14,
        y: sheet.y + sheet.h - TITLE_H - 12,
        w: TITLE_W,
        h: TITLE_H,
        title: titleStr,
        subtitle: 'PROCESS FLOW DIAGRAM',
        foot: 'SHEET 1 OF 1 · REV A',
      },
      units: [],
      streams: [],
      annotations: [],
    };
  }

  const targetAspect = Math.min(ASPECT_MAX, Math.max(ASPECT_MIN, opts.stageAspect ?? ASPECT_DEFAULT));
  const depths = computeDepths(graph.units, graph.streams);

  const byDepth = new Map<number, GraphUnit[]>();
  for (const u of graph.units) {
    const d = depths.get(u.id) ?? 0;
    const list = byDepth.get(d);
    if (list) list.push(u);
    else byDepth.set(d, [u]);
  }
  const maxDepth = Math.max(...byDepth.keys());
  orderDepthColumns(byDepth, depths, maxDepth, graph.streams);
  const cols = maxDepth + 1;

  // Determine per-unit size & textbook tag/label
  const prefixCount = new Map<string, number>();
  const unitMeta = new Map<
    string,
    { kind: UnitKind; w: number; h: number; tag: string; label: string; stage?: number }
  >();
  for (const u of graph.units) {
    const { kind, w, h } = unitSizeFor(u.type);
    const pres = family.presentation[u.id];
    let tag = pres?.tag ?? '';
    if (!tag) {
      const pfx = TAG_PREFIX[kind] ?? 'U';
      const next = (prefixCount.get(pfx) ?? 0) + 1;
      prefixCount.set(pfx, next);
      tag = `${pfx}-${100 + next}`;
    }
    const label = pres?.label ?? cleanUpperLabel(getUnitType(u.type)?.name ?? u.type, 22);
    unitMeta.set(u.id, { kind, w, h, tag, label, stage: pres?.stage });
  }

  // Average column height to select band count
  let maxColHeight = 140;
  for (const list of byDepth.values()) {
    let hAcc = 0;
    for (let i = 0; i < list.length; i++) {
      hAcc += (unitMeta.get(list[i].id)?.h ?? 64) + LABEL_RESERVE_Y + (i > 0 ? INTRA_ROW_GAP : 0);
    }
    if (hAcc > maxColHeight) maxColHeight = hAcc;
  }

  const bandCount = chooseBandCount(cols, maxColHeight, targetAspect);
  const bandCols = Math.ceil(cols / bandCount);
  const showZones = graph.units.length >= 6 || bandCount > 1;
  const headerH = showZones ? BAND_HEADER_H : 0;

  // Grid cell assignment: band 0 goes L->R, odd bands go R->L (serpentine)
  interface GridCoord {
    band: number;
    gridCol: number;
    row: number;
    depth: number;
  }
  const unitGrid = new Map<string, GridCoord>();
  for (const u of graph.units) {
    const d = depths.get(u.id) ?? 0;
    const band = Math.floor(d / bandCols);
    const inBand = d % bandCols;
    const gridCol = band % 2 === 1 ? bandCols - 1 - inBand : inBand;
    const row = byDepth.get(d)!.indexOf(u);
    unitGrid.set(u.id, { band, gridCol, row, depth: d });
  }

  // Per-grid-column width (shared across all rows in the same gridCol so route.ts colXs stays clean)
  const colSlotW: number[] = new Array(bandCols).fill(84);
  for (const u of graph.units) {
    const gc = unitGrid.get(u.id)!;
    const meta = unitMeta.get(u.id)!;
    colSlotW[gc.gridCol] = Math.max(colSlotW[gc.gridCol], meta.w + 16);
  }

  // Per-band row counts and uniform per-(band, row) slot height
  const bandRowCount: number[] = new Array(bandCount).fill(1);
  for (const u of graph.units) {
    const gc = unitGrid.get(u.id)!;
    bandRowCount[gc.band] = Math.max(bandRowCount[gc.band], gc.row + 1);
  }

  const rowSlotH: number[][] = Array.from({ length: bandCount }, (_, b) =>
    new Array(bandRowCount[b]).fill(64),
  );
  for (const u of graph.units) {
    const gc = unitGrid.get(u.id)!;
    const meta = unitMeta.get(u.id)!;
    rowSlotH[gc.band][gc.row] = Math.max(rowSlotH[gc.band][gc.row], meta.h);
  }

  // Compute grid column X positions and sheet width
  const hasSinks = graph.streams.some((s) => !s.to && !s.implicit);
  const naturalGridW =
    colSlotW.reduce((sum, w) => sum + w, 0) + Math.max(0, bandCols - 1) * CORRIDOR_X;
  const extraRight = Math.max(hasSinks ? SINK_CLEARANCE_RIGHT : 64, TITLE_W + 44);
  const naturalW = PAD_X * 2 + naturalGridW + extraRight;

  // Compute band Y positions and sheet height
  const bandTop: number[] = [];
  const rowSlotY: number[][] = [];
  const bandBottomLaneY: number[] = [];
  let yCursor = PAD_TOP;

  for (let b = 0; b < bandCount; b++) {
    const zoneTop = yCursor;
    bandTop.push(zoneTop);
    const ys: number[] = [];
    let ry = zoneTop + headerH;
    for (let r = 0; r < bandRowCount[b]; r++) {
      ys.push(ry);
      ry += rowSlotH[b][r] + LABEL_RESERVE_Y + (r < bandRowCount[b] - 1 ? INTRA_ROW_GAP : 0);
    }
    rowSlotY.push(ys);
    const laneY = ry + BAND_RECYCLE_GAP * 0.5;
    bandBottomLaneY.push(laneY);
    yCursor = ry + BAND_RECYCLE_GAP;
  }

  const canvasW = Math.max(760, Math.round(naturalW));
  const canvasH = Math.max(420, Math.round(yCursor + PAD_BOTTOM));

  // Stretch horizontal corridor slightly when natural width is narrow relative to aspect (never below CORRIDOR_X)
  const targetW = Math.min(Math.round(canvasH * targetAspect), Math.round(canvasW * 1.35));
  const finalW = Math.max(canvasW, targetW);
  const extraX = finalW - canvasW;
  const corridorStep = CORRIDOR_X + (bandCols > 1 ? extraX / (bandCols - 1) : 0);

  const colSlotX: number[] = [];
  let xCursor = PAD_X + (bandCols === 1 ? extraX * 0.35 : 0);
  for (let c = 0; c < bandCols; c++) {
    colSlotX.push(xCursor);
    xCursor += colSlotW[c] + corridorStep;
  }

  // Place UnitNodes centered inside each slot, alongside uniform RRect routing slots
  const unitNodes: UnitNode[] = [];
  const unitById = new Map<string, UnitNode>();
  const slotById = new Map<string, RRect>();

  for (const u of graph.units) {
    const gc = unitGrid.get(u.id)!;
    const meta = unitMeta.get(u.id)!;
    const sx = colSlotX[gc.gridCol];
    const sw = colSlotW[gc.gridCol];
    const sy = rowSlotY[gc.band][gc.row];
    const sh = rowSlotH[gc.band][gc.row];

    const slot: RRect = {
      x: sx,
      y: sy,
      w: sw,
      h: sh,
      bandBottom: bandBottomLaneY[gc.band],
    };
    const node: UnitNode = {
      id: u.id,
      tag: meta.tag,
      label: meta.label,
      x: sx + (sw - meta.w) / 2,
      y: sy + (sh - meta.h) / 2,
      w: meta.w,
      h: meta.h,
      kind: meta.kind,
    };
    slotById.set(u.id, slot);
    unitById.set(u.id, node);
    unitNodes.push(node);
  }

  const sheet = { x: 12, y: 12, w: finalW - 24, h: canvasH - 24 };
  const titleBlock: TitleBlock = {
    x: sheet.x + sheet.w - TITLE_W - 14,
    y: sheet.y + sheet.h - TITLE_H - 12,
    w: TITLE_W,
    h: TITLE_H,
    title: titleStr,
    subtitle: 'PROCESS FLOW DIAGRAM',
    foot: 'SHEET 1 OF 1 · REV A',
  };

  // Section zones (band header rules) when sheet has >= 6 units
  const zones: Band[] = [];
  if (showZones) {
    for (let b = 0; b < bandCount; b++) {
      const bandUnits = graph.units.filter((u) => unitGrid.get(u.id)?.band === b);
      const stagesInBand = bandUnits
        .map((u) => unitMeta.get(u.id)?.stage)
        .filter((s): s is number => typeof s === 'number');
      const dominantStage =
        stagesInBand.length > 0
          ? family.stages.find((st) => st.n === stagesInBand[Math.floor(stagesInBand.length / 2)])
          : family.stages[b];
      const zoneLabel = dominantStage
        ? `${b + 1} · ${dominantStage.label}`
        : bandCount === 1
          ? '1 · PROCESS FLOW'
          : b === 0
            ? '1 · FRONT END & CONDITIONING'
            : b === bandCount - 1
              ? `${b + 1} · SEPARATION & RECYCLE`
              : `${b + 1} · CONVERSION & CLEANUP`;
      const bTop = bandTop[b];
      const bBottom = bandBottomLaneY[b] + 10;
      zones.push({
        id: `Z${b + 1}`,
        label: zoneLabel,
        x: sheet.x + 12,
        y: bTop,
        w: sheet.w - 24,
        h: Math.max(120, bBottom - bTop),
      });
    }
  }

  // Orthogonal collision-free stream routing over slot grid
  const rects = [...slotById.values()];
  const grid = buildGrid(rects, sheet.x + sheet.w - 30, canvasH - 24);
  const pairSeen = new Map<string, number>();
  const outStreamsByUnit = new Map<string, string[]>();
  const inStreamsByUnit = new Map<string, string[]>();
  for (const s of graph.streams) {
    if (s.implicit) continue;
    const arr = outStreamsByUnit.get(s.from.unit);
    if (arr) arr.push(s.id);
    else outStreamsByUnit.set(s.from.unit, [s.id]);
    if (s.to && s.to.unit !== s.from.unit) {
      const inArr = inStreamsByUnit.get(s.to.unit);
      if (inArr) inArr.push(s.id);
      else inStreamsByUnit.set(s.to.unit, [s.id]);
    }
  }
  let recycleLanes = 0;
  const occupiedSegments: Segment[] = [];

  const streamEdges: StreamEdge[] = [];
  const annotations: PlantLayout['annotations'] = [];

  for (const s of graph.streams) {
    if (s.implicit) continue;
    const slotA = slotById.get(s.from.unit);
    const unitA = unitById.get(s.from.unit);
    const graphUnitA = graph.units.find((u) => u.id === s.from.unit);
    if (!slotA || !unitA || !graphUnitA) continue;

    let pts: Array<[number, number]>;
    if (s.to && s.to.unit === s.from.unit) {
      // Internal self-loop drawn orthogonally beneath vessel
      const xR = unitA.x + unitA.w * 0.72;
      const xL = unitA.x + unitA.w * 0.28;
      const yBase = unitA.y + unitA.h;
      pts = [
        [xR, yBase],
        [xR, yBase + 22],
        [xL, yBase + 22],
        [xL, yBase],
      ];
    } else {
      const toId = s.to?.unit ?? null;
      const slotB = toId ? slotById.get(toId) ?? null : null;
      const unitB = toId ? unitById.get(toId) ?? null : null;
      const graphUnitB = toId ? graph.units.find((u) => u.id === toId) ?? null : null;

      const dA = depths.get(s.from.unit) ?? 0;
      const dB = toId ? depths.get(toId) ?? dA : dA + 1;
      const forward = toId ? dB > dA : true;

      const key = `${s.from.unit}->${toId ?? 'env'}`;
      const pairIndex = pairSeen.get(key) ?? 0;
      pairSeen.set(key, pairIndex + 1);
      const laneIndex = forward ? 0 : recycleLanes++;
      const outList = outStreamsByUnit.get(s.from.unit) ?? [s.id];
      const inList = toId ? inStreamsByUnit.get(toId) ?? [s.id] : [];

      const routed = routeStream(slotA, slotB, grid, forward, {
        pairIndex,
        laneIndex,
        sourcePort: s.from.port,
        targetPort: s.to?.port,
        sourceOutCount: outList.length,
        sourceOutIndex: Math.max(0, outList.indexOf(s.id)),
        unitH: unitA.h,
        sourceKind: unitA.kind,
        targetKind: unitB?.kind,
        targetInCount: inList.length,
        targetInIndex: toId ? Math.max(0, inList.indexOf(s.id)) : 0,
        targetUnitH: unitB?.h,
        occupiedSegments,
      });
      pts = adjustTerminals(
        routed.pts,
        slotA,
        unitA,
        inkInsetsFor(graphUnitA.type),
        slotB,
        unitB,
        graphUnitB ? inkInsetsFor(graphUnitB.type) : null,
      );

      for (let i = 1; i < pts.length; i++) {
        occupiedSegments.push([pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]]);
      }

      // Give sink streams a readable right run (clearing the title block) + margin annotation
      if (!s.to) {
        const last = pts[pts.length - 1];
        const nearTitleBlock = last[1] >= titleBlock.y - 26;
        const maxTipX = nearTitleBlock ? titleBlock.x - 135 : sheet.x + sheet.w - 150;
        const tipX = Math.min(maxTipX, Math.max(last[0], unitA.x + unitA.w + 72));
        pts[pts.length - 1] = [tipX, last[1]];
        const sinkText = cleanUpperLabel(s.name || s.cls || 'OUT', 20);
        if (sinkText) {
          annotations.push({
            x: tipX + 10,
            y: last[1] + 4,
            text: sinkText,
            anchor: 'start',
          });
        }
      }
    }

    const segInfo = longestSegmentFrac(pts);
    let labelAt = segInfo.frac;
    const pillPos = pointAt(pts, labelAt);
    // Avoid pill collision with already-placed pills on parallel/nearby lines
    for (const prev of streamEdges) {
      const prevPt = pointAt(prev.pts, prev.labelAt ?? 0.5);
      if (Math.hypot(prevPt.x - pillPos.x, prevPt.y - pillPos.y) < 30) {
        labelAt = labelAt > 0.5 ? Math.max(0.18, labelAt - 0.16) : Math.min(0.82, labelAt + 0.16);
        break;
      }
    }

    const showInlineLabel =
      Boolean(s.name) &&
      Boolean(s.to) &&
      segInfo.horizontal &&
      segInfo.len >= 96 &&
      (s.cls === 'product' || s.cls === 'feed' || s.cls === 'purge' || s.cls === 'loopgas' || graph.streams.length <= 10);

    streamEdges.push({
      id: s.id,
      pts,
      cls: s.cls,
      labelAt,
      ...(showInlineLabel ? { streamLabel: cleanUpperLabel(s.name, 16) } : {}),
    });
  }

  return {
    canvas: { w: finalW, h: canvasH },
    sheet,
    zones,
    zoneDividers: [],
    titleBlock,
    units: unitNodes,
    streams: streamEdges,
    annotations,
  };
}

/** Accent color helper used by tooltips/overlays without circular imports. */
export const LAYOUT_SURFACE_ACCENT = C.nh3;
