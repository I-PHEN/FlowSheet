import { NextResponse } from 'next/server';
import { checkDbHealth } from '@/lib/db';
import { runningJobCounts } from '@/lib/agent/jobStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const [dbHealth, counts] = await Promise.all([
    checkDbHealth(),
    runningJobCounts().catch(() => ({ total: 0, forClient: 0 })),
  ]);

  const ok = dbHealth === 'ok';
  return NextResponse.json(
    {
      status: ok ? 'ok' : 'degraded',
      service: 'flowsheet',
      db: dbHealth,
      runningJobs: counts.total,
      timestamp: new Date().toISOString(),
    },
    { status: ok ? 200 : 503 },
  );
}
