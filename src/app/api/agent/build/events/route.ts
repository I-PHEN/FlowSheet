/**
 * GET /api/agent/build/events?id=<jobId> — the build's resumable SSE stream.
 *
 * Uses live in-memory replay/subscription when the worker process holds the
 * job, and seamlessly falls back to SQLite-backed replay & polling across
 * server restarts or multiple worker instances.
 */

import { NextRequest } from 'next/server';
import { getJobEventsAfter, getJobSnapshot } from '@/lib/agent/jobStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 600;

const SSE_HEADERS: Record<string, string> = {
  'Content-Type': 'text/event-stream; charset=utf-8',
  'Cache-Control': 'no-cache, no-transform',
  'X-Accel-Buffering': 'no',
  Connection: 'keep-alive',
};

const HEARTBEAT_MS = 10_000;
const DB_POLL_MS = 750;

function frame(je: { seq: number; event: unknown }): string {
  return `id: ${je.seq}\ndata: ${JSON.stringify(je.event)}\n\n`;
}

export async function GET(req: NextRequest) {
  const encoder = new TextEncoder();
  const id = new URL(req.url).searchParams.get('id') ?? '';
  const snap = id
    ? await getJobSnapshot(id)
    : { found: false, finished: true, status: 'gone' };

  if (!snap.found) {
    return new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(encoder.encode('event: gone\ndata: {}\n\n'));
          controller.close();
        },
      }),
      { headers: SSE_HEADERS },
    );
  }

  const lastIdRaw = req.headers.get('last-event-id');
  const parsedLastId = Number.parseInt(lastIdRaw ?? '0', 10);
  const startSeq = Number.isFinite(parsedLastId) ? Math.max(0, parsedLastId) : 0;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      let unsubscribe: (() => void) | null = null;
      let heartbeat: ReturnType<typeof setInterval> | null = null;
      let pollTimer: ReturnType<typeof setInterval> | null = null;

      const cleanup = () => {
        if (closed) return;
        closed = true;
        if (heartbeat) clearInterval(heartbeat);
        if (pollTimer) clearInterval(pollTimer);
        unsubscribe?.();
        try {
          controller.close();
        } catch {
          // already closed
        }
      };

      const send = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          cleanup();
        }
      };

      send('retry: 2000\n\n');

      // Fast synchronous path when the running job lives in this process
      const liveJob = snap.liveJob;
      if (liveJob) {
        for (const je of liveJob.replayAfter(startSeq)) {
          send(frame(je));
          if (je.event.type === 'done') {
            cleanup();
            return;
          }
        }
        if (liveJob.finished) {
          cleanup();
          return;
        }

        unsubscribe = liveJob.subscribe((je) => {
          send(frame(je));
          if (je.event.type === 'done') cleanup();
        });
        heartbeat = setInterval(() => send(': ping\n\n'), HEARTBEAT_MS);
        req.signal.addEventListener('abort', cleanup);
        return;
      }

      // Cross-instance / post-restart durable SQLite replay + tail polling
      let cursor = startSeq;
      let polling = false;

      const drainDb = async () => {
        if (closed || polling) return;
        polling = true;
        try {
          const batch = await getJobEventsAfter(id, cursor);
          for (const je of batch) {
            cursor = Math.max(cursor, je.seq);
            send(frame(je));
            if (je.event.type === 'done') {
              cleanup();
              return;
            }
          }
          if (!closed) {
            const latestSnap = await getJobSnapshot(id);
            if (!latestSnap.found || latestSnap.finished) {
              // One final check in case done event committed just before finished flag
              const tail = await getJobEventsAfter(id, cursor);
              for (const je of tail) {
                cursor = Math.max(cursor, je.seq);
                send(frame(je));
              }
              cleanup();
            }
          }
        } finally {
          polling = false;
        }
      };

      void drainDb();
      pollTimer = setInterval(() => {
        void drainDb();
      }, DB_POLL_MS);
      heartbeat = setInterval(() => send(': ping\n\n'), HEARTBEAT_MS);
      req.signal.addEventListener('abort', cleanup);
    },
  });

  return new Response(stream, { headers: SSE_HEADERS });
}
