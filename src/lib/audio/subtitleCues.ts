/**
 * Netflix-style 2-line subtitle chunker and streaming sentence extractor.
 *
 * Pure module (runs cleanly on both server scripts and browser 60 FPS loops).
 */

export interface SubtitleCue {
  id: string;
  startSec: number;
  endSec: number;
  lines: string[];
}

const MAX_LINE_CHARS = 42;
const MAX_CUE_CHARS = 82;
const DEFAULT_CHARS_PER_SEC = 15.5;
const MIN_CUE_DURATION_SEC = 2.0;

/**
 * Strip Markdown & TeX formatting into clean, readable Unicode display captions.
 */
export function normalizeCaptionText(raw: string): string {
  if (!raw) return '';
  let s = raw
    .replace(/\r\n/g, '\n')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*[-*•]\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\^\s*\\circ\s*/g, '°')
    .replace(/\\circ/g, '°')
    .replace(/\\alpha/g, 'α')
    .replace(/\\Delta/g, 'Δ')
    .replace(/\\lambda/g, 'λ')
    .replace(/\\approx/g, '≈')
    .replace(/\\geq|\\ge/g, '≥')
    .replace(/\\leq|\\le/g, '≤')
    .replace(/\\sim/g, '~')
    .replace(/\\times/g, '×')
    .replace(/\\cdot/g, '·')
    .replace(/\\%/g, '%')
    .replace(/\\quad|\\qquad/g, ' ')
    .replace(/\\(?:bar|overline)\{([A-Za-z]+)\}/g, '$1̄')
    .replace(/\\text\{([^}]*)\}/g, '$1')
    .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1)/($2)')
    .replace(/\\_/g, '_')
    .replace(/\$\$/g, '')
    .replace(/\$(?!\d)/g, '')
    .replace(/\$(?=$|[\s.,;:!?])/gm, '')
    .replace(/\bx_D\b/g, 'xD')
    .replace(/\bx_B\b/g, 'xB')
    .replace(/\bz_F\b/g, 'zF')
    .replace(/\bQ_c\b/g, 'Qc')
    .replace(/\bQ_r\b/g, 'Qr')
    .replace(/\bE_a\b/g, 'Ea')
    .replace(/\bE_MV\b/g, 'EMV')
    .replace(/\bR_min\b/g, 'Rmin')
    .replace(/\bN_min\b/g, 'Nmin')
    .replace(/\bT_F\b/g, 'TF')
    .replace(/\bP_t\b/g, 'Pt')
    .replace(/--/g, '—');

  s = s.replace(/\s*\n+\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();
  return s;
}

/**
 * Split normalized text into sentences without breaking decimals (`95.5%`, `1.30`)
 * or abbreviations (`Ch.`, `Fig.`, `vs.`, `approx.`).
 */
function splitSentencesPreservingDecimals(text: string): string[] {
  const out: string[] = [];
  let start = 0;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch !== '.' && ch !== '!' && ch !== '?') continue;

    const prev = i > 0 ? text[i - 1] : '';
    const next = i + 1 < text.length ? text[i + 1] : '';

    // Never split inside numeric decimals or version numbers (e.g. 95.5, 1.30, v2.0)
    if (ch === '.' && /\d/.test(prev) && /\d/.test(next)) continue;

    // Never split common short abbreviations
    if (ch === '.') {
      const lookback = text.slice(Math.max(0, i - 8), i + 1);
      if (/\b(?:Ch|Dr|Prof|Fig|Eq|vs|e\.g|i\.e|approx)\.$/.test(lookback)) {
        continue;
      }
    }

    const atEnd = i === text.length - 1;
    const followedBySpace = /\s/.test(next);
    if (!atEnd && !followedBySpace) continue;

    const seg = text.slice(start, i + 1).trim();
    if (seg) out.push(seg);
    start = i + 1;
  }

  const tail = text.slice(start).trim();
  if (tail) out.push(tail);
  return out;
}

const UNIT_TOKEN =
  /^(?:°C|°F|K|kW|MW|W|kJ|GJ|kg\/s|kg\/h|kmol\/h|mol\/m³|m³\/s|L\/s|m\/s|bar|kPa|Pa|%|rpm|RPM|s|min|h|m|mm|m²|pts|stages|trays|tubes)[,.;:!?]?$/;
const WEAK_LINE_END = /^(?:a|an|the|to|of|from|in|at|by|for|with|on|and|or|is|are)$/i;
const GOOD_LINE_START = /^(?:so|and|but|while|because|which|then|instead|until|when)$/i;

/**
 * Split an over-long clause into pieces of at most MAX_CUE_CHARS, breaking near
 * the middle at a natural word boundary. Never separates a number from its unit
 * and avoids ending a piece on an article or preposition.
 */
function splitBalanced(text: string): string[] {
  if (text.length <= MAX_CUE_CHARS) return [text];
  const words = text.split(/\s+/);
  let best = -1;
  let bestScore = Infinity;
  let pos = 0;
  for (let i = 0; i < words.length - 1; i++) {
    pos += words[i].length + (i > 0 ? 1 : 0);
    const left = pos;
    const right = text.length - left - 1;
    let score = Math.abs(left - right);
    if (left > MAX_CUE_CHARS || right > MAX_CUE_CHARS) score += 200;
    if (/\d$/.test(words[i]) && UNIT_TOKEN.test(words[i + 1])) score += 1000;
    if (WEAK_LINE_END.test(words[i])) score += 30;
    if (/[,;:]$/.test(words[i])) score -= 18;
    if (GOOD_LINE_START.test(words[i + 1])) score -= 10;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  }
  if (best < 0) return [text];
  const head = words.slice(0, best + 1).join(' ');
  const tail = words.slice(best + 1).join(' ');
  return [...splitBalanced(head), ...splitBalanced(tail)];
}

/**
 * Split a long sentence into natural sub-clauses <= MAX_CUE_CHARS.
 */
function chunkSentenceToCueTexts(sentence: string): string[] {
  if (sentence.length <= MAX_CUE_CHARS) return [sentence];

  // First split on strong internal pause punctuation (; : — ,) keeping punctuation on left chunk
  const parts = sentence
    .split(/(?<=[,;:\u2014])\s+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = '';

  const pushChunk = (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    if (clean.length <= MAX_CUE_CHARS) {
      chunks.push(clean);
      return;
    }
    // Fall back to a balanced split that keeps numbers with their units
    for (const piece of splitBalanced(clean)) chunks.push(piece);
  };

  for (const part of parts) {
    if (!current) {
      if (part.length <= MAX_CUE_CHARS) {
        current = part;
      } else {
        pushChunk(part);
      }
    } else if (current.length + 1 + part.length <= MAX_CUE_CHARS) {
      current = `${current} ${part}`;
    } else {
      pushChunk(current);
      if (part.length <= MAX_CUE_CHARS) {
        current = part;
      } else {
        current = '';
        pushChunk(part);
      }
    }
  }
  if (current) pushChunk(current);

  // Merge adjacent very short chunks (e.g. from short clauses) when under MAX_CUE_CHARS
  const merged: string[] = [];
  for (const c of chunks) {
    const prev = merged[merged.length - 1];
    if (prev && (c.length < 22 || prev.length < 24) && prev.length + 1 + c.length <= MAX_CUE_CHARS) {
      merged[merged.length - 1] = `${prev} ${c}`;
    } else {
      merged.push(c);
    }
  }
  return merged;
}

/**
 * Format a single cue text into 1 or 2 visually balanced lines (<= 42 chars/line),
 * avoiding tiny 1-word orphan bottom lines.
 */
function formatBalancedLines(text: string): string[] {
  const clean = text.trim();
  if (!clean) return [];
  if (clean.length <= MAX_LINE_CHARS) return [clean];

  const mid = clean.length / 2;
  let bestIdx = -1;
  let bestScore = Infinity;

  for (let i = 1; i < clean.length - 1; i++) {
    if (clean[i] !== ' ') continue;
    const leftLen = i;
    const rightLen = clean.length - i - 1;
    if (leftLen > MAX_LINE_CHARS || rightLen > MAX_LINE_CHARS) continue;

    // Penalize single tiny orphan bottom lines (< 8 chars or single short word)
    const rightWords = clean.slice(i + 1).trim().split(/\s+/).length;
    const orphanPenalty = rightWords === 1 && rightLen < 10 ? 28 : 0;
    // Slight preference to break after punctuation (, ; : —)
    const prevChar = clean[i - 1];
    const punctBonus = /[,;:\u2014]/.test(prevChar) ? -8 : 0;
    // Keep a number with its unit, and avoid ending a line on "to", "the", "of"...
    const lastWord = clean.slice(0, i).split(/\s+/).pop() ?? '';
    const nextWord = clean.slice(i + 1).split(/\s+/)[0] ?? '';
    const unitPenalty = /\d$/.test(lastWord) && UNIT_TOKEN.test(nextWord) ? 1000 : 0;
    const weakEndPenalty = WEAK_LINE_END.test(lastWord) ? 14 : 0;
    const balance =
      Math.abs(leftLen - mid) + orphanPenalty + punctBonus + unitPenalty + weakEndPenalty;

    if (balance < bestScore) {
      bestScore = balance;
      bestIdx = i;
    }
  }

  if (bestIdx > 0) {
    return [clean.slice(0, bestIdx).trim(), clean.slice(bestIdx + 1).trim()];
  }

  // Fallback greedy wrap if a single token exceeded half width
  const words = clean.split(/\s+/);
  let line1 = '';
  let splitWordIdx = words.length;
  for (let i = 0; i < words.length; i++) {
    const candidate = line1 ? `${line1} ${words[i]}` : words[i];
    if (candidate.length <= MAX_LINE_CHARS || !line1) {
      line1 = candidate;
    } else {
      splitWordIdx = i;
      break;
    }
  }
  const line2 = words.slice(splitWordIdx).join(' ').trim();
  return line2 ? [line1, line2] : [line1];
}

function cueWeightSec(cueText: string): number {
  let weight = Math.max(8, cueText.length) / DEFAULT_CHARS_PER_SEC;
  const commaCount = (cueText.match(/[,;:]/g) ?? []).length;
  const endCount = (cueText.match(/[.!?\u2014]/g) ?? []).length;
  weight += commaCount * 0.18 + endCount * 0.34;
  return weight;
}

/**
 * Split narration text into timed Netflix-style 1-2 line subtitle cues.
 */
export function splitIntoNetflixCues(rawText: string, totalDurationSec?: number): SubtitleCue[] {
  const normalized = normalizeCaptionText(rawText);
  if (!normalized) return [];

  const sentences = splitSentencesPreservingDecimals(normalized);
  const rawCues: string[] = [];

  for (const s of sentences) {
    const parts = chunkSentenceToCueTexts(s);
    for (const p of parts) {
      rawCues.push(p);
    }
  }

  // Opportunistically combine short consecutive cues that still fit comfortably inside MAX_CUE_CHARS
  const packed: string[] = [];
  for (const seg of rawCues) {
    const prev = packed[packed.length - 1];
    if (prev && prev.length + 1 + seg.length <= MAX_CUE_CHARS - 8 && prev.length < 44 && seg.length < 36) {
      packed[packed.length - 1] = `${prev} ${seg}`;
    } else {
      packed.push(seg);
    }
  }

  if (packed.length === 0) return [];

  const rawWeights = packed.map((c) => Math.max(MIN_CUE_DURATION_SEC, cueWeightSec(c)));
  const rawTotal = rawWeights.reduce((acc, v) => acc + v, 0);
  const hasExplicitDuration =
    typeof totalDurationSec === 'number' && Number.isFinite(totalDurationSec) && totalDurationSec > 0.2;
  const targetTotal = hasExplicitDuration ? totalDurationSec! : rawTotal;
  const scale = rawTotal > 0 ? targetTotal / rawTotal : 1;

  const out: SubtitleCue[] = [];
  let cursor = 0;

  for (let i = 0; i < packed.length; i++) {
    const dur = Math.max(0.15, rawWeights[i] * scale);
    const startSec = cursor;
    const endSec = i === packed.length - 1 ? Math.max(startSec + 0.15, targetTotal) : startSec + dur;
    cursor = endSec;
    out.push({
      id: `cue-${i}`,
      startSec: Number(startSec.toFixed(3)),
      endSec: Number(endSec.toFixed(3)),
      lines: formatBalancedLines(packed[i]),
    });
  }

  return out;
}

/**
 * Find active cue index for a given playback time in seconds.
 */
export function findActiveCueIndex(cues: SubtitleCue[], timeSec: number): number {
  if (cues.length === 0) return -1;
  if (!Number.isFinite(timeSec) || timeSec <= cues[0].startSec) return 0;
  for (let i = 0; i < cues.length; i++) {
    if (timeSec < cues[i].endSec) return i;
  }
  return cues.length - 1;
}

/**
 * Extract completed sentences from a live-streaming SSE reply buffer starting at `startOffset`
 * so the voice controller can pipeline sentence-level Gemini TTS cleanly while text continues streaming.
 */
export function extractCompletedSentences(
  fullText: string,
  startOffset: number,
): { sentences: string[]; nextOffset: number } {
  const safeOffset = Math.max(0, Math.min(startOffset, fullText.length));
  const slice = fullText.slice(safeOffset);
  if (!slice) return { sentences: [], nextOffset: safeOffset };

  const sentences: string[] = [];
  let segStart = 0;

  for (let i = 0; i < slice.length; i++) {
    const ch = slice[i];
    if (ch !== '.' && ch !== '!' && ch !== '?' && ch !== '\n') continue;

    const prev = i > 0 ? slice[i - 1] : '';
    const next = i + 1 < slice.length ? slice[i + 1] : '';

    if (ch === '.' && /\d/.test(prev) && /\d/.test(next)) continue;

    if (ch === '.') {
      const lookback = slice.slice(Math.max(0, i - 8), i + 1);
      if (/\b(?:Ch|Dr|Prof|Fig|Eq|vs|e\.g|i\.e|approx)\.$/.test(lookback)) {
        continue;
      }
    }

    // For live streaming, wait until at least 1 character follows the terminator (whitespace/next char)
    // so decimals like "95." aren't flushed prematurely before "5%" arrives.
    if (ch !== '\n' && !/\s/.test(next)) continue;

    const candidate = slice.slice(segStart, i + 1).trim();
    if (candidate.length >= 12) {
      sentences.push(candidate);
      segStart = i + 1;
    }
  }

  while (segStart < slice.length && /\s/.test(slice[segStart])) {
    segStart++;
  }

  return {
    sentences,
    nextOffset: safeOffset + segStart,
  };
}
