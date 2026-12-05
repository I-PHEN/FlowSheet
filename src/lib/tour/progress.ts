/** Which guided tours a visitor has already seen, kept in their browser. */

const KEY = 'processx.tour.v1';

/** One tour covers every equipment lab (the controls are the same); the plant has its own. */
export const LAB_TOUR_ID = 'lab';
export const PLANT_TOUR_ID = 'plant';

let cache: string[] | null = null;

function read(): string[] {
  if (cache) return cache;
  if (typeof window === 'undefined') return [];
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? '{}') as { seen?: unknown };
    cache = Array.isArray(raw.seen) ? raw.seen.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    cache = [];
  }
  return cache;
}

export function tourSeen(id: string): boolean {
  return read().includes(id);
}

export function markTourSeen(id: string): void {
  const cur = read();
  if (cur.includes(id)) return;
  cache = [...cur, id];
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ seen: cache }));
  } catch {
    // storage blocked: the tour may show again next visit
  }
}
