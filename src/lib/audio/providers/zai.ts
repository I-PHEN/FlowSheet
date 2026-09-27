import ZAI from 'z-ai-web-dev-sdk';
import { createHash } from 'crypto';
import type { VoiceProvider, VoiceRequest, VoiceResult } from '../tts';

export class ZaiTtsProvider implements VoiceProvider {
  readonly id = 'zai';
  private zai: Awaited<ReturnType<typeof ZAI.create>> | null = null;

  constructor(private readonly defaultVoice = 'jam') {}

  private async client() {
    if (!this.zai) this.zai = await ZAI.create();
    return this.zai;
  }

  cacheKey(request: VoiceRequest): string {
    return createHash('sha256')
      .update(`zai:${request.voice || this.defaultVoice}:${request.speed ?? 1}:${request.text}`)
      .digest('hex');
  }

  async synthesize(request: VoiceRequest): Promise<VoiceResult> {
    const client = await this.client();
    const response = await client.audio.tts.create({
      input: request.text,
      voice: request.voice || this.defaultVoice,
      speed: request.speed ?? 1,
      response_format: 'wav',
      stream: false,
    });
    const audio = Buffer.from(new Uint8Array(await response.arrayBuffer()));
    if (audio.length < 200) throw new Error(`ZAI TTS returned suspiciously small audio (${audio.length} bytes)`);
    return { audio, contentType: 'audio/wav', cacheKey: this.cacheKey(request), provider: this.id };
  }
}
