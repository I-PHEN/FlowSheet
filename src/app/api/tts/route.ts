/**
 * POST /api/tts — text-to-speech for tour narration.
 *
 * Body: { text: string }  →  audio/wav (24 kHz mono)
 *
 * - Sanitizes flowsheet prose into spoken form (H2 → "H two", −20 °C →
 *   "minus 20 degrees Celsius", V-103 → "V one oh three") so the voice
 *   sounds like an engineer, not a screen reader.
 * - Enforces the SDK's 1024-character cap (truncates at sentence boundary).
 * - Caches rendered audio by spoken text in memory AND on disk — revisiting
 *   a tour step, or replaying it after a dev-server restart, is instant and
 *   costs no quota (token economy: TTS is priced per character).
 * - All SDK access stays server-side; the browser only fetches this route.
 */

import fs from 'fs';
import path from 'path';
import { toSpoken } from '@/lib/audio/spoken';
import { voiceProvider } from '@/lib/audio/providers';
import type { VoiceRequest, VoiceResult } from '@/lib/audio/tts';
import { checkRateLimitDurable, requestClientKey } from '@/lib/server/rateLimit';

export const runtime = 'nodejs';
export const maxDuration = 120;

const MAX_INPUT = 1200; // raw text we accept (spoken is trimmed to 1024)
const STYLE =
  'Orion is a calm, experienced British chemical engineer guiding a live documentary. ' +
  'Speak warmly and clearly at about 130 words per minute. Build tension around engineering tradeoffs, ' +
  'then leave short natural breaths after important numbers. Never sound like an advertisement.';

/** rendered-audio cache, keyed by spoken text (bounded, LRU-ish) */
const CACHE_MAX = 64;
const DISK_MAX = 128;
const cache = new Map<string, Buffer>();

/** the disk tier — survives restarts and sandbox resets. */
const DISK_DIR = path.join(process.cwd(), '.agent-cache', 'tts');

function diskPath(key: string): string {
  return path.join(DISK_DIR, `${key}.wav`);
}

function diskGet(key: string): Buffer | null {
  try {
    const buf = fs.readFileSync(diskPath(key));
    return buf.length > 200 ? buf : null;
  } catch {
    return null;
  }
}

function diskSet(key: string, body: Buffer): void {
  try {
    fs.mkdirSync(DISK_DIR, { recursive: true });
    fs.writeFileSync(diskPath(key), body);
    const files = fs
      .readdirSync(DISK_DIR)
      .filter((name) => name.endsWith('.wav'))
      .map((name) => ({ name, mtime: fs.statSync(path.join(DISK_DIR, name)).mtimeMs }))
      .sort((a, b) => a.mtime - b.mtime);
    for (const stale of files.slice(0, Math.max(0, files.length - DISK_MAX))) {
      fs.rmSync(path.join(DISK_DIR, stale.name), { force: true });
    }
  } catch {
    // never let the cache fail a narration
  }
}

function cacheGet(key: string): Buffer | null {
  const hit = cache.get(key);
  if (hit) {
    // refresh recency
    cache.delete(key);
    cache.set(key, hit);
  }
  return hit ?? null;
}

function cacheSet(key: string, body: Buffer) {
  if (cache.has(key)) cache.delete(key);
  cache.set(key, body);
  while (cache.size > CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

/** keep at most 1024 chars, preferring a sentence boundary */
function clampSpoken(spoken: string): string {
  if (spoken.length <= 1024) return spoken;
  const cut = spoken.slice(0, 1024);
  const stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  if (stop > 200) return cut.slice(0, stop + 1);
  return cut.slice(0, 1000).trimEnd() + '.';
}

export function isTtsRateLimited(message: string): boolean {
  return /429|too many requests|rate limit|resource exhausted/i.test(message);
}

async function render(request: VoiceRequest): Promise<VoiceResult> {
  const provider = voiceProvider();
  let lastErr = '';
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return await provider.synthesize(request);
    } catch (e) {
      lastErr = (e as Error).message ?? String(e);
      if (isTtsRateLimited(lastErr)) throw new Error(lastErr);
      if (attempt === 3) throw new Error(lastErr);
      await new Promise((r) => setTimeout(r, 600 * attempt));
    }
  }
  throw new Error(lastErr || 'tts failed');
}

export async function POST(req: Request) {
  const quota = await checkRateLimitDurable(`tts:${requestClientKey(req)}`, 40, 60_000);
  if (!quota.allowed) {
    return Response.json(
      { error: 'voice request limit reached' },
      { status: 429, headers: { 'Retry-After': String(quota.retryAfterSeconds) } },
    );
  }
  let raw: unknown;
  try {
    const body = (await req.json()) as { text?: unknown } | null;
    raw = body?.text;
  } catch {
    raw = null;
  }
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    return Response.json({ error: 'a non-empty "text" string is required' }, { status: 400 });
  }
  const text = raw.length > MAX_INPUT ? raw.slice(0, MAX_INPUT) : raw;

  const spoken = clampSpoken(toSpoken(text));
  // ZAI's legacy `jam` voice measures near 87 wpm at 1.0. A 1.5x fallback
  // keeps it aligned with the 130 wpm documentary timing used by Google.
  const request: VoiceRequest = { text: spoken, speed: 1.5, style: STYLE };
  const provider = voiceProvider();
  const lookupKey = provider.cacheKey(request);

  const cached = cacheGet(lookupKey) ?? diskGet(lookupKey);
  if (cached) {
    cacheSet(lookupKey, cached); // warm the memory tier from disk
    return new Response(new Uint8Array(cached), {
      status: 200,
      headers: {
        'Content-Type': 'audio/wav',
        'Content-Length': String(cached.length),
        'X-Voice-Provider': 'cache',
      },
    });
  }

  try {
    const rendered = await render(request);
    cacheSet(lookupKey, rendered.audio);
    diskSet(lookupKey, rendered.audio);
    // Keep the provider-specific key too, which helps when the configured
    // provider changes without invalidating an otherwise identical render.
    cacheSet(rendered.cacheKey, rendered.audio);
    diskSet(rendered.cacheKey, rendered.audio);
    return new Response(new Uint8Array(rendered.audio), {
      status: 200,
      headers: {
        'Content-Type': rendered.contentType,
        'Content-Length': String(rendered.audio.length),
        'X-Voice-Provider': rendered.provider,
      },
    });
  } catch (e) {
    console.error('[api/tts] render failed:', (e as Error).message);
    return Response.json({ error: 'voice generation failed' }, { status: 503 });
  }
}
