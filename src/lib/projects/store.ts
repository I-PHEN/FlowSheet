/**
 * Write-through project store — IndexedDB (instant offline cache) synced
 * cleanly with SQLite via `/api/plants` for durability and shareable URLs.
 */

import type { FlowGraph } from '@/lib/engine/graph';
import type { SavedPlant } from '@/lib/agent/protocol';
import { LIBRARY_KEY } from '@/lib/agent/protocol';
import {
  getOwnerId,
  recordFromSaved,
  recordFromImport,
  safeKpis,
  type PlantRecord,
} from './record';

const DB_NAME = 'flowsheet';
const STORE = 'plants';
const DB_VERSION = 1;
const MIGRATED_KEY = 'fs.legacy.migrated';
const SYNC_TIMEOUT_MS = 4500;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('indexedDB open failed'));
  });
}

async function tx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = run(t.objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('indexedDB request failed'));
    t.oncomplete = () => db.close();
  });
}

async function idbGetAll(): Promise<PlantRecord[]> {
  try {
    const all = await tx<PlantRecord[]>('readonly', (s) => s.getAll() as IDBRequest<PlantRecord[]>);
    return (Array.isArray(all) ? all : [])
      .filter((r) => r && Array.isArray(r.graph?.units))
      .map((r) => ({ ...r, kpis: safeKpis(r.kpis) }));
  } catch {
    return [];
  }
}

async function idbGet(id: string): Promise<PlantRecord | null> {
  try {
    const rec = await tx<PlantRecord | undefined>('readonly', (s) => s.get(id) as IDBRequest<PlantRecord | undefined>);
    if (!rec) return null;
    return { ...rec, kpis: safeKpis(rec.kpis) };
  } catch {
    return null;
  }
}

async function idbPut(rec: PlantRecord): Promise<void> {
  try {
    await tx('readwrite', (s) => s.put(rec) as IDBRequest<IDBValidKey>);
  } catch {
    // ignore IndexedDB failures in restricted browsers
  }
}

async function idbDelete(id: string): Promise<void> {
  try {
    await tx('readwrite', (s) => s.delete(id) as IDBRequest<undefined>);
  } catch {
    // ignore
  }
}

async function apiListPlants(ownerId: string): Promise<PlantRecord[] | null> {
  if (typeof window === 'undefined') return null;
  try {
    const res = await fetch(`/api/plants?ownerId=${encodeURIComponent(ownerId)}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(SYNC_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { plants?: PlantRecord[] };
    return Array.isArray(data.plants) ? data.plants : null;
  } catch {
    return null;
  }
}

async function apiGetPlant(id: string): Promise<PlantRecord | null> {
  if (typeof window === 'undefined') return null;
  try {
    const res = await fetch(`/api/plants/${encodeURIComponent(id)}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(SYNC_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { plant?: PlantRecord };
    return data.plant && Array.isArray(data.plant.graph?.units)
      ? { ...data.plant, kpis: safeKpis(data.plant.kpis) }
      : null;
  } catch {
    return null;
  }
}

async function apiPutPlant(rec: PlantRecord): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    const res = await fetch(`/api/plants/${encodeURIComponent(rec.id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(rec),
      signal: AbortSignal.timeout(SYNC_TIMEOUT_MS),
    });
    return res.ok;
  } catch (err) {
    console.warn('[projects/store] server save failed (retained in IndexedDB):', (err as Error).message);
    return false;
  }
}

async function apiDeletePlant(id: string, ownerId: string): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    await fetch(
      `/api/plants/${encodeURIComponent(id)}?ownerId=${encodeURIComponent(ownerId)}`,
      {
        method: 'DELETE',
        signal: AbortSignal.timeout(SYNC_TIMEOUT_MS),
      },
    );
  } catch {
    // non-fatal
  }
}

/** one-shot: fold the legacy localStorage library into the store */
export async function ensureMigrated(): Promise<void> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return;
  try {
    if (window.localStorage.getItem(MIGRATED_KEY)) return;
    const raw = window.localStorage.getItem(LIBRARY_KEY);
    if (raw) {
      const legacy = JSON.parse(raw) as SavedPlant[];
      if (Array.isArray(legacy) && legacy.length > 0) {
        const ownerId = getOwnerId();
        for (const sp of legacy) {
          try {
            await putPlant(recordFromSaved(sp, ownerId));
          } catch {
            /* a bad legacy record never blocks the rest */
          }
        }
      }
    }
    window.localStorage.setItem(MIGRATED_KEY, '1');
  } catch {
    /* storage unavailable — migration retried on next visit */
  }
}

export async function listPlants(): Promise<PlantRecord[]> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return [];
  await ensureMigrated();

  const ownerId = getOwnerId();
  const [localList, remoteList] = await Promise.all([idbGetAll(), apiListPlants(ownerId)]);

  if (!remoteList) {
    return localList.sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
  }

  const byId = new Map<string, PlantRecord>();
  const remoteMap = new Map(remoteList.map((r) => [r.id, r]));

  for (const r of remoteList) {
    byId.set(r.id, { ...r, kpis: safeKpis(r.kpis) });
  }

  for (const local of localList) {
    const remote = remoteMap.get(local.id);
    if (!remote) {
      byId.set(local.id, local);
      if (local.ownerId === ownerId) {
        void apiPutPlant(local);
      }
    } else if ((local.updatedAt ?? '') > (remote.updatedAt ?? '')) {
      byId.set(local.id, local);
      if (local.ownerId === ownerId) {
        void apiPutPlant(local);
      }
    }
  }

  // Warm IndexedDB with any server records missing or newer locally
  for (const rec of remoteList) {
    const local = localList.find((l) => l.id === rec.id);
    if (!local || (rec.updatedAt ?? '') > (local.updatedAt ?? '')) {
      void idbPut(rec);
    }
  }

  return Array.from(byId.values()).sort((a, b) =>
    (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''),
  );
}

export async function getPlant(id: string): Promise<PlantRecord | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return null;
  const [local, remote] = await Promise.all([idbGet(id), apiGetPlant(id)]);

  if (remote && (!local || (remote.updatedAt ?? '') >= (local.updatedAt ?? ''))) {
    void idbPut(remote);
    return remote;
  }
  return local ?? remote ?? null;
}

export async function putPlant(rec: PlantRecord): Promise<void> {
  if (typeof window !== 'undefined' && 'indexedDB' in window) {
    await tx('readwrite', (s) => s.put(rec) as IDBRequest<IDBValidKey>);
  }
  await apiPutPlant(rec);
}

export async function deletePlant(id: string): Promise<void> {
  await idbDelete(id);
  await apiDeletePlant(id, getOwnerId());
}

/** find a legacy record by its old slug (pre-migration `?load=slug` links) */
export function findLegacyBySlug(slug: string): SavedPlant | null {
  if (typeof window === 'undefined') return null;
  try {
    const list = JSON.parse(window.localStorage.getItem(LIBRARY_KEY) ?? '[]') as SavedPlant[];
    return list.find((r) => r.slug === slug) ?? null;
  } catch {
    return null;
  }
}

/** download a record as a portable .flowsheet.json */
export function exportRecord(rec: PlantRecord): void {
  const payload = {
    app: 'Flowsheet',
    kind: 'plant',
    exportedAt: new Date().toISOString(),
    name: rec.name,
    brief: rec.brief,
    graph: rec.graph,
    kpis: rec.kpis,
    verdict: rec.verdict,
    productionTpd: rec.productionTpd,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safe = rec.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'plant';
  a.href = url;
  a.download = `${safe}.flowsheet.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** read a picked file back into a fresh record owned by this browser */
export async function importRecord(file: File): Promise<PlantRecord | null> {
  const text = await file.text();
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  return recordFromImport(json);
}

/** a graph's fingerprint, for thumbnails that change when the plant does */
export function graphStamp(graph: FlowGraph): string {
  return `${graph.units.length}u${graph.streams.length}s${graph.units.map((u) => u.id).join('.')}`;
}
