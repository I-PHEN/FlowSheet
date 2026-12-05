import type { ProbeSample, ProbeVolume, StageProbeHit } from '@/lib/three/probe';
import type { CstrResult } from './schema';

// Vessel geometry in the 3D model (metres), matching CstrReactor.
const R_VESSEL_IN = 0.7;
const Y_BOT_TAN = 1.07;
const Y_JACKET_TOP = 2.65;
const Y_LIQUID = 2.461;

/** The vessel as a probe volume, so clicks into the open cutaway read the liquid. */
export const CSTR_PROBE_VOLUME: ProbeVolume = {
  axis: 'y',
  center: [0, 0],
  radius: R_VESSEL_IN,
  range: [0.75, 3.25],
  partId: 'vessel_shell',
};

const JACKET_PARTS = new Set(['cooling_jacket', 'spiral_baffle', 'coolant_valve']);
const HEADSPACE_PARTS = new Set(['psv_relief', 'pressure_gauge', 'n2_blanket', 'manway']);
const DRIVE_PARTS = new Set(['agitator_drive', 'gearbox', 'mechanical_seal', 'seal_pot']);
const FEED_PARTS = new Set(['feed_diptube', 'feed_valve']);
const PRODUCT_PARTS = new Set(['bottom_valve', 'product_pump']);

export function sampleCstrProbe(hit: StageProbeHit, r: CstrResult): ProbeSample {
  const [px, py, pz] = hit.point;
  const inp = r.inputs;

  if (hit.partId === 'platform') {
    return {
      title: 'Operator platform',
      readings: [],
      note: 'No process fluid here. Probe the vessel, jacket or agitator.',
    };
  }
  if (hit.partId === 'level_glass') {
    return {
      title: 'Level gauge',
      readings: [
        { key: 'tau', label: 'Residence time', value: r.residenceTimeSec / 60, unit: 'min', digits: 1 },
      ],
      note: 'The level sets the liquid volume, and with the feed flow, the residence time.',
    };
  }
  if (JACKET_PARTS.has(hit.partId)) {
    // Coolant enters at the bottom and leaves at the top; estimate the local value by height.
    const f = Math.max(0, Math.min(1, (py - Y_BOT_TAN) / (Y_JACKET_TOP - Y_BOT_TAN)));
    const local = inp.coolantInletTempC + (r.jacketOutletTempC - inp.coolantInletTempC) * f;
    return {
      title: 'Cooling jacket',
      subtitle: `${Math.round(f * 100)}% of the way up`,
      readings: [
        { key: 'Tj', label: 'Coolant here (est.)', value: local, unit: '°C', digits: 1 },
        { key: 'Tjo', label: 'Coolant out', value: r.jacketOutletTempC, unit: '°C', digits: 1 },
        { key: 'Q', label: 'Heat removed', value: r.qJacketKW, unit: 'kW', digits: 0 },
      ],
      note: 'Coolant warms as it spirals up from the bottom inlet.',
    };
  }
  if (HEADSPACE_PARTS.has(hit.partId)) {
    return {
      title: 'Headspace',
      readings: [
        { key: 'P', label: 'Pressure', value: r.safety.vesselPressureBar, unit: 'bar', digits: 2 },
        { key: 'Tb', label: 'Bubble point', value: r.safety.bubblePointC, unit: '°C', digits: 1 },
      ],
      note: 'If the liquid passes its bubble point, pressure climbs and PSV-100 lifts.',
    };
  }
  if (DRIVE_PARTS.has(hit.partId)) {
    return {
      title: 'Agitator',
      readings: [
        { key: 'N', label: 'Speed', value: r.mixing.rpm, unit: 'rpm', digits: 0 },
        { key: 'Pw', label: 'Shaft power', value: r.mixing.shaftPowerKW, unit: 'kW', digits: 2 },
        { key: 'tb', label: 'Blend time', value: r.mixing.blendTime95Sec, unit: 's', digits: 1 },
      ],
      note: 'Blend time much shorter than the residence time is what makes the tank well mixed.',
    };
  }
  if (FEED_PARTS.has(hit.partId)) {
    return {
      title: 'Feed',
      readings: [
        { key: 'T', label: 'Feed temperature', value: inp.feedTempC, unit: '°C', digits: 1 },
        { key: 'C', label: 'PO in feed', value: inp.feedConcMolM3, unit: 'mol/m³', digits: 0 },
        { key: 'F', label: 'Feed flow', value: inp.feedFlowM3s * 1000, unit: 'L/s', digits: 2 },
      ],
      note: 'Cold feed is mixed into hot liquid within a few seconds.',
    };
  }
  if (PRODUCT_PARTS.has(hit.partId)) {
    return {
      title: 'Product outlet',
      readings: [
        { key: 'T', label: 'Temperature', value: r.tempC, unit: '°C', digits: 1 },
        { key: 'C', label: 'PO left', value: r.concMolM3, unit: 'mol/m³', digits: 0 },
        { key: 'X', label: 'Conversion', value: r.conversion * 100, unit: '%', digits: 1 },
      ],
      note: 'In a CSTR the outlet is the same as the tank contents.',
    };
  }

  // Inside the vessel: liquid below the fill line, vapour above.
  if (py > Y_LIQUID + 0.03) {
    return {
      title: 'Headspace',
      readings: [
        { key: 'P', label: 'Pressure', value: r.safety.vesselPressureBar, unit: 'bar', digits: 2 },
        { key: 'Tb', label: 'Bubble point', value: r.safety.bubblePointC, unit: '°C', digits: 1 },
      ],
      note: 'Above the liquid: nitrogen blanket and vapour.',
    };
  }
  const radial = Math.min(1, Math.hypot(px, pz) / R_VESSEL_IN);
  const hotspot = r.mixing.hotspotDeltaC;
  const wallWeight = Math.max(0, Math.min(1, (radial - 0.35) / 0.65));
  const localT = r.tempC + hotspot * wallWeight;
  const wellMixed = hotspot < 0.3;
  return {
    title: 'Reactor liquid',
    subtitle: wellMixed ? 'well mixed' : 'poorly mixed',
    readings: [
      { key: 'T', label: wellMixed ? 'Temperature' : 'Temperature here (est.)', value: localT, unit: '°C', digits: 1 },
      { key: 'C', label: 'PO left', value: r.concMolM3, unit: 'mol/m³', digits: 0 },
      { key: 'X', label: 'Conversion', value: r.conversion * 100, unit: '%', digits: 1 },
    ],
    note: wellMixed
      ? 'Probe anywhere in the liquid and you get the same values: that is what well mixed means.'
      : `Mixing is weak, so the wall zone runs up to ${hotspot.toFixed(1)} °C hotter than the core.`,
  };
}
