import type { SubtitleCue } from '@/lib/audio/subtitleCues';
import type { ColorMode3D, ShellMode, StageOverlays3D } from '@/lib/three/types';

export type DirectorViewMode = 'callout' | 'ghost' | 'isolate' | 'overview';

export type DirectorPlaybackStatus = 'idle' | 'playing' | 'paused' | 'completed';

export interface DirectorBeat<TInput, TResult> {
  id: string;
  title: string;
  targetPartId?: string | null;
  cameraPreset?: string;
  viewMode?: DirectorViewMode;
  shellMode?: ShellMode;
  colorMode?: ColorMode3D;
  overlays?: Partial<StageOverlays3D>;
  workbenchTab?: string;
  inputPatch?: Partial<TInput>;
  pinBaselineBeforePatch?: boolean;
  audioKey?: string;
  fallbackDurationSec?: number;
  buildNarration: (ctx: { result: TResult; prevResult: TResult | null }) => string;
}

export interface DirectorScript<TInput, TResult> {
  id: string;
  chapterIndex?: number;
  title: string;
  source: 'guide' | 'live_demo';
  beats: Array<DirectorBeat<TInput, TResult>>;
}

export interface GuideAudioManifestEntry {
  audioUrl: string | null;
  durationSec: number;
  textHash: string;
  narration: string;
  cues: SubtitleCue[];
}

export interface GuideAudioManifest {
  generatedAt: string;
  voice: string;
  model: string;
  beats: Record<string, GuideAudioManifestEntry>;
}
