import { DistillationInputSchema } from '@/lib/distillation/schema';
import { solveDistillation } from '@/lib/distillation/solver';
import { checkRateLimit, requestClientKey } from '@/lib/server/rateLimit';
import { readJsonWithLimit } from '@/lib/server/validation';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const quota = checkRateLimit(`simulate:${requestClientKey(req)}`, 120, 60_000);
  if (!quota.allowed) {
    return Response.json(
      { error: 'Rate limit exceeded. Please retry shortly.' },
      { status: 429, headers: { 'Retry-After': String(quota.retryAfterSeconds) } },
    );
  }

  const bodyRes = await readJsonWithLimit(req, 16 * 1024);
  if (!bodyRes.ok) {
    return Response.json({ error: bodyRes.error }, { status: bodyRes.status });
  }

  const parsed = DistillationInputSchema.safeParse(bodyRes.data);
  if (!parsed.success) {
    return Response.json(
      {
        error: 'Invalid distillation simulation inputs',
        issues: parsed.error.issues.map((iss) => ({
          path: iss.path.join('.'),
          message: iss.message,
        })),
      },
      { status: 400 },
    );
  }

  const result = solveDistillation(parsed.data);
  return Response.json(result);
}
