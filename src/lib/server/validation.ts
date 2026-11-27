import { z } from 'zod';
import type { Plant } from '@prisma/client';
import type { FlowGraph, GraphController, GraphUnit, StreamEdge } from '@/lib/engine/graph';
import type { CriticVerdict, LogEntry } from '@/lib/agent/protocol';
import type { Tour } from '@/lib/content/units';
import {
  effectiveFamily,
  PLANT_SCHEMA_VERSION,
  safeKpis,
  type PlantRecord,
} from '@/lib/projects/record';

export async function readJsonWithLimit(
  req: Request,
  maxBytes: number,
): Promise<{ ok: true; data: unknown } | { ok: false; status: 400 | 413; error: string }> {
  const lenRaw = req.headers.get('content-length');
  if (lenRaw) {
    const len = Number.parseInt(lenRaw, 10);
    if (Number.isFinite(len) && len > maxBytes) {
      return { ok: false, status: 413, error: `Request payload exceeds ${maxBytes} bytes limit` };
    }
  }

  let text = '';
  try {
    text = await req.text();
  } catch {
    return { ok: false, status: 400, error: 'Failed to read request body' };
  }

  if (Buffer.byteLength(text, 'utf8') > maxBytes) {
    return { ok: false, status: 413, error: `Request payload exceeds ${maxBytes} bytes limit` };
  }
  if (!text.trim()) {
    return { ok: false, status: 400, error: 'Empty JSON request body' };
  }

  try {
    return { ok: true, data: JSON.parse(text) as unknown };
  } catch {
    return { ok: false, status: 400, error: 'Invalid JSON request body' };
  }
}

const specValueSchema = z.union([
  z.number().finite(),
  z.boolean(),
  z.array(z.number().finite()).max(32),
]);

const graphUnitSchema = z
  .object({
    id: z.string().trim().min(1).max(64),
    type: z.string().trim().min(1).max(64),
    specs: z.record(z.string(), specValueSchema).default({}),
  })
  .passthrough();

const endpointSchema = z
  .object({
    unit: z.string().trim().min(1).max(64),
    port: z.string().trim().max(64),
  })
  .passthrough();

const streamEdgeSchema = z
  .object({
    id: z.string().trim().min(1).max(64),
    name: z.string().max(120),
    cls: z.string().min(1).max(32),
    from: endpointSchema,
    to: endpointSchema.nullable(),
    implicit: z.boolean().optional(),
  })
  .passthrough();

const controllerSchema = z
  .object({
    id: z.string().trim().min(1).max(64),
    manipulate: z.string().trim().min(1).max(64),
    measure: z.string().trim().min(1).max(64),
    num: z.number().int().min(0),
    den: z.number().int().min(0),
    set: z.number().finite(),
    auto: z.boolean(),
  })
  .passthrough();

export const flowGraphSchema = z
  .object({
    units: z.array(graphUnitSchema).min(1, 'Graph must contain at least 1 unit').max(80),
    streams: z.array(streamEdgeSchema).max(200),
    controllers: z.array(controllerSchema).max(32).default([]),
    family: z.string().max(64).optional(),
    product: z
      .object({
        stream: z.string().min(1).max(64),
        species: z.string().min(1).max(32),
      })
      .optional(),
  })
  .passthrough();

export const buildRequestSchema = z.object({
  brief: z
    .string()
    .trim()
    .min(10, 'The design brief must be at least 10 characters.')
    .max(2000, 'The design brief must be 2,000 characters or fewer.'),
});

export const remixRequestSchema = z.object({
  graph: flowGraphSchema,
  instruction: z
    .string()
    .trim()
    .min(1, 'A non-empty "instruction" string is required')
    .max(2000, 'Instruction must be 2,000 characters or fewer.'),
});

export const stopJobSchema = z.object({
  jobId: z.string().trim().min(1, 'A "jobId" string is required').max(100),
});

export const plantIdSchema = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9_-]{3,80}$/, 'Invalid plant id');

export const ownerIdSchema = z.string().trim().min(1, 'Invalid owner id').max(120);

export const plantRecordSchema = z.object({
  id: plantIdSchema,
  ownerId: ownerIdSchema,
  name: z.string().trim().min(1).max(160),
  brief: z.string().max(4000).default(''),
  createdAt: z.string().max(64).optional(),
  updatedAt: z.string().max(64).optional(),
  schemaVersion: z.number().int().min(1).max(10).default(PLANT_SCHEMA_VERSION),
  graph: flowGraphSchema,
  kpis: z.unknown().nullable().optional(),
  verdict: z.unknown().nullable().optional(),
  productionTpd: z.number().finite().nullable().optional(),
  source: z.literal('user').default('user'),
  family: z.string().max(64).optional(),
  tour: z.unknown().nullable().optional(),
  session: z
    .object({
      entries: z.array(z.record(z.string(), z.unknown())).max(500),
    })
    .nullable()
    .optional(),
});

export type ValidatedPlantInput = z.infer<typeof plantRecordSchema>;

export function parseValidatedFlowGraph(raw: z.infer<typeof flowGraphSchema>): FlowGraph {
  return {
    ...(raw as Record<string, unknown>),
    units: raw.units as GraphUnit[],
    streams: raw.streams as StreamEdge[],
    controllers: raw.controllers as GraphController[],
    ...(raw.family ? { family: raw.family } : {}),
    ...(raw.product ? { product: raw.product } : {}),
  };
}

function safeJsonParse<T>(raw: string | null | undefined): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function plantRowToRecord(row: Plant): PlantRecord {
  const parsedGraph = safeJsonParse<FlowGraph>(row.graphJson) ?? {
    units: [],
    streams: [],
    controllers: [],
  };
  const kpis = safeKpis(safeJsonParse(row.kpisJson));
  return {
    id: row.id,
    ownerId: row.ownerId,
    name: row.name,
    brief: row.brief,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    schemaVersion: row.schemaVersion,
    graph: parsedGraph,
    kpis,
    verdict: safeJsonParse<CriticVerdict>(row.verdictJson),
    productionTpd:
      typeof row.productionTpd === 'number' && Number.isFinite(row.productionTpd)
        ? row.productionTpd
        : (kpis?.productionTpd ?? null),
    source: 'user',
    family: row.family || effectiveFamily({ family: parsedGraph.family, graph: parsedGraph }),
    tour: safeJsonParse<Tour>(row.tourJson),
    session: safeJsonParse<{ entries: LogEntry[] }>(row.sessionJson),
  };
}

export function plantRecordToRowData(rec: PlantRecord) {
  const kpis = safeKpis(rec.kpis);
  const family = effectiveFamily({ family: rec.family, graph: rec.graph });
  const prod =
    typeof rec.productionTpd === 'number' && Number.isFinite(rec.productionTpd)
      ? rec.productionTpd
      : (kpis?.productionTpd ?? null);

  return {
    id: rec.id,
    ownerId: rec.ownerId,
    name: rec.name.trim().slice(0, 160) || 'Agent-built plant',
    brief: rec.brief.slice(0, 4000),
    family,
    schemaVersion: rec.schemaVersion ?? PLANT_SCHEMA_VERSION,
    source: 'user',
    productionTpd: prod,
    graphJson: JSON.stringify(rec.graph),
    kpisJson: kpis ? JSON.stringify(kpis) : null,
    verdictJson: rec.verdict ? JSON.stringify(rec.verdict) : null,
    tourJson: rec.tour ? JSON.stringify(rec.tour) : null,
    sessionJson: rec.session ? JSON.stringify(rec.session) : null,
  };
}
