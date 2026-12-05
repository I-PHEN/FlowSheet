/**
 * Lean Engineering RAG Index & Hybrid Retriever for E-100 Shell & Tube Cooler.
 *
 * Design invariants:
 * 1. Keeps Gibbs system prompts compact (<= 1,800 chars retrieved context).
 * 2. Deterministic sub-millisecond retrieval blending exact P&ID tag/alias matching,
 *    chemical-engineering BM25, hydraulic/fouling context boosts, and explicit model boundaries.
 * 3. CRITICAL ANTI-SPOILER INVARIANT: Autopsy hidden faults, faultLabel, faultDiagnosis,
 *    and recommendedFix are NEVER indexed here.
 */

import componentsCatalogJson from '@/data/heat-exchanger/components.json';
import guideCatalogJson from '@/data/heat-exchanger/guide-chapters.json';
import provenanceCatalogJson from '@/data/heat-exchanger/provenance.json';
import {
  buildHeatExchangerSpatialTargets,
  resolveSpatialAlias,
} from '@/lib/three/spatialRegistry';
import type {
  HxComponentsCatalog,
  HxGuideChaptersCatalog,
  HxProvenanceCatalog,
} from './schema';

const componentsCatalog = componentsCatalogJson as HxComponentsCatalog;
const provenanceCatalog = provenanceCatalogJson as HxProvenanceCatalog;
const guideCatalog = guideCatalogJson as HxGuideChaptersCatalog;

const DEFAULT_TARGETS = buildHeatExchangerSpatialTargets();

export type HxRagChunkKind = 'hardware' | 'provenance' | 'boundary' | 'guide';

export interface HxRagChunk {
  id: string;
  kind: HxRagChunkKind;
  title: string;
  body: string;
  tags: string[];
  provenanceIds?: string[];
}

interface IndexedHxChunk {
  chunk: HxRagChunk;
  tf: Map<string, number>;
  length: number;
}

export interface HxRagIndex {
  chunks: IndexedHxChunk[];
  idf: Map<string, number>;
  avgDocLen: number;
}

export interface HxRagRetrievalResult {
  chunks: HxRagChunk[];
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
  if (t.endsWith('ed') && t.length > 4) return t.slice(0, -2);
  if (t.endsWith('es') && t.length > 4 && !t.endsWith('ss')) return t.slice(0, -2);
  if (t.endsWith('s') && t.length > 3 && !t.endsWith('ss')) return t.slice(0, -1);
  return t;
}

function tokenizeHx(text: string): string[] {
  const prepped = text
    .toLowerCase()
    .replace(/Δp|delta\s*p/g, ' dp delta_p pressure_drop ')
    .replace(/Δt|delta\s*t/g, ' dt lmtd temperature_difference ')
    .replace(/\br_?f\b/g, ' rf fouling resistance scale ')
    .replace(/\bu_?o\b/g, ' uo overall heat_transfer ')
    .replace(/\bf_?t\b/g, ' ft correction temperature_cross ');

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

let cachedIndex: HxRagIndex | null = null;

function buildIndex(): HxRagIndex {
  const rawChunks: HxRagChunk[] = [];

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

  for (const p of provenanceCatalog.entries) {
    rawChunks.push({
      id: `prov:${p.id}`,
      kind: 'provenance',
      title: `${p.id} [${p.category}] — ${p.label}`,
      body: `${p.scope} Eq: ${p.equation} (${p.citation})`,
      tags: [p.id.toLowerCase(), p.category.toLowerCase()],
    });
  }

  provenanceCatalog.modelBoundaries.forEach((bText, i) => {
    rawChunks.push({
      id: `lim:hx_boundary_${i + 1}`,
      kind: 'boundary',
      title: `BOUNDARY ${i + 1}`,
      body: bText,
      tags: ['boundary', 'limitation', 'scope', 'boiling', 'condensation', 'cfd', 'transient'],
    });
  });

  for (const ch of guideCatalog.chapters) {
    rawChunks.push({
      id: `ch:${ch.id}`,
      kind: 'guide',
      title: `Ch ${ch.number}: ${ch.title}`,
      body: `${ch.tagline}. ${ch.narrative} Takeaways: ${ch.keyTakeaways.join(' ')}`,
      tags: [ch.id.toLowerCase(), `chapter ${ch.number}`, `ch ${ch.number}`],
      provenanceIds: ch.provenanceIds,
    });
  }

  const df = new Map<string, number>();
  let totalLen = 0;

  const indexed: IndexedHxChunk[] = rawChunks.map((chunk) => {
    const tokens = tokenizeHx(`${chunk.title} ${chunk.tags.join(' ')} ${chunk.body}`);
    const tf = new Map<string, number>();
    for (const tok of tokens) {
      tf.set(tok, (tf.get(tok) ?? 0) + 1);
    }
    for (const uniqueTok of tf.keys()) {
      df.set(uniqueTok, (df.get(uniqueTok) ?? 0) + 1);
    }
    totalLen += tokens.length;
    return { chunk, tf, length: Math.max(1, tokens.length) };
  });

  const N = Math.max(1, indexed.length);
  const idf = new Map<string, number>();
  for (const [tok, docFreq] of df) {
    idf.set(tok, Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5)));
  }

  return { chunks: indexed, idf, avgDocLen: totalLen / N };
}

export function getHxRagIndex(): HxRagIndex {
  if (!cachedIndex) cachedIndex = buildIndex();
  return cachedIndex;
}

export function buildCompactHxHardwareIndex(): string {
  return componentsCatalog.components
    .map((c) => {
      const tagCode = c.tag.split('·')[0]?.trim() ?? c.tag;
      return `${c.id}(${tagCode})`;
    })
    .join(', ');
}

export function buildCompactHxBoundaryIndex(): string {
  return provenanceCatalog.modelBoundaries
    .map((b, idx) => `B${idx + 1}: ${b.replace(/\.$/, '')}`)
    .join('; ');
}

export function retrieveHxContext(params: {
  query: string;
  recentUserTurns?: string[];
  selectedPartId?: string | null;
  workbenchTab?: string;
  activeWarnings?: string[];
  activeChapterId?: string | null;
  maxChars?: number;
  maxChunks?: number;
}): HxRagRetrievalResult {
  const index = getHxRagIndex();
  const maxChars = params.maxChars ?? 1800;
  const maxChunks = params.maxChunks ?? 5;
  const combinedQuery = [params.query, ...(params.recentUserTurns ?? []).slice(-2)].join(' ').trim();
  const qTokens = tokenizeHx(combinedQuery);

  const matchedPartIds = new Set<string>();
  const aliasHit = resolveSpatialAlias(params.query, DEFAULT_TARGETS);
  if (aliasHit) matchedPartIds.add(aliasHit.id);
  if (params.selectedPartId) matchedPartIds.add(params.selectedPartId);

  const matchedProvBoost = new Set<string>();
  for (const item of index.chunks) {
    const hwId = item.chunk.id.startsWith('hw:') ? item.chunk.id.slice(3) : null;
    if (hwId && matchedPartIds.has(hwId)) {
      item.chunk.provenanceIds?.forEach((pid) => matchedProvBoost.add(`prov:${pid}`));
    }
  }

  const hydActive =
    params.workbenchTab === 'hydraulics' ||
    (params.activeWarnings ?? []).some((w) => /DP|PLUGGED|REYNOLDS/.test(w)) ||
    /\b(bell|delaware|baffle|bypass|leakage|jc|jb|jl|darcy|dp|pressure|plug|reynolds|gnielinski)\b/i.test(
      combinedQuery,
    );

  const boundaryRegex =
    /\b(boil|condens|vapor|two-phase|steam|cfd|navier|dynamic|transient|startup|shutdown|non-uniform)\b/i;

  const k1 = 1.2;
  const b = 0.75;

  const scored = index.chunks.map((doc) => {
    let score = 0;
    for (const qt of qTokens) {
      const freq = doc.tf.get(qt);
      if (!freq) continue;
      const idf = index.idf.get(qt) ?? 1.0;
      score +=
        idf * ((freq * (k1 + 1)) / (freq + k1 * (1 - b + b * (doc.length / index.avgDocLen))));
    }

    if (doc.chunk.kind === 'hardware') {
      const hwId = doc.chunk.id.slice(3);
      if (params.query && matchedPartIds.has(hwId)) {
        score += hwId === aliasHit?.id ? 12.0 : 8.5;
      } else if (params.selectedPartId && hwId === params.selectedPartId) {
        score += 5.0;
      }
    }

    if (matchedProvBoost.has(doc.chunk.id)) score += 3.5;

    if (
      hydActive &&
      (doc.chunk.id === 'prov:bell_delaware' ||
        doc.chunk.id === 'prov:darcy_weisbach' ||
        doc.chunk.id === 'prov:gnielinski_tube')
    ) {
      score += 4.0;
    }

    if (params.activeChapterId && doc.chunk.id === `ch:${params.activeChapterId}`) {
      score += 3.0;
    }

    if (doc.chunk.kind === 'boundary' && boundaryRegex.test(combinedQuery)) {
      score += 8.0;
    }

    return { chunk: doc.chunk, score };
  });

  scored.sort((a, z) => z.score - a.score);

  const selected: HxRagChunk[] = [];
  const kindCounts: Record<HxRagChunkKind, number> = {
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

  const formatted = selected
    .map((c) => {
      const raw = `- [${c.id}] ${c.title}: ${c.body}`;
      return raw.length > maxChars ? `${raw.slice(0, maxChars - 3)}...` : raw;
    })
    .join('\n');

  return {
    chunks: selected,
    formatted,
    totalChars: formatted.length,
  };
}

export function trimHxConversationHistory<T extends { role: 'user' | 'assistant'; content: string }>(
  messages: T[],
  maxTurns = 6,
): T[] {
  const maxMsgs = maxTurns * 2;
  const recent = messages.slice(-maxMsgs);
  return recent.map((msg, idx) => {
    const isOlderAssistant = msg.role === 'assistant' && idx < recent.length - 2;
    if (isOlderAssistant && msg.content.length > 420) {
      return { ...msg, content: `${msg.content.slice(0, 417).trimEnd()}...` };
    }
    return msg;
  });
}
