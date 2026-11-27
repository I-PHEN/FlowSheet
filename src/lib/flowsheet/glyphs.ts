/**
 * Engine-kind → equipment-glyph map.
 *
 * Maps all 35 engine unit types onto the textbook ISO 10628 / Turton symbol
 * library (`Symbols.tsx`) and tracks exact ink-edge insets for `BuildCanvas`
 * stream termination.
 */

import type { UnitKind, UnitNode } from './layout';

export const KIND_TO_GLYPH: Record<string, UnitKind> = {
  // feeds
  'ng-source': 'source',
  'steam-source': 'source',
  'air-source': 'source',
  'acid-gas-source': 'source',
  'syngas-feed': 'source',
  'column-feed': 'source',
  // mixing / splitting
  'feed-mixer': 'mixer',
  'loop-mixer': 'mixer',
  'purge-split': 'splitter',
  // fired / reaction equipment
  'primary-reformer': 'furnace',
  'secondary-reformer': 'secondary',
  'claus-burner': 'furnace',
  'wgs-hts': 'reactor',
  'wgs-lts': 'reactor',
  methanator: 'reactor',
  converter: 'converter',
  'meoh-converter': 'converter',
  'claus-converter': 'reactor',
  psa: 'reactor',
  // heat exchange (textbook separation: process exchangers vs utilities)
  'whb-cooler': 'hex',
  intercooler: 'condenser',
  'feed-preheater': 'hex',
  chiller: 'chiller',
  'feed-heater': 'heater',
  'condensation-train': 'condenser',
  'sulphur-condenser': 'condenser',
  // vessels
  'ko-drum-shift': 'drum',
  'ko-drum-meth': 'drum',
  'nh3-separator': 'vdrum',
  'meoh-separator': 'vdrum',
  'flash-drum': 'vdrum',
  // columns
  'co2-removal': 'column',
  'distillation-column': 'dcolumn',
  // rotating
  'syngas-compressor': 'compressor',
  'loop-circulator': 'compressor',
};

/** the glyph kind an engine unit type draws as (vessel default). */
export function glyphFor(type: string): UnitKind {
  return KIND_TO_GLYPH[type] ?? 'reactor';
}

/**
 * How far each symbol's INK sits inside its 96×52 glyph box, per side —
 * [leftInset, rightInset] in glyph-box units. Kept in exact lockstep with
 * `Symbols.tsx` so BuildCanvas streams terminate flush on symbol ink edges.
 */
export const INK_INSET: Record<UnitKind, [number, number]> = {
  mixer: [29, 29], // centered circular junction r = 0.36h
  splitter: [29, 29],
  furnace: [6, 6],
  secondary: [23, 23],
  hex: [2, 2], // circular exchanger shell with side process nozzle stubs
  condenser: [2, 2],
  chiller: [2, 2],
  heater: [2, 2],
  reboiler: [3, 3], // kettle shell 3..w-3
  reactor: [10, 10],
  column: [6, 6],
  dcolumn: [6, 6],
  drum: [2, 2],
  vdrum: [2, 2],
  compressor: [3, 3],
  converter: [8, 8],
  source: [26, 26], // centered sphere r = min(w,h)/2 - 4
};

/** insets for an engine unit TYPE (vessel default). */
export function inkInsetsFor(type: string): [number, number] {
  return INK_INSET[glyphFor(type)] ?? [2, 2];
}

/** a UnitNode-shaped prop for <UnitSymbol/> — geometry only, no layout role. */
export function glyphNode(id: string, type: string, w: number, h: number): UnitNode {
  return { id, tag: id, label: '', x: 0, y: 0, w, h, kind: glyphFor(type) };
}
