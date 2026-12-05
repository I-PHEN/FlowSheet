import type { ProbeReading, ProbeSample, ProbeVolume, StageProbeHit } from '@/lib/three/probe';
import { TRAY_START_Y, TRAY_TOP_Y } from './presets';
import type { DistillationResult, StageState } from './schema';

/** The column shell as a probe volume (matches DistillationColumn: radius 0.48 m, skirt to top head). */
export const DISTILLATION_PROBE_VOLUME: ProbeVolume = {
  axis: 'y',
  center: [0, 0],
  radius: 0.5,
  range: [0.85, 5.3],
  partId: 'tower_shell',
};

const CONDENSER_PARTS = new Set(['condenser', 'cw_valve_in', 'cw_valve_out']);
const DRUM_PARTS = new Set(['reflux_drum', 'lg_101', 'reflux_pump', 'reflux_valve', 'distillate_valve', 'fi_101']);
const REBOILER_PARTS = new Set(['reboiler', 'lg_102', 'steam_valve', 'bottoms_valve', 'fi_102']);
const FEED_PARTS = new Set(['feed_pump', 'feed_valve']);

function stageReadings(st: StageState): ProbeReading[] {
  return [
    { key: 'T', label: 'Temperature', value: st.tempC, unit: '°C', digits: 1 },
    { key: 'x', label: 'Benzene in liquid', value: st.x * 100, unit: '%', digits: 1 },
    { key: 'y', label: 'Benzene in vapour', value: st.y * 100, unit: '%', digits: 1 },
    { key: 'P', label: 'Pressure', value: st.pressureBar, unit: 'bar', digits: 3 },
  ];
}

/** Tray height in the 3D model for a stage (1 = top tray), matching DistillationColumn. */
export function trayY(stageIndex: number, totalStages: number): number {
  const trayCount = Math.max(1, totalStages - 1);
  const spacing = (TRAY_TOP_Y - TRAY_START_Y) / Math.max(1, trayCount - 1);
  return TRAY_TOP_Y - (stageIndex - 1) * spacing;
}

function nearestTray(y: number, totalStages: number): number {
  const trayCount = Math.max(1, totalStages - 1);
  const spacing = (TRAY_TOP_Y - TRAY_START_Y) / Math.max(1, trayCount - 1);
  const idx = Math.round((TRAY_TOP_Y - y) / spacing);
  return Math.max(1, Math.min(trayCount, idx + 1));
}

export function sampleDistillationProbe(hit: StageProbeHit, r: DistillationResult): ProbeSample {
  const total = r.stages.length;
  const feedStage = r.inputs.feedStage;
  const [px, py, pz] = hit.point;

  if (CONDENSER_PARTS.has(hit.partId)) {
    return {
      title: 'Overhead condenser',
      readings: [
        { key: 'Q', label: 'Heat removed', value: r.QcMW, unit: 'MW', digits: 2 },
        { key: 'T', label: 'Top vapour', value: r.TtopC, unit: '°C', digits: 1 },
        { key: 'xD', label: 'Distillate purity', value: r.xD * 100, unit: '%', digits: 1 },
      ],
      note: 'All the vapour leaving the top tray condenses here.',
    };
  }
  if (DRUM_PARTS.has(hit.partId)) {
    return {
      title: 'Reflux drum',
      readings: [
        { key: 'xD', label: 'Distillate purity', value: r.xD * 100, unit: '%', digits: 1 },
        { key: 'R', label: 'Reflux ratio', value: r.inputs.refluxRatio, unit: '', digits: 2 },
        { key: 'D', label: 'Distillate', value: r.D, unit: 'kmol/h', digits: 0 },
      ],
      note: 'Part of this liquid goes back to the top tray as reflux; the rest is product.',
    };
  }
  if (REBOILER_PARTS.has(hit.partId)) {
    const bottom = r.stages[total - 1];
    return {
      title: 'Reboiler',
      readings: [
        { key: 'Q', label: 'Heat added', value: r.QrMW, unit: 'MW', digits: 2 },
        { key: 'T', label: 'Temperature', value: bottom?.tempC ?? r.TbotC, unit: '°C', digits: 1 },
        { key: 'x', label: 'Benzene in liquid', value: r.xB * 100, unit: '%', digits: 2 },
      ],
      note: 'The hottest point in the column: boiling the bottoms makes the vapour that drives separation.',
    };
  }
  if (FEED_PARTS.has(hit.partId)) {
    return {
      title: 'Feed',
      readings: [
        { key: 'F', label: 'Feed flow', value: r.inputs.feedFlow, unit: 'kmol/h', digits: 0 },
        { key: 'x', label: 'Benzene in feed', value: r.inputs.zFeed * 100, unit: '%', digits: 1 },
        { key: 'T', label: 'Temperature', value: r.inputs.feedTempC, unit: '°C', digits: 1 },
      ],
      note: `Enters on tray ${feedStage}, where the column's composition is closest to the feed.`,
    };
  }

  // Column shell or a tray: read the tray at this height.
  let stage: number;
  const trayMatch = hit.partId.match(/^tray_(\d+)$/);
  if (trayMatch) {
    stage = Math.max(1, Math.min(total - 1, Number(trayMatch[1])));
  } else {
    stage = nearestTray(py, total);
  }
  const st = r.stages[stage - 1];
  if (!st) {
    return { title: 'Column T-101', readings: [] };
  }
  const section = stage === feedStage ? 'feed tray' : st.section === 'rectifying' ? 'rectifying' : 'stripping';
  const snapY = trayY(stage, total);
  const radial = Math.hypot(px, pz);
  const scale = radial > 1e-3 ? Math.min(1, 0.5 / radial) : 1;
  return {
    title: `Tray ${stage}`,
    subtitle: section,
    readings: stageReadings(st),
    note:
      stage === 1
        ? 'Top tray: richest in benzene, coolest in the column.'
        : stage === total - 1
          ? 'Bottom tray: mostly toluene, close to the reboiler temperature.'
          : 'Each tray down is hotter and leaner in benzene.',
    snapTo: [px * scale, snapY, pz * scale],
  };
}
