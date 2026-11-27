import { getComponentRecord } from '@/lib/distillation/knowledge';
import { BASELINE_INPUT } from '@/lib/distillation/schema';
import { solveDistillation } from '@/lib/distillation/solver';

export const runtime = 'nodejs';

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const baselineSolved = solveDistillation(BASELINE_INPUT);
  const record = getComponentRecord(id, baselineSolved);
  if (!record) {
    return Response.json(
      { error: `Unknown distillation component ID "${id}"` },
      { status: 404 },
    );
  }
  return Response.json(record);
}
