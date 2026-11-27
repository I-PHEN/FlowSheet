/**
 * Zero-latency live voice engine backed by the browser's Web Speech Synthesis API.
 *
 * Designed for conversational Live Mode where responses must begin speaking in
 * < 40 ms with instant barge-in cancellation, word-boundary progress tracking,
 * and 60 FPS speech-cadence amplitude polling for the 3D Orion Guide Avatar.
 */

export interface LiveSpeakCallbacks {
  onStart?: () => void;
  onWordIndex?: (wordIdx: number) => void;
  onEnd?: () => void;
  onError?: () => void;
}

function buildWordStarts(text: string): number[] {
  const starts: number[] = [];
  const re = /\S+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    starts.push(m.index);
  }
  return starts;
}

class LiveSpeechController {
  private speaking = false;
  private token = 0;
  private startedAt = 0;
  private lastBoundaryAt = 0;
  private watchdogId: number | null = null;

  supported(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
  }

  isSpeaking(): boolean {
    return this.speaking;
  }

  private pickVoice(): SpeechSynthesisVoice | null {
    if (!this.supported()) return null;
    const voices = window.speechSynthesis.getVoices();
    if (!voices || voices.length === 0) return null;

    const preferredPatterns = [
      /Microsoft Ryan Online/i,
      /Google UK English Male/i,
      /Microsoft George/i,
      /\bDaniel\b/i,
      /Microsoft Guy Online/i,
      /Microsoft Mark/i,
      /en-GB/i,
    ];

    for (const pat of preferredPatterns) {
      const match = voices.find((v) => pat.test(v.name) || pat.test(v.lang));
      if (match) return match;
    }

    return (
      voices.find((v) => /^en/i.test(v.lang)) ??
      voices[0] ??
      null
    );
  }

  private clearWatchdog() {
    if (this.watchdogId != null && typeof window !== 'undefined') {
      window.clearInterval(this.watchdogId);
      this.watchdogId = null;
    }
  }

  stop(): void {
    this.token++;
    this.speaking = false;
    this.clearWatchdog();
    if (this.supported()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        /* ignore browser cancel edge errors */
      }
    }
  }

  /**
   * 60 FPS allocation-free speech amplitude [0..1] derived from boundary
   * syllable impulses + natural conversational cadence while speaking.
   */
  amplitude(): number {
    if (!this.speaking) return 0;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const dtBeat = (now - this.lastBoundaryAt) * 0.001;
    const pulse = Math.exp(-dtBeat * 6.5) * 0.35;
    const t = (now - this.startedAt) * 0.001;
    const cadence =
      0.44 +
      0.24 * Math.sin(t * 14.5) * Math.cos(t * 5.2) +
      0.16 * Math.sin(t * 23.0 + 0.8);
    return Math.max(0.18, Math.min(1, cadence + pulse));
  }

  speak(text: string, callbacks: LiveSpeakCallbacks = {}): boolean {
    if (!this.supported() || !text.trim()) return false;

    const myToken = ++this.token;
    this.clearWatchdog();

    try {
      window.speechSynthesis.cancel();
    } catch {
      return false;
    }

    const clean = text.trim();
    const wordStarts = buildWordStarts(clean);
    const totalWords = Math.max(1, wordStarts.length);
    const utter = new SpeechSynthesisUtterance(clean);
    const voice = this.pickVoice();
    if (voice) utter.voice = voice;
    utter.lang = voice?.lang || 'en-GB';
    utter.rate = 1.06;
    utter.pitch = 0.98;
    utter.volume = 0.98;

    let completed = false;
    const finishOnce = (asError: boolean) => {
      if (completed || myToken !== this.token) return;
      completed = true;
      this.speaking = false;
      this.clearWatchdog();
      if (asError) callbacks.onError?.();
      else callbacks.onEnd?.();
    };

    utter.onstart = () => {
      if (myToken !== this.token) return;
      const now = performance.now();
      this.speaking = true;
      this.startedAt = now;
      this.lastBoundaryAt = now;
      callbacks.onStart?.();
      callbacks.onWordIndex?.(1);
    };

    utter.onboundary = (ev) => {
      if (myToken !== this.token) return;
      this.lastBoundaryAt = performance.now();
      const ci = ev.charIndex ?? 0;
      let idx = 1;
      for (let i = 0; i < wordStarts.length; i++) {
        if (wordStarts[i] <= ci) idx = i + 1;
        else break;
      }
      callbacks.onWordIndex?.(Math.min(totalWords, Math.max(1, idx)));
    };

    utter.onend = () => {
      callbacks.onWordIndex?.(totalWords);
      finishOnce(false);
    };

    utter.onerror = () => {
      finishOnce(true);
    };

    try {
      const now = performance.now();
      this.speaking = true;
      this.startedAt = now;
      this.lastBoundaryAt = now;
      window.speechSynthesis.speak(utter);

      // Watchdog handles occasional browser quirks where onend is dropped
      this.watchdogId = window.setInterval(() => {
        if (myToken !== this.token) {
          this.clearWatchdog();
          return;
        }
        const elapsed = performance.now() - this.startedAt;
        if (elapsed > 1400 && !window.speechSynthesis.speaking && !window.speechSynthesis.pending) {
          finishOnce(false);
        } else if (elapsed > 24_000) {
          finishOnce(false);
        }
      }, 300);

      return true;
    } catch {
      this.speaking = false;
      this.clearWatchdog();
      return false;
    }
  }
}

export const liveSpeech = new LiveSpeechController();
