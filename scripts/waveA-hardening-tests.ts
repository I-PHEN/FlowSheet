/**
 * Wave A hardening gate — exercises durable SQLite persistence (plants,
 * agent jobs, rate limits), Zod validation schemas, React StrictMode disposal
 * wiring, and production build rails without external network dependencies.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { checkDbHealth, db, ensureDbReady } from '../src/lib/db';
import {
  createJob,
  evictMemoryJobForTest,
  getJobEventsAfter,
  getJobSnapshot,
  runningJobCounts,
  stopJob,
} from '../src/lib/agent/jobStore';
import { checkRateLimitDurable, deleteRateLimitKey } from '../src/lib/server/rateLimit';
import {
  buildRequestSchema,
  plantIdSchema,
  plantRecordSchema,
  plantRecordToRowData,
  plantRowToRecord,
  remixRequestSchema,
} from '../src/lib/server/validation';
import { executeGraph, referenceGraph } from '../src/lib/engine';
import type { PlantRecord } from '../src/lib/projects/record';

let passed = 0;
let failed = 0;

async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  try {
    await fn();
    passed++;
    console.log(`  OK ${name}`);
  } catch (err) {
    failed++;
    console.error(`  FAIL ${name}:`, (err as Error).stack ?? err);
  }
}

async function main(): Promise<void> {
  console.log('\nA. DATABASE HEALTH & PRISMA PLANT PERSISTENCE');

  await check('SQLite WAL DB health check returns ok', async () => {
    const h = await checkDbHealth();
    assert.equal(h, 'ok');
  });

  await check('Plant record round-trips losslessly through SQLite', async () => {
    await ensureDbReady();
    const g = referenceGraph();
    const res = executeGraph(g);
    const id = `wavea_test_plant_${Date.now()}`;
    const now = new Date().toISOString();
    const rec: PlantRecord = {
      id,
      ownerId: 'wavea-owner-1',
      name: 'Wave A Reference Ammonia Test',
      brief: '1,000 t/d ammonia plant test persistence',
      createdAt: now,
      updatedAt: now,
      schemaVersion: 2,
      graph: g,
      kpis: res.kpis,
      verdict: {
        verdict: 'pass',
        score: 99,
        summary: 'Verified stoichiometric loop closure.',
        strengths: ['Converged recycle'],
        issues: [],
        suggestions: [],
      },
      productionTpd: res.kpis.productionTpd,
      source: 'user',
      family: 'ammonia',
      tour: {
        id: 'tour-wavea-1',
        title: 'Test Tour',
        chip: '1 stop',
        steps: [
          {
            ref: { type: 'unit', id: g.units[0].id },
            title: 'Opening',
            text: 'Plant starts at the battery limit feed.',
          },
        ],
      },
      session: {
        entries: [{ key: 1, kind: 'user', text: 'Build an ammonia plant' }],
      },
    };

    try {
      const rowData = plantRecordToRowData(rec);
      await db.plant.upsert({
        where: { id: rec.id },
        create: rowData,
        update: rowData,
      });
      const fetched = await db.plant.findUnique({ where: { id: rec.id } });
      assert.ok(fetched, 'row should exist in sqlite');
      const restored = plantRowToRecord(fetched);
      assert.equal(restored.id, rec.id);
      assert.equal(restored.ownerId, rec.ownerId);
      assert.equal(restored.graph.units.length, g.units.length);
      assert.equal(restored.graph.streams.length, g.streams.length);
      assert.equal(restored.kpis?.productionTpd, res.kpis.productionTpd);
      assert.equal(restored.verdict?.score, 99);
      assert.equal(restored.tour?.steps.length, 1);
      assert.equal(restored.session?.entries.length, 1);
    } finally {
      await db.plant.deleteMany({ where: { id } });
    }
  });

  console.log('\nB. DURABLE AGENT JOB STORE & SSE REPLAY AFTER EVICTION');

  await check('BuildJob persists events and replays strictly after seq when evicted from RAM', async () => {
    const clientKey = `wavea-client-${Date.now()}`;
    const g = referenceGraph();
    const job = await createJob('Wave A durability test brief', { kind: 'build', clientKey });
    try {
      const countsMid = await runningJobCounts(clientKey);
      assert.ok(countsMid.forClient >= 1, 'running job counted per client');

      job.emit({ type: 'phase', phase: 'architect', label: 'Architect — planning' });
      job.emit({ type: 'tool', seq: 1, name: 'add_unit', args: { id: 'R1' }, ok: true, summary: 'added R1' });
      job.emit({ type: 'graph', graph: g });
      job.emit({ type: 'done', success: true, graph: g, unitCount: g.units.length, streamCount: g.streams.length });

      await job.flush();
      evictMemoryJobForTest(job.id);

      const snap = await getJobSnapshot(job.id);
      assert.equal(snap.found, true);
      assert.equal(snap.finished, true);
      assert.equal(snap.liveJob, undefined);

      const all = await getJobEventsAfter(job.id, 0);
      assert.equal(all.length, 4);
      assert.deepEqual(
        all.map((e) => [e.seq, e.event.type]),
        [
          [1, 'phase'],
          [2, 'tool'],
          [3, 'graph'],
          [4, 'done'],
        ],
      );

      const tail = await getJobEventsAfter(job.id, 2);
      assert.equal(tail.length, 2);
      assert.deepEqual(
        tail.map((e) => [e.seq, e.event.type]),
        [
          [3, 'graph'],
          [4, 'done'],
        ],
      );
    } finally {
      evictMemoryJobForTest(job.id);
      await db.buildJobRecord.deleteMany({ where: { id: job.id } });
    }
  });

  await check('stopJob persists cancellation flag & stopped status in DB', async () => {
    const job = await createJob('Wave A stop test brief', { kind: 'build', clientKey: 'wavea-stop' });
    try {
      await stopJob(job.id);
      const row = await db.buildJobRecord.findUnique({ where: { id: job.id } });
      assert.ok(row);
      assert.equal(row.aborted, true);
      assert.equal(row.status, 'stopped');
    } finally {
      evictMemoryJobForTest(job.id);
      await db.buildJobRecord.deleteMany({ where: { id: job.id } });
    }
  });

  console.log('\nC. DURABLE RATE LIMITER');

  await check('checkRateLimitDurable enforces quota across DB and resets after window', async () => {
    const key = `wavea-rl-${Date.now()}`;
    try {
      const t0 = 1_700_000_000_000;
      const r1 = await checkRateLimitDurable(key, 2, 1000, t0);
      const r2 = await checkRateLimitDurable(key, 2, 1000, t0 + 100);
      const r3 = await checkRateLimitDurable(key, 2, 1000, t0 + 200);
      assert.equal(r1.allowed, true);
      assert.equal(r2.allowed, true);
      assert.equal(r3.allowed, false);
      assert.ok(r3.retryAfterSeconds >= 1);

      const rReset = await checkRateLimitDurable(key, 2, 1000, t0 + 1500);
      assert.equal(rReset.allowed, true);
    } finally {
      await deleteRateLimitKey(key);
    }
  });

  console.log('\nD. ZOD REQUEST VALIDATION');

  await check('Schemas reject invalid inputs and accept valid inputs', () => {
    assert.equal(buildRequestSchema.safeParse({ brief: 'short' }).success, false);
    assert.equal(buildRequestSchema.safeParse({ brief: 'x'.repeat(2005) }).success, false);
    assert.equal(
      buildRequestSchema.safeParse({ brief: '500 t/d methanol synthesis from syngas' }).success,
      true,
    );

    assert.equal(plantIdSchema.safeParse('../etc/passwd').success, false);
    assert.equal(plantIdSchema.safeParse('bad/slash').success, false);
    assert.equal(plantIdSchema.safeParse('plant_abc123').success, true);

    const g = referenceGraph();
    assert.equal(
      remixRequestSchema.safeParse({ graph: { units: [], streams: [] }, instruction: 'hi' }).success,
      false,
    );
    assert.equal(
      remixRequestSchema.safeParse({ graph: g, instruction: 'Increase pressure by 10%' }).success,
      true,
    );

    assert.equal(
      plantRecordSchema.safeParse({
        id: 'plant_valid_1',
        ownerId: 'owner-1',
        name: 'Ammonia Base',
        brief: 'Ammonia loop',
        graph: g,
        source: 'user',
      }).success,
      true,
    );
  });

  console.log('\nE. CONFIG, STRICTMODE & HYGIENE INVARIANTS');

  await check('next.config.ts enables reactStrictMode and keeps TypeScript checks active', () => {
    const raw = fs.readFileSync(path.join(process.cwd(), 'next.config.ts'), 'utf8');
    assert.match(raw, /reactStrictMode\s*:\s*true/);
    assert.equal(/ignoreBuildErrors\s*:\s*true/.test(raw), false);
  });

  await check('layout.tsx points icon locally to /logo.svg without external chatglm CDN', () => {
    const raw = fs.readFileSync(path.join(process.cwd(), 'src', 'app', 'layout.tsx'), 'utf8');
    assert.match(raw, /icon:\s*["']\/logo\.svg["']/);
    assert.equal(raw.includes('chatglm.cn'), false);
  });

  await check('Three.js procedural assemblies use StrictMode-safe useSafeDispose', () => {
    for (const rel of [
      'src/components/three/models/OrionGuideAvatar.tsx',
      'src/components/three/ModelStage.tsx',
      'src/components/three/models/DistillationColumn.tsx',
      'src/components/three/models/ShellAndTube.tsx',
    ]) {
      const raw = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
      assert.ok(raw.includes('useSafeDispose'), `${rel} should use useSafeDispose`);
    }
  });

  console.log(`\nWave A hardening gate: ${passed} passed, ${failed} failed`);
  await db.$disconnect();
  if (failed > 0) process.exit(1);
}

main().catch(async (err) => {
  console.error(err);
  await db.$disconnect();
  process.exit(1);
});
