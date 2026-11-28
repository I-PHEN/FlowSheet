export const MAX_VOICE_TURNS_PER_DAY = 8;
export const MAX_TUTOR_TURNS_PER_DAY = 15;
export const MAX_HD_TTS_PER_DAY = 5;
export const MAX_LIVE_CONSECUTIVE_TURNS = 3;
export const MAX_LIVE_DURATION_MS = 90_000;

const STORAGE_KEY = 'processx_gibbs_quota_v1';
const WINDOW_MS = 86_400_000;

interface StoredQuotaState {
  voiceUsed: number;
  tutorUsed: number;
  hdUsed: number;
  resetAt: number;
}

export interface GibbsQuotaSnapshot {
  voiceUsed: number;
  tutorUsed: number;
  hdUsed: number;
  voiceRemaining: number;
  tutorRemaining: number;
  hdRemaining: number;
  resetAt: number;
}

const SSR_SNAPSHOT: GibbsQuotaSnapshot = {
  voiceUsed: 0,
  tutorUsed: 0,
  hdUsed: 0,
  voiceRemaining: MAX_VOICE_TURNS_PER_DAY,
  tutorRemaining: MAX_TUTOR_TURNS_PER_DAY,
  hdRemaining: MAX_HD_TTS_PER_DAY,
  resetAt: 0,
};

let memoryState: StoredQuotaState | null = null;
let cachedSnapshot: GibbsQuotaSnapshot = SSR_SNAPSHOT;
const listeners = new Set<() => void>();

function freshState(now = Date.now()): StoredQuotaState {
  return {
    voiceUsed: 0,
    tutorUsed: 0,
    hdUsed: 0,
    resetAt: now + WINDOW_MS,
  };
}

function toSnapshot(state: StoredQuotaState): GibbsQuotaSnapshot {
  return {
    voiceUsed: state.voiceUsed,
    tutorUsed: state.tutorUsed,
    hdUsed: state.hdUsed,
    voiceRemaining: Math.max(0, MAX_VOICE_TURNS_PER_DAY - state.voiceUsed),
    tutorRemaining: Math.max(0, MAX_TUTOR_TURNS_PER_DAY - state.tutorUsed),
    hdRemaining: Math.max(0, MAX_HD_TTS_PER_DAY - state.hdUsed),
    resetAt: state.resetAt,
  };
}

function readRawState(now = Date.now()): StoredQuotaState {
  if (typeof window === 'undefined') {
    return freshState(now);
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredQuotaState>;
      if (
        typeof parsed.resetAt === 'number' &&
        parsed.resetAt > now &&
        typeof parsed.voiceUsed === 'number' &&
        typeof parsed.tutorUsed === 'number' &&
        typeof parsed.hdUsed === 'number'
      ) {
        return {
          voiceUsed: Math.max(0, Math.floor(parsed.voiceUsed)),
          tutorUsed: Math.max(0, Math.floor(parsed.tutorUsed)),
          hdUsed: Math.max(0, Math.floor(parsed.hdUsed)),
          resetAt: parsed.resetAt,
        };
      }
    }
  } catch {
    if (memoryState && memoryState.resetAt > now) {
      return memoryState;
    }
  }
  return memoryState && memoryState.resetAt > now ? memoryState : freshState(now);
}

function writeRawState(state: StoredQuotaState): GibbsQuotaSnapshot {
  memoryState = state;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage write errors in restricted browsing modes
    }
  }
  cachedSnapshot = toSnapshot(state);
  listeners.forEach((cb) => cb());
  return cachedSnapshot;
}

export function getQuotaSnapshot(): GibbsQuotaSnapshot {
  if (typeof window === 'undefined') return SSR_SNAPSHOT;
  const state = readRawState();
  if (
    cachedSnapshot === SSR_SNAPSHOT ||
    cachedSnapshot.voiceUsed !== state.voiceUsed ||
    cachedSnapshot.tutorUsed !== state.tutorUsed ||
    cachedSnapshot.hdUsed !== state.hdUsed ||
    cachedSnapshot.resetAt !== state.resetAt
  ) {
    cachedSnapshot = toSnapshot(state);
  }
  return cachedSnapshot;
}

export function getServerQuotaSnapshot(): GibbsQuotaSnapshot {
  return SSR_SNAPSHOT;
}

export function subscribeQuota(cb: () => void): () => void {
  listeners.add(cb);
  if (typeof window === 'undefined') {
    return () => {
      listeners.delete(cb);
    };
  }
  const onStorage = (ev: StorageEvent) => {
    if (ev.key === STORAGE_KEY) {
      getQuotaSnapshot();
      cb();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener('storage', onStorage);
  };
}

export function recordTutorTurn(isVoice: boolean): GibbsQuotaSnapshot {
  const cur = readRawState();
  return writeRawState({
    ...cur,
    tutorUsed: cur.tutorUsed + 1,
    voiceUsed: cur.voiceUsed + (isVoice ? 1 : 0),
  });
}

export function recordHdTtsClip(): GibbsQuotaSnapshot {
  const cur = readRawState();
  return writeRawState({
    ...cur,
    hdUsed: cur.hdUsed + 1,
  });
}

export function exhaustHdTtsQuota(): GibbsQuotaSnapshot {
  const cur = readRawState();
  return writeRawState({
    ...cur,
    hdUsed: Math.max(cur.hdUsed, MAX_HD_TTS_PER_DAY),
  });
}

export function exhaustTutorQuota(): GibbsQuotaSnapshot {
  const cur = readRawState();
  return writeRawState({
    ...cur,
    tutorUsed: Math.max(cur.tutorUsed, MAX_TUTOR_TURNS_PER_DAY),
    voiceUsed: Math.max(cur.voiceUsed, MAX_VOICE_TURNS_PER_DAY),
  });
}
