import { NextRequest } from 'next/server';
import { db, ensureDbReady } from '@/lib/db';
import { checkRateLimitDurable, requestClientKey } from '@/lib/server/rateLimit';
import {
  ownerIdSchema,
  parseValidatedFlowGraph,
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

export async function GET(req: NextRequest) {
  const rawOwner =
    new URL(req.url).searchParams.get('ownerId') ??
    req.headers.get('x-flowsheet-owner') ??
    '';
  const parsedOwner = ownerIdSchema.safeParse(rawOwner);
  if (!parsedOwner.success) {
    return Response.json({ error: 'a valid "ownerId" query parameter is required' }, { status: 400 });
  }

  try {
    await ensureDbReady();
    const rows = await db.plant.findMany({
      where: { ownerId: parsedOwner.data },
      orderBy: { updatedAt: 'desc' },
      take: 100,
    });
    return Response.json({ plants: rows.map(plantRowToRecord) });
  } catch (err) {
    console.error('[GET /api/plants]', (err as Error).message);
    return Response.json({ error: 'failed to list plants' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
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

  const parsed = plantRecordSchema.safeParse(rawBody.data);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid plant record payload' },
      { status: 400 },
    );
  }

  const d = parsed.data;
  const now = new Date().toISOString();
  const rec: PlantRecord = {
    id: d.id,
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
        { error: 'You do not have permission to overwrite another owner plant' },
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
    console.error('[POST /api/plants]', (err as Error).message);
    return Response.json({ error: 'failed to save plant' }, { status: 500 });
  }
}
