/**
 * Grid router — collision-free stream routing for computed layouts.
 *
 * Combines textbook corridor/lane routing with 4-side vessel anchors,
 * port-offset separation, and a Hanan-grid obstacle-aware orthogonal A*
 * fallback that eliminates unit-box intersections and parallel overlaps.
 */

export interface RRect {
  x: number;
  y: number;
  w: number;
  h: number;
  /** y of the free lane BELOW this rect's BAND (the inter-band gap) */
  bandBottom?: number;
}

export type Segment = [number, number, number, number];

export interface RouteGrid {
  /** sorted distinct column LEFT edges */
  colXs: number[];
  /** sorted distinct row TOP edges */
  rowYs: number[];
  /** all placed unit boxes (occupancy checks) */
  rects: RRect[];
  width: number;
  height: number;
}

export interface RoutedStream {
  pts: Array<[number, number]>;
  /** arrowhead direction at the end (radians, 0 = right) */
  endAngle: number;
}

export function buildGrid(rects: RRect[], width: number, height: number): RouteGrid {
  const colSet = new Set<number>();
  const rowSet = new Set<number>();
  for (const r of rects) {
    colSet.add(Math.round(r.x));
    rowSet.add(Math.round(r.y));
  }
  return {
    colXs: [...colSet].sort((a, b) => a - b),
    rowYs: [...rowSet].sort((a, b) => a - b),
    rects,
    width,
    height,
  };
}

const eps = 1.5;

/** vertical corridor between a rect's column and the next (or the margin) */
function corridorRight(r: RRect, g: RouteGrid): number {
  const next = g.colXs.find((x) => x > r.x + eps);
  if (next === undefined) return Math.min(r.x + r.w + 30, g.width - 10);
  return (r.x + r.w + next) / 2;
}

/** vertical corridor between the previous column and a rect's column */
function corridorLeft(r: RRect, g: RouteGrid): number {
  const prev = [...g.colXs].reverse().find((x) => x < r.x - eps);
  if (prev === undefined) return Math.max(r.x - 30, 10);
  const prevRight = prev + (g.rects.find((q) => Math.round(q.x) === prev)?.w ?? r.w);
  return (prevRight + r.x) / 2;
}

/** horizontal lane between a rect's row and the next (or the margin) */
function laneBelow(y: number, g: RouteGrid): { y: number; nextTop: number | null } {
  const bottom = (() => {
    const r = g.rects.find((q) => Math.round(q.y) === Math.round(y));
    return y + (r?.h ?? 0);
  })();
  const nextTop = g.rowYs.find((v) => v > y + eps) ?? null;
  if (nextTop === null) return { y: Math.min(bottom + 26, g.height - 12), nextTop: null };
  return { y: (bottom + nextTop) / 2, nextTop };
}

/** horizontal lane between the previous row and a rect's row */
function laneAbove(y: number, g: RouteGrid): number {
  const prev = [...g.rowYs].reverse().find((v) => v < y - eps);
  if (prev === undefined) return Math.max(y - 26, 12);
  const prevBottom = prev + (g.rects.find((q) => Math.round(q.y) === prev)?.h ?? 0);
  return (prevBottom + y) / 2;
}

/** is the vertical span at x, from y0 to y1, free of unit boxes? */
function verticalClear(x: number, y0: number, y1: number, g: RouteGrid, skip: RRect[]): boolean {
  const lo = Math.min(y0, y1);
  const hi = Math.max(y0, y1);
  for (const r of g.rects) {
    if (skip.includes(r)) continue;
    if (x > r.x - 3 && x < r.x + r.w + 3 && hi > r.y + 3 && lo < r.y + r.h - 3) return false;
  }
  return true;
}

/** is the horizontal run at y, from x0 to x1, free of unit boxes? */
function horizontalClear(x0: number, x1: number, y: number, g: RouteGrid, skip: RRect[]): boolean {
  const lo = Math.min(x0, x1);
  const hi = Math.max(x0, x1);
  for (const r of g.rects) {
    if (skip.includes(r)) continue;
    if (y > r.y - 3 && y < r.y + r.h + 3 && hi > r.x + 3 && lo < r.x + r.w - 3) return false;
  }
  return true;
}

/** check whether every orthogonal segment of a polyline clears unit boxes */
export function polylineClear(
  pts: Array<[number, number]>,
  g: RouteGrid,
  skip: RRect[],
): boolean {
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    if (Math.abs(y1 - y0) <= 0.6) {
      if (!horizontalClear(x0, x1, y0, g, skip)) return false;
    } else if (Math.abs(x1 - x0) <= 0.6) {
      if (!verticalClear(x0, y0, y1, g, skip)) return false;
    } else {
      if (!horizontalClear(x0, x1, y0, g, skip) || !verticalClear(x1, y0, y1, g, skip)) {
        return false;
      }
    }
  }
  return true;
}

/** the nearest clear vertical jog x between a and the next column right */
function jogRight(a: RRect, g: RouteGrid): number {
  const next = g.colXs.find((x) => x > a.x + eps);
  return next === undefined ? a.x + a.w + 26 : (a.x + a.w + next) / 2;
}

/** columns strictly between two x positions */
function columnsBetween(x0: number, x1: number, g: RouteGrid): number[] {
  const lo = Math.min(x0, x1);
  const hi = Math.max(x0, x1);
  return g.colXs.filter((x) => x > lo + eps && x < hi - eps);
}

export interface RouteOpts {
  /** stagger index among parallel streams on the same pair */
  pairIndex?: number;
  /** stagger index among recycle lanes */
  laneIndex?: number;
  /** outgoing port name on source unit (e.g. 'distillate' vs 'bottoms') */
  sourcePort?: string;
  /** incoming port name on target unit */
  targetPort?: string;
  /** total non-implicit outgoing streams on source unit */
  sourceOutCount?: number;
  /** 0-based index among non-implicit outgoing streams on source unit */
  sourceOutIndex?: number;
  /** visual symbol height of the source unit for accurate nozzle placement */
  unitH?: number;
  /** visual symbol kind of the source unit ('vdrum', 'dcolumn', ...) */
  sourceKind?: string;
  /** visual symbol kind of the target unit ('condenser', ...) */
  targetKind?: string;
  /** total non-implicit incoming streams on target unit */
  targetInCount?: number;
  /** 0-based index among non-implicit incoming streams on target unit */
  targetInIndex?: number;
  /** visual symbol height of the target unit */
  targetUnitH?: number;
  /** previously placed segments on this sheet to discourage overlaps & crossings */
  occupiedSegments?: Segment[];
}

const TOP_PORT_RE = /^(distillate|overhead|vapor|vap|gas|top|vent|recycle|light|out1)$/i;
const BOTTOM_PORT_RE =
  /^(bottoms|bottom|liquid|liq|heavy|water|condensate|tail|tailgas|offgas|purge|co2|retentate|sulphur|sulfur|sepLiquid|flash|out2)$/i;

/**
 * Vertical offset from the unit's centerline for an outgoing nozzle.
 * Single-outlet units stay dead-center (0); multi-outlet towers/drums
 * separate overhead/vapor nozzles above center and bottoms/liquid below.
 */
export function portNozzleOffsetY(
  port: string | undefined,
  outIndex: number,
  totalOut: number,
  h: number,
): number {
  if (totalOut <= 1) return 0;
  const mag = Math.min(h * 0.36, Math.max(18, h * 0.34));
  if (port && TOP_PORT_RE.test(port)) return -mag;
  if (port && BOTTOM_PORT_RE.test(port)) return mag;
  const step = Math.min(48, Math.max(18, (h - 24) / Math.max(1, totalOut - 1)));
  return (outIndex - (totalOut - 1) / 2) * step;
}

/**
 * Vertical offset from a target unit's centerline for an incoming nozzle.
 */
export function portInletOffsetY(
  port: string | undefined,
  inIndex: number,
  totalIn: number,
  h: number,
): number {
  if (totalIn <= 1) return 0;
  const mag = Math.min(h * 0.34, Math.max(12, h * 0.28));
  if (port && /^(top|reflux|upper)$/i.test(port)) return -mag;
  if (port && /^(bottom|boilup|lower)$/i.test(port)) return mag;
  const step = Math.min(28, Math.max(12, (h - 16) / Math.max(1, totalIn - 1)));
  return Math.max(-h * 0.34, Math.min(h * 0.34, (inIndex - (totalIn - 1) / 2) * step));
}

function simplifyOrtho(raw: Array<[number, number]>): Array<[number, number]> {
  const dedup: Array<[number, number]> = [];
  for (const [x, y] of raw) {
    const prev = dedup[dedup.length - 1];
    if (prev && Math.hypot(x - prev[0], y - prev[1]) < 0.5) continue;
    dedup.push([x, y]);
  }
  const out: Array<[number, number]> = [];
  for (const p of dedup) {
    while (out.length >= 2) {
      const a = out[out.length - 2];
      const b = out[out.length - 1];
      const sameX = Math.abs(a[0] - b[0]) < 0.5 && Math.abs(b[0] - p[0]) < 0.5;
      const sameY = Math.abs(a[1] - b[1]) < 0.5 && Math.abs(b[1] - p[1]) < 0.5;
      if (sameX || sameY) out.pop();
      else break;
    }
    out.push(p);
  }
  return out;
}

function segmentOverlapAndCrossScore(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  occupied: Segment[],
): number {
  if (occupied.length === 0) return 0;
  const horiz = Math.abs(y1 - y0) < 0.5;
  const minX = Math.min(x0, x1);
  const maxX = Math.max(x0, x1);
  const minY = Math.min(y0, y1);
  const maxY = Math.max(y0, y1);
  let penalty = 0;

  for (const [ox0, oy0, ox1, oy1] of occupied) {
    const oHoriz = Math.abs(oy1 - oy0) < 0.5;
    const oMinX = Math.min(ox0, ox1);
    const oMaxX = Math.max(ox0, ox1);
    const oMinY = Math.min(oy0, oy1);
    const oMaxY = Math.max(oy0, oy1);

    if (horiz && oHoriz) {
      if (Math.abs(y0 - oy0) < 3) {
        const overlap = Math.min(maxX, oMaxX) - Math.max(minX, oMinX);
        if (overlap > 8) penalty += 120;
      }
    } else if (!horiz && !oHoriz) {
      if (Math.abs(x0 - ox0) < 3) {
        const overlap = Math.min(maxY, oMaxY) - Math.max(minY, oMinY);
        if (overlap > 8) penalty += 120;
      }
    } else if (horiz && !oHoriz) {
      if (ox0 > minX + 2 && ox0 < maxX - 2 && y0 > oMinY + 2 && y0 < oMaxY - 2) {
        penalty += 45;
      }
    } else if (!horiz && oHoriz) {
      if (x0 > oMinX + 2 && x0 < oMaxX - 2 && oy0 > minY + 2 && oy0 < maxY - 2) {
        penalty += 45;
      }
    }
  }
  return penalty;
}

function hasCollinearOverlap(pts: Array<[number, number]>, occupied: Segment[]): boolean {
  if (occupied.length === 0) return false;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    if (Math.hypot(x1 - x0, y1 - y0) < 12) continue;
    if (segmentOverlapAndCrossScore(x0, y0, x1, y1, occupied) >= 120) return true;
  }
  return false;
}

function uniqSorted(vals: number[], lo: number, hi: number): number[] {
  const rounded = vals
    .map((v) => Math.round(Math.max(lo, Math.min(hi, v))))
    .sort((a, b) => a - b);
  const out: number[] = [];
  for (const v of rounded) {
    if (out.length === 0 || v - out[out.length - 1] >= 4) out.push(v);
  }
  return out;
}

function routeOrthogonalAStar(
  stubA: [number, number],
  stubB: [number, number],
  g: RouteGrid,
  occupied: Segment[],
): Array<[number, number]> | null {
  const xsRaw: number[] = [
    stubA[0],
    stubB[0],
    Math.max(12, (g.colXs[0] ?? 40) - 28),
    Math.min(g.width - 12, g.width - 24),
  ];
  for (const r of g.rects) {
    xsRaw.push(corridorLeft(r, g), corridorRight(r, g));
  }
  const ysRaw: number[] = [stubA[1], stubB[1], 16, g.height - 14];
  for (const r of g.rects) {
    ysRaw.push(laneAbove(r.y, g), laneBelow(r.y, g).y);
    if (typeof r.bandBottom === 'number') {
      ysRaw.push(r.bandBottom, r.bandBottom + 14);
    }
  }

  const xs = uniqSorted(xsRaw, 8, g.width - 8);
  const ys = uniqSorted(ysRaw, 10, g.height - 10);

  const findNearestIdx = (arr: number[], target: number): number => {
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < arr.length; i++) {
      const d = Math.abs(arr[i] - target);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return best;
  };

  const sx = findNearestIdx(xs, stubA[0]);
  const sy = findNearestIdx(ys, stubA[1]);
  const gx = findNearestIdx(xs, stubB[0]);
  const gy = findNearestIdx(ys, stubB[1]);

  const nx = xs.length;
  const ny = ys.length;
  // state index: (yi * nx + xi) * 2 + dir (0 = horizontal, 1 = vertical)
  const totalStates = nx * ny * 2;
  const dist = new Float64Array(totalStates).fill(Infinity);
  const prev = new Int32Array(totalStates).fill(-1);
  const closed = new Uint8Array(totalStates);

  const enc = (xi: number, yi: number, d: number) => (yi * nx + xi) * 2 + d;
  const heap: Array<{ s: number; f: number }> = [];
  const pushHeap = (item: { s: number; f: number }) => {
    heap.push(item);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p].f <= heap[i].f) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const popHeap = (): { s: number; f: number } | undefined => {
    if (heap.length === 0) return undefined;
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        let best = i;
        const l = i * 2 + 1;
        const r = l + 1;
        if (l < heap.length && heap[l].f < heap[best].f) best = l;
        if (r < heap.length && heap[r].f < heap[best].f) best = r;
        if (best === i) break;
        [heap[i], heap[best]] = [heap[best], heap[i]];
        i = best;
      }
    }
    return top;
  };

  const hCost = (xi: number, yi: number) => Math.abs(xs[xi] - xs[gx]) + Math.abs(ys[yi] - ys[gy]);
  for (const d of [0, 1]) {
    const s0 = enc(sx, sy, d);
    dist[s0] = 0;
    pushHeap({ s: s0, f: hCost(sx, sy) });
  }

  let bestGoalState = -1;
  const dirs: Array<[number, number, number]> = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 1],
    [0, -1, 1],
  ];

  while (heap.length > 0) {
    const cur = popHeap()!;
    if (closed[cur.s]) continue;
    closed[cur.s] = 1;

    const dir = cur.s & 1;
    const cell = cur.s >> 1;
    const xi = cell % nx;
    const yi = (cell / nx) | 0;

    if (xi === gx && yi === gy) {
      bestGoalState = cur.s;
      break;
    }

    const x0 = xs[xi];
    const y0 = ys[yi];

    for (const [dx, dy, ndir] of dirs) {
      const nxi = xi + dx;
      const nyi = yi + dy;
      if (nxi < 0 || nxi >= nx || nyi < 0 || nyi >= ny) continue;
      const ns = enc(nxi, nyi, ndir);
      if (closed[ns]) continue;

      const x1 = xs[nxi];
      const y1 = ys[nyi];
      const clear =
        ndir === 0 ? horizontalClear(x0, x1, y0, g, []) : verticalClear(x0, y0, y1, g, []);
      if (!clear) continue;

      const segCost =
        Math.abs(x1 - x0) +
        Math.abs(y1 - y0) +
        (ndir !== dir ? 28 : 0) +
        segmentOverlapAndCrossScore(x0, y0, x1, y1, occupied);
      const ng = dist[cur.s] + segCost;
      if (ng < dist[ns]) {
        dist[ns] = ng;
        prev[ns] = cur.s;
        pushHeap({ s: ns, f: ng + hCost(nxi, nyi) });
      }
    }
  }

  if (bestGoalState < 0) return null;

  const gridPts: Array<[number, number]> = [];
  let trace = bestGoalState;
  while (trace >= 0) {
    const cell = trace >> 1;
    const xi = cell % nx;
    const yi = (cell / nx) | 0;
    gridPts.push([xs[xi], ys[yi]]);
    trace = prev[trace];
  }
  gridPts.reverse();
  return gridPts;
}

export function routeStream(
  a: RRect,
  b: RRect | null,
  g: RouteGrid,
  forward: boolean,
  opts: RouteOpts = {},
): RoutedStream {
  const {
    pairIndex = 0,
    laneIndex = 0,
    sourcePort,
    targetPort,
    sourceOutCount = 1,
    sourceOutIndex = 0,
    unitH = a.h,
    sourceKind,
    targetKind,
    targetInCount = 1,
    targetInIndex = 0,
    targetUnitH,
    occupiedSegments = [],
  } = opts;

  const sy = a.y + a.h / 2 + portNozzleOffsetY(sourcePort, sourceOutIndex, sourceOutCount, unitH);
  const topOverheadPort = Boolean(sourcePort && TOP_PORT_RE.test(sourcePort));
  const useTopAnchor =
    topOverheadPort &&
    sourceOutCount >= 2 &&
    ((sourceKind === 'vdrum' || sourceKind === 'column') ||
      (sourceKind === 'dcolumn' && targetKind === 'condenser'));
  const acx = a.x + a.w / 2;
  const topExitY = Math.max(16, a.y - 20);
  const topClear = useTopAnchor && verticalClear(acx, topExitY, a.y, g, [a]);

  // ---- sink: leaves the plant toward the margin ----
  if (!b) {
    const ex = Math.min(a.x + a.w + 64, g.width - 8);
    if (topClear) {
      const pts: Array<[number, number]> = simplifyOrtho([
        [acx, a.y],
        [acx, topExitY],
        [ex, topExitY],
      ]);
      if (polylineClear(pts, g, [a])) return { pts, endAngle: 0 };
    }

    if (horizontalClear(a.x + a.w, ex + 30, sy, g, [a])) {
      return { pts: [[a.x + a.w, sy], [ex, sy]], endAngle: 0 };
    }
    const xc = jogRight(a, g) + sourceOutIndex * 14;
    const ly = (a.bandBottom ?? laneBelow(a.y, g).y) + sourceOutIndex * 14;
    return {
      pts: [
        [a.x + a.w, sy],
        [xc, sy],
        [xc, ly],
        [Math.max(ex, xc + 24), ly],
      ],
      endAngle: 0,
    };
  }

  const th = targetUnitH ?? b.h;
  const ey = b.y + b.h / 2 + portInletOffsetY(targetPort, targetInIndex, targetInCount, th);
  const sameCol = Math.abs(b.x - a.x) <= eps;

  let candidate: RoutedStream;

  if (forward) {
    if (sameCol && b.y > a.y) {
      const cx = a.x + a.w / 2;
      if (verticalClear(cx, a.y + a.h, b.y, g, [a, b])) {
        candidate = { pts: [[cx, a.y + a.h], [cx, b.y]], endAngle: Math.PI / 2 };
      } else {
        const xc = corridorRight(a, g);
        candidate = { pts: [[a.x + a.w, sy], [xc, sy], [xc, ey], [b.x, ey]], endAngle: 0 };
      }
    } else if (b.x > a.x + eps) {
      const xc = (a.x + a.w + b.x) / 2 + pairIndex * 20;
      if (topClear && columnsBetween(a.x, b.x, g).length === 0) {
        candidate = {
          pts: simplifyOrtho([
            [acx, a.y],
            [acx, topExitY],
            [xc, topExitY],
            [xc, ey],
            [b.x, ey],
          ]),
          endAngle: 0,
        };
      } else if (columnsBetween(a.x, b.x, g).length === 0) {
        candidate = { pts: [[a.x + a.w, sy], [xc, sy], [xc, ey], [b.x, ey]], endAngle: 0 };
      } else {
        const xc0 = topClear ? acx : corridorRight(a, g);
        const xc1 = corridorLeft(b, g);
        const laneY = topClear
          ? Math.min(topExitY, laneAbove(a.y, g))
          : b.y >= a.y
            ? laneBelow(a.y, g).y
            : laneAbove(a.y, g);
        candidate = {
          pts: simplifyOrtho(
            topClear
              ? [
                  [acx, a.y],
                  [acx, laneY],
                  [xc1, laneY],
                  [xc1, ey],
                  [b.x, ey],
                ]
              : [
                  [a.x + a.w, sy],
                  [xc0, sy],
                  [xc0, laneY],
                  [xc1, laneY],
                  [xc1, ey],
                  [b.x, ey],
                ],
          ),
          endAngle: 0,
        };
      }
    } else {
      // leftward forward (serpentine band flip)
      const xc = (b.x + b.w + a.x) / 2 - pairIndex * 20;
      if (columnsBetween(b.x, a.x, g).length === 0) {
        candidate = { pts: [[a.x, sy], [xc, sy], [xc, ey], [b.x + b.w, ey]], endAngle: Math.PI };
      } else {
        const xc0 = corridorLeft(a, g);
        const xc1 = corridorRight(b, g);
        const laneY = a.bandBottom ?? (b.y >= a.y ? laneBelow(a.y, g).y : laneAbove(a.y, g));
        candidate = {
          pts: [
            [a.x, sy],
            [xc0, sy],
            [xc0, laneY],
            [xc1, laneY],
            [xc1, ey],
            [b.x + b.w, ey],
          ],
          endAngle: Math.PI,
        };
      }
    }
  } else {
    // ---- recycle: down a corridor, back along a lane below both ----
    const targetRight = b.x + b.w / 2 >= a.x + a.w / 2;
    const xc0 = targetRight ? corridorRight(a, g) : corridorLeft(a, g);
    const lowerY = Math.max(a.y, b.y);
    const { y: baseLane, nextTop } = laneBelow(lowerY, g);
    let laneY = baseLane + laneIndex * 15;
    if (nextTop !== null) laneY = Math.min(laneY, nextTop - 9);
    else laneY = Math.min(laneY, g.height - 10);

    const bcx = b.x + b.w / 2;
    if (verticalClear(bcx, laneY, b.y + b.h, g, [b])) {
      candidate = {
        pts: [
          [targetRight ? a.x + a.w : a.x, sy],
          [xc0, sy],
          [xc0, laneY],
          [bcx, laneY],
          [bcx, b.y + b.h],
        ],
        endAngle: -Math.PI / 2,
      };
    } else {
      const xc1 = targetRight ? corridorLeft(b, g) : corridorRight(b, g);
      candidate = {
        pts: [
          [targetRight ? a.x + a.w : a.x, sy],
          [xc0, sy],
          [xc0, laneY],
          [xc1, laneY],
          [xc1, ey],
          [targetRight ? b.x : b.x + b.w, ey],
        ],
        endAngle: targetRight ? 0 : Math.PI,
      };
    }
  }

  // Upgrade via obstacle-aware A* only if candidate hits a unit box or collides with an existing line
  const needsAStar =
    !polylineClear(candidate.pts, g, [a, b]) ||
    (occupiedSegments.length > 0 && hasCollinearOverlap(candidate.pts, occupiedSegments));

  if (needsAStar && candidate.pts.length >= 2) {
    const start = candidate.pts[0];
    const end = candidate.pts[candidate.pts.length - 1];
    const stubA: [number, number] =
      topClear && start[1] === a.y
        ? [acx, topExitY]
        : [start[0] >= a.x + a.w / 2 ? corridorRight(a, g) : corridorLeft(a, g), start[1]];
    const stubB: [number, number] =
      Math.abs(end[1] - (b.y + b.h)) < 1
        ? [end[0], laneBelow(b.y, g).y]
        : Math.abs(end[1] - b.y) < 1
          ? [end[0], laneAbove(b.y, g)]
          : [end[0] <= b.x + b.w / 2 ? corridorLeft(b, g) : corridorRight(b, g), end[1]];

    const mid = routeOrthogonalAStar(stubA, stubB, g, occupiedSegments);
    if (mid && mid.length >= 1) {
      const full = simplifyOrtho([start, stubA, ...mid, stubB, end]);
      if (full.length >= 2 && polylineClear(full, g, [a, b])) {
        return { pts: full, endAngle: candidate.endAngle };
      }
    }
  }

  return candidate;
}

/**
 * Polyline → SVG path. Corners are ENGINEERING-crisp: a 3px bevel just
 * enough to keep junctions clean at any zoom — the drawing-office default
 * (strict 90° elbows, never a curve).
 */
export function roundedPath(pts: Array<[number, number]>, r = 3): string {
  if (pts.length < 2) return '';
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1];
    const [cx, cy] = pts[i];
    const [nx, ny] = pts[i + 1];
    const l1 = Math.hypot(cx - px, cy - py);
    const l2 = Math.hypot(nx - cx, ny - cy);
    if (l1 < 1e-6 || l2 < 1e-6) continue;
    const r1 = Math.min(r, l1 / 2);
    const r2 = Math.min(r, l2 / 2);
    const ux1 = (cx - px) / l1;
    const uy1 = (cy - py) / l1;
    const ux2 = (nx - cx) / l2;
    const uy2 = (ny - cy) / l2;
    d += ` L ${cx - ux1 * r1} ${cy - uy1 * r1} Q ${cx} ${cy} ${cx + ux2 * r2} ${cy + uy2 * r2}`;
  }
  const last = pts[pts.length - 1];
  d += ` L ${last[0]} ${last[1]}`;
  return d;
}
