import { compareDistillationRuns } from '@/lib/distillation/compare';
import { CompareRequestSchema } from '@/lib/distillation/schema';
import { checkRateLimit, requestClientKey } from '@/lib/server/rateLimit';
import { readJsonWithLimit } from '@/lib/server/validation';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const quota = checkRateLimit(`compare:${requestClientKey(req)}`, 90, 60_000);
  if (!quota.allowed) {
    return Response.json(
      { error: 'Rate limit exceeded. Please retry shortly.' },
      { status: 429, headers: { 'Retry-After': String(quota.retryAfterSeconds) } },
    );
  }

  const bodyRes = await readJsonWithLimit(req, 32 * 1024);
  if (!bodyRes.ok) {
    return Response.json({ error: bodyRes.error }, { status: bodyRes.status });
  }

  const parsed = CompareRequestSchema.safeParse(bodyRes.data);
  if (!parsed.success) {
    return Response.json(
      {
        error: 'Invalid comparison payload',
        issues: parsed.error.issues.map((iss) => ({
          path: iss.path.join('.'),
          message: iss.message,
        })),
      },
      { status: 400 },
    );
  }

  const comparison = compareDistillationRuns(parsed.data.baseline, parsed.data.current);
  return Response.json(comparison);
}
