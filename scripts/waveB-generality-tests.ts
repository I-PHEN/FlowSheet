/**
 * Wave B generality gate — validates multi-SCC condensation DAG execution,
 * 4-side port/A-star/barycenter flowsheet routing, universal plant Q&A context,
 * and generalized 3D equipment/spec resolution across custom FlowGraphs.
 */

import assert from 'node:assert/strict';
import { executeGraph, planTears } from '../src/lib/engine/executor';
import { validateGraph } from '../src/lib/engine/validate';
import type { FlowGraph, GraphUnit } from '../src/lib/engine/graph';
import { FAMILIES } from '../src/lib/families';
import { compileGraphToPlantLayout } from '../src/lib/flowsheet/graphLayout';
import type { PlantLayout, UnitNode } from '../src/lib/flowsheet/layout';
import { DISTILL_BASE, distillGraph, solveDistillation } from '../src/lib/plants/distillation';
import { FLASH_BASE, flashGraph, solveFlash } from '../src/lib/plants/flash';
import { makeDistillationNarrative } from '../src/lib/narrative/distillation';
import { makeFlashNarrative } from '../src/lib/narrative/flash';
import { buildQuestionContext, fallbackQuestionAnswer } from '../src/lib/narrative/questions';
import {
  buildUnit3dHref,
  DISTILLATION_COLUMN,
  resolveUnit3d,
  resolveUnit3dFromRecord,
} from '../src/lib/three/registry';
import type { PlantRecord } from '../src/lib/projects/record';

let passed = 0;
let failed = 0;

function check(name: string, fn: () => void): void {
  try {
    fn();
    passed++;
    console.log(`  OK ${name}`);
  } catch (err) {
    failed++;
    console.error(`  FAIL ${name}:`, (err as Error).stack ?? err);
  }
}

function makeLoopUnits(tag: string): GraphUnit[] {
  return [
    { id: `M_${tag}`, type: 'loop-mixer', specs: { outletP: 140 } },
    { id: `E_${tag}`, type: 'feed-preheater', specs: { outletT: 400, outletP: 140 } },
    { id: `R_${tag}`, type: 'converter', specs: { bedTs: [400, 430, 415], approach: [0.9, 0.9, 0.9], dp: 3 } },
    { id: `K_${tag}`, type: 'condensation-train', specs: { chillT: -20, dp: 2 } },
    { id: `V_${tag}`, type: 'nh3-separator', specs: { letdownP: 2 } },
    { id: `SP_${tag}`, type: 'purge-split', specs: { purgeFrac: 0.1 } },
    { id: `C_${tag}`, type: 'loop-circulator', specs: { dischargeP: 140 } },
  ];
}

function makeLoopStreams(
  tag: string,
  feedFrom: { unit: string; port: string },
  purgeTo: { unit: string; port: string } | null,
) {
  return [
    { id: `S_${tag}_IN`, name: `${tag} feed`, cls: 'syngas' as const, from: feedFrom, to: { unit: `M_${tag}`, port: 'makeup' } },
    { id: `S_${tag}_MIX`, name: `${tag} mix`, cls: 'loopgas' as const, from: { unit: `M_${tag}`, port: 'out' }, to: { unit: `E_${tag}`, port: 'in' } },
    { id: `S_${tag}_PH`, name: `${tag} preheated`, cls: 'loopgas' as const, from: { unit: `E_${tag}`, port: 'out' }, to: { unit: `R_${tag}`, port: 'in' } },
    { id: `S_${tag}_RX`, name: `${tag} eff`, cls: 'loopgas' as const, from: { unit: `R_${tag}`, port: 'out' }, to: { unit: `K_${tag}`, port: 'in' } },
    { id: `S_${tag}_CH`, name: `${tag} chill`, cls: 'loopgas' as const, from: { unit: `K_${tag}`, port: 'out' }, to: { unit: `V_${tag}`, port: 'chilled' } },
    { id: `S_${tag}_SL`, name: `${tag} liq`, cls: 'product' as const, from: { unit: `V_${tag}`, port: 'sepLiquid' }, to: { unit: `V_${tag}`, port: 'letdownIn' } },
    { id: `S_${tag}_PROD`, name: `${tag} NH3`, cls: 'product' as const, from: { unit: `V_${tag}`, port: 'product' }, to: null },
    { id: `S_${tag}_GAS`, name: `${tag} gas`, cls: 'loopgas' as const, from: { unit: `V_${tag}`, port: 'gas' }, to: { unit: `SP_${tag}`, port: 'gas' } },
    { id: `IF_${tag}`, name: `${tag} flash`, cls: 'purge' as const, from: { unit: `V_${tag}`, port: 'flash' }, to: { unit: `SP_${tag}`, port: 'flash' }, implicit: true },
    { id: `S_${tag}_PG`, name: `${tag} tail`, cls: purgeTo ? ('syngas' as const) : ('purge' as const), from: { unit: `SP_${tag}`, port: 'purge' }, to: purgeTo },
    { id: `S_${tag}_RC1`, name: `${tag} rc1`, cls: 'loopgas' as const, from: { unit: `SP_${tag}`, port: 'recycle' }, to: { unit: `C_${tag}`, port: 'in' } },
    { id: `S_${tag}_RC2`, name: `${tag} rc2`, cls: 'loopgas' as const, from: { unit: `C_${tag}`, port: 'out' }, to: { unit: `M_${tag}`, port: 'recycle' } },
  ];
}

function makeSerialTwoLoopPlant(): FlowGraph {
  return {
    family: 'general',
    units: [
      { id: 'FEED1', type: 'syngas-feed', specs: { flow: 2000, yNH3: 0.0, yInerts: 0.02, T: 40, P: 140 } },
      ...makeLoopUnits('L1'),
      ...makeLoopUnits('L2'),
      { id: 'TAIL_COOL', type: 'chiller', specs: { outletT: 25, dp: 1 } },
    ],
    streams: [
      ...makeLoopStreams('L1', { unit: 'FEED1', port: 'out' }, { unit: 'M_L2', port: 'makeup' }),
      ...makeLoopStreams('L2', { unit: 'M_L2', port: 'makeup' }, { unit: 'TAIL_COOL', port: 'in' }).filter((s) => s.id !== 'S_L2_IN'),
      { id: 'S_AFTER_L2', name: 'Final chilled tail', cls: 'purge', from: { unit: 'TAIL_COOL', port: 'out' }, to: null },
    ],
    controllers: [],
  };
}

function makeParallelTwoLoopPlant(): FlowGraph {
  return {
    family: 'general',
    units: [
      { id: 'FA', type: 'syngas-feed', specs: { flow: 1500, yNH3: 0.0, yInerts: 0.02, T: 40, P: 140 } },
      { id: 'FB', type: 'syngas-feed', specs: { flow: 1200, yNH3: 0.0, yInerts: 0.02, T: 40, P: 140 } },
      ...makeLoopUnits('A'),
      ...makeLoopUnits('B'),
      { id: 'MIX_OUT', type: 'loop-mixer', specs: { outletP: 130 } },
      { id: 'COOL_OUT', type: 'chiller', specs: { outletT: 25, dp: 1 } },
    ],
    streams: [
      ...makeLoopStreams('A', { unit: 'FA', port: 'out' }, { unit: 'MIX_OUT', port: 'makeup' }),
      ...makeLoopStreams('B', { unit: 'FB', port: 'out' }, { unit: 'MIX_OUT', port: 'recycle' }),
      { id: 'S_MIX_OUT', name: 'Combined offgas', cls: 'syngas', from: { unit: 'MIX_OUT', port: 'out' }, to: { unit: 'COOL_OUT', port: 'in' } },
      { id: 'S_FINAL', name: 'Header out', cls: 'purge', from: { unit: 'COOL_OUT', port: 'out' }, to: null },
    ],
    controllers: [],
  };
}

function assertLayoutValidAndClear(label: string, layout: PlantLayout): void {
  const unitMap = new Map<string, UnitNode>(layout.units.map((u) => [u.id, u]));
  for (const s of layout.streams) {
    assert.ok(s.pts.length >= 2, `${label} stream ${s.id} should have >=2 points`);
    for (let i = 1; i < s.pts.length; i++) {
      const [x0, y0] = s.pts[i - 1];
      const [x1, y1] = s.pts[i];
      const dx = Math.abs(x1 - x0);
      const dy = Math.abs(y1 - y0);
      assert.ok(dx < 1 || dy < 1, `${label} stream ${s.id} seg ${i} not orthogonal: (${x0},${y0})->(${x1},${y1})`);

      // Interior segments (middle segments not incident to start/end points) must never cut through unit boxes
      if (i > 1 && i < s.pts.length - 1) {
        const minX = Math.min(x0, x1);
        const maxX = Math.max(x0, x1);
        const minY = Math.min(y0, y1);
        const maxY = Math.max(y0, y1);
        for (const u of unitMap.values()) {
          if (dx < 1) {
            const insideX = x0 > u.x + 2 && x0 < u.x + u.w - 2;
            const overlapsY = maxY > u.y + 2 && minY < u.y + u.h - 2;
            assert.ok(!(insideX && overlapsY), `${label} stream ${s.id} vertical seg ${i} crosses unit ${u.id}`);
          } else {
            const insideY = y0 > u.y + 2 && y0 < u.y + u.h - 2;
            const overlapsX = maxX > u.x + 2 && minX < u.x + u.w - 2;
            assert.ok(!(insideY && overlapsX), `${label} stream ${s.id} horiz seg ${i} crosses unit ${u.id}`);
          }
        }
      }
    }
  }
}

console.log('\nA. MULTI-SCC ENGINE CONVERGENCE');

check('Serial 2-loop condensation DAG validates cleanly (0 issues)', () => {
  const g = makeSerialTwoLoopPlant();
  const issues = validateGraph(g);
  assert.equal(issues.length, 0, issues.map((i) => i.message).join('; '));
});

check('Serial 2-loop planTears orders SCC L1 strictly before SCC L2', () => {
  const g = makeSerialTwoLoopPlant();
  const tears = planTears(g);
  assert.equal(tears.length, 2);
  assert.ok(tears[0].scc.has('M_L1') && tears[0].cut?.id === 'S_L1_PH');
  assert.ok(tears[1].scc.has('M_L2') && tears[1].cut?.id === 'S_L2_PH');
});

check('Serial 2-loop executes, converges both loops, computes downstream chiller, and closes element balance', () => {
  const g = makeSerialTwoLoopPlant();
  const res = executeGraph(g);
  assert.equal(res.ok, true);
  assert.equal(res.converged, true);
  assert.ok(res.streams.S_AFTER_L2, 'downstream chiller outlet computed after loop 2');
  assert.ok(res.streams.S_L1_PROD.n.some((v) => v > 1), 'loop 1 produces NH3');
  assert.ok(res.balance.every((b) => b.relErr < 1e-6), JSON.stringify(res.balance));
});

check('Parallel 2-loop validates, converges, and closes element balance', () => {
  const g = makeParallelTwoLoopPlant();
  assert.equal(validateGraph(g).length, 0);
  const tears = planTears(g);
  assert.equal(tears.length, 2);
  const res = executeGraph(g);
  assert.equal(res.ok, true);
  assert.equal(res.converged, true);
  assert.ok(res.streams.S_FINAL, 'downstream mixed tailgas cooled and emitted');
  assert.ok(res.balance.every((b) => b.relErr < 1e-6));
});

check('Validator detects overlapping nested loops that a single tear cannot break', () => {
  const nested: FlowGraph = {
    family: 'general',
    units: [
      { id: 'F0', type: 'syngas-feed', specs: {} },
      { id: 'M0', type: 'loop-mixer', specs: {} },
      ...makeLoopUnits('X').filter((u) => u.id !== 'M_X'),
      { id: 'M_INNER', type: 'loop-mixer', specs: { outletP: 138 } },
      { id: 'C_OUTER', type: 'chiller', specs: {} },
    ],
    streams: [
      { id: 'S0', name: 'Feed', cls: 'syngas', from: { unit: 'F0', port: 'out' }, to: { unit: 'M0', port: 'makeup' } },
      { id: 'S1', name: 'M0->E', cls: 'loopgas', from: { unit: 'M0', port: 'out' }, to: { unit: 'E_X', port: 'in' } },
      { id: 'S2', name: 'E->R', cls: 'loopgas', from: { unit: 'E_X', port: 'out' }, to: { unit: 'R_X', port: 'in' } },
      { id: 'S3', name: 'R->K', cls: 'loopgas', from: { unit: 'R_X', port: 'out' }, to: { unit: 'K_X', port: 'in' } },
      { id: 'S4', name: 'K->V', cls: 'loopgas', from: { unit: 'K_X', port: 'out' }, to: { unit: 'V_X', port: 'chilled' } },
      { id: 'S5', name: 'SL', cls: 'product', from: { unit: 'V_X', port: 'sepLiquid' }, to: { unit: 'V_X', port: 'letdownIn' } },
      { id: 'S6', name: 'Prod', cls: 'product', from: { unit: 'V_X', port: 'product' }, to: null },
      { id: 'S7', name: 'Gas', cls: 'loopgas', from: { unit: 'V_X', port: 'gas' }, to: { unit: 'M_INNER', port: 'makeup' } },
      { id: 'IFX', name: 'Flash', cls: 'purge', from: { unit: 'V_X', port: 'flash' }, to: { unit: 'SP_X', port: 'flash' }, implicit: true },
      { id: 'S8', name: 'SP->C', cls: 'loopgas', from: { unit: 'SP_X', port: 'recycle' }, to: { unit: 'C_X', port: 'in' } },
      { id: 'S9', name: 'C->M0', cls: 'loopgas', from: { unit: 'C_X', port: 'out' }, to: { unit: 'M0', port: 'recycle' } },
      { id: 'S10', name: 'SP->CO', cls: 'loopgas', from: { unit: 'SP_X', port: 'purge' }, to: { unit: 'C_OUTER', port: 'in' } },
      { id: 'S11', name: 'CO->MI', cls: 'loopgas', from: { unit: 'C_OUTER', port: 'out' }, to: { unit: 'M_INNER', port: 'recycle' } },
      { id: 'S12', name: 'MI->SP', cls: 'loopgas', from: { unit: 'M_INNER', port: 'out' }, to: { unit: 'SP_X', port: 'gas' } },
    ],
    controllers: [],
  };
  const issues = validateGraph(nested);
  assert.ok(
    issues.some((i) => i.code === 'nested-loop-unsupported'),
    `expected nested-loop-unsupported, got ${issues.map((i) => i.code).join(',')}`,
  );
});

console.log('\nB. 4-SIDE PORTS, CROSSING MINIMIZATION & OBSTACLE-FREE ROUTING');

check('Serial & Parallel multi-loop layouts compile orthogonally with zero box crossings', () => {
  assertLayoutValidAndClear('serial-2loop', compileGraphToPlantLayout(makeSerialTwoLoopPlant(), { title: 'Serial Two Loop' }));
  assertLayoutValidAndClear('parallel-2loop', compileGraphToPlantLayout(makeParallelTwoLoopPlant(), { title: 'Parallel Two Loop' }));
});

check('All 6 family reference layouts remain orthogonal and obstacle-free', () => {
  for (const fam of FAMILIES) {
    const layout = compileGraphToPlantLayout(fam.referenceGraph(), { title: fam.name });
    assertLayoutValidAndClear(fam.id, layout);
  }
});

check('Flash drum vdrum overhead vapor exits top-center cleanly', () => {
  const layout = compileGraphToPlantLayout(flashGraph(FLASH_BASE), { title: 'Flash Test' });
  const drum = layout.units.find((u) => u.id === 'DRUM')!;
  const vap = layout.streams.find((s) => s.id === 'S03')!;
  const liq = layout.streams.find((s) => s.id === 'S04')!;
  assert.ok(Math.abs(vap.pts[0][1] - drum.y) < 1.5, `expected top exit at drum.y=${drum.y}, got ${vap.pts[0][1]}`);
  assert.ok(vap.pts[1][1] < vap.pts[0][1], 'overhead vapor rises vertically before turning right');
  assert.ok(liq.pts[0][1] > drum.y + drum.h * 0.5, 'liquid exits lower section cleanly separated');
});

check('Sugiyama barycenter column ordering uncrosses swapped feeds feeding distinct downstream trains', () => {
  // FEED_A feeds MIX_TOP (via M1), FEED_B feeds MIX_BOT (via M2), declared swapped in column 0
  const crossed: FlowGraph = {
    family: 'general',
    units: [
      { id: 'FEED_BOT', type: 'syngas-feed', specs: {} },
      { id: 'FEED_TOP', type: 'syngas-feed', specs: {} },
      { id: 'COOL_TOP', type: 'chiller', specs: {} },
      { id: 'COOL_BOT', type: 'chiller', specs: {} },
      { id: 'END_MIX', type: 'loop-mixer', specs: {} },
    ],
    streams: [
      { id: 'S_TOP', name: 'Top gas', cls: 'syngas', from: { unit: 'FEED_TOP', port: 'out' }, to: { unit: 'COOL_TOP', port: 'in' } },
      { id: 'S_BOT', name: 'Bot gas', cls: 'syngas', from: { unit: 'FEED_BOT', port: 'out' }, to: { unit: 'COOL_BOT', port: 'in' } },
      { id: 'S_T2', name: 'To mix 1', cls: 'syngas', from: { unit: 'COOL_TOP', port: 'out' }, to: { unit: 'END_MIX', port: 'makeup' } },
      { id: 'S_B2', name: 'To mix 2', cls: 'syngas', from: { unit: 'COOL_BOT', port: 'out' }, to: { unit: 'END_MIX', port: 'recycle' } },
      { id: 'S_OUT', name: 'Out', cls: 'product', from: { unit: 'END_MIX', port: 'out' }, to: null },
    ],
    controllers: [],
  };
  const layout = compileGraphToPlantLayout(crossed, { title: 'Crossed Branches' });
  const fTop = layout.units.find((u) => u.id === 'FEED_TOP')!;
  const fBot = layout.units.find((u) => u.id === 'FEED_BOT')!;
  const cTop = layout.units.find((u) => u.id === 'COOL_TOP')!;
  const cBot = layout.units.find((u) => u.id === 'COOL_BOT')!;
  assert.equal(fTop.y < fBot.y, cTop.y < cBot.y, 'barycenter ordering aligns FEED_TOP with COOL_TOP on the same side');
});

console.log('\nC. GENERALIZED Q&A CONTEXT & FALLBACKS');

check('Distillation & Flash Q&A never emit foreign ammonia focus IDs and cite real KPIs', () => {
  const distRes = solveDistillation(DISTILL_BASE);
  const distNarr = makeDistillationNarrative(distRes);
  const distCtx = buildQuestionContext({
    question: 'How does reflux ratio change purity?',
    beat: distNarr.steps[2],
    selectedRef: { type: 'unit', id: 'COLUMN' },
    result: distRes,
    learnerLevel: 'beginner',
    plantName: 'Benzene-Toluene Distillation Column',
    familyId: 'distillation',
    availableRefs: { units: ['FEED', 'HEATER', 'COLUMN', 'COND', 'REB'], streams: ['S01', 'S02', 'S03', 'S04'] },
    unitSummaries: ['COLUMN (Distillation column) — Distillate xD: 97.0%'],
  });
  assert.ok(distCtx.includes('Benzene-Toluene Distillation Column'));
  assert.ok(distCtx.includes('97.0 mol%'));

  const distFallback = fallbackQuestionAnswer({
    question: 'Why does higher reflux change separation and condenser duty?',
    beat: distNarr.steps[2],
    selectedRef: null,
    result: distRes,
    learnerLevel: 'beginner',
    familyId: 'distillation',
    availableRefs: { units: ['FEED', 'HEATER', 'COLUMN', 'COND', 'REB'], streams: ['S01', 'S02', 'S03', 'S04'] },
  });
  assert.ok(distFallback.focus && ['COLUMN', 'COND', 'REB', 'HEATER', 'FEED'].includes(distFallback.focus.id));
  assert.ok(distFallback.answer.includes('97.0%'));

  const flashRes = solveFlash(FLASH_BASE);
  const flashNarr = makeFlashNarrative(flashRes);
  const flashFallback = fallbackQuestionAnswer({
    question: 'How much ammonia is recovered in the chilled drum?',
    beat: flashNarr.steps[1],
    selectedRef: null,
    result: flashRes,
    learnerLevel: 'beginner',
    familyId: 'flash',
    availableRefs: { units: ['FEED', 'CHILL', 'DRUM'], streams: ['S01', 'S02', 'S03', 'S04'] },
  });
  assert.ok(flashFallback.focus && ['FEED', 'CHILL', 'DRUM'].includes(flashFallback.focus.id));
});

console.log('\nD. GENERALIZED 3D EQUIPMENT & SAVED PLANT RESOLUTION');

check('resolveUnit3d resolves prebuilt distillation units by tag (T-101 -> COLUMN)', () => {
  const byTag = resolveUnit3d('distillation', 'T-101');
  assert.ok(byTag);
  assert.equal(byTag.node.id, 'COLUMN');
  assert.equal(byTag.model?.id, DISTILLATION_COLUMN.id);

  const condByTag = resolveUnit3d('distillation', 'E-102');
  assert.ok(condByTag);
  assert.equal(condByTag.node.id, 'COND');
  assert.equal(condByTag.initialPresetId, 'condenser');
});

check('resolveUnit3dFromRecord extracts exact layout node and column specs from a saved PlantRecord', () => {
  const customSpec = { ...DISTILL_BASE, stages: 18, feedStage: 9, reflux: 3.4, heaterT: 95 };
  const g = distillGraph(customSpec);
  const now = new Date().toISOString();
  const rec: PlantRecord = {
    id: 'saved_distill_test',
    ownerId: 'owner-1',
    name: 'Custom 18-Stage Column',
    brief: '18 stages, R=3.4',
    createdAt: now,
    updatedAt: now,
    schemaVersion: 2,
    graph: g,
    kpis: null,
    verdict: null,
    productionTpd: null,
    source: 'user',
    family: 'distillation',
  };

  const resolved = resolveUnit3dFromRecord(rec, 'COLUMN');
  assert.ok(resolved);
  assert.equal(resolved.target.model?.id, DISTILLATION_COLUMN.id);
  assert.equal(resolved.distillSpec?.stages, 18);
  assert.equal(resolved.distillSpec?.feedStage, 9);
  assert.equal(resolved.distillSpec?.reflux, 3.4);
  assert.equal(resolved.distillSpec?.heaterT, 95);

  const href = buildUnit3dHref(g, 'COLUMN', rec.id);
  assert.ok(href.includes('/plant/p-saved_distill_test/3d/COLUMN'));
  assert.ok(href.includes('stages=18'));
  assert.ok(href.includes('reflux=3.4'));
});

console.log(`\nWave B generality gate: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
