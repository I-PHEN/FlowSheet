import { NextRequest } from 'next/server';
import { db, ensureDbReady } from '@/lib/db';
import { checkRateLimitDurable, requestClientKey } from '@/lib/server/rateLimit';
import {
  ownerIdSchema,
  parseValidatedFlowGraph,
  plantIdSchema,
  plantRecordSchema,
  plantRecordToRowData,
  plantRowToRecord,
  readJsonWithLimit,
} from '@/lib/server/validation';
import { safeKpis, type PlantRecord } from '@/lib/projects/record';
import { safeTour } from '@/lib/projects/tour';
import type { CriticVerdict, LogEntry } from '@/lib/agent/protocol';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, context: RouteContext) {
  const { id: rawId } = await context.params;
  const parsedId = plantIdSchema.safeParse(rawId);
  if (!parsedId.success) {
    return Response.json({ error: 'Invalid plant id' }, { status: 400 });
  }

  try {
    await ensureDbReady();
    const row = await db.plant.findUnique({ where: { id: parsedId.data } });
    if (!row) {
      return Response.json({ error: 'Plant not found' }, { status: 404 });
    }
    return Response.json({ plant: plantRowToRecord(row) });
  } catch (err) {
    console.error('[GET /api/plants/[id]]', (err as Error).message);
    return Response.json({ error: 'failed to load plant' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, context: RouteContext) {
  const { id: rawId } = await context.params;
  const parsedId = plantIdSchema.safeParse(rawId);
  if (!parsedId.success) {
    return Response.json({ error: 'Invalid plant id' }, { status: 400 });
  }

  const clientKey = requestClientKey(req);
  const quota = await checkRateLimitDurable(`plants:${clientKey}`, 60, 60_000);
  if (!quota.allowed) {
    return Response.json(
      { error: 'Too many plant save requests' },
      { status: 429, headers: { 'Retry-After': String(quota.retryAfterSeconds) } },
    );
  }

  const rawBody = await readJsonWithLimit(req, 2_000_000);
  if (!rawBody.ok) {
    return Response.json({ error: rawBody.error }, { status: rawBody.status });
  }

  const candidate =
    rawBody.data && typeof rawBody.data === 'object' && !Array.isArray(rawBody.data)
      ? { ...(rawBody.data as Record<string, unknown>), id: parsedId.data }
      : rawBody.data;
  const parsed = plantRecordSchema.safeParse(candidate);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid plant record payload' },
      { status: 400 },
    );
  }

  const d = parsed.data;
  const now = new Date().toISOString();
  const rec: PlantRecord = {
    id: parsedId.data,
    ownerId: d.ownerId,
    name: d.name,
    brief: d.brief,
    createdAt: d.createdAt ?? now,
    updatedAt: d.updatedAt ?? now,
    schemaVersion: d.schemaVersion,
    graph: parseValidatedFlowGraph(d.graph),
    kpis: safeKpis(d.kpis),
    verdict: (d.verdict ?? null) as CriticVerdict | null,
    productionTpd: d.productionTpd ?? null,
    source: 'user',
    family: d.family ?? d.graph.family,
    tour: safeTour(d.tour),
    session: d.session ? { entries: d.session.entries as unknown as LogEntry[] } : null,
  };

  try {
    await ensureDbReady();
    const existing = await db.plant.findUnique({
      where: { id: rec.id },
      select: { ownerId: true },
    });
    if (existing && existing.ownerId !== rec.ownerId) {
      return Response.json(
        { error: 'You do not have permission to edit another owner plant' },
        { status: 403 },
      );
    }

    const rowData = plantRecordToRowData(rec);
    const saved = await db.plant.upsert({
      where: { id: rec.id },
      create: rowData,
      update: {
        name: rowData.name,
        brief: rowData.brief,
        family: rowData.family,
        schemaVersion: rowData.schemaVersion,
        productionTpd: rowData.productionTpd,
        graphJson: rowData.graphJson,
        kpisJson: rowData.kpisJson,
        verdictJson: rowData.verdictJson,
        tourJson: rowData.tourJson,
        sessionJson: rowData.sessionJson,
      },
    });
    return Response.json({ plant: plantRowToRecord(saved) });
  } catch (err) {
    console.error('[PUT /api/plants/[id]]', (err as Error).message);
    return Response.json({ error: 'failed to save plant' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, context: RouteContext) {
  const { id: rawId } = await context.params;
  const parsedId = plantIdSchema.safeParse(rawId);
  if (!parsedId.success) {
    return Response.json({ error: 'Invalid plant id' }, { status: 400 });
  }

  const clientKey = requestClientKey(req);
  const quota = await checkRateLimitDurable(`plants:${clientKey}`, 60, 60_000);
  if (!quota.allowed) {
    return Response.json(
      { error: 'Too many delete requests' },
      { status: 429, headers: { 'Retry-After': String(quota.retryAfterSeconds) } },
    );
  }

  const rawOwner =
    new URL(req.url).searchParams.get('ownerId') ??
    req.headers.get('x-flowsheet-owner') ??
    '';
  const parsedOwner = ownerIdSchema.safeParse(rawOwner);
  if (!parsedOwner.success) {
    return Response.json({ error: 'a valid "ownerId" is required' }, { status: 400 });
  }

  try {
    await ensureDbReady();
    const existing = await db.plant.findUnique({
      where: { id: parsedId.data },
      select: { ownerId: true },
    });
    if (existing && existing.ownerId !== parsedOwner.data) {
      return Response.json(
        { error: 'You do not have permission to delete another owner plant' },
        { status: 403 },
      );
    }

    await db.plant.deleteMany({
      where: { id: parsedId.data, ownerId: parsedOwner.data },
    });
    return Response.json({ ok: true });
  } catch (err) {
    console.error('[DELETE /api/plants/[id]]', (err as Error).message);
    return Response.json({ error: 'failed to delete plant' }, { status: 500 });
  }
}
