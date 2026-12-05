import {
  CstrGibbsRequestSchema,
  type CstrGibbsStreamEvent,
  streamCstrGibbsTurn,
} from '@/lib/cstr/gibbs';
import {
  GibbsRequestSchema,
  type GibbsStreamEvent,
  streamGibbsTurn,
} from '@/lib/distillation/gibbs';
import {
  HxGibbsRequestSchema,
  type HxGibbsStreamEvent,
  streamHxGibbsTurn,
} from '@/lib/heatExchanger/gibbs';
import {
  PlantGibbsRequestSchema,
  type PlantGibbsStreamEvent,
  streamPlantGibbsTurn,
} from '@/lib/plant/gibbs';
import { checkRateLimit, requestClientKey } from '@/lib/server/rateLimit';
import { readJsonWithLimit } from '@/lib/server/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const clientKey = requestClientKey(req);
  const dailyQuota = checkRateLimit(`tutor:daily:${clientKey}`, 20, 86_400_000);
  if (!dailyQuota.allowed) {
    return Response.json(
      {
        error:
          'Gibbs AI daily demo cap reached (20 turns). All 3D physics sliders, McCabe–Thiele diagrams, Guided Chapters, and Autopsy cases remain 100% live.',
        code: 'TUTOR_CAP',
      },
      { status: 429, headers: { 'Retry-After': String(dailyQuota.retryAfterSeconds) } },
    );
  }

  const burstQuota = checkRateLimit(`tutor:burst:${clientKey}`, 8, 60_000);
  if (!burstQuota.allowed) {
    return Response.json(
      {
        error: 'Gibbs tutor burst limit reached. Please wait a moment before sending another prompt.',
        code: 'TUTOR_BURST',
      },
      { status: 429, headers: { 'Retry-After': String(burstQuota.retryAfterSeconds) } },
    );
  }

  const bodyRes = await readJsonWithLimit(req, 64 * 1024);
  if (!bodyRes.ok) {
    return Response.json({ error: bodyRes.error }, { status: bodyRes.status });
  }

  const rawBody = bodyRes.data as { equipment?: unknown };
  const isHeatExchanger = rawBody?.equipment === 'heat-exchanger';
  const isCstr = rawBody?.equipment === 'cstr';
  const isPlant = rawBody?.equipment === 'plant';

  if (isPlant) {
    const parsedPlant = PlantGibbsRequestSchema.safeParse(bodyRes.data);
    if (!parsedPlant.success) {
      return Response.json(
        {
          error: 'Validation failed for Plant Train tutor request',
          issues: parsedPlant.error.issues.map((iss) => ({
            path: iss.path.join('.'),
            message: iss.message,
          })),
        },
        { status: 400 },
      );
    }

    if (!(process.env.GOOGLE_API_KEY ?? '').trim()) {
      return Response.json({ error: 'GOOGLE_API_KEY is not configured' }, { status: 503 });
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        let closed = false;
        const emit = (ev: PlantGibbsStreamEvent) => {
          if (closed || req.signal.aborted) return;
          try {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(ev)}\n\n`));
          } catch {
            closed = true;
          }
        };

        emit({ type: 'status', text: 'Reading connected PG plant state...' });
        try {
          await streamPlantGibbsTurn(parsedPlant.data, emit, req.signal);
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

  if (isCstr) {
    const parsedCstr = CstrGibbsRequestSchema.safeParse(bodyRes.data);
    if (!parsedCstr.success) {
      return Response.json(
        {
          error: 'Validation failed for R-100 tutor request',
          issues: parsedCstr.error.issues.map((iss) => ({
            path: iss.path.join('.'),
            message: iss.message,
          })),
        },
        { status: 400 },
      );
    }

    if (!(process.env.GOOGLE_API_KEY ?? '').trim()) {
      return Response.json({ error: 'GOOGLE_API_KEY is not configured' }, { status: 503 });
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        let closed = false;
        const emit = (ev: CstrGibbsStreamEvent) => {
          if (closed || req.signal.aborted) return;
          try {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(ev)}\n\n`));
          } catch {
            closed = true;
          }
        };

        emit({ type: 'status', text: 'Reading R-100 state...' });
        try {
          await streamCstrGibbsTurn(parsedCstr.data, emit, req.signal);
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

  if (isHeatExchanger) {
    const parsedHx = HxGibbsRequestSchema.safeParse(bodyRes.data);
    if (!parsedHx.success) {
      return Response.json(
        {
          error: 'Validation failed for E-100 tutor request',
          issues: parsedHx.error.issues.map((iss) => ({
            path: iss.path.join('.'),
            message: iss.message,
          })),
        },
        { status: 400 },
      );
    }

    if (!(process.env.GOOGLE_API_KEY ?? '').trim()) {
      return Response.json({ error: 'GOOGLE_API_KEY is not configured' }, { status: 503 });
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        let closed = false;
        const emit = (ev: HxGibbsStreamEvent) => {
          if (closed || req.signal.aborted) return;
          try {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(ev)}\n\n`));
          } catch {
            closed = true;
          }
        };

        emit({ type: 'status', text: 'Reading E-100 state...' });
        try {
          await streamHxGibbsTurn(parsedHx.data, emit, req.signal);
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
