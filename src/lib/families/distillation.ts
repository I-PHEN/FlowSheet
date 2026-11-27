/**
 * The binary distillation family — benzene–toluene fractionator solved via
 * McCabe–Thiele tray-by-tray + Peng-Robinson EOS relative volatility.
 *
 * Three canonical units (`column-feed` -> `feed-heater` -> `distillation-column`)
 * form a clean once-through separation column with two liquid product streams
 * (`distillate` leaving overhead and `bottoms` leaving the kettle reboiler).
 */

import type { FlowGraph, StreamEdge, StreamState } from '@/lib/engine/graph';
import type { Kpis, UnitResult } from '@/lib/engine/types';
import { I, SP, type Moles } from '@/lib/engine/species';
import { massFlow, total } from '@/lib/engine/thermo';
import { zeroN } from '@/lib/engine/units';
import type { KpiCtx, PlantFamily } from './types';
import { graphStreams } from './resolve';

const e = (
  id: string,
  name: string,
  cls: StreamEdge['cls'],
  from: { unit: string; port: string },
  to: { unit: string; port: string } | null,
): StreamEdge => ({ id, name, cls, from, to, implicit: false });

export function distillationReferenceGraph(): FlowGraph {
  return {
    family: 'distillation',
    units: [
      { id: 'FEED', type: 'column-feed', specs: { flow: 500, zLight: 0.45, T: 25, P: 1.4 } },
      { id: 'HEATER', type: 'feed-heater', specs: { outletT: 103, dp: 0.1 } },
      {
        id: 'COLUMN',
        type: 'distillation-column',
        specs: { xD: 0.97, reflux: 2.5, stages: 14, feedStage: 7, dp: 0.15 },
      },
    ],
    streams: [
      e('S01', 'Raw feed', 'feed', { unit: 'FEED', port: 'out' }, { unit: 'HEATER', port: 'in' }),
      e('S02', 'Preheated feed', 'syngas', { unit: 'HEATER', port: 'out' }, { unit: 'COLUMN', port: 'feed' }),
      e('S03', 'Benzene distillate', 'product', { unit: 'COLUMN', port: 'distillate' }, null),
      e('S04', 'Toluene bottoms', 'product', { unit: 'COLUMN', port: 'bottoms' }, null),
    ],
    controllers: [],
  };
}

export const STAGES = [
  {
    n: 1 as const,
    label: 'FEED CONDITIONING',
    blurb: 'deliver the binary benzene–toluene feed at pressure and set thermal quality q in the preheater',
  },
  {
    n: 2 as const,
    label: 'FRACTIONATION',
    blurb: 'separate light benzene overhead from heavy toluene bottoms across equilibrium sieve trays',
  },
];

export const PRESENTATION: Record<
  string,
  { tag: string; label: string; stage: 1 | 2; role: string }
> = {
  FEED: { tag: 'F-101', label: 'BENZENE–TOLUENE FEED', stage: 1, role: 'binary feed source at battery limit' },
  HEATER: { tag: 'E-101', label: 'FEED PREHEATER', stage: 1, role: 'sets feed thermal condition q entering the column' },
  COLUMN: {
    tag: 'T-101',
    label: 'DISTILLATION COLUMN',
    stage: 2,
    role: 'sieve-tray fractionator with total condenser and kettle reboiler',
  },
};

export const PRIMER = `DISTILLATION PRIMER (canonical teaching route — binary benzene–toluene column):
1. Place the three equipment units in process order: "FEED" (type: "column-feed"), "HEATER" (type: "feed-heater"), and "COLUMN" (type: "distillation-column").
2. Wire exactly four streams:
   - S01 (cls: "feed"): FEED.out -> HEATER.in
   - S02 (cls: "syngas"): HEATER.out -> COLUMN.feed
   - S03 (cls: "product"): COLUMN.distillate -> null
   - S04 (cls: "product"): COLUMN.bottoms -> null
3. Keep reflux safely above Rmin (default R = 2.5 for 97% benzene distillate, or higher ~3.8-4.5 if purity target xD >= 0.99), feedStage near Math.round(stages / 2) so the feed enters near optimal q-line intersection, and outletT around 95-110 C for near-saturated liquid feed.
4. No recycle loop and NO controller — the distillation-column unit models condenser, reflux drum, trays, and reboiler internally.`;

export function conventionsBlock(speciesDigest: string, catalogDigestText: string): string {
  return `PLANT CONVENTIONS (the distillation KPI reader reads these units/streams):
- Unit ids: FEED = column-feed, HEATER = feed-heater, COLUMN = distillation-column.
- Stream ids: S01 = raw binary feed, S02 = preheated feed, S03 = benzene distillate product, S04 = toluene bottoms product.
- Stream classes: feed, syngas, loopgas, product, water, co2, purge.
- Species indexes: ${speciesDigest}.

STRUCTURAL RULES (the validator enforces these):
- Every inlet must be fed by exactly ONE stream; every outlet must be connected (use "to": null for distillate and bottoms products leaving the plant).
- Exact port names: column-feed uses out (liquid); feed-heater uses in (liquid) and out (any); distillation-column uses feed (any), distillate (liquid), and bottoms (liquid).
- NO recycle loop and NO add_controller calls in the distillation family.

UNIT CATALOG:
${catalogDigestText}`;
}

export const DISTILLATION: PlantFamily = {
  id: 'distillation',
  name: 'Distillation',
  route: 'Binary benzene–toluene fractionator (McCabe–Thiele + PR-EOS)',
  blurb:
    'Textbook binary fractionation: feed preheating sets thermal quality q, then a sieve-tray column splits benzene distillate overhead from toluene bottoms.',
  productSpecies: 'C6H6',
  speciesOfInterest: ['C6H6', 'C7H8'],
  hasLoop: false,
  stages: STAGES,
  presentation: PRESENTATION,
  primer: PRIMER,
  conventions: conventionsBlock,
  presets: [
    {
      label: 'Standard 97% benzene tower',
      text: 'Build a 14-stage benzene-toluene distillation column at 500 kmol/h, 45% benzene feed, reflux ratio 2.5, and 97% benzene distillate purity.',
    },
    {
      label: 'High-purity 99.5% separation',
      text: 'Design a high-purity benzene-toluene distillation column targeting 99.5% benzene overhead purity with enough trays and reflux to stay well above pinch.',
    },
  ],
  tourFocus: ['FEED', 'HEATER', 'COLUMN'],
  referenceGraph: distillationReferenceGraph,
  makeupStreamIds: [],
  tearGuess: () => zeroN(),
  computeKpis(ctx: KpiCtx) {
    const { states, unitRecs, specs, graph } = ctx;
    const S = (id: string): StreamState | undefined => states[id];
    const gs = graphStreams(graph, states);

    const colId = gs.unitIdOfType('distillation-column') ?? 'COLUMN';
    const feedId = gs.unitIdOfType('column-feed') ?? 'FEED';

    const feed = (gs.outOf(feedId, 'out') ?? S('S01'))?.n ?? zeroN();
    const dist = (gs.outOf(colId, 'distillate') ?? S('S03'))?.n ?? zeroN();
    const bot = (gs.outOf(colId, 'bottoms') ?? S('S04'))?.n ?? zeroN();

    const distTot = total(dist);
    const botTot = total(bot);
    const distKg = massFlow(dist);
    const prodTpd = (distKg * 24) / 1000;

    const purityMol = distTot > 1e-9 ? dist[I.C6H6] / distTot : 0;
    const purityWt = distKg > 1e-9 ? (dist[I.C6H6] * SP.C6H6.mw) / distKg : 0;
    const xB = botTot > 1e-9 ? bot[I.C6H6] / botTot : 0;
    const recovery = feed[I.C6H6] > 1e-9 ? dist[I.C6H6] / feed[I.C6H6] : 0;

    const colRec: UnitResult | undefined = unitRecs[colId];
    const refluxSpec = Number(specs[colId]?.reflux ?? 2.5);
    const condMW = colRec?.metrics.find((m) => /condenser/i.test(m.label))?.raw ?? 0;
    const rebMW = colRec?.metrics.find((m) => /reboiler/i.test(m.label))?.raw ?? 0;

    const kpis: Kpis = {
      productionTpd: prodTpd,
      productPurityMol: purityMol,
      productPurityWt: purityWt,
      perPassConv: recovery,
      overallConv: recovery,
      loopInerts: 0,
      h2n2Ratio: 0,
      makeupFlow: total(feed),
      recycleMultiple: 0,
      purgeFrac: 0,
      reformerDutyMW: rebMW,
      refrigerationDutyMW: condMW,
      syngasComprPowerMW: 0,
      circulatorPowerKW: 0,
      specificEnergyGJt: prodTpd > 1e-9 ? ((rebMW * 3.6 * 24) / prodTpd) : 0,
      airFlow: 0,
      secondaryExitC: 0,
      coSlipLTS: 0,
      oxidesAfterMeth: 0,
      family: 'distillation',
      productSpecies: 'C6H6',
      familyKpis: [
        { label: 'Benzene distillate', value: `${prodTpd.toFixed(0)} t/d`, raw: prodTpd },
        {
          label: 'Distillate purity',
          value: `${(purityMol * 100).toFixed(1)} mol % / ${(purityWt * 100).toFixed(1)} wt %`,
          raw: purityMol,
        },
        { label: 'Benzene recovery', value: `${(recovery * 100).toFixed(1)} %`, raw: recovery },
        { label: 'Bottoms benzene xB', value: `${(xB * 100).toFixed(2)} mol %`, raw: xB },
        { label: 'Reflux ratio R', value: refluxSpec.toFixed(2), raw: refluxSpec },
        { label: 'Condenser / Reboiler', value: `${condMW.toFixed(2)} / ${rebMW.toFixed(2)} MW` },
      ],
    };

    const warnings: string[] = [];
    if (prodTpd > 1 && purityMol < 0.5) {
      warnings.push('distillate benzene purity below 50 mol % — check reflux ratio above Rmin and feed stage location');
    }

    return { kpis, warnings };
  },
};
