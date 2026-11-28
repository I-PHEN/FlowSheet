'use client';

/**
 * Dual-tier client voice controller for Gibbs:
 * - 'fast' (default): <40 ms Web Speech Synthesis for instant action confirmations
 * - 'hd': neural Gemini Kore WAV synthesis via /api/tts with automatic Web Speech fallback
 * Supports single-turn queueing (action ack -> full explanation), instant barge-in cancellation,
 * and continuous 60 FPS speech amplitude telemetry for the Voice Orb waveform.
 */

import { toSpoken } from './spoken';
import { exhaustHdTtsQuota, getQuotaSnapshot, recordHdTtsClip } from './voiceQuota';

export type GibbsVoiceMode = 'fast' | 'hd';

export interface SpeakCallbacks {
  onStart?: () => void;
  onEnd?: () => void;
}

class GibbsVoiceController {
  private speaking = false;
  private muted = false;
  private mode: GibbsVoiceMode = 'fast';
  private token = 0;
  private startedAt = 0;
  private lastBoundaryAt = 0;
  private watchdogId: number | null = null;
  private activeAudio: HTMLAudioElement | null = null;
  private activeObjectUrl: string | null = null;
  private activeAbort: AbortController | null = null;
  private queue: Array<{ text: string; preferFast: boolean; cb?: SpeakCallbacks }> = [];
  private hdCapListeners = new Set<() => void>();

  subscribeHdCapReached(cb: () => void): () => void {
    this.hdCapListeners.add(cb);
    return () => {
      this.hdCapListeners.delete(cb);
    };
  }

  private notifyHdCap(): void {
    this.hdCapListeners.forEach((cb) => cb());
  }

  speechSynthesisSupported(): boolean {
    return (
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      typeof SpeechSynthesisUtterance !== 'undefined'
    );
  }

  isSpeaking(): boolean {
    return this.speaking;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) this.stop();
  }

  setMode(mode: GibbsVoiceMode): void {
    this.mode = mode;
  }

  getMode(): GibbsVoiceMode {
    return this.mode;
  }

  private pickVoice(): SpeechSynthesisVoice | null {
    if (!this.speechSynthesisSupported()) return null;
    const voices = window.speechSynthesis.getVoices();
    if (!voices || voices.length === 0) return null;

    const preferred = [
      /Microsoft Ryan Online/i,
      /Microsoft Aria Online/i,
      /Google US English/i,
      /Google UK English Male/i,
      /Microsoft Guy/i,
      /Microsoft Mark/i,
      /\bDaniel\b/i,
      /\bSamantha\b/i,
    ];
    for (const pat of preferred) {
      const match = voices.find((v) => pat.test(v.name));
      if (match) return match;
    }
    return voices.find((v) => /^en/i.test(v.lang)) ?? voices[0] ?? null;
  }

  private clearWatchdog(): void {
    if (this.watchdogId !== null && typeof window !== 'undefined') {
      window.clearInterval(this.watchdogId);
      this.watchdogId = null;
    }
  }

  private cleanupAudio(): void {
    if (this.activeAudio) {
      try {
        this.activeAudio.pause();
        this.activeAudio.src = '';
      } catch {
        // ignore audio teardown errors
      }
      this.activeAudio = null;
    }
    if (this.activeObjectUrl) {
      URL.revokeObjectURL(this.activeObjectUrl);
      this.activeObjectUrl = null;
    }
  }

  /** Instant barge-in stop: cancels queued + active speech immediately. */
  stop(): void {
    this.token++;
    this.speaking = false;
    this.queue = [];
    this.clearWatchdog();
    this.activeAbort?.abort();
    this.activeAbort = null;
    this.cleanupAudio();
    if (this.speechSynthesisSupported()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore browser cancel quirks
      }
    }
  }

  /** Smooth 60 FPS voice cadence amplitude [0..1] for animated waveform bars. */
  amplitude(): number {
    if (!this.speaking || this.muted) return 0;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const dtBeat = (now - this.lastBoundaryAt) * 0.001;
    const pulse = Math.exp(-dtBeat * 6.5) * 0.34;
    const t = (now - this.startedAt) * 0.001;
    const cadence =
      0.46 +
      0.24 * Math.sin(t * 14.0) * Math.cos(t * 5.1) +
      0.16 * Math.sin(t * 22.5 + 0.7);
    return Math.max(0.18, Math.min(1, cadence + pulse));
  }

  /** Speak immediate short action acknowledgement (cancels prior speech cleanly). */
  speakAck(narration: string, cb?: SpeakCallbacks): void {
    if (this.muted || !narration.trim()) return;
    this.stop();
    this.enqueue(narration, true, cb);
  }

  /** Speak Gibbs' final concise reply (queues behind active ack if one is playing). */
  speakReply(text: string, cb?: SpeakCallbacks): void {
    if (!text.trim()) {
      cb?.onEnd?.();
      return;
    }
    if (this.muted) {
      cb?.onEnd?.();
      return;
    }
    if (!this.speaking) {
      this.stop();
    }
    this.enqueue(text, false, cb);
  }

  private enqueue(text: string, preferFast: boolean, cb?: SpeakCallbacks): void {
    this.queue.push({ text, preferFast, cb });
    if (!this.speaking) {
      this.pumpQueue();
    }
  }

  private pumpQueue(): void {
    const next = this.queue.shift();
    if (!next) {
      this.speaking = false;
      return;
    }
    const myToken = ++this.token;
    const spoken = toSpoken(next.text);
    if (!spoken) {
      next.cb?.onEnd?.();
      this.pumpQueue();
      return;
    }

    const useHd = this.mode === 'hd' && !next.preferFast;
    if (useHd) {
      void this.playHd(spoken, myToken, next.cb);
    } else {
      this.playFast(spoken, myToken, next.cb);
    }
  }

  private async playHd(spoken: string, myToken: number, cb?: SpeakCallbacks): Promise<void> {
    if (getQuotaSnapshot().hdRemaining <= 0) {
      this.mode = 'fast';
      this.notifyHdCap();
      this.playFast(spoken, myToken, cb);
      return;
    }

    this.speaking = true;
    const now = performance.now();
    this.startedAt = now;
    this.lastBoundaryAt = now;
    cb?.onStart?.();

    recordHdTtsClip();
    const ctrl = new AbortController();
    this.activeAbort = ctrl;

    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: spoken }),
        signal: ctrl.signal,
      });
      if (myToken !== this.token) return;
      if (res.status === 429) {
        exhaustHdTtsQuota();
        this.mode = 'fast';
        this.notifyHdCap();
        throw new Error('HD voice demo cap reached');
      }
      if (!res.ok) throw new Error(`TTS HTTP ${res.status}`);

      const blob = await res.blob();
      if (myToken !== this.token) return;

      const url = URL.createObjectURL(blob);
      this.activeObjectUrl = url;
      const audio = new Audio(url);
      this.activeAudio = audio;

      await new Promise<void>((resolve, reject) => {
        audio.onended = () => resolve();
        audio.onerror = () => reject(new Error('Audio element playback failed'));
        audio.play().catch(reject);
      });

      if (myToken !== this.token) return;
      this.cleanupAudio();
      cb?.onEnd?.();
      if (this.queue.length > 0) {
        this.pumpQueue();
      } else {
        this.speaking = false;
      }
    } catch (err) {
      this.cleanupAudio();
      if (myToken !== this.token || (err as { name?: string })?.name === 'AbortError') return;
      // Seamless fallback to <40ms browser Web Speech
      this.playFast(spoken, myToken, cb);
    }
  }

  private playFast(spoken: string, myToken: number, cb?: SpeakCallbacks): void {
    if (!this.speechSynthesisSupported()) {
      this.speaking = false;
      cb?.onEnd?.();
      return;
    }

    this.clearWatchdog();
    try {
      window.speechSynthesis.cancel();
    } catch {
      this.speaking = false;
      cb?.onEnd?.();
      return;
    }

    const utter = new SpeechSynthesisUtterance(spoken);
    const voice = this.pickVoice();
    if (voice) utter.voice = voice;
    utter.lang = voice?.lang || 'en-US';
    utter.rate = 1.07;
    utter.pitch = 1.0;
    utter.volume = 0.98;

    let done = false;
    const finish = () => {
      if (done || myToken !== this.token) return;
      done = true;
      this.clearWatchdog();
      cb?.onEnd?.();
      if (this.queue.length > 0) {
        this.pumpQueue();
      } else {
        this.speaking = false;
      }
    };

    utter.onstart = () => {
      if (myToken !== this.token) return;
      const now = performance.now();
      this.speaking = true;
      this.startedAt = now;
      this.lastBoundaryAt = now;
      cb?.onStart?.();
    };
    utter.onboundary = () => {
      if (myToken !== this.token) return;
      this.lastBoundaryAt = performance.now();
    };
    utter.onend = finish;
    utter.onerror = finish;

    try {
      const now = performance.now();
      this.speaking = true;
      this.startedAt = now;
      this.lastBoundaryAt = now;
      window.speechSynthesis.speak(utter);

      this.watchdogId = window.setInterval(() => {
        if (myToken !== this.token) {
          this.clearWatchdog();
          return;
        }
        const elapsed = performance.now() - this.startedAt;
        if (elapsed > 1500 && !window.speechSynthesis.speaking && !window.speechSynthesis.pending) {
          finish();
        } else if (elapsed > 26_000) {
          finish();
        }
      }, 300);
    } catch {
      finish();
    }
  }
}

export const gibbsVoice = new GibbsVoiceController();
