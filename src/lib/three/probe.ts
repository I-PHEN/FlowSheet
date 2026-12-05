/**
 * Spatial probe: the student drops a pin on the 3D equipment and reads the solved values at that
 * spot. The stage reports where the pin landed; each unit's sampler turns that into readings from
 * its own solver result, so pins update live as the controls move.
 */

/** Where a click landed on a selectable part, in the model's own coordinates (metres). */
export interface StageProbeHit {
  partId: string;
  point: [number, number, number];
}

/**
 * Fallback for clicks that land in open space inside a cutaway vessel (where no surface faces the
 * camera): the ray is intersected with the vessel's cylinder and the pin goes at the chord midpoint.
 */
export interface ProbeVolume {
  /** Vertical vessels only for now. */
  axis: 'y';
  /** x and z of the vessel axis. */
  center: [number, number];
  radius: number;
  /** Lowest and highest y counted as inside. */
  range: [number, number];
  partId: string;
}

export function probeVolumeHit(
  origin: [number, number, number],
  dir: [number, number, number],
  vol: ProbeVolume,
): StageProbeHit | null {
  const [ox, oy, oz] = origin;
  const [dx, dy, dz] = dir;
  const px = ox - vol.center[0];
  const pz = oz - vol.center[1];
  const a = dx * dx + dz * dz;
  if (a < 1e-9) return null;
  const b = 2 * (px * dx + pz * dz);
  const c = px * px + pz * pz - vol.radius * vol.radius;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const sq = Math.sqrt(disc);
  const t0 = (-b - sq) / (2 * a);
  const t1 = (-b + sq) / (2 * a);
  if (t1 < 0) return null;
  const t = (Math.max(0, t0) + t1) / 2;
  const y = oy + dy * t;
  if (y < vol.range[0] || y > vol.range[1]) return null;
  return { partId: vol.partId, point: [ox + dx * t, y, oz + dz * t] };
}

export type ProbeStageEvent =
  | { kind: 'place'; hit: StageProbeHit }
  | { kind: 'remove'; id: string };

export interface ProbeReading {
  key: string;
  label: string;
  value: number;
  unit: string;
  digits: number;
}

export interface ProbeSample {
  title: string;
  subtitle?: string;
  readings: ProbeReading[];
  /** One plain sentence on what this spot teaches. */
  note?: string;
  /** Where to draw the pin, when the sampler snaps it (e.g. onto a tray); defaults to the hit point. */
  snapTo?: [number, number, number];
}

export interface ProbePin extends ProbeSample {
  id: string;
  index: number;
  position: [number, number, number];
  /** Pin 2 only: change from pin 1 for readings both pins share. */
  delta?: ProbeReading[];
}

export type ProbeSampler<TResult> = (hit: StageProbeHit, result: TResult) => ProbeSample;

export function formatReading(r: Pick<ProbeReading, 'value' | 'unit' | 'digits'>, signed = false): string {
  const v = r.value.toFixed(r.digits).replace(/^-/, '−');
  const s = signed && r.value > 0 && Number(v) !== 0 ? `+${v}` : v === '−0' || /^−0\.0+$/.test(v) ? v.slice(1) : v;
  if (!r.unit) return s;
  // A change in a percentage is in percentage points, not percent.
  if (r.unit === '%') return signed ? `${s} pts` : `${s}%`;
  return `${s} ${r.unit}`;
}

export function buildProbePins<TResult>(
  hits: Array<StageProbeHit & { id: string }>,
  result: TResult,
  sampler: ProbeSampler<TResult>,
): ProbePin[] {
  const pins: ProbePin[] = hits.map((h, i) => {
    const sample = sampler(h, result);
    return { ...sample, id: h.id, index: i + 1, position: sample.snapTo ?? h.point };
  });
  if (pins.length === 2) {
    const [a, b] = pins;
    const delta: ProbeReading[] = [];
    for (const rb of b.readings) {
      const ra = a.readings.find((r) => r.key === rb.key);
      if (!ra || ra.unit !== rb.unit) continue;
      delta.push({ ...rb, value: rb.value - ra.value });
    }
    if (delta.length > 0) pins[1] = { ...b, delta };
  }
  return pins;
}

/** Compact form for Gibbs: what the student is probing, with values as displayed. */
export function probesForGibbs(pins: ProbePin[]): Array<{ title: string; readings: string[] }> {
  return pins.map((p) => ({
    title: `Probe ${p.index}: ${p.title}${p.subtitle ? ` (${p.subtitle})` : ''}`.slice(0, 120),
    readings: [
      ...p.readings.map((r) => `${r.label} ${formatReading(r)}`),
      ...(p.delta ?? []).map((r) => `change from probe 1, ${r.label} ${formatReading(r, true)}`),
    ]
      .slice(0, 8)
      .map((s) => s.slice(0, 80)),
  }));
}
