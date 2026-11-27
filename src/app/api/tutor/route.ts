import {
  GibbsRequestSchema,
  type GibbsStreamEvent,
  streamGibbsTurn,
} from '@/lib/distillation/gibbs';
import { checkRateLimit, requestClientKey } from '@/lib/server/rateLimit';
import { readJsonWithLimit } from '@/lib/server/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const quota = checkRateLimit(`tutor:${requestClientKey(req)}`, 60, 60_000);
  if (!quota.allowed) {
    return Response.json(
      { error: 'Rate limit exceeded for Gibbs tutor. Please wait a moment.' },
      { status: 429, headers: { 'Retry-After': String(quota.retryAfterSeconds) } },
    );
  }

  const bodyRes = await readJsonWithLimit(req, 64 * 1024);
  if (!bodyRes.ok) {
    return Response.json({ error: bodyRes.error }, { status: bodyRes.status });
  }

  const parsed = GibbsRequestSchema.safeParse(bodyRes.data);
  if (!parsed.success) {
    return Response.json(
      {
        error: 'Validation failed for tutor request',
        issues: parsed.error.issues.map((iss) => ({
          path: iss.path.join('.'),
          message: iss.message,
        })),
      },
      { status: 400 },
    );
  }

  if (!(process.env.GOOGLE_API_KEY ?? '').trim()) {
    return Response.json(
      {
        error: 'GOOGLE_API_KEY is not configured',
      },
      { status: 503 },
    );
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const emit = (ev: GibbsStreamEvent) => {
        if (closed || req.signal.aborted) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(ev)}\n\n`));
        } catch {
          closed = true;
        }
      };

      emit({ type: 'status', text: 'Reading T-101 state...' });

      try {
        await streamGibbsTurn(parsed.data, emit, req.signal);
      } catch (err) {
        emit({
          type: 'error',
          message: err instanceof Error ? err.message : 'Unexpected tutor error',
        });
      } finally {
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // already closed
          }
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
