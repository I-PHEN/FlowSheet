import { baseCase, executeGraph, run } from '@/lib/engine';
import type { PlantResult } from '@/lib/engine/types';
import { createSmartLlm, chatJson } from '@/lib/agent/llm';
import { db, ensureDbReady } from '@/lib/db';
import { compileGraphToPlantLayout } from '@/lib/flowsheet/graphLayout';
import { REFERENCE_LAYOUT, type PlantLayout } from '@/lib/flowsheet/layout';
import { FLASH_LAYOUT } from '@/lib/flowsheet/flashLayout';
import { DISTILLATION_LAYOUT } from '@/lib/flowsheet/distillationLayout';
import { FLASH_BASE, solveFlash } from '@/lib/plants/flash';
import { DISTILL_BASE, solveDistillation } from '@/lib/plants/distillation';
import { compilePlantDocumentary } from '@/lib/narrative/generalize';
import {
  buildQuestionContext,
  fallbackQuestionAnswer,
  sanitizeQuestionAnswer,
  type QuestionContextInput,
} from '@/lib/narrative/questions';
import { makeReferenceNarrative } from '@/lib/narrative/reference';
import { makeFlashNarrative } from '@/lib/narrative/flash';
import { makeDistillationNarrative } from '@/lib/narrative/distillation';
import type { NarrativeScript } from '@/lib/narrative/types';
import { PLANT_SCHEMA_VERSION, type PlantRecord } from '@/lib/projects/record';
import type { Focus } from '@/components/flowsheet/Diagram';
import { checkRateLimitDurable, requestClientKey } from '@/lib/server/rateLimit';
import {
  flowGraphSchema,
  parseValidatedFlowGraph,
  plantIdSchema,
  plantRowToRecord,
  readJsonWithLimit,
} from '@/lib/server/validation';

export const runtime = 'nodejs';
export const maxDuration = 45;

interface QuestionBody {
  question?: unknown;
  beatId?: unknown;
  selectedRef?: unknown;
  learnerLevel?: unknown;
  plantId?: unknown;
  graph?: unknown;
}

export async function POST(req: Request) {
  const quota = await checkRateLimitDurable(`question:${requestClientKey(req)}`, 12, 60_000);
  if (!quota.allowed) {
    return Response.json(
      { error: 'Too many Orion questions. Please wait a moment and try again.' },
      { status: 429, headers: { 'Retry-After': String(quota.retryAfterSeconds) } },
    );
  }

  const rawBody = await readJsonWithLimit(req, 512_000);
  if (!rawBody.ok) {
    return Response.json({ error: rawBody.error }, { status: rawBody.status });
  }
  const body = (rawBody.data ?? {}) as QuestionBody;

  const question = typeof body.question === 'string' ? body.question.trim() : '';
  if (question.length < 3 || question.length > 500) {
    return Response.json({ error: 'question must be between 3 and 500 characters' }, { status: 400 });
  }

  const rawPlantId = typeof body.plantId === 'string' ? body.plantId.trim() : '';

  let plantName = 'Steam-Methane Reforming Ammonia Plant';
  let familyId = 'ammonia';
  let result: PlantResult;
  let layout: PlantLayout;
  let narrative: NarrativeScript;
  let isCustomPlant = false;

  if (rawPlantId === 'flash') {
    plantName = 'Single-Stage Flash Separation';
    familyId = 'flash';
    result = solveFlash(FLASH_BASE);
    layout = FLASH_LAYOUT;
    narrative = makeFlashNarrative(result);
    isCustomPlant = true;
  } else if (rawPlantId === 'distillation') {
    plantName = 'Benzene-Toluene Distillation Column';
    familyId = 'distillation';
    result = solveDistillation(DISTILL_BASE);
    layout = DISTILLATION_LAYOUT;
    narrative = makeDistillationNarrative(result);
    isCustomPlant = true;
  } else if (body.graph !== undefined && body.graph !== null) {
    const parsedGraph = flowGraphSchema.safeParse(body.graph);
    if (!parsedGraph.success) {
      return Response.json(
        { error: parsedGraph.error.issues[0]?.message ?? 'Invalid FlowGraph payload' },
        { status: 400 },
      );
    }
    const graph = parseValidatedFlowGraph(parsedGraph.data);
    try {
      result = executeGraph(graph);
    } catch (e) {
      return Response.json({ error: (e as Error).message }, { status: 400 });
    }
    familyId = graph.family ?? 'general';
    plantName = `Flowsheet (${familyId})`;
    layout = compileGraphToPlantLayout(graph, { title: plantName });
    const now = new Date().toISOString();
    const synthetic: PlantRecord = {
      id: rawPlantId || 'inline-plant',
      ownerId: 'inline',
      name: plantName,
      brief: '',
      createdAt: now,
      updatedAt: now,
      schemaVersion: PLANT_SCHEMA_VERSION,
      graph,
      kpis: result.kpis,
      verdict: null,
      productionTpd: result.kpis.productionTpd ?? null,
      source: 'user',
      family: familyId,
    };
    narrative = compilePlantDocumentary(synthetic, result, layout);
    isCustomPlant = true;
  } else if (rawPlantId && rawPlantId !== 'reference') {
    const validId = plantIdSchema.safeParse(rawPlantId);
    if (!validId.success) {
      return Response.json({ error: 'Invalid plant id' }, { status: 400 });
    }
    await ensureDbReady();
    const row = await db.plant.findUnique({ where: { id: validId.data } });
    if (!row) {
      return Response.json({ error: 'Plant not found' }, { status: 404 });
    }
    const rec = plantRowToRecord(row);
    plantName = rec.name;
    familyId = rec.family ?? rec.graph.family ?? 'general';
    try {
      result = executeGraph(rec.graph);
    } catch (e) {
      return Response.json({ error: (e as Error).message }, { status: 400 });
    }
    layout = compileGraphToPlantLayout(rec.graph, { title: rec.name });
    narrative = compilePlantDocumentary(rec, result, layout);
    isCustomPlant = true;
  } else {
    result = run(baseCase());
    layout = REFERENCE_LAYOUT;
    narrative = makeReferenceNarrative(result);
  }

  const beat = narrative.steps.find((candidate) => candidate.id === body.beatId) ?? narrative.steps[0];
  const rawRef = body.selectedRef as { type?: unknown; id?: unknown } | null;
  const selectedRef: Focus | null =
    rawRef && (rawRef.type === 'unit' || rawRef.type === 'stream') && typeof rawRef.id === 'string'
      ? { type: rawRef.type as Focus['type'], id: rawRef.id }
      : null;
  const learnerLevel =
    body.learnerLevel === 'intermediate' || body.learnerLevel === 'advanced'
      ? body.learnerLevel
      : 'beginner';

  const availableRefs = {
    units: layout.units.map((u) => u.id),
    streams: layout.streams.map((s) => s.id),
  };
  const unitSummaries = isCustomPlant
    ? Object.values(result.units)
        .slice(0, 12)
        .map((u) => {
          const metrics = u.metrics
            .slice(0, 2)
            .map((m) => `${m.label}: ${m.value}`)
            .join(', ');
          return `${u.id} (${u.name})${metrics ? ` — ${metrics}` : ''}`;
        })
    : undefined;

  const ctxInput: QuestionContextInput = {
    question,
    beat,
    selectedRef,
    result,
    learnerLevel,
    ...(isCustomPlant ? { plantName, familyId, availableRefs, unitSummaries } : {}),
  };
  const context = buildQuestionContext(ctxInput);

  try {
    const parsed = await chatJson(
      createSmartLlm({
        interactive: true,
        fast: true,
        jsonMode: true,
        maxOutputTokens: 320,
        timeoutMs: 10_000,
      }),
      [
        {
          role: 'user',
          content:
            `${context}\n\nReply as JSON only: ` +
            '{"answer":"2-4 grounded sentences","focus":{"type":"unit|stream","id":"an id from the current flowsheet"}}. ' +
            'Use null for focus when no single item is appropriate.',
        },
      ],
      'orion-question',
    );
    const answer = sanitizeQuestionAnswer(parsed);
    if (!answer) throw new Error('invalid answer shape');
    if (answer.focus) {
      const known =
        answer.focus.type === 'unit'
          ? layout.units.some((unit) => unit.id === answer.focus?.id)
          : layout.streams.some((stream) => stream.id === answer.focus?.id);
      if (!known) answer.focus = null;
    }
    return Response.json(answer);
  } catch (error) {
    console.warn('[narrative/question] falling back cleanly:', (error as Error).message);
    return Response.json({
      ...fallbackQuestionAnswer(ctxInput),
      degraded: true,
    });
  }
}
