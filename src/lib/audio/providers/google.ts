import { createHash } from 'crypto';
import { pcmFormatFromMime, wavFromPcm, type VoiceProvider, type VoiceRequest, type VoiceResult } from '../tts';

export const GOOGLE_TTS_MODEL = 'gemini-3.8-flash-tts';
export const GOOGLE_TTS_FLASH_LITE_MODEL = 'gemini-3.8-flash-lite-tts';
export const GOOGLE_TTS_VOICE = 'Kore';
const GOOGLE_TTS_CACHE_VERSION = 'v2';

export function googleVoiceCacheKey(
  text: string,
  model = GOOGLE_TTS_MODEL,
  voice = GOOGLE_TTS_VOICE,
  style = '',
  speed = 1,
): string {
  return createHash('sha256')
    .update(`google:${GOOGLE_TTS_CACHE_VERSION}:${model}:${voice}:${speed}:${style}:${text}`)
    .digest('hex');
}

export function parseGoogleAudioResponse(payload: unknown): { audio: Buffer; contentType: string } {
  const root = payload as {
    candidates?: Array<{ content?: { parts?: Array<{ inlineData?: { mimeType?: string; data?: string } }> } }>;
    steps?: Array<{
      content?: Array<{ type?: string; data?: string; mimeType?: string; mime_type?: string }>;
    }>;
  };
  const interactionAudio = root.steps
    ?.flatMap((step) => step.content ?? [])
    .find((content) => content.type === 'audio' && content.data);
  const inline = root?.candidates?.[0]?.content?.parts?.find((part) => part.inlineData?.data)?.inlineData;
  const data = interactionAudio?.data ?? inline?.data;
  if (!data) throw new Error('Google TTS returned no audio data');
  const mimeType = interactionAudio?.mimeType ?? interactionAudio?.mime_type ?? inline?.mimeType ?? 'audio/L16;rate=24000';
  const bytes = Buffer.from(data, 'base64');
  if (bytes.length < 2) throw new Error('Google TTS returned empty audio');
  if (/wav|wave/i.test(mimeType) || bytes.toString('ascii', 0, 4) === 'RIFF') {
    return { audio: bytes, contentType: 'audio/wav' };
  }
  if (/L16|pcm/i.test(mimeType)) {
    return { audio: wavFromPcm(bytes, pcmFormatFromMime(mimeType)), contentType: 'audio/wav' };
  }
  return { audio: bytes, contentType: mimeType.split(';')[0] || 'application/octet-stream' };
}

export class GoogleTtsProvider implements VoiceProvider {
  readonly id: string;

  constructor(
    private readonly apiKey: string,
    private readonly model = process.env.GOOGLE_TTS_MODEL || GOOGLE_TTS_MODEL,
    private readonly defaultVoice = process.env.GOOGLE_TTS_VOICE || GOOGLE_TTS_VOICE,
  ) {
    this.id = model === GOOGLE_TTS_MODEL ? 'google' : model === GOOGLE_TTS_FLASH_LITE_MODEL ? 'google-flash-lite' : `google-${model}`;
  }

  cacheKey(request: VoiceRequest): string {
    return googleVoiceCacheKey(
      request.text,
      this.model,
      request.voice || this.defaultVoice,
      request.style,
      request.speed,
    );
  }

  async synthesize(request: VoiceRequest): Promise<VoiceResult> {
    const voice = request.voice || this.defaultVoice;
    const response = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/interactions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': this.apiKey,
        },
        body: JSON.stringify({
          model: this.model,
          input: [
            {
              type: 'user_input',
              content: [
                {
                  type: 'text',
                  text: request.text,
                  ...(request.style?.trim()
                    ? { annotations: [{ type: 'speech_metadata', style: request.style.trim() }] }
                    : {}),
                },
              ],
            },
          ],
          response_format: { type: 'audio' },
          generation_config: {
            speech_config: [{ voice }],
          },
        }),
      },
    );
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 500);
      throw new Error(`Google TTS ${response.status}: ${detail}`);
    }
    const parsed = parseGoogleAudioResponse(await response.json());
    return {
      ...parsed,
      cacheKey: this.cacheKey(request),
      provider: this.id,
    };
  }
}
