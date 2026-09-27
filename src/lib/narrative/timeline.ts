export interface TimelineBeat { estimatedSeconds: number }
export interface TimelinePosition { beatIndex: number; secondsIntoBeat: number }
export interface TimelineSeekResult extends TimelinePosition { beatProgress: number }

function beatSeconds(beat: TimelineBeat): number {
  return Math.max(0.001, beat.estimatedSeconds);
}

export function documentarySeconds(beats: TimelineBeat[], position: TimelinePosition): number {
  let seconds = position.secondsIntoBeat;
  for (let i = 0; i < position.beatIndex && i < beats.length; i++) {
    seconds += beatSeconds(beats[i]);
  }
  return seconds;
}

export function seekTimeline(
  beats: TimelineBeat[],
  position: TimelinePosition,
  deltaSeconds: number,
): TimelineSeekResult {
  if (beats.length === 0) return { beatIndex: 0, secondsIntoBeat: 0, beatProgress: 1 };

  const total = beats.reduce((seconds, beat) => seconds + beatSeconds(beat), 0);
  const target = Math.min(total, Math.max(0, documentarySeconds(beats, position) + deltaSeconds));
  if (target === total) {
    return { beatIndex: beats.length - 1, secondsIntoBeat: beatSeconds(beats[beats.length - 1]), beatProgress: 1 };
  }

  let elapsed = 0;
  for (let beatIndex = 0; beatIndex < beats.length; beatIndex++) {
    const duration = beatSeconds(beats[beatIndex]);
    if (target < elapsed + duration) {
      const secondsIntoBeat = target - elapsed;
      return { beatIndex, secondsIntoBeat, beatProgress: secondsIntoBeat / duration };
    }
    elapsed += duration;
  }

  return { beatIndex: beats.length - 1, secondsIntoBeat: beatSeconds(beats[beats.length - 1]), beatProgress: 1 };
}
