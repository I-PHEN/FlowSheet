export interface VoiceRequest {
  text: string;
  voice?: string;
  speed?: number;
  style?: string;
}

export interface VoiceResult {
  audio: Buffer;
  contentType: string;
  cacheKey: string;
  provider: string;
}

export interface VoiceProvider {
  id: string;
  cacheKey(request: VoiceRequest): string;
  synthesize(request: VoiceRequest): Promise<VoiceResult>;
}

export function wavFromPcm(
  pcm: Buffer,
  format: { sampleRate: number; channels: number; bitsPerSample: number },
): Buffer {
  const { sampleRate, channels, bitsPerSample } = format;
  const blockAlign = channels * (bitsPerSample / 8);
  const byteRate = sampleRate * blockAlign;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

export function pcmFormatFromMime(mimeType: string): { sampleRate: number; channels: number; bitsPerSample: number } {
  const rate = Number(mimeType.match(/rate=(\d+)/i)?.[1] ?? 24000);
  return { sampleRate: Number.isFinite(rate) ? rate : 24000, channels: 1, bitsPerSample: 16 };
}
