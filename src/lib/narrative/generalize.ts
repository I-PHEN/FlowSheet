/**
 * generalize — universal documentary & explanatory animation compiler for ANY
 * flowsheet plant (`PlantRecord` + optional `PlantResult` + `PlantLayout`).
 *
 * Upgrades either an AI-written Docent tour or an auto-generated `generateTour`
 * into a synchronized `NarrativeScript` (`mode: 'documentary'`) with 3-cue beats,
 * real solved metrics, and grounded `ExplanationInstruction` scenes across all
 * 6 chemical engineering plant families.
 */

import { SPECIES } from '@/lib/engine/species';
import type { PlantResult } from '@/lib/engine/types';
import { getUnitType } from '@/lib/engine/registry';
import type { PlantLayout } from '@/lib/flowsheet/layout';
import type { PlantRecord } from '@/lib/projects/record';
import { generateTour } from '@/lib/projects/tour';
import type { Focus } from '@/components/flowsheet/Diagram';
import type { NarrativeBeat, NarrativeCue, NarrativeMetric, NarrativeScript, StoryPurpose } from './types';
import type { ExplanationInstruction } from './visuals/types';

const words = (text: string): number => text.trim().split(/\s+/).filter(Boolean).length;

function rawSecondsFor(text: string): number {
  return Math.max(12, Math.round((words(text) / 130) * 60));
}

function splitIntoThreeCues(rawText: string): [string, string, string] {
  const normalized = rawText.trim().replace(/\s+/g, ' ');
  const sentences = normalized.split(/(?<=[.!?])\s+/).filter(Boolean);
  if (sentences.length >= 3) {
    const g1 = Math.ceil(sentences.length / 3);
    const g2 = Math.ceil((2 * sentences.length) / 3);
    return [
      sentences.slice(0, g1).join(' '),
      sentences.slice(g1, g2).join(' '),
      sentences.slice(g2).join(' '),
    ];
  }
  const tokens = normalized.split(' ').filter(Boolean);
  if (tokens.length >= 6) {
    const i1 = Math.ceil(tokens.length / 3);
    const i2 = Math.ceil((2 * tokens.length) / 3);
    return [
      tokens.slice(0, i1).join(' '),
      tokens.slice(i1, i2).join(' '),
      tokens.slice(i2).join(' '),
    ];
  }
  return [
    normalized || 'Inspect this section of the flowsheet.',
    'Follow material and energy across the streams.',
    'Review the converged unit conditions.',
  ];
}

function topSpeciesOf(result: PlantResult | null, streamId: string | undefined, max = 2): string[] {
  if (!result || !streamId) return [];
  const st = result.streams[streamId];
  if (!st) return [];
  const tot = st.n.reduce((a, b) => a + b, 0);
  if (tot <= 1e-6) return [];
  return st.n
    .map((v, i) => ({ sp: SPECIES[i], f: v / tot }))
    .filter((x) => x.f > 0.015)
    .sort((a, b) => b.f - a.f)
    .slice(0, max)
    .map((x) => x.sp);
}

const FEED_TYPES = new Set([
  'ng-source',
  'steam-source',
  'air-source',
  'acid-gas-source',
  'syngas-feed',
  'column-feed',
  'feed-mixer',
]);

const HEATED_REACTION_TYPES = new Set([
  'primary-reformer',
  'secondary-reformer',
  'claus-burner',
  'feed-heater',
  'feed-preheater',
]);

const CLEANUP_TYPES = new Set([
  'wgs-hts',
  'wgs-lts',
  'methanator',
  'co2-removal',
  'psa',
  'ko-drum-shift',
  'ko-drum-meth',
]);

const PRESSURE_TYPES = new Set(['syngas-compressor', 'loop-circulator']);
const CATALYST_TYPES = new Set(['converter', 'meoh-converter', 'claus-converter']);
const PHASE_TYPES = new Set([
  'nh3-separator',
  'meoh-separator',
  'flash-drum',
  'distillation-column',
  'condensation-train',
  'sulphur-condenser',
  'chiller',
  'whb-cooler',
  'intercooler',
]);

const MIDDLE_PURPOSES: StoryPurpose[] = [
  'feed',
  'transformation',
  'purification',
  'pressure',
  'reaction',
  'recycle',
];

function preferredPurposes(unitType: string): StoryPurpose[] {
  if (FEED_TYPES.has(unitType)) return ['feed', 'transformation', 'purification', 'pressure', 'reaction', 'recycle'];
  if (HEATED_REACTION_TYPES.has(unitType)) return ['transformation', 'reaction', 'feed', 'purification', 'pressure', 'recycle'];
  if (CLEANUP_TYPES.has(unitType)) return ['purification', 'transformation', 'recycle', 'reaction', 'pressure', 'feed'];
  if (PRESSURE_TYPES.has(unitType)) return ['pressure', 'recycle', 'transformation', 'purification', 'reaction', 'feed'];
  if (CATALYST_TYPES.has(unitType)) return ['reaction', 'transformation', 'purification', 'pressure', 'recycle', 'feed'];
  if (unitType === 'purge-split' || unitType === 'loop-mixer') return ['recycle', 'purification', 'transformation', 'pressure', 'reaction', 'feed'];
  if (PHASE_TYPES.has(unitType)) return ['purification', 'recycle', 'transformation', 'reaction', 'pressure', 'feed'];
  return MIDDLE_PURPOSES;
}

function unitExplanationFor(
  unitId: string,
  unitType: string,
  inIds: string[],
  outIds: string[],
  result: PlantResult | null,
  streamRefs: Focus[],
  purgeRef: Focus | undefined,
): [ExplanationInstruction, ExplanationInstruction, ExplanationInstruction] {
  const anchor: Focus = { type: 'unit', id: unitId };
  const inSp = topSpeciesOf(result, inIds[0], 2);
  const outSp = topSpeciesOf(result, outIds[0], 2);
  const allSp = [...new Set([...inSp, ...outSp])].slice(0, 3);
  const def = getUnitType(unitType);
  const shortLabel = (def?.name ?? unitType).toUpperCase().slice(0, 18);

  if (PRESSURE_TYPES.has(unitType)) {
    const outSt = outIds[0] ? result?.streams[outIds[0]] : undefined;
    const pBar = outSt ? `~${Math.round(outSt.P / 1e5)} bar` : 'HIGH P';
    return [
      { preset: 'process-overview', anchor, refs: streamRefs, species: allSp },
      { preset: 'compression', anchor, refs: streamRefs, label: pBar },
      { preset: 'process-overview', anchor, refs: streamRefs, species: outSp.length ? outSp : allSp },
    ];
  }

  if (CATALYST_TYPES.has(unitType)) {
    return [
      {
        preset: 'catalyst-beds',
        anchor,
        refs: streamRefs,
        species: inSp.length ? inSp : ['FEED'],
        products: outSp.length ? outSp : ['PROD'],
      },
      { preset: 'process-overview', anchor, refs: streamRefs, species: outSp.length ? outSp : allSp },
      {
        preset: 'catalyst-beds',
        anchor,
        refs: streamRefs,
        species: inSp.length ? inSp : ['FEED'],
        products: outSp.length ? outSp : ['PROD'],
      },
    ];
  }

  if (HEATED_REACTION_TYPES.has(unitType)) {
    return [
      {
        preset: 'heated-reaction',
        anchor,
        refs: streamRefs,
        species: inSp.length ? inSp : ['FEED'],
        products: outSp.length ? outSp : ['OUT'],
      },
      { preset: 'process-overview', anchor, refs: streamRefs, species: allSp },
      {
        preset: 'heated-reaction',
        anchor,
        refs: streamRefs,
        species: inSp.length ? inSp : ['FEED'],
        products: outSp.length ? outSp : ['OUT'],
      },
    ];
  }

  if (CLEANUP_TYPES.has(unitType)) {
    const captureSp = outIds[1] ? topSpeciesOf(result, outIds[1], 2) : [];
    const shownSp = [...new Set([...captureSp, ...inSp])].slice(0, 3);
    return [
      { preset: 'selective-removal', anchor, refs: streamRefs, species: shownSp.length ? shownSp : ['IMPURITY'] },
      { preset: 'process-overview', anchor, refs: streamRefs, species: outSp.length ? outSp : allSp },
      { preset: 'selective-removal', anchor, refs: streamRefs, species: shownSp.length ? shownSp : ['CLEAN GAS'] },
    ];
  }

  if (unitType === 'purge-split' || unitType === 'loop-mixer') {
    return [
      {
        preset: 'recycle-purge',
        anchor,
        refs: streamRefs,
        species: allSp.length ? allSp : ['GAS'],
        ...(purgeRef ? { purgeRef } : {}),
        label: purgeRef ? 'RECYCLE / PURGE' : 'RECYCLE LOOP',
      },
      { preset: 'process-overview', anchor, refs: streamRefs, species: allSp },
      {
        preset: 'recycle-purge',
        anchor,
        refs: streamRefs,
        species: allSp.length ? allSp : ['GAS'],
        ...(purgeRef ? { purgeRef } : {}),
        label: purgeRef ? 'PURGE VENT' : 'RECYCLE',
      },
    ];
  }

  if (PHASE_TYPES.has(unitType)) {
    const secondOutSp = outIds[1] ? topSpeciesOf(result, outIds[1], 1) : [];
    const lightLabel = outSp[0] ?? 'VAPOR';
    const heavyLabel = secondOutSp[0] ?? inSp[0] ?? 'LIQUID';
    return [
      {
        preset: 'phase-separation',
        anchor,
        refs: streamRefs,
        species: [lightLabel, heavyLabel === lightLabel ? 'LIQUID' : heavyLabel],
        label: shortLabel,
      },
      { preset: 'process-overview', anchor, refs: streamRefs, species: allSp },
      {
        preset: 'phase-separation',
        anchor,
        refs: streamRefs,
        species: [lightLabel, heavyLabel === lightLabel ? 'LIQUID' : heavyLabel],
      },
    ];
  }

  // Feed sources / mixers / fallback
  return [
    {
      preset: 'mixing-ratio',
      anchor,
      refs: streamRefs,
      species: outSp.length ? outSp : inSp,
      label: shortLabel,
    },
    { preset: 'process-overview', anchor, refs: streamRefs, species: allSp },
    { preset: 'process-overview', anchor, refs: streamRefs, species: outSp.length ? outSp : allSp },
  ];
}

export function compilePlantDocumentary(
  rec: PlantRecord,
  result: PlantResult | null,
  layout: PlantLayout,
): NarrativeScript {
  const baseTour = rec.tour ?? generateTour(rec);
  const validUnits = new Set(layout.units.map((u) => u.id));
  const validStreams = new Set(layout.streams.map((s) => s.id));
  const fallbackUnitId = layout.units[0]?.id ?? '';

  const connectedRefs = (unitId: string): { refs: Focus[]; inIds: string[]; outIds: string[]; purgeRef?: Focus } => {
    const inIds = rec.graph.streams
      .filter((s) => !s.implicit && s.to?.unit === unitId && validStreams.has(s.id))
      .map((s) => s.id);
    const outStreams = rec.graph.streams.filter(
      (s) => !s.implicit && s.from.unit === unitId && validStreams.has(s.id),
    );
    const outIds = outStreams.map((s) => s.id);
    const allIds = [...new Set([...inIds, ...outIds])].slice(0, 4);
    const refs: Focus[] = allIds.map((id) => ({ type: 'stream', id }));
    const purgeEdge = outStreams.find((s) => s.cls === 'purge');
    const purgeRef: Focus | undefined = purgeEdge ? { type: 'stream', id: purgeEdge.id } : undefined;
    return { refs, inIds, outIds, purgeRef };
  };

  // Sheet-wide representative stream refs (feed, loop, product)
  const overviewRefs: Focus[] = [
    ...layout.streams.filter((s) => s.cls === 'feed').slice(0, 2),
    ...layout.streams.filter((s) => s.cls === 'loopgas').slice(0, 2),
    ...layout.streams.filter((s) => s.cls === 'product').slice(0, 2),
  ]
    .slice(0, 5)
    .map((s) => ({ type: 'stream' as const, id: s.id }));
  if (overviewRefs.length === 0 && layout.streams[0]) {
    overviewRefs.push({ type: 'stream', id: layout.streams[0].id });
  }

  // Build available solved metrics from result.kpis
  const availableMetrics: NarrativeMetric[] = [];
  if (result?.kpis) {
    const k = result.kpis;
    if (Number.isFinite(k.productionTpd) && k.productionTpd > 0) {
      availableMetrics.push({
        key: 'productionTpd',
        label: 'PRODUCTION',
        raw: k.productionTpd,
        display: `${k.productionTpd.toFixed(1)} t/d`,
      });
    }
    if (Number.isFinite(k.productPurityWt) && k.productPurityWt > 0) {
      availableMetrics.push({
        key: 'productPurityWt',
        label: 'PRODUCT PURITY',
        raw: k.productPurityWt,
        display: `${(k.productPurityWt * 100).toFixed(1)}%`,
        displayScale: 100,
      });
    }
    if (Number.isFinite(k.perPassConv) && k.perPassConv > 0) {
      availableMetrics.push({
        key: 'perPassConv',
        label: 'RECOVERY / CONV',
        raw: k.perPassConv,
        display: `${(k.perPassConv * 100).toFixed(1)}%`,
        displayScale: 100,
      });
    }
  }

  // Select up to 8 steps: promise + max 6 middle stops (unique purposes) + payoff
  const rawSteps = baseTour.steps;
  const openStep = rawSteps[0] ?? {
    ref: { type: 'unit' as const, id: fallbackUnitId },
    framing: 'fit' as const,
    title: rec.name,
    text: `Welcome to ${rec.name}. Walk across each stage of the flowsheet to inspect how mass and energy balances converge.`,
  };
  const closeStep = rawSteps[rawSteps.length - 1] ?? {
    ref: { type: 'unit' as const, id: layout.units[layout.units.length - 1]?.id ?? fallbackUnitId },
    framing: 'fit' as const,
    title: 'Balance complete',
    text: 'Every stream and unit on this sheet is converged. Hover streams or switch to Operate mode to explore sensitivity.',
  };

  let middleRaw = rawSteps.length > 2 ? rawSteps.slice(1, rawSteps.length - 1) : [];
  if (middleRaw.length === 0 && layout.units.length > 0) {
    const u0 = layout.units[Math.floor(layout.units.length / 2)];
    middleRaw = [
      {
        ref: { type: 'unit', id: u0.id },
        title: u0.label || u0.tag,
        text: `Inspect ${u0.label.toLowerCase() || u0.id} on the flowsheet to trace incoming reactants and outgoing product conditions.`,
      },
    ];
  }
  middleRaw = middleRaw.slice(0, 6);

  const usedMiddlePurposes = new Set<StoryPurpose>();
  const usedTexts = new Set<string>();
  const beats: NarrativeBeat[] = [];

  // ---- 1. Promise beat (wide fit) ----
  const ensureText = (raw: string, suffix: string): string => {
    const t = raw.trim().replace(/\s+/g, ' ');
    const base = t.length >= 42 ? t : `${t} ${suffix}`.trim();
    const norm = base.toLowerCase();
    if (!usedTexts.has(norm)) {
      usedTexts.add(norm);
      return base;
    }
    const deduped = `${base} (${suffix})`;
    usedTexts.add(deduped.toLowerCase());
    return deduped;
  };

  const openUnitId =
    openStep.ref.type === 'unit' && validUnits.has(openStep.ref.id) ? openStep.ref.id : fallbackUnitId;
  const openText = ensureText(
    openStep.text,
    'Every unit and stream on this sheet solves simultaneously from first principles.',
  );
  const [p1, p2, p3] = splitIntoThreeCues(openText);
  const openMetric = availableMetrics[0];
  const openAnchor: Focus = openUnitId
    ? { type: 'unit', id: openUnitId }
    : (overviewRefs[0] ?? { type: 'unit', id: '' });

  const openCues: NarrativeCue[] = [
    {
      id: 'promise-1',
      text: p1,
      focus: openUnitId ? [{ type: 'unit', id: openUnitId }] : overviewRefs.slice(0, 1),
      camera: 'fit',
      musicIntensity: 0.52,
      ...(openAnchor.id
        ? {
            explanation: {
              preset: 'process-overview',
              anchor: openAnchor,
              refs: overviewRefs,
            },
          }
        : {}),
    },
    {
      id: 'promise-2',
      text: p2,
      focus: overviewRefs.slice(0, 2),
      camera: 'fit',
      musicIntensity: 0.56,
      ...(openAnchor.id
        ? {
            explanation: {
              preset: 'process-overview',
              anchor: openAnchor,
              refs: overviewRefs,
            },
          }
        : {}),
    },
    {
      id: 'promise-3',
      text: p3,
      focus: overviewRefs,
      camera: 'fit',
      musicIntensity: 0.60,
      ...(openAnchor.id
        ? {
            explanation: openMetric
              ? {
                  preset: 'metric-payoff',
                  anchor: openAnchor,
                  metricIds: [openMetric.key],
                }
              : {
                  preset: 'process-overview',
                  anchor: openAnchor,
                  refs: overviewRefs,
                },
          }
        : {}),
    },
  ];

  if (openUnitId || layout.streams.length > 0) {
    beats.push({
      id: 'promise',
      purpose: 'promise',
      ref: openAnchor,
      framing: 'fit',
      title: openStep.title || rec.name,
      text: openText,
      spotlights: overviewRefs.length > 0 ? overviewRefs : [openAnchor],
      metrics: openMetric ? [openMetric] : [],
      visual: { kind: 'sheet', note: 'Open wide across the generated process flow diagram.' },
      music: { mood: 'quiet', intensity: 0.56 },
      cues: openCues,
      estimatedSeconds: rawSecondsFor(`${openStep.title}. ${openText}`),
    });
  }

  // ---- 2. Process middle beats ----
  middleRaw.forEach((step, idx) => {
    const unitId =
      step.ref.type === 'unit' && validUnits.has(step.ref.id) ? step.ref.id : fallbackUnitId;
    if (!unitId) return;
    const gUnit = rec.graph.units.find((u) => u.id === unitId);
    const uType = gUnit?.type ?? 'reactor';
    const purpose =
      preferredPurposes(uType).find((p) => !usedMiddlePurposes.has(p)) ??
      MIDDLE_PURPOSES.find((p) => !usedMiddlePurposes.has(p)) ??
      'transformation';
    usedMiddlePurposes.add(purpose);

    const { refs: streamRefs, inIds, outIds, purgeRef } = connectedRefs(unitId);
    const beatText = ensureText(
      step.text,
      `Inspect ${unitId} and hover connected streams for solved composition, temperature, and pressure.`,
    );
    const [c1, c2, c3] = splitIntoThreeCues(beatText);
    const [e1, e2, e3] = unitExplanationFor(unitId, uType, inIds, outIds, result, streamRefs, purgeRef);
    const beatId = `stop-${idx + 1}-${unitId.toLowerCase()}`;
    const camMode = step.framing === 'fit' ? 'fit' : 'focus';

    beats.push({
      id: beatId,
      purpose,
      ref: { type: 'unit', id: unitId },
      framing: step.framing === 'fit' ? 'fit' : 'unit',
      title: step.title || unitId,
      text: beatText,
      spotlights: [{ type: 'unit', id: unitId }, ...streamRefs.slice(0, 2)],
      visual: { kind: 'unit', note: `Focus on ${unitId} (${uType}).` },
      music: { mood: idx % 2 === 0 ? 'building' : 'tense', intensity: Math.min(0.84, 0.62 + idx * 0.04) },
      cues: [
        {
          id: `${beatId}-1`,
          text: c1,
          focus: [{ type: 'unit', id: unitId }],
          camera: camMode,
          musicIntensity: 0.64,
          explanation: e1,
        },
        {
          id: `${beatId}-2`,
          text: c2,
          focus: streamRefs.length > 0 ? streamRefs.slice(0, 2) : [{ type: 'unit', id: unitId }],
          camera: camMode,
          musicIntensity: 0.70,
          explanation: e2,
        },
        {
          id: `${beatId}-3`,
          text: c3,
          focus: [{ type: 'unit', id: unitId }, ...streamRefs.slice(0, 1)],
          camera: camMode,
          musicIntensity: 0.74,
          explanation: e3,
        },
      ],
      estimatedSeconds: rawSecondsFor(`${step.title}. ${beatText}`),
    });
  });

  // ---- 3. Payoff beat (wide fit) ----
  const closeUnitId =
    closeStep.ref.type === 'unit' && validUnits.has(closeStep.ref.id)
      ? closeStep.ref.id
      : (layout.units[layout.units.length - 1]?.id ?? fallbackUnitId);
  const productStream = layout.streams.find((s) => s.cls === 'product') ?? layout.streams[layout.streams.length - 1];
  const payoffAnchor: Focus = productStream
    ? { type: 'stream', id: productStream.id }
    : { type: 'unit', id: closeUnitId };

  const payoffText = ensureText(
    closeStep.text,
    'Switch to Operate mode at any time to adjust plant levers and watch the converged solution respond live.',
  );
  const [f1, f2, f3] = splitIntoThreeCues(payoffText);
  const payoffMetrics = availableMetrics.slice(0, 2);

  if (payoffAnchor.id) {
    beats.push({
      id: 'payoff',
      purpose: 'payoff',
      ref: payoffAnchor,
      framing: 'fit',
      title: closeStep.title || 'Balance verified',
      text: payoffText,
      spotlights: overviewRefs.length > 0 ? overviewRefs : [payoffAnchor],
      metrics: payoffMetrics,
      visual: { kind: 'product', note: 'Pull back wide across the product streams and converged flowsheet.' },
      music: { mood: 'release', intensity: 0.62 },
      cues: [
        {
          id: 'payoff-1',
          text: f1,
          focus: [payoffAnchor],
          camera: 'fit',
          musicIntensity: 0.66,
          explanation: {
            preset: 'process-overview',
            anchor: payoffAnchor,
            refs: overviewRefs,
          },
        },
        {
          id: 'payoff-2',
          text: f2,
          focus: overviewRefs.slice(0, 2),
          camera: 'fit',
          musicIntensity: 0.60,
          explanation:
            payoffMetrics.length > 0
              ? {
                  preset: 'metric-payoff',
                  anchor: payoffAnchor,
                  metricIds: payoffMetrics.map((m) => m.key),
                }
              : {
                  preset: 'process-overview',
                  anchor: payoffAnchor,
                  refs: overviewRefs,
                },
        },
        {
          id: 'payoff-3',
          text: f3,
          focus: overviewRefs,
          camera: 'fit',
          musicIntensity: 0.56,
          explanation: {
            preset: 'process-overview',
            anchor: payoffAnchor,
            refs: overviewRefs,
          },
        },
      ],
      estimatedSeconds: rawSecondsFor(`${closeStep.title}. ${payoffText}`),
    });
  }

  // Calibrate total duration to sit naturally inside [95s, 145s]
  let totalSec = beats.reduce((sum, b) => sum + b.estimatedSeconds, 0);
  if (beats.length > 0 && (totalSec < 95 || totalSec > 145)) {
    const targetTotal = totalSec < 95 ? 105 : 140;
    const ratio = targetTotal / Math.max(1, totalSec);
    for (let i = 0; i < beats.length; i++) {
      beats[i] = {
        ...beats[i],
        estimatedSeconds: Math.max(12, Math.round(beats[i].estimatedSeconds * ratio)),
      };
    }
    totalSec = beats.reduce((sum, b) => sum + b.estimatedSeconds, 0);
  }

  const wordCount = beats.reduce((sum, b) => sum + words(`${b.title}. ${b.text}`), 0);

  return {
    id: `doc-${rec.id}`,
    chip: baseTour.chip || 'Walk my plant',
    title: baseTour.title || `A guided walk through ${rec.name}`,
    mode: 'documentary',
    targetMinutes: [1.5, 2.5],
    wordCount,
    estimatedSeconds: totalSec,
    steps: beats,
  };
}
