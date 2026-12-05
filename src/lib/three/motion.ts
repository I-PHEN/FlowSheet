/**
 * Frame-rate independent motion helpers shared by the 3D equipment models.
 *
 * Two rules keep the animation smooth when the simulation changes:
 *
 * 1. Anything that moves at a speed integrates a phase (`phase += rate · dt`)
 *    instead of using `clock · rate`. With `clock · rate`, changing the rate
 *    after a minute of runtime throws every particle and shader band to a new
 *    place in a single frame.
 * 2. Visual quantities follow the solver through a first-order lag, so a step
 *    change reads as a ramp: a motor spinning up, a valve stroking, a gauge
 *    needle swinging over, a colour warming through.
 */

/** Phases fed to shaders wrap here. 20π keeps every coefficient used in the
 * shaders (0.9, 1.2, 2.7, 3.0, 3.2, 3.4, 4.0, 4.5, 5.2, 6.0) on a whole cycle,
 * so the wrap is invisible while fp32 precision stays high for hours. */
export const SHADER_PHASE_WRAP = Math.PI * 20;

/** First-order lag toward `target`. `tau` is the time constant in seconds
 * (about 63% of a step is covered after `tau`, 95% after `3·tau`). */
export function approach(current: number, target: number, tau: number, dt: number): number {
  if (!(tau > 0) || !Number.isFinite(current)) return target;
  const next = target + (current - target) * Math.exp(-dt / tau);
  return Math.abs(next - target) <= 1e-6 * Math.max(1, Math.abs(target)) ? target : next;
}

/** Advances a shader phase and wraps it on a whole cycle. */
export function advanceShaderPhase(phase: number, rate: number, dt: number): number {
  const next = phase + rate * dt;
  return next >= SHADER_PHASE_WRAP ? next - SHADER_PHASE_WRAP : next;
}

export type EaseTimes<T> = Partial<Record<keyof T, number>>;

/**
 * Eases the numeric fields of `live` toward `target` in place, using the time
 * constants in `tau`. Number arrays of the same length ease element by element.
 * Fields with no time constant, and every non-numeric field, are copied.
 * Returns true when any eased value changed this frame, including the frame
 * that lands on the target, so callers can repaint only while it matters.
 */
export function easeState<T extends object>(
  live: T,
  target: T,
  tau: EaseTimes<T>,
  dt: number,
): boolean {
  let changed = false;
  const l = live as Record<string, unknown>;
  const t = target as Record<string, unknown>;
  const taus = tau as Record<string, number | undefined>;
  for (const key of Object.keys(t)) {
    const tv = t[key];
    const k = taus[key];
    if (typeof tv === 'number' && k !== undefined) {
      const cur = l[key];
      const next = typeof cur === 'number' ? approach(cur, tv, k, dt) : tv;
      if (next !== cur) changed = true;
      l[key] = next;
    } else if (Array.isArray(tv) && k !== undefined && tv.every((v) => typeof v === 'number')) {
      const cur = l[key];
      if (!Array.isArray(cur) || cur === tv || cur.length !== tv.length) {
        l[key] = tv.slice();
        changed = true;
        continue;
      }
      for (let i = 0; i < tv.length; i++) {
        const next = approach(cur[i] as number, tv[i] as number, k, dt);
        if (next !== cur[i]) changed = true;
        cur[i] = next;
      }
    } else {
      l[key] = tv;
    }
  }
  return changed;
}

/** A detached copy of a state object that `easeState` can move in place. */
export function cloneState<T extends object>(state: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(state)) {
    out[k] = Array.isArray(v) && v.every((x) => typeof x === 'number') ? v.slice() : v;
  }
  return out as T;
}
