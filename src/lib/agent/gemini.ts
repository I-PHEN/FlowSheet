/**
 * Fast Gemini Flash LLM adapter implementing the shared `Llm` interface.
 *
 * Uses the Google Generative Language REST API directly (zero heavy SDK deps),
 * cascading across live Gemini Flash models (`gemini-3.5-flash` ->
 * `gemini-3.5-flash-lite` -> `gemini-3.8-flash`) on 404/429/503/500 responses,
 * plus optional native JSON output mode.
 */

export interface LlmMessage {
  role: 'assistant' | 'user';
  content: string;
}

export interface Llm {
  chat(messages: LlmMessage[], label?: string): Promise<string>;
}

export interface TokenMeter {
  record(label: string, promptTokens: number, completionTokens: number): void;
}

export const GEMINI_PRIMARY_MODEL = 'gemini-3.5-flash';
export const GEMINI_FAST_MODEL = 'gemini-3.5-flash-lite';
export const GEMINI_FALLBACK_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash'] as const;

export interface GeminiLlmOptions {
  apiKey?: string;
  model?: string;
  fallbackModels?: string[];
  meter?: TokenMeter;
  jsonMode?: boolean;
  timeoutMs?: number;
  temperature?: number;
  maxOutputTokens?: number;
}

interface GeminiCandidatePart {
  text?: string;
}

interface GeminiGenerateResponse {
  candidates?: Array<{
    content?: {
      parts?: GeminiCandidatePart[];
    };
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
  };
}

type GeminiTurn = { role: 'user' | 'model'; parts: Array<{ text: string }> };

function toGeminiPayload(messages: LlmMessage[]): {
  systemInstruction?: { parts: Array<{ text: string }> };
  contents: GeminiTurn[];
} {
  let systemInstruction: { parts: Array<{ text: string }> } | undefined;
  let rest = messages;

  if (messages.length >= 2 && messages[0].role === 'assistant' && messages[0].content.trim()) {
    systemInstruction = { parts: [{ text: messages[0].content }] };
    rest = messages.slice(1);
  }

  const contents: GeminiTurn[] = [];
  for (const msg of rest) {
    const text = msg.content ?? '';
    if (!text) continue;
    const role: 'user' | 'model' = msg.role === 'assistant' ? 'model' : 'user';
    const last = contents[contents.length - 1];
    if (last && last.role === role) {
      last.parts[0].text += `\n\n${text}`;
    } else {
      contents.push({ role, parts: [{ text }] });
    }
  }
  if (contents.length === 0) {
    contents.push({ role: 'user', parts: [{ text: 'Respond.' }] });
  } else if (contents[0].role !== 'user') {
    contents.unshift({ role: 'user', parts: [{ text: 'Continue.' }] });
  }
  return { ...(systemInstruction ? { systemInstruction } : {}), contents };
}

export class GeminiLlm implements Llm {
  private readonly apiKey: string;
  private readonly models: string[];
  private readonly meter?: TokenMeter;
  private readonly jsonMode: boolean;
  private readonly timeoutMs: number;
  private readonly temperature: number;
  private readonly maxOutputTokens?: number;

  constructor(opts: GeminiLlmOptions = {}) {
    this.apiKey = (opts.apiKey ?? process.env.GOOGLE_API_KEY ?? '').trim();
    const primary =
      opts.model?.trim() ||
      process.env.GEMINI_MODEL?.trim() ||
      process.env.GOOGLE_LLM_MODEL?.trim() ||
      GEMINI_PRIMARY_MODEL;
    const fallbacks = opts.fallbackModels ?? [...GEMINI_FALLBACK_MODELS];
    this.models = [...new Set([primary, ...fallbacks].filter(Boolean))];
    this.meter = opts.meter;
    this.jsonMode = Boolean(opts.jsonMode);
    this.timeoutMs = opts.timeoutMs ?? 12_000;
    this.temperature = opts.temperature ?? 0.35;
    this.maxOutputTokens = opts.maxOutputTokens;
  }

  private async callModel(
    activeModel: string,
    payloadBody: {
      systemInstruction?: { parts: Array<{ text: string }> };
      contents: GeminiTurn[];
    },
    label: string,
  ): Promise<{ ok: true; text: string } | { ok: false; status: number; detail: string }> {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(activeModel)}:generateContent`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': this.apiKey,
      },
      body: JSON.stringify({
        ...(payloadBody.systemInstruction ? { systemInstruction: payloadBody.systemInstruction } : {}),
        contents: payloadBody.contents,
        generationConfig: {
          temperature: this.temperature,
          ...(this.jsonMode ? { responseMimeType: 'application/json' } : {}),
          ...(typeof this.maxOutputTokens === 'number'
            ? { maxOutputTokens: this.maxOutputTokens }
            : {}),
        },
      }),
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    if (!res.ok) {
      const detail = (await res.text().catch(() => '')).slice(0, 400);
      return { ok: false, status: res.status, detail };
    }

    const payload = (await res.json()) as GeminiGenerateResponse;
    const parts = payload.candidates?.[0]?.content?.parts ?? [];
    const text = parts.map((p) => p.text ?? '').join('').trim();
    if (!text) {
      return { ok: false, status: 502, detail: 'empty completion from Gemini' };
    }

    if (this.meter && payload.usageMetadata) {
      this.meter.record(
        label,
        Number(payload.usageMetadata.promptTokenCount ?? 0) || 0,
        Number(payload.usageMetadata.candidatesTokenCount ?? 0) || 0,
      );
    }

    return { ok: true, text };
  }

  async chat(messages: LlmMessage[], label = 'gemini'): Promise<string> {
    if (!this.apiKey) {
      throw new Error('GOOGLE_API_KEY is not configured');
    }
    const payloadBody = toGeminiPayload(messages);
    let lastError = 'no models configured';
    for (let i = 0; i < this.models.length; i++) {
      const m = this.models[i];
      try {
        const res = await this.callModel(m, payloadBody, label);
        if (res.ok) return res.text;
        lastError = `Gemini (${m}) ${res.status}: ${res.detail}`;
        const retryable =
          res.status === 404 ||
          res.status === 429 ||
          res.status >= 500 ||
          (res.status === 400 && /not found|unsupported|is not supported/i.test(res.detail));
        if (!retryable) throw new Error(lastError);
      } catch (e) {
        lastError = e instanceof Error ? e.message : String(e);
        if (i === this.models.length - 1) throw new Error(lastError);
      }
    }
    throw new Error(lastError);
  }
}
