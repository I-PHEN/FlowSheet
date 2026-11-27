/**
 * Distillation layout — rung 2, drawn on ONE textbook PFD sheet.
 *
 * The tall fractionator is the hero: feed enters the side nozzle at the feed
 * stage, overhead vapor leaves the top head for the water-cooled condenser and
 * reflux drum, bottoms liquid drops to the kettle reboiler, and the two internal
 * loops (reflux back to tray 1, boilup vapor back below tray N) close the story.
 */

import type { PlantLayout, StreamEdge, UnitNode } from './layout';

const UNITS: UnitNode[] = [
  // feed sphere — battery-limit source (45 mol % benzene in toluene)
  { id: 'FEED', tag: 'F-101', label: 'BENZENE–TOLUENE FEED', x: 60, y: 302, w: 56, h: 44, kind: 'source' },
  // feed preheater — steam-heated exchanger sets the feed thermal condition q
  { id: 'HEATER', tag: 'E-101', label: 'FEED PREHEATER', x: 220, y: 296, w: 64, h: 56, kind: 'heater' },
  // the tower — 14 sieve trays, elliptical dished heads, PR-EOS volatility
  { id: 'COLUMN', tag: 'T-101', label: 'DISTILLATION COLUMN', x: 470, y: 130, w: 96, h: 420, kind: 'dcolumn' },
  // total condenser — cooling water utility
  { id: 'COND', tag: 'E-102', label: 'CONDENSER', x: 700, y: 118, w: 64, h: 56, kind: 'condenser' },
  // reflux drum — collects condensate and splits product + reflux
  { id: 'RDRUM', tag: 'V-101', label: 'REFLUX DRUM', x: 850, y: 120, w: 84, h: 52, kind: 'drum' },
  // kettle reboiler — steam U-tube bundle + vapor disengagement dome
  { id: 'REB', tag: 'E-103', label: 'REBOILER', x: 700, y: 530, w: 80, h: 56, kind: 'reboiler' },
];

const STREAMS: StreamEdge[] = [
  // F-101 → E-101 (battery-limit liquid feed)
  { id: 'S01', pts: [[106, 324], [222, 324]], cls: 'feed', labelAt: 0.5, streamLabel: 'RAW FEED' },
  // E-101 → T-101 side nozzle at the feed stage
  { id: 'S02', pts: [[282, 324], [396, 324], [396, 360], [476, 360]], cls: 'syngas', labelAt: 0.36, streamLabel: 'PREHEATED FEED' },
  // T-101 top → E-102 (overhead vapor, V = (R+1)·D)
  { id: 'S05', pts: [[518, 132], [518, 78], [648, 78], [648, 146], [702, 146]], cls: 'syngas', labelAt: 0.44, streamLabel: 'OVERHEAD VAPOR' },
  // E-102 → V-101 (condensate)
  { id: 'S07', pts: [[762, 146], [852, 146]], cls: 'loopgas', labelAt: 0.5, streamLabel: 'CONDENSATE' },
  // V-101 → T-101 upper side (reflux, L = R·D)
  { id: 'S06', pts: [[892, 170], [892, 246], [610, 246], [610, 216], [560, 216]], cls: 'loopgas', labelAt: 0.45, streamLabel: 'REFLUX' },
  // V-101 → battery limit (distillate product)
  { id: 'S03', pts: [[932, 146], [1030, 146]], cls: 'product', labelAt: 0.55, streamLabel: 'DISTILLATE' },
  // T-101 bottom → E-103 (bottoms draw into kettle)
  { id: 'S08', pts: [[518, 548], [518, 604], [648, 604], [648, 558], [703, 558]], cls: 'syngas', labelAt: 0.45, streamLabel: 'BOTTOMS DRAW' },
  // E-103 kettle dome → T-101 lower side (boilup vapor returns)
  { id: 'S09', pts: [[754, 533], [754, 512], [560, 512]], cls: 'loopgas', labelAt: 0.52, streamLabel: 'BOILUP' },
  // E-103 weir → battery limit (bottoms product)
  { id: 'S04', pts: [[762, 584], [762, 668], [1030, 668]], cls: 'product', labelAt: 0.62, streamLabel: 'BOTTOMS' },
];

const ANNOTATIONS: PlantLayout['annotations'] = [
  { x: 1042, y: 136, text: 'BENZENE PRODUCT' },
  { x: 1042, y: 690, text: 'TOLUENE PRODUCT' },
];

export const DISTILLATION_LAYOUT: PlantLayout = {
  canvas: { w: 1200, h: 760 },
  sheet: { x: 10, y: 10, w: 1180, h: 740 },
  zones: [], // one idea per rung — no walls
  zoneDividers: [],
  titleBlock: {
    x: 990,
    y: 24,
    w: 180,
    h: 96,
    title: 'BENZENE–TOLUENE',
    subtitle: 'DISTILLATION · PFD',
    foot: 'SHEET 1 OF 1 · REV B',
  },
  units: UNITS,
  streams: STREAMS,
  annotations: ANNOTATIONS,
};

export const DISTILL_UNIT_MAP: Record<string, UnitNode> = Object.fromEntries(
  UNITS.map((u) => [u.id, u]),
);
export const DISTILL_STREAM_MAP: Record<string, StreamEdge> = Object.fromEntries(
  STREAMS.map((s) => [s.id, s]),
);

/** presentation-level wiring — matches the drawing (engine graph stays 3 units) */
export const DISTILL_UNIT_STREAMS: Record<string, { in: string[]; out: string[] }> = {
  FEED: { in: [], out: ['S01'] },
  HEATER: { in: ['S01'], out: ['S02'] },
  COLUMN: { in: ['S02', 'S06', 'S09'], out: ['S05', 'S08'] },
  COND: { in: ['S05'], out: ['S07'] },
  RDRUM: { in: ['S07'], out: ['S03', 'S06'] },
  REB: { in: ['S08'], out: ['S04', 'S09'] },
};
