import { NextRequest, NextResponse } from 'next/server';
import { baseCase, executeGraph, run } from '@/lib/engine';
import type { PlantSpec } from '@/lib/engine/plant';
import { validateGraph } from '@/lib/engine/validate';
import { checkRateLimitDurable, requestClientKey } from '@/lib/server/rateLimit';
import {
  flowGraphSchema,
  parseValidatedFlowGraph,
  readJsonWithLimit,
} from '@/lib/server/validation';

export const runtime = 'nodejs';

/**
 * POST /api/solve — server-side process solver.
 *
 * Supports both:
 *  - Generalized graph solves: `{ graph: FlowGraph }` (Zod + domain validated)
 *  - Legacy reference ammonia sweeps: partial `PlantSpec` merged onto `baseCase()`
 */
export async function POST(req: NextRequest) {
  const clientKey = requestClientKey(req);
  const quota = await checkRateLimitDurable(`solve:${clientKey}`, 60, 60_000);
  if (!quota.allowed) {
    return NextResponse.json(
      { error: 'Too many solve requests — please wait a moment.' },
      { status: 429, headers: { 'Retry-After': String(quota.retryAfterSeconds) } },
    );
  }

  const rawBody = await readJsonWithLimit(req, 512_000);
  if (!rawBody.ok) {
    return NextResponse.json({ error: rawBody.error }, { status: rawBody.status });
  }

  try {
    const data = rawBody.data;
    if (
      data &&
      typeof data === 'object' &&
      !Array.isArray(data) &&
      'graph' in data &&
      (data as { graph?: unknown }).graph !== undefined
    ) {
      const parsedGraph = flowGraphSchema.safeParse((data as { graph: unknown }).graph);
      if (!parsedGraph.success) {
        return NextResponse.json(
          { error: parsedGraph.error.issues[0]?.message ?? 'Invalid FlowGraph payload' },
          { status: 400 },
        );
      }
      const graph = parseValidatedFlowGraph(parsedGraph.data);
      const issues = validateGraph(graph);
      if (issues.length > 0) {
        return NextResponse.json(
          { ok: false, error: issues[0].message, issues },
          { status: 400 },
        );
      }
      const result = executeGraph(graph);
      return NextResponse.json(result);
    }

    const body = data && typeof data === 'object' && !Array.isArray(data) ? (data as Partial<PlantSpec>) : null;
    const spec: PlantSpec = body ? { ...baseCase(), ...body } : baseCase();
    for (const [k, v] of Object.entries(spec)) {
      if (typeof v === 'number' && !Number.isFinite(v)) {
        return NextResponse.json({ error: `non-finite value for ${k}` }, { status: 400 });
      }
    }
    if (!Array.isArray(spec.bedApproach) || spec.bedApproach.length !== 3) {
      return NextResponse.json({ error: 'bedApproach must have 3 entries' }, { status: 400 });
    }
    const result = run(spec);
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}

export async function GET() {
  const result = run(baseCase());
  return NextResponse.json(result);
}
