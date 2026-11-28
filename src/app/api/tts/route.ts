import { createHash } from 'crypto';
import { toSpoken } from '@/lib/audio/spoken';
import { checkRateLimit, requestClientKey } from '@/lib/server/rateLimit';
import { readJsonWithLimit } from '@/lib/server/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DEFAULT_TTS_MODEL = 'gemini-3.8-flash-tts';
const DEFAULT_TTS_VOICE = 'Kore';
const CACHE_MAX = 64;

interface CachedAudio {
  audio: Uint8Array;
  contentType: string;
}

const audioCache = new Map<string, CachedAudio>();

function cacheGet(key: string): CachedAudio | null {
  const hit = audioCache.get(key);
  if (!hit) return null;
  audioCache.delete(key);
  audioCache.set(key, hit);
  return hit;
}

function cacheSet(key: string, entry: CachedAudio): void {
  if (audioCache.has(key)) audioCache.delete(key);
  audioCache.set(key, entry);
  while (audioCache.size > CACHE_MAX) {
    const oldest = audioCache.keys().next().value;
    if (!oldest) break;
    audioCache.delete(oldest);
  }
}

function clampSpoken(spoken: string, maxChars = 420): string {
  if (spoken.length <= maxChars) return spoken;
  const cut = spoken.slice(0, maxChars);
  const stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  if (stop > 180) return cut.slice(0, stop + 1);
  return `${cut.slice(0, maxChars - 16).trimEnd()}.`;
}

function wrapPcmAsWav(pcm: Buffer, sampleRate = 24000, channels = 1, bitsPerSample = 16): Uint8Array {
  const blockAlign = (channels * bitsPerSample) >> 3;
  const byteRate = sampleRate * blockAlign;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return new Uint8Array(Buffer.concat([header, pcm]));
}

export async function POST(req: Request) {
  const clientKey = requestClientKey(req);
  const dailyQuota = checkRateLimit(`tts:daily:${clientKey}`, 8, 86_400_000);
  if (!dailyQuota.allowed) {
    return Response.json(
      {
        error: 'HD neural voice demo cap reached. Switched to on-device Fast Voice.',
        code: 'HD_VOICE_CAP',
      },
      { status: 429, headers: { 'Retry-After': String(dailyQuota.retryAfterSeconds) } },
    );
  }

  const burstQuota = checkRateLimit(`tts:burst:${clientKey}`, 5, 60_000);
  if (!burstQuota.allowed) {
    return Response.json(
      {
        error: 'HD neural voice demo cap reached. Switched to on-device Fast Voice.',
        code: 'HD_VOICE_CAP',
      },
      { status: 429, headers: { 'Retry-After': String(burstQuota.retryAfterSeconds) } },
    );
  }

  const bodyRes = await readJsonWithLimit(req, 8 * 1024);
  if (!bodyRes.ok) {
    return Response.json({ error: bodyRes.error }, { status: bodyRes.status });
  }

  const rawText = (bodyRes.data as { text?: unknown } | null)?.text;
  if (typeof rawText !== 'string' || !rawText.trim()) {
    return Response.json({ error: 'Non-empty "text" string is required' }, { status: 400 });
  }

  const apiKey = (process.env.GOOGLE_API_KEY ?? '').trim();
  if (!apiKey) {
    return Response.json({ error: 'GOOGLE_API_KEY is not configured' }, { status: 503 });
  }

  const spoken = clampSpoken(toSpoken(rawText));
  if (!spoken) {
    return Response.json({ error: 'No speakable content after sanitization' }, { status: 400 });
  }

  const model = (process.env.GOOGLE_TTS_MODEL ?? DEFAULT_TTS_MODEL).trim() || DEFAULT_TTS_MODEL;
  const voice = (process.env.GOOGLE_TTS_VOICE ?? DEFAULT_TTS_VOICE).trim() || DEFAULT_TTS_VOICE;
  const key = createHash('sha256').update(`${model}:${voice}:${spoken}`).digest('hex');

  const cached = cacheGet(key);
  if (cached) {
    return new Response(new Uint8Array(cached.audio), {
      status: 200,
      headers: {
        'Content-Type': cached.contentType,
        'Content-Length': String(cached.audio.byteLength),
        'X-Voice-Provider': 'cache',
      },
    });
  }

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: spoken }] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: voice },
            },
          },
        },
      }),
      signal: AbortSignal.any([req.signal, AbortSignal.timeout(15_000)]),
    });

    if (!res.ok) {
      const detail = (await res.text().catch(() => '')).slice(0, 300);
      return Response.json({ error: `TTS upstream HTTP ${res.status}: ${detail}` }, { status: 503 });
    }

    const payload = (await res.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{ inlineData?: { mimeType?: string; data?: string } }>;
        };
      }>;
    };

    const inline = payload.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
    if (!inline?.data) {
      return Response.json({ error: 'Gemini TTS returned no inline audio' }, { status: 502 });
    }

    const rawBuf = Buffer.from(inline.data, 'base64');
    const mime = inline.mimeType ?? 'audio/wav';
    let finalBytes: Uint8Array;
    let finalType = 'audio/wav';

    if (/wav|wave/i.test(mime) || rawBuf.subarray(0, 4).toString('ascii') === 'RIFF') {
      finalBytes = new Uint8Array(rawBuf);
    } else if (/pcm|l16/i.test(mime)) {
      const rateMatch = /rate=(\d+)/i.exec(mime);
      const sampleRate = rateMatch ? Number.parseInt(rateMatch[1], 10) : 24000;
      finalBytes = wrapPcmAsWav(rawBuf, Number.isFinite(sampleRate) ? sampleRate : 24000);
    } else {
      finalBytes = new Uint8Array(rawBuf);
      finalType = mime.split(';')[0] || 'audio/wav';
    }

    const entry: CachedAudio = { audio: finalBytes, contentType: finalType };
    cacheSet(key, entry);

    return new Response(new Uint8Array(finalBytes), {
      status: 200,
      headers: {
        'Content-Type': finalType,
        'Content-Length': String(finalBytes.byteLength),
        'X-Voice-Provider': model,
      },
    });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : 'TTS request failed' },
      { status: 503 },
    );
  }
}
