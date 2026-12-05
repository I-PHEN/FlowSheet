/**
 * Shared Gibbs turn runner for every unit and the plant.
 *
 * One turn = up to three rounds of Gemini tool calls (change a setting, read the solved result,
 * then explain), followed by a number check: every number in the reply must appear in what Gibbs
 * was given (live telemetry, retrieved knowledge, tool results or the student's own words). A
 * reply that fails gets one rewrite with the offending numbers named; the result says whether the
 * final text passed.
 */

import type { LearnerProfile } from './learner';

/** Sent after the reply text: whether every number in it was found in what Gibbs was given. */
export interface GibbsGroundingEvent {
  type: 'grounding';
  verified: boolean;
  /** How many non-trivial numbers the reply quoted. */
  checkedNumbers: number;
  unmatched: string[];
}

/** Per-request extras every unit's Gibbs accepts. */
export interface GibbsExtras {
  learner?: LearnerProfile | null;
}

export interface GeminiPart {
  text?: string;
  functionCall?: { name: string; args?: Record<string, unknown> };
  functionResponse?: { name: string; response: Record<string, unknown> };
  [k: string]: unknown;
}

export interface GeminiContent {
  role: 'user' | 'model';
  parts: GeminiPart[];
}

export interface GibbsTurnOptions {
  apiKey: string;
  models: readonly string[];
  systemPrompt: string;
  contents: GeminiContent[];
  functionDeclarations: unknown[];
  executeTool: (name: string, args: Record<string, unknown>) => Record<string, unknown>;
  onStatus?: (text: string) => void;
  /** Extra text whose numbers count as grounded (e.g. the student's messages). */
  groundingText?: string;
  /** Used when the model returns no text after tools ran. */
  fallbackText?: () => string;
  signal?: AbortSignal;
  maxRounds?: number;
  temperature?: number;
}

export interface GibbsTurnResult {
  text: string;
  modelUsed: string;
  verified: boolean;
  /** Numbers in the final reply that matched nothing Gibbs was given. */
  unmatched: string[];
  checkedNumbers: number;
  toolsUsed: string[];
}

const API = 'https://generativelanguage.googleapis.com/v1beta/models';

async function callGemini(
  apiKey: string,
  model: string,
  body: Record<string, unknown>,
  signal: AbortSignal | undefined,
  timeoutMs: number,
): Promise<{ ok: true; content: GeminiContent | null } | { ok: false; status: number; detail: string }> {
  const res = await fetch(`${API}/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify(body),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    return { ok: false, status: res.status, detail: (await res.text().catch(() => '')).slice(0, 300) };
  }
  const payload = (await res.json()) as { candidates?: Array<{ content?: GeminiContent }> };
  const c = payload.candidates?.[0]?.content;
  return { ok: true, content: c && Array.isArray(c.parts) ? c : null };
}

/* ---------------------------------------------------------------- number check */

const TAG_PATTERN = /\b(?:[A-Z]{1,4}-\d{1,4}[A-Z]?|S-\d|CASE\s+\d+|P-\d{2})\b/g;

function parseNumbers(text: string): Array<{ raw: string; value: number; decimals: number }> {
  const cleaned = text
    .replace(TAG_PATTERN, ' ')
    .replace(/(\d),(\d{3})(?!\d)/g, '$1$2')
    .replace(/[−–]/g, '-');
  const out: Array<{ raw: string; value: number; decimals: number }> = [];
  const re = /(?<![\w.^])-?\d+(?:\.\d+)?(?![\w])/g;
  for (const m of cleaned.matchAll(re)) {
    const raw = m[0];
    const value = Number(raw);
    if (!Number.isFinite(value)) continue;
    out.push({ raw, value, decimals: raw.includes('.') ? raw.split('.')[1].length : 0 });
  }
  return out;
}

function isTrivial(n: { value: number; decimals: number }): boolean {
  // Small whole numbers ("2 trays", "step 3"), round percentages people say casually, and years.
  if (n.decimals === 0 && Math.abs(n.value) <= 12) return true;
  if (n.decimals === 0 && n.value >= 1900 && n.value <= 2100) return true;
  return false;
}

function matches(n: { value: number; decimals: number }, allowed: number[]): boolean {
  const tol = 0.5 * 10 ** -n.decimals + 1e-9;
  for (const a of allowed) {
    for (const cand of [a, a * 100, a / 100, a * 1000, a / 1000, a - 273.15, a + 273.15, Math.abs(a)]) {
      if (Math.abs(cand - n.value) <= tol) return true;
      if (Math.abs(n.value) >= 10 && Math.abs(cand - n.value) / Math.abs(n.value) <= 0.006) return true;
    }
  }
  return false;
}

export function countCheckableNumbers(reply: string): number {
  return parseNumbers(reply).filter((n) => !isTrivial(n)).length;
}

export function checkReplyNumbers(reply: string, groundText: string): string[] {
  const allowed = parseNumbers(groundText).map((n) => n.value);
  const unmatched: string[] = [];
  for (const n of parseNumbers(reply)) {
    if (isTrivial(n)) continue;
    if (!matches(n, allowed)) unmatched.push(n.raw);
  }
  return [...new Set(unmatched)];
}

/* ---------------------------------------------------------------- turn runner */

export async function runGibbsTurn(
  opts: GibbsTurnOptions,
): Promise<GibbsTurnResult | { error: string }> {
  const {
    apiKey,
    models,
    systemPrompt,
    functionDeclarations,
    executeTool,
    onStatus,
    signal,
    maxRounds = 3,
    temperature = 0.25,
  } = opts;

  const baseBody = (contents: GeminiContent[], withTools = true) => ({
    systemInstruction: { parts: [{ text: systemPrompt }] },
    contents,
    ...(withTools ? { tools: [{ functionDeclarations }] } : {}),
    generationConfig: { temperature, thinkingConfig: { thinkingLevel: 'MINIMAL' } },
  });

  // Round 1 with model fallback.
  let model = models[0];
  let content: GeminiContent | null = null;
  let lastError = 'No response from Gemini';
  for (let i = 0; i < models.length; i++) {
    if (signal?.aborted) return { error: 'aborted' };
    try {
      const r = await callGemini(apiKey, models[i], baseBody(opts.contents), signal, 20_000);
      if (!r.ok) {
        lastError = `Gemini (${models[i]}) HTTP ${r.status}: ${r.detail}`;
        if ((r.status === 404 || r.status === 429 || r.status >= 500) && i < models.length - 1) continue;
        return { error: lastError };
      }
      if (r.content && r.content.parts.length > 0) {
        model = models[i];
        content = r.content;
        break;
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      if (i === models.length - 1 || signal?.aborted) return { error: lastError };
    }
  }
  if (!content) return { error: lastError };

  const conversation: GeminiContent[] = [...opts.contents];
  const toolsUsed: string[] = [];
  const toolOutputs: unknown[] = [];

  // Up to maxRounds of tool calls.
  for (let round = 0; round < maxRounds; round++) {
    const calls = content.parts.filter((p) => p.functionCall);
    if (calls.length === 0) break;
    onStatus?.(round === 0 ? 'Running the simulation…' : 'Reading the result…');
    const responses: GeminiPart[] = [];
    for (const p of calls) {
      const fc = p.functionCall!;
      const out = executeTool(fc.name, fc.args ?? {});
      toolsUsed.push(fc.name);
      toolOutputs.push(out);
      responses.push({ functionResponse: { name: fc.name, response: out } });
    }
    conversation.push(content, { role: 'user', parts: responses });
    const lastRound = round === maxRounds - 1;
    try {
      const r = await callGemini(apiKey, model, baseBody(conversation, !lastRound), signal, 25_000);
      if (!r.ok || !r.content) {
        content = null;
        break;
      }
      content = r.content;
    } catch {
      content = null;
      break;
    }
  }

  let text = (content?.parts ?? [])
    .map((p) => p.text ?? '')
    .join('')
    .trim();
  if (!text) text = opts.fallbackText?.() ?? '';
  if (!text) return { error: lastError };

  // Number check against everything Gibbs was given.
  const groundText = [systemPrompt, JSON.stringify(toolOutputs), opts.groundingText ?? ''].join('\n');
  let unmatched = checkReplyNumbers(text, groundText);

  if (unmatched.length > 0 && !signal?.aborted) {
    onStatus?.('Checking numbers against the simulation…');
    try {
      const rewrite = await callGemini(
        apiKey,
        model,
        baseBody(
          [
            ...conversation,
            ...(content ? [content] : [{ role: 'model' as const, parts: [{ text }] }]),
            {
              role: 'user',
              parts: [
                {
                  text: `System check: your reply used these numbers that are not in the live telemetry, tool results or knowledge you were given: ${unmatched.join(', ')}. Rewrite the same answer in the same length using only values that appear there, or describe the trend in words. Reply with the rewritten answer only.`,
                },
              ],
            },
          ],
          false,
        ),
        signal,
        15_000,
      );
      const rewritten = rewrite.ok
        ? (rewrite.content?.parts ?? []).map((p) => p.text ?? '').join('').trim()
        : '';
      if (rewritten) {
        const again = checkReplyNumbers(rewritten, groundText);
        if (again.length < unmatched.length) {
          text = rewritten;
          unmatched = again;
        }
      }
    } catch {
      // keep the first draft; it is reported as unverified
    }
  }

  return {
    text,
    modelUsed: model,
    verified: unmatched.length === 0,
    unmatched,
    checkedNumbers: countCheckableNumbers(text),
    toolsUsed,
  };
}

/** Streams finished text to the client in small word-aligned pieces so captions and voice feel live. */
export function emitTextProgressively(text: string, emitDelta: (piece: string) => void): void {
  const words = text.split(/(\s+)/);
  let buf = '';
  for (const w of words) {
    buf += w;
    if (buf.length >= 24) {
      emitDelta(buf);
      buf = '';
    }
  }
  if (buf) emitDelta(buf);
}

export function groundingEvent(turn: GibbsTurnResult): GibbsGroundingEvent {
  return {
    type: 'grounding',
    verified: turn.verified,
    checkedNumbers: turn.checkedNumbers,
    unmatched: turn.unmatched.slice(0, 6),
  };
}
