export interface CaptionCue {
  text: string;
  startWord: number;
  endWord: number;
}

const MAX_WORDS_PER_CUE = 12;

export function buildCaptionCues(text: string): CaptionCue[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const cues: CaptionCue[] = [];
  let startWord = 0;
  let chunk: string[] = [];

  const flush = () => {
    if (!chunk.length) return;
    cues.push({ text: chunk.join(' '), startWord, endWord: startWord + chunk.length });
    startWord += chunk.length;
    chunk = [];
  };

  for (const word of words) {
    chunk.push(word);
    if (chunk.length >= MAX_WORDS_PER_CUE || /[.!?]["')\]]*$/.test(word)) flush();
  }
  flush();
  return cues;
}

export function captionCueAtWord(cues: CaptionCue[], completedWords: number): CaptionCue | null {
  return cues.find((cue) => completedWords > cue.startWord && completedWords < cue.endWord) ?? null;
}

/**
 * The player shows one short cue at a time, but the words inside that cue
 * still arrive with the narrator. This keeps subtitles readable without
 * printing the whole beat before Orion has said it.
 */
export function captionTextAtWord(cues: CaptionCue[], completedWords: number): string {
  const cue = cues.find(
    (candidate) => completedWords > candidate.startWord && completedWords <= candidate.endWord,
  );
  if (!cue) return '';

  const visibleWords = completedWords - cue.startWord;
  return cue.text.split(/\s+/).slice(0, visibleWords).join(' ');
}

export function videoProgress(stopIndex: number, stopCount: number, beatProgress: number): number {
  if (stopCount <= 0) return 0;
  return Math.max(0, Math.min(1, (stopIndex + Math.max(0, Math.min(1, beatProgress))) / stopCount));
}
