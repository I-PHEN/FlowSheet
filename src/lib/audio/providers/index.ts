import type { VoiceProvider, VoiceRequest, VoiceResult } from '../tts';
import { GOOGLE_TTS_FLASH_LITE_MODEL, GOOGLE_TTS_MODEL, GoogleTtsProvider } from './google';
import { ZaiTtsProvider } from './zai';

class FallbackVoiceProvider implements VoiceProvider {
  readonly id: string;

  constructor(
    private readonly primary: VoiceProvider,
    private readonly fallback: VoiceProvider,
  ) {
    this.id = `${primary.id}+${fallback.id}`;
  }

  cacheKey(request: VoiceRequest): string {
    return this.primary.cacheKey(request);
  }

  async synthesize(request: VoiceRequest): Promise<VoiceResult> {
    try {
      return await this.primary.synthesize(request);
    } catch (error) {
      console.warn(`[tts] ${this.primary.id} failed, using ${this.fallback.id}:`, (error as Error).message);
      return this.fallback.synthesize(request);
    }
  }
}

let singleton: VoiceProvider | null = null;

export function voiceProvider(): VoiceProvider {
  if (singleton) return singleton;
  const legacyFallback = new ZaiTtsProvider();
  const key = process.env.GOOGLE_API_KEY?.trim();
  if (!key) {
    singleton = legacyFallback;
    return singleton;
  }

  const primaryModel = process.env.GOOGLE_TTS_MODEL || GOOGLE_TTS_MODEL;
  const fallbackModel = process.env.GOOGLE_TTS_FALLBACK_MODEL || GOOGLE_TTS_FLASH_LITE_MODEL;
  const primary = new GoogleTtsProvider(key, primaryModel);
  const googleFallback = primaryModel === fallbackModel
    ? primary
    : new FallbackVoiceProvider(primary, new GoogleTtsProvider(key, fallbackModel));
  singleton = new FallbackVoiceProvider(googleFallback, legacyFallback);
  return singleton;
}
