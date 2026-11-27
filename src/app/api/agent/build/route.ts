/**
 * POST /api/agent/build — START a build job, return its id immediately.
 *
 * Enforces per-client durable rate limiting, payload validation, and bounded
 * concurrency before persisting the job record and launching the orchestrator.
 */

import { NextRequest } from 'next/server';
import { runAgentBuild } from '@/lib/agent/orchestrator';
import { CachedLlm, createSmartLlm, TokenMeter } from '@/lib/agent/llm';
import {
  createJob,
  isJobAborted,
  MAX_RUNNING_JOBS,
  MAX_RUNNING_JOBS_PER_CLIENT,
  runningJobCounts,
} from '@/lib/agent/jobStore';
import { checkRateLimitDurable, requestClientKey } from '@/lib/server/rateLimit';
import { buildRequestSchema, readJsonWithLimit } from '@/lib/server/validation';

export const runtime = 'nodejs';
export const maxDuration = 600;

export async function POST(req: NextRequest) {
  const clientKey = requestClientKey(req);
  const quota = await checkRateLimitDurable(`build:${clientKey}`, 6, 10 * 60_000);
  if (!quota.allowed) {
    return Response.json(
      { error: 'Too many build requests — please wait a moment and try again.' },
      { status: 429, headers: { 'Retry-After': String(quota.retryAfterSeconds) } },
    );
  }

  const rawBody = await readJsonWithLimit(req, 16_384);
  if (!rawBody.ok) {
    return Response.json({ error: rawBody.error }, { status: rawBody.status });
  }

  const parsed = buildRequestSchema.safeParse(rawBody.data);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? 'a non-empty "brief" string is required' },
      { status: 400 },
    );
  }

  const counts = await runningJobCounts(clientKey);
  if (counts.forClient >= MAX_RUNNING_JOBS_PER_CLIENT) {
    return Response.json(
      { error: 'You already have active builds running — wait for one to finish or stop it.' },
      { status: 429 },
    );
  }
  if (counts.total >= MAX_RUNNING_JOBS) {
    return Response.json(
      { error: 'too many builds are running right now — try again in a minute' },
      { status: 429 },
    );
  }

  const brief = parsed.data.brief;
  const job = await createJob(brief, { kind: 'build', clientKey });

  void (async () => {
    const meter = new TokenMeter();
    const llm = new CachedLlm(createSmartLlm({ meter, jsonMode: true, timeoutMs: 45_000 }), meter);
    try {
      await runAgentBuild(brief, {
        llm,
        emit: (e) => job.emit(e),
        meter,
        shouldStop: () => isJobAborted(job),
        compileBlueprint: true,
      });
    } catch {
      job.emit({ type: 'error', message: 'the build crashed unexpectedly' });
      job.emit({ type: 'done', success: false, graph: null, unitCount: 0, streamCount: 0 });
    }
  })();

  return Response.json({ jobId: job.id });
}
