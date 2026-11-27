/**
 * Build job store — decouples a running build from any single HTTP
 * connection and persists job metadata + events into SQLite via Prisma so
 * reconnects, cancellations, and completed replays survive server restarts
 * and multi-worker instances.
 */

import { randomUUID } from 'crypto';
import { db, ensureDbReady } from '@/lib/db';
import type { BuildEvent } from './protocol';

/** a buffered event + its 1-based, monotonic sequence number */
export interface JobEvent {
  seq: number;
  event: BuildEvent;
}

type Subscriber = (je: JobEvent) => void;

/** max concurrently RUNNING builds across all clients (finished ones don't count) */
export const MAX_RUNNING_JOBS = 6;
/** max concurrently RUNNING builds per client key */
export const MAX_RUNNING_JOBS_PER_CLIENT = 2;
/** a running job is swept after this long (stuck retries, orphaned tabs…) */
const RUNNING_TTL_MS = 30 * 60_000;
/** finished jobs linger in hot memory so fast reconnects replay synchronously */
const DONE_TTL_MS = 5 * 60_000;
/** finished jobs remain queryable from SQLite for 24h */
const DB_DONE_RETENTION_MS = 24 * 60 * 60_000;
const SWEEP_INTERVAL_MS = 60_000;
const ABORT_POLL_INTERVAL_MS = 1500;

export class BuildJob {
  readonly id = randomUUID();
  readonly brief: string;
  readonly kind: 'build' | 'remix';
  readonly clientKey: string;
  readonly createdAt = Date.now();
  aborted = false;

  private events: JobEvent[] = [];
  private subscribers = new Set<Subscriber>();
  private doneAt: number | null = null;
  private seq = 0;
  private writeChain: Promise<void> = Promise.resolve();
  private lastAbortPollAt = 0;

  constructor(brief: string, kind: 'build' | 'remix' = 'build', clientKey = 'local') {
    this.brief = brief;
    this.kind = kind;
    this.clientKey = clientKey;
  }

  get finished(): boolean {
    return this.doneAt !== null;
  }

  /** when the `done` event landed (null while running) — for the sweeper */
  get finishedAt(): number | null {
    return this.doneAt;
  }

  /** append + broadcast synchronously in memory, and queue ordered DB write */
  emit(event: BuildEvent): void {
    if (this.doneAt !== null) return;
    const je: JobEvent = { seq: ++this.seq, event };
    this.events.push(je);
    const isDone = event.type === 'done';
    if (isDone) this.doneAt = Date.now();

    for (const sub of this.subscribers) {
      try {
        sub(je);
      } catch {
        // a broken subscriber never breaks the build
      }
    }

    const doneStatus = isDone ? (event.success ? 'done' : 'error') : undefined;
    const payloadJson = JSON.stringify(event);
    this.writeChain = this.writeChain.then(async () => {
      try {
        await ensureDbReady();
        await db.$transaction([
          db.buildJobEvent.create({
            data: {
              jobId: this.id,
              seq: je.seq,
              eventType: event.type,
              payloadJson,
            },
          }),
          db.buildJobRecord.updateMany({
            where: { id: this.id },
            data: {
              lastSeq: je.seq,
              ...(doneStatus ? { status: doneStatus, finishedAt: new Date() } : {}),
            },
          }),
        ]);
      } catch {
        // DB hiccup must never crash an in-flight build
      }
    });
  }

  /** await all queued DB writes for this job */
  flush(): Promise<void> {
    return this.writeChain;
  }

  /** buffered events strictly after `seq` (0 → everything) */
  replayAfter(seq: number): JobEvent[] {
    if (seq <= 0) return this.events;
    let lo = 0;
    let hi = this.events.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.events[mid].seq <= seq) lo = mid + 1;
      else hi = mid;
    }
    return this.events.slice(lo);
  }

  subscribe(sub: Subscriber): () => void {
    this.subscribers.add(sub);
    return () => {
      this.subscribers.delete(sub);
    };
  }

  /** user cancel — the orchestrator polls this between phases/turns */
  stop(): void {
    this.aborted = true;
  }

  /** throttled check against SQLite in case another worker received /stop */
  pollRemoteAbort(): void {
    if (this.aborted || this.doneAt !== null) return;
    const now = Date.now();
    if (now - this.lastAbortPollAt < ABORT_POLL_INTERVAL_MS) return;
    this.lastAbortPollAt = now;
    void db.buildJobRecord
      .findUnique({ where: { id: this.id }, select: { aborted: true } })
      .then((row) => {
        if (row?.aborted) this.aborted = true;
      })
      .catch(() => {
        /* non-fatal */
      });
  }
}

// ── module-level hot cache on globalThis ────────────────────────────────────

interface JobsGlobal {
  __pspBuildJobs?: Map<string, BuildJob>;
  __pspBuildJobsSweeper?: ReturnType<typeof setInterval> | null;
}

const G = globalThis as typeof globalThis & JobsGlobal;
const jobs = (G.__pspBuildJobs ??= new Map<string, BuildJob>());

async function sweepExpiredDbJobs(): Promise<void> {
  try {
    await ensureDbReady();
    const now = Date.now();
    const staleRunningBefore = new Date(now - RUNNING_TTL_MS);
    const expiredDoneBefore = new Date(now - DB_DONE_RETENTION_MS);

    await db.buildJobRecord.updateMany({
      where: { status: 'running', createdAt: { lt: staleRunningBefore } },
      data: { status: 'error', finishedAt: new Date(now) },
    });
    await db.buildJobRecord.deleteMany({
      where: { finishedAt: { lt: expiredDoneBefore } },
    });
  } catch {
    // non-fatal
  }
}

function ensureSweeper() {
  if (G.__pspBuildJobsSweeper) return;
  const sweeper = setInterval(() => {
    const now = Date.now();
    for (const [id, job] of jobs) {
      const ttl = job.finished ? DONE_TTL_MS : RUNNING_TTL_MS;
      const age = job.finished ? now - (job.finishedAt ?? now) : now - job.createdAt;
      if (age > ttl) jobs.delete(id);
    }
    void sweepExpiredDbJobs();
  }, SWEEP_INTERVAL_MS);
  (sweeper as unknown as { unref?: () => void }).unref?.();
  G.__pspBuildJobsSweeper = sweeper;
}

export function runningJobCount(): number {
  let n = 0;
  for (const job of jobs.values()) if (!job.finished) n++;
  return n;
}

export async function runningJobCounts(
  clientKey?: string,
): Promise<{ total: number; forClient: number }> {
  const seenIds = new Set<string>();
  let total = 0;
  let forClient = 0;
  const now = Date.now();

  for (const job of jobs.values()) {
    if (!job.finished && now - job.createdAt <= RUNNING_TTL_MS) {
      seenIds.add(job.id);
      total++;
      if (clientKey && job.clientKey === clientKey) forClient++;
    }
  }

  try {
    await ensureDbReady();
    const staleBefore = new Date(now - RUNNING_TTL_MS);
    await db.buildJobRecord.updateMany({
      where: { status: 'running', createdAt: { lt: staleBefore } },
      data: { status: 'error', finishedAt: new Date(now) },
    });
    const dbRunning = await db.buildJobRecord.findMany({
      where: { status: 'running' },
      select: { id: true, clientKey: true },
    });
    for (const row of dbRunning) {
      if (seenIds.has(row.id)) continue;
      seenIds.add(row.id);
      total++;
      if (clientKey && row.clientKey === clientKey) forClient++;
    }
  } catch {
    // fallback to hot cache count
  }

  return { total, forClient };
}

export async function createJob(
  brief: string,
  opts?: { kind?: 'build' | 'remix'; clientKey?: string },
): Promise<BuildJob> {
  ensureSweeper();
  const kind = opts?.kind ?? 'build';
  const clientKey = (opts?.clientKey ?? 'local').slice(0, 64);
  const job = new BuildJob(brief, kind, clientKey);
  jobs.set(job.id, job);

  try {
    await ensureDbReady();
    await db.buildJobRecord.create({
      data: {
        id: job.id,
        brief,
        kind,
        clientKey,
        status: 'running',
      },
    });
  } catch {
    // Continue with in-memory execution if DB unavailable
  }

  return job;
}

export function getJob(id: string): BuildJob | undefined {
  return jobs.get(id);
}

export async function getJobSnapshot(id: string): Promise<{
  found: boolean;
  finished: boolean;
  status: string;
  liveJob?: BuildJob;
}> {
  const live = jobs.get(id);
  if (live) {
    return {
      found: true,
      finished: live.finished,
      status: live.finished ? 'done' : live.aborted ? 'stopped' : 'running',
      liveJob: live,
    };
  }

  try {
    await ensureDbReady();
    const row = await db.buildJobRecord.findUnique({ where: { id } });
    if (!row) return { found: false, finished: true, status: 'gone' };
    return {
      found: true,
      finished: row.status !== 'running',
      status: row.status,
    };
  } catch {
    return { found: false, finished: true, status: 'gone' };
  }
}

export async function getJobEventsAfter(id: string, seq: number): Promise<JobEvent[]> {
  const live = jobs.get(id);
  if (live) return live.replayAfter(seq);

  try {
    await ensureDbReady();
    const rows = await db.buildJobEvent.findMany({
      where: { jobId: id, seq: { gt: Math.max(0, seq) } },
      orderBy: { seq: 'asc' },
    });
    const out: JobEvent[] = [];
    for (const r of rows) {
      try {
        out.push({ seq: r.seq, event: JSON.parse(r.payloadJson) as BuildEvent });
      } catch {
        // skip corrupted row
      }
    }
    return out;
  } catch {
    return [];
  }
}

export async function stopJob(id: string): Promise<void> {
  const live = jobs.get(id);
  if (live && !live.finished) live.stop();

  try {
    await ensureDbReady();
    await db.buildJobRecord.updateMany({
      where: { id, status: 'running' },
      data: { aborted: true, status: 'stopped', finishedAt: new Date() },
    });
  } catch {
    // non-fatal
  }
}

export function isJobAborted(job: BuildJob): boolean {
  job.pollRemoteAbort();
  return job.aborted;
}

/** Testing helper: removes only the in-memory hot entry so DB replay is exercised. */
export function evictMemoryJobForTest(id: string): void {
  jobs.delete(id);
}
