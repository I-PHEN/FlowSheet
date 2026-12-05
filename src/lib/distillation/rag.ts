/**
 * Lean Engineering RAG Index & Hybrid Retriever for T-101 Distillation.
 *
 * Design goals:
 * 1. Keep Gibbs's prompt compact (~5–6k chars total instead of >15k chars static dump).
 * 2. Deterministic sub-millisecond retrieval blending exact P&ID tag/alias matching,
 *    chemical-engineering BM25, UI/hydraulic context boosts, and explicit model boundaries.
 * 3. CRITICAL ANTI-SPOILER INVARIANT: Autopsy hidden faults, diagnoses, and fixes are
 *    NEVER indexed here.
 */

import componentsCatalogJson from '@/data/distillation/components.json';
import guideCatalogJson from '@/data/distillation/guide-chapters.json';
import provenanceCatalogJson from '@/data/distillation/provenance.json';
import {
  buildDistillationSpatialTargets,
  resolveSpatialAlias,
} from '@/lib/three/spatialRegistry';
import type {
  ComponentsCatalog,
  DistillationResult,
  GuideChaptersCatalog,
  ProvenanceCatalog,
  StageState,
} from './schema';

const componentsCatalog = componentsCatalogJson as ComponentsCatalog;
const provenanceCatalog = provenanceCatalogJson as ProvenanceCatalog;
const guideCatalog = guideCatalogJson as GuideChaptersCatalog;

const DEFAULT_TARGETS = buildDistillationSpatialTargets({ stages: 14, feedStage: 7 });

export type RagChunkKind = 'hardware' | 'provenance' | 'boundary' | 'guide';

export interface RagChunk {
  id: string;
  kind: RagChunkKind;
  title: string;
  body: string;
  tags: string[];
  provenanceIds?: string[];
}

interface IndexedChunk {
  chunk: RagChunk;
  tf: Map<string, number>;
  length: number;
  tagSet: Set<string>;
}

export interface RagIndex {
  chunks: IndexedChunk[];
  idf: Map<string, number>;
  avgDocLen: number;
}

export interface RagRetrievalResult {
  chunks: RagChunk[];
  formatted: string;
  totalChars: number;
}

const STOPWORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'into',
  'what',
  'why',
  'how',
  'does',
  'when',
  'where',
  'which',
  'are',
  'can',
  'you',
  'your',
  'me',
  'show',
  'tell',
  'explain',
  'about',
  'all',
  'its',
  'use',
  'used',
]);

function normalizeToken(raw: string): string {
  const t = raw.toLowerCase();
  if (t.length <= 2) return t;
  if (t.endsWith('ing') && t.length > 5) return t.slice(0, -3);
  if (t.endsWith('ied') && t.length > 5) return `${t.slice(0, -3)}y`;
  if (t.endsWith('ies') && t.length > 5) return `${t.slice(0, -3)}y`;
  if (t.endsWith('ed') && t.length > 4) return t.slice(0, -2);
  if (t.endsWith('es') && t.length > 4 && !t.endsWith('ss')) return t.slice(0, -2);
  if (t.endsWith('s') && t.length > 3 && !t.endsWith('ss')) return t.slice(0, -1);
  return t;
}

function tokenizeChem(text: string): string[] {
  const prepped = text
    .toLowerCase()
    .replace(/Δp|delta\s*p/g, ' dp delta_p pressure_drop ')
    .replace(/α/g, ' alpha ')
    .replace(/e_?a\b/g, ' ea efficiency ')
    .replace(/x_?d\b/g, ' xd distillate purity ')
    .replace(/x_?b\b/g, ' xb bottoms ')
    .replace(/z_?f\b/g, ' zf feed ')
    .replace(/q_?r\b/g, ' qr reboiler duty ')
    .replace(/q_?c\b/g, ' qc condenser duty ')
    .replace(/d\/f/g, ' df distillate_split ');

  const rawTokens = prepped.match(/[a-z0-9]+(?:-[a-z0-9]+|_[a-z0-9]+)?/g) ?? [];
  const out: string[] = [];
  for (const tok of rawTokens) {
    if (STOPWORDS.has(tok)) continue;
    out.push(normalizeToken(tok));
    if (tok.includes('-') || tok.includes('_')) {
      for (const sub of tok.split(/[-_]/)) {
        if (sub && !STOPWORDS.has(sub)) out.push(normalizeToken(sub));
      }
    }
  }
  return out;
}

let cachedIndex: RagIndex | null = null;

function buildIndex(): RagIndex {
  const rawChunks: RagChunk[] = [];

  for (const comp of componentsCatalog.components) {
    const target = DEFAULT_TARGETS.find((t) => t.id === comp.id);
    const aliases = target?.aliases ?? [];
    const tagToken = comp.tag.split('·')[0]?.trim() ?? comp.tag;
    rawChunks.push({
      id: `hw:${comp.id}`,
      kind: 'hardware',
      title: `${comp.id} (${tagToken} — ${comp.title})`,
      body: `${comp.summary} Eq: ${comp.equation}`,
      tags: [comp.id, tagToken.toLowerCase(), ...aliases.map((a) => a.toLowerCase())],
      provenanceIds: comp.provenanceIds,
    });
  }

  const tpl = componentsCatalog.trayTemplate;
  rawChunks.push({
    id: 'hw:tray_template',
    kind: 'hardware',
    title: 'tray_01..tray_N-1 (Sieve Trays)',
    body: `${tpl.summary} ${tpl.detail} Eq: ${tpl.equation}`,
    tags: ['tray', 'sieve tray', 'weir', 'downcomer', 'perforated tray'],
    provenanceIds: tpl.provenanceIds,
  });

  for (const p of provenanceCatalog.entries) {
    rawChunks.push({
      id: `prov:${p.id}`,
      kind: 'provenance',
      title: `${p.id} [${p.tier}] — ${p.label}`,
      body: `${p.valueSummary}. Range: ${p.validityRange}. ${p.notes} (${p.source})`,
      tags: [p.id.toLowerCase(), p.tier],
    });
  }

  for (const lim of provenanceCatalog.limitations) {
    rawChunks.push({
      id: `lim:${lim.id}`,
      kind: 'boundary',
      title: `BOUNDARY ${lim.id} — ${lim.phenomenon}`,
      body: `${lim.reason} Required model: ${lim.requiredModel}`,
      tags: [lim.id.toLowerCase(), 'boundary', 'limitation', 'unsupported'],
    });
  }

  for (const ch of guideCatalog.chapters) {
    rawChunks.push({
      id: `ch:${ch.id}`,
      kind: 'guide',
      title: `Ch ${ch.index}: ${ch.title}`,
      body: `${ch.subtitle} ${ch.body} Eq: ${ch.equation}`,
      tags: [ch.id.toLowerCase(), `chapter ${ch.index}`, `ch ${ch.index}`],
      provenanceIds: ch.provenanceIds,
    });
  }

  const df = new Map<string, number>();
  let totalLen = 0;

  const indexed: IndexedChunk[] = rawChunks.map((chunk) => {
    const fullText = `${chunk.title} ${chunk.tags.join(' ')} ${chunk.body}`;
    const tokens = tokenizeChem(fullText);
    const tf = new Map<string, number>();
    for (const tok of tokens) {
      tf.set(tok, (tf.get(tok) ?? 0) + 1);
    }
    for (const uniqueTok of tf.keys()) {
      df.set(uniqueTok, (df.get(uniqueTok) ?? 0) + 1);
    }
    totalLen += tokens.length;
    return {
      chunk,
      tf,
      length: Math.max(1, tokens.length),
      tagSet: new Set(chunk.tags.map((t) => t.toLowerCase())),
    };
  });

  const N = Math.max(1, indexed.length);
  const idf = new Map<string, number>();
  for (const [tok, docFreq] of df) {
    idf.set(tok, Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5)));
  }

  return {
    chunks: indexed,
    idf,
    avgDocLen: totalLen / N,
  };
}

export function getDistillationRagIndex(): RagIndex {
  if (!cachedIndex) cachedIndex = buildIndex();
  return cachedIndex;
}

/**
 * Compact Tier-1 hardware inventory string containing every canonical P&ID component ID.
 */
export function buildCompactHardwareIndex(stages = 14): string {
  const maxTray = Math.max(1, stages - 1);
  const traySpan = `tray_01..tray_${String(maxTray).padStart(2, '0')}`;
  const items = componentsCatalog.components.map((c) => {
    const tagCode = c.tag.split('·')[0]?.trim() ?? c.tag;
    return `${c.id}(${tagCode})`;
  });
  return `${items.join(', ')}, ${traySpan}`;
}

/**
 * Compact Tier-1 explicit limitation summary containing every canonical limitation ID.
 */
export function buildCompactBoundaryIndex(): string {
  return provenanceCatalog.limitations
    .map((l) => `${l.id}(${l.phenomenon.split('&')[0]?.trim() ?? l.id} -> ${l.requiredModel})`)
    .join('; ');
}

const BOUNDARY_TRIGGERS: Array<{ id: string; pat: RegExp }> = [
  { id: 'lim:no_azeotropes', pat: /\b(azeotrop|ethanol|methanol|water|alcohol|nrtl|wilson|uniquac|polar|non-ideal)\b/i },
  { id: 'lim:no_cfd', pat: /\b(cfd|navier|stokes|turbulen|euler|finite volume|3d flow)\b/i },
  { id: 'lim:no_dynamics', pat: /\b(dynamic|startup|shut|transient|pid|holdup|ode|dae|time constant|controller step)\b/i },
  { id: 'lim:no_multicomponent', pat: /\b(multicomponent|ternary|three component|mesh solver|naphtali|xylene|alkanes)\b/i },
];

const HYDRAULIC_PROVENANCE_IDS = new Set([
  'prov:hydraulics_fair_flood',
  'prov:hydraulics_francis_dp',
  'prov:hydraulics_eduljee_weep',
  'prov:hydraulics_colburn_eff',
  'ch:ch_06_hydraulics',
]);

export function retrieveDistillationContext(params: {
  query: string;
  recentUserTurns?: string[];
  selectedPartId?: string | null;
  workbenchTab?: string;
  activeWarnings?: string[];
  activeChapterId?: string | null;
  maxChars?: number;
  maxChunks?: number;
}): RagRetrievalResult {
  const index = getDistillationRagIndex();
  const maxChars = params.maxChars ?? 1800;
  const maxChunks = params.maxChunks ?? 5;
  const combinedQuery = [params.query, ...(params.recentUserTurns ?? []).slice(-2)].join(' ').trim();
  const qTokens = tokenizeChem(combinedQuery);

  // Extract explicit hardware matches from query via alias resolver & P&ID pattern
  const matchedPartIds = new Set<string>();
  const aliasHit = resolveSpatialAlias(params.query, DEFAULT_TARGETS);
  if (aliasHit) matchedPartIds.add(aliasHit.id);
  const tagHits = combinedQuery.match(/\b([A-Z]{1,3}-\d{1,3}|tray[_\s]?\d{1,2})\b/gi) ?? [];
  for (const rawHit of tagHits) {
    const resolved = resolveSpatialAlias(rawHit, DEFAULT_TARGETS);
    if (resolved) matchedPartIds.add(resolved.id);
  }
  if (params.selectedPartId) {
    matchedPartIds.add(params.selectedPartId);
  }

  const matchedProvBoost = new Set<string>();
  for (const item of index.chunks) {
    const hwId = item.chunk.id.startsWith('hw:') ? item.chunk.id.slice(3) : null;
    if (hwId && matchedPartIds.has(hwId)) {
      item.chunk.provenanceIds?.forEach((pid) => matchedProvBoost.add(`prov:${pid}`));
    }
  }

  const hasHydWarning = (params.activeWarnings ?? []).some((w) =>
    /FLOOD|WEEP|DUMP/.test(w),
  );
  const hydraulicContextActive =
    params.workbenchTab === 'hydraulics' ||
    hasHydWarning ||
    /\b(flood|weep|dump|downcomer|froth|weir|fair|eduljee|colburn|francis|diameter|hole area)\b/i.test(
      combinedQuery,
    );

  const k1 = 1.2;
  const b = 0.75;

  const scored = index.chunks.map((doc) => {
    let score = 0;

    // BM25 lexical similarity
    for (const qt of qTokens) {
      const freq = doc.tf.get(qt);
      if (!freq) continue;
      const idf = index.idf.get(qt) ?? 1.0;
      score +=
        idf * ((freq * (k1 + 1)) / (freq + k1 * (1 - b + b * (doc.length / index.avgDocLen))));
    }

    // Exact hardware ID / tag / alias match boost
    if (doc.chunk.kind === 'hardware') {
      const hwId = doc.chunk.id.slice(3);
      if (params.query && matchedPartIds.has(hwId)) {
        score += hwId === aliasHit?.id ? 12.0 : 8.5;
      } else if (params.selectedPartId && hwId === params.selectedPartId) {
        score += 5.0;
      }
      if (
        doc.chunk.id === 'hw:tray_template' &&
        (params.selectedPartId?.startsWith('tray_') || /\btray\b/i.test(combinedQuery))
      ) {
        score += 6.5;
      }
    }

    // Linked provenance boost
    if (matchedProvBoost.has(doc.chunk.id)) {
      score += 3.5;
    }

    // Hydraulic context boost
    if (hydraulicContextActive && HYDRAULIC_PROVENANCE_IDS.has(doc.chunk.id)) {
      score += 4.0;
    }

    // Active Guide chapter boost
    if (params.activeChapterId && doc.chunk.id === `ch:${params.activeChapterId}`) {
      score += 3.0;
    }

    // Explicit boundary boost
    for (const trig of BOUNDARY_TRIGGERS) {
      if (doc.chunk.id === trig.id && trig.pat.test(combinedQuery)) {
        score += 9.0;
      }
    }

    return { chunk: doc.chunk, score };
  });

  scored.sort((a, z) => z.score - a.score);

  const selected: RagChunk[] = [];
  const kindCounts: Record<RagChunkKind, number> = {
    hardware: 0,
    provenance: 0,
    boundary: 0,
    guide: 0,
  };
  let totalChars = 0;

  for (const item of scored) {
    if (selected.length >= maxChunks) break;
    if (item.score <= 0.4 && selected.length >= 2) break;
    if (kindCounts[item.chunk.kind] >= 3) continue;

    const line = `- [${item.chunk.id}] ${item.chunk.title}: ${item.chunk.body}`;
    if (selected.length > 0 && totalChars + line.length + 1 > maxChars) continue;

    selected.push(item.chunk);
    kindCounts[item.chunk.kind] += 1;
    totalChars += line.length + 1;
  }

  const lines = selected.map((c) => {
    const raw = `- [${c.id}] ${c.title}: ${c.body}`;
    return raw.length > maxChars ? `${raw.slice(0, maxChars - 3)}...` : raw;
  });
  const formatted = lines.join('\n');

  return {
    chunks: selected,
    formatted,
    totalChars: formatted.length,
  };
}

/**
 * Select key stages instead of dumping all N stages on every turn (caps <= 8 rows).
 * Always preserves top tray_01, feed-1, feedStage, any queried/selected stage, and reboiler stage N.
 */
export function selectRelevantStages(
  solved: DistillationResult,
  query: string,
  selectedPartId: string | null,
  explicitStages?: number[],
): StageState[] {
  const keep = new Set<number>();
  const nStages = solved.stages.length;
  const nf = solved.inputs.feedStage;

  keep.add(1);
  if (nf - 1 >= 2) keep.add(nf - 1);
  keep.add(nf);
  if (nStages >= 1) keep.add(nStages);

  if (selectedPartId) {
    const m = /^tray_(\d{1,2})$/.exec(selectedPartId);
    if (m) keep.add(Number.parseInt(m[1], 10));
  }

  const queryMatches = query.matchAll(/\b(?:tray|stage)[_\s#]*(\d{1,2})\b/gi);
  for (const m of queryMatches) {
    const idx = Number.parseInt(m[1], 10);
    if (Number.isFinite(idx) && idx >= 1 && idx <= nStages) {
      keep.add(idx);
    }
  }

  if (explicitStages) {
    for (const idx of explicitStages) {
      if (Number.isFinite(idx) && idx >= 1 && idx <= nStages) keep.add(Math.round(idx));
    }
  }

  return solved.stages
    .filter((s) => keep.has(s.stageIndex))
    .slice(0, 8);
}

/**
 * Sliding conversation history trimmer: keeps last `maxTurns` user/assistant pairs
 * and compacts older assistant messages to avoid token bloat.
 */
export function trimConversationHistory<T extends { role: 'user' | 'assistant'; content: string }>(
  messages: T[],
  maxTurns = 6,
): T[] {
  const maxMsgs = maxTurns * 2;
  const recent = messages.slice(-maxMsgs);
  return recent.map((msg, idx) => {
    const isOlderAssistant = msg.role === 'assistant' && idx < recent.length - 2;
    if (isOlderAssistant && msg.content.length > 450) {
      return { ...msg, content: `${msg.content.slice(0, 447).trimEnd()}...` };
    }
    return msg;
  });
}
