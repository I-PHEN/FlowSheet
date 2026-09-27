'use client';

import { useEffect, useMemo, useState } from 'react';
import { toSpoken } from '@/lib/audio/spoken';
import { buildCaptionCues, captionTextAtWord } from './captionTimeline';

export interface SyncedCaption {
  shown: string;
  streaming: boolean;
  progress: number;
}

function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export function captionWordCountAtProgress(title: string, text: string, progress: number): number {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return 0;
  const spokenWeight = (value: string) => Math.max(1, wordCount(toSpoken(value)));
  const titleSpoken = spokenWeight(title);
  const weights = words.map(spokenWeight);
  const spokenTotal = titleSpoken + weights.reduce((sum, weight) => sum + weight, 0);
  const position = Math.max(0, Math.min(1, progress)) * spokenTotal;
  let start = titleSpoken;
  let shown = 0;
  for (const weight of weights) {
    if (position < start) break;
    shown++;
    start += weight;
  }
  return shown;
}

export function useSyncedCaption(
  stop: { title: string; text: string } | null,
  beatProgress: number,
): SyncedCaption {
  const title = stop?.title ?? '';
  const text = stop?.text ?? '';
  const cues = useMemo(() => buildCaptionCues(text), [text]);
  const [reduced, setReduced] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const total = wordCount(text);
  const shown = captionWordCountAtProgress(title, text, beatProgress);
  const activeCue = cues.find((cue) => shown <= cue.endWord) ?? cues.at(-1);
  return {
    shown: reduced ? activeCue?.text ?? '' : captionTextAtWord(cues, shown),
    streaming: !reduced && shown > 0 && shown < total,
    progress: total ? shown / total : 1,
  };
}
