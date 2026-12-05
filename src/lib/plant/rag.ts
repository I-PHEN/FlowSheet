import type { PlantFocusId, PlantWarningCode } from './schema';

export interface PlantRagResult {
  formatted: string;
  selectedTopicIds: string[];
  /** Topics that matched the question, the focused unit or an active warning (not just padding). */
  relevantTopicIds: string[];
}

interface PlantRagChunk {
  id: string;
  title: string;
  keywords: string[];
  warningMatches: PlantWarningCode[];
  focusMatches: PlantFocusId[];
  body: string;
}

const PLANT_RAG_CHUNKS: PlantRagChunk[] = [
  {
    id: 'train_coupling',
    title: 'PG Plant Material & Energy Coupling',
    keywords: ['stream', 's-1', 's-2', 's-3', 's-4', 's-5', 'train', 'couple', 'cascade', 'flowsheet'],
    warningMatches: [],
    focusMatches: ['overview'],
    body:
      'S-1 fresh PO/MeOH/H2O feed reacts in R-100 (2.5 m³ 316L ASME VIII CSTR, Fogler PO hydrolysis) producing S-2 hot PG effluent (+ S-VENT if PSV-100 lifts). E-100 trims S-2 heat load to condition S-3 thermal quality q before vacuum product recovery column T-101.',
  },
  {
    id: 'r100_multiplicity_runaway',
    title: 'R-100 Van Heerden Multiplicity & PSV Relief',
    keywords: ['r-100', 'cstr', 'washout', 'ignition', 'runaway', 'psv', 'po slip', 'conversion', 'coolant'],
    warningMatches: ['R100_WASHOUT_PO_SLIP', 'R100_RUNAWAY_RELIEF'],
    focusMatches: ['r100'],
    body:
      'R-100 exhibits three Van Heerden steady states: low extinguished (~18 °C washout -> unreacted PO slips via S-2/S-3 to T-101 overhead), unstable saddle, and ignited (~74.6 °C, X_A 87.6%). Coolant loss drives T past bubble point and lifts PSV-100 at 3.6 bar, overloading E-100.',
  },
  {
    id: 'e100_conditioning',
    title: 'E-100 Bell-Delaware & Feed Quality Conditioning',
    keywords: ['e-100', 'fouling', 'rf', 'pinch', 'co-current', 'baffle', 'plugged', 'cooler', 'duty'],
    warningMatches: ['E100_FOULING_OVERHEAT', 'E100_COCURRENT_PINCH', 'S3_FLASH_VAPOR'],
    focusMatches: ['e100'],
    body:
      'In plant service, E-100 cools 3.75 kg/s reactor effluent using 80 copper tubes (2.4 m active length, 11.49 m²). Scale fouling Rf, tube plugging, low CW, or co-current utility piping drops U*A or Ft, pushing S-3 above T_bub (~57 °C at 0.35 bar) so S-3 flashes entering T-101.',
  },
  {
    id: 't101_vacuum_flooding',
    title: 'T-101 Vacuum Fair Hydraulics & Feed-Quality Surge',
    keywords: ['t-101', 'flood', 'flooding', 'q', 'quality', 'boilup', 'pressure', 'kister', 'purity', 'pg'],
    warningMatches: ['T101_JET_FLOODING', 'T101_DOWNCOMER_FLOOD', 'T101_WEEPING', 'PG_PURITY_DROP'],
    focusMatches: ['t101'],
    body:
      'T-101 runs under vacuum (0.32 bar top) with Kister glycol foaming derating F_sys=0.85 and flashing-feed froth derating. Rectifying vapor satisfies V_rect = V_strip + (1 - q)*F: when E-100 undercools S-3 (q < 1), flash vapor surges overhead and pushes tray Fair jet flooding >= 85%.',
  },
];

export function retrievePlantContext(params: {
  query: string;
  focusedUnit: PlantFocusId;
  activeWarnings: PlantWarningCode[];
}): PlantRagResult {
  const q = params.query.toLowerCase();
  const scored = PLANT_RAG_CHUNKS.map((chunk) => {
    let score = 0;
    if (chunk.focusMatches.includes(params.focusedUnit)) score += 4;
    for (const w of params.activeWarnings) {
      if (chunk.warningMatches.includes(w)) score += 6;
    }
    for (const kw of chunk.keywords) {
      if (q.includes(kw)) score += 2;
    }
    if (chunk.id === 'train_coupling') score += 1;
    return { chunk, score };
  }).sort((a, b) => b.score - a.score);

  const picked = scored.slice(0, 3).map((s) => s.chunk);
  let formatted = picked
    .map((c) => `### ${c.title}\n${c.body}`)
    .join('\n\n');

  if (formatted.length > 2350) {
    formatted = formatted.slice(0, 2347) + '...';
  }

  return {
    formatted,
    selectedTopicIds: picked.map((c) => c.id),
    relevantTopicIds: scored
      .slice(0, 3)
      .filter((s) => s.score >= 4)
      .slice(0, 2)
      .map((s) => s.chunk.id),
  };
}

/** Topic list for showing plant sources by name. */
export const PLANT_KNOWLEDGE_TOPICS: Array<{ id: string; label: string }> = PLANT_RAG_CHUNKS.map(
  (c) => ({ id: c.id, label: c.title }),
);

/** Keyword lookup used by the knowledge tool. */
export function retrievePlantTopics(query: string, limit = 2): PlantRagChunk[] {
  const q = query.toLowerCase();
  return PLANT_RAG_CHUNKS.map((chunk) => ({
    chunk,
    score: chunk.keywords.reduce((acc, kw) => acc + (q.includes(kw) ? 1 : 0), 0),
  }))
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => s.chunk);
}
