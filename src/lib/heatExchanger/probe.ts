import type { ProbeSample, StageProbeHit } from '@/lib/three/probe';
import type { HeatExchangerResult, HxAxialNode } from './schema';

/** Shell barrel half-length in the 3D model (metres); the hot inlet end is +z. Matches ShellAndTube. */
const SHELL_HALF = 1.2;

const CHANNEL_PARTS = new Set(['bonnet', 'tube_inlet', 'tube_outlet', 'rear_head', 'tubesheet_front', 'tubesheet_rear']);

function interpolate(profile: HxAxialNode[], z: number): HxAxialNode | null {
  if (profile.length === 0) return null;
  if (z <= profile[0].z) return profile[0];
  const last = profile[profile.length - 1];
  if (z >= last.z) return last;
  for (let i = 1; i < profile.length; i++) {
    const b = profile[i];
    if (b.z >= z) {
      const a = profile[i - 1];
      const t = (z - a.z) / Math.max(1e-9, b.z - a.z);
      const lerp = (u: number, v: number) => u + (v - u) * t;
      return {
        z,
        zMeters: lerp(a.zMeters, b.zMeters),
        tHotC: lerp(a.tHotC, b.tHotC),
        tColdC: lerp(a.tColdC, b.tColdC),
        deltaTC: lerp(a.deltaTC, b.deltaTC),
        localFluxKWm2: lerp(a.localFluxKWm2, b.localFluxKWm2),
      };
    }
  }
  return last;
}

export function sampleHeatExchangerProbe(hit: StageProbeHit, r: HeatExchangerResult): ProbeSample {
  const inp = r.inputs;

  if (hit.partId === 'shell_inlet') {
    return {
      title: 'Hot inlet N-1',
      readings: [
        { key: 'Th', label: 'Hot side', value: inp.tHotInC, unit: '°C', digits: 1 },
        { key: 'mh', label: 'Hot flow', value: inp.mHotKgS, unit: 'kg/s', digits: 1 },
      ],
      note: 'Hot toluene enters the shell here.',
    };
  }
  if (hit.partId === 'shell_outlet' || hit.partId === 'ti_201') {
    return {
      title: 'Hot outlet N-2',
      readings: [
        { key: 'Th', label: 'Hot side', value: r.tHotOutC, unit: '°C', digits: 1 },
        { key: 'Q', label: 'Heat removed', value: r.dutyMW, unit: 'MW', digits: 2 },
      ],
      note: 'This is the number the plant controls: the cooled toluene temperature.',
    };
  }
  if (hit.partId === 'pi_201') {
    return {
      title: 'Shell pressure drop PI-201',
      readings: [
        { key: 'dPs', label: 'Shell-side ΔP', value: r.bellDelaware.deltaPShellKPa, unit: 'kPa', digits: 1 },
      ],
      note: 'More baffles push the hot side faster across the tubes, at the cost of pressure drop.',
    };
  }
  if (hit.partId === 'saddles' || hit.partId === 'bolts') {
    return {
      title: hit.partId === 'saddles' ? 'Support saddle' : 'Flange bolts',
      readings: [],
      note: 'No process fluid here. Probe the shell to read temperatures along its length.',
    };
  }
  if (CHANNEL_PARTS.has(hit.partId)) {
    return {
      title: hit.partId === 'rear_head' || hit.partId === 'tubesheet_rear' ? 'Rear head' : 'Front channel',
      subtitle: 'cooling water side',
      readings: [
        { key: 'Tci', label: 'Water in', value: inp.tColdInC, unit: '°C', digits: 1 },
        { key: 'Tco', label: 'Water out', value: r.tColdOutC, unit: '°C', digits: 1 },
        { key: 'v', label: 'Tube velocity', value: r.tubeSide.vTubeMs, unit: 'm/s', digits: 2 },
      ],
      note:
        inp.tubePasses === 2
          ? 'Two passes: water turns round in the rear head and comes back.'
          : 'One pass: water goes straight through the tubes once.',
    };
  }

  // Anywhere along the shell or bundle: read the axial profile at this position.
  const z = Math.max(0, Math.min(1, (SHELL_HALF - hit.point[2]) / (2 * SHELL_HALF)));
  const node = interpolate(r.axialProfile, z);
  if (!node) return { title: 'Shell E-100', readings: [] };
  const pct = Math.round(z * 100);
  return {
    title: `${pct}% along the shell`,
    subtitle: 'from the hot inlet',
    readings: [
      { key: 'Th', label: 'Hot side', value: node.tHotC, unit: '°C', digits: 1 },
      { key: 'Tc', label: 'Water side', value: node.tColdC, unit: '°C', digits: 1 },
      { key: 'dT', label: 'Driving ΔT', value: node.deltaTC, unit: '°C', digits: 1 },
      { key: 'q', label: 'Heat flux', value: node.localFluxKWm2, unit: 'kW/m²', digits: 1 },
    ],
    note:
      inp.flowArrangement === 'counter-current'
        ? 'Counter-current keeps a useful ΔT along the whole length.'
        : 'Co-current: ΔT is large at the inlet and collapses towards the far end.',
  };
}
