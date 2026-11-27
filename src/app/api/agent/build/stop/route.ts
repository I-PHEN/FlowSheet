/**
 * POST /api/agent/build/stop — cancel a running build job (in memory + DB).
 */

import { NextRequest } from 'next/server';
import { stopJob } from '@/lib/agent/jobStore';
import { checkRateLimitDurable, requestClientKey } from '@/lib/server/rateLimit';
import { readJsonWithLimit, stopJobSchema } from '@/lib/server/validation';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const clientKey = requestClientKey(req);
  const quota = await checkRateLimitDurable(`stop:${clientKey}`, 30, 60_000);
  if (!quota.allowed) {
    return Response.json(
      { error: 'Too many stop requests' },
      { status: 429, headers: { 'Retry-After': String(quota.retryAfterSeconds) } },
    );
  }

  const rawBody = await readJsonWithLimit(req, 4_096);
  if (!rawBody.ok) {
    return Response.json({ error: rawBody.error }, { status: rawBody.status });
  }

  const parsed = stopJobSchema.safeParse(rawBody.data);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? 'a "jobId" string is required' },
      { status: 400 },
    );
  }

  await stopJob(parsed.data.jobId);
  return Response.json({ ok: true });
}
