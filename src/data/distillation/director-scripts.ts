import type { DirectorBeat, DirectorScript } from '@/lib/arena/directorTypes';
import type { GibbsDemoBeatAction } from '@/lib/distillation/gibbs';
import {
  BASELINE_INPUT,
  type DistillationInput,
  type DistillationResult,
} from '@/lib/distillation/schema';

export type DistillationDirectorBeat = DirectorBeat<DistillationInput, DistillationResult>;
export type DistillationDirectorScript = DirectorScript<DistillationInput, DistillationResult>;

export const DISTILLATION_DIRECTOR_SCRIPTS: DistillationDirectorScript[] = [
  {
    id: 'ch_01_anatomy',
    chapterIndex: 0,
    title: 'Anatomy of a Sieve-Tray Column',
    source: 'guide',
    beats: [
      {
        id: 'beat_01_cutaway',
        title: 'Inside Tower T-101',
        audioKey: 'ch_01_anatomy/beat_01_cutaway',
        targetPartId: 'tower_shell',
        cameraPreset: 'overview',
        viewMode: 'overview',
        shellMode: 'cutaway',
        colorMode: 'composition',
        overlays: { flowPath: true, heatPath: false, explode: 0 },
        workbenchTab: 'operate',
        inputPatch: { ...BASELINE_INPUT },
        buildNarration: ({ result }) =>
          `Look inside tower T-101 across ${result.inputs.stages - 1} perforated sieve trays separating benzene and toluene at ${(result.xD * 100).toFixed(1)}% overhead purity.`,
      },
      {
        id: 'beat_02_reboiler',
        title: 'Kettle Reboiler Boilup',
        audioKey: 'ch_01_anatomy/beat_02_reboiler',
        targetPartId: 'reboiler',
        viewMode: 'ghost',
        shellMode: 'cutaway',
        colorMode: 'composition',
        overlays: { flowPath: true, heatPath: true, explode: 0 },
        buildNarration: ({ result }) =>
          `Down in kettle reboiler E-103, ${result.QrMW.toFixed(2)} MW of steam heat boils up ${result.Vbar.toFixed(0)} kmol/h of stripping vapor.`,
      },
      {
        id: 'beat_03_trays',
        title: 'Counter-Current Sieve Decks',
        audioKey: 'ch_01_anatomy/beat_03_trays',
        targetPartId: 'tray_07',
        viewMode: 'callout',
        shellMode: 'cutaway',
        colorMode: 'composition',
        overlays: { flowPath: false, heatPath: false, explode: 0 },
        buildNarration: ({ result }) =>
          `Rising vapor bubbles effervesce upward through each perforated deck while ${(result.L).toFixed(0)} kmol/h of cooler liquid cascades down alternating downcomers.`,
      },
      {
        id: 'beat_04_condenser',
        title: 'Overhead Condenser & Reflux',
        audioKey: 'ch_01_anatomy/beat_04_condenser',
        targetPartId: 'reflux_drum',
        viewMode: 'ghost',
        shellMode: 'cutaway',
        colorMode: 'composition',
        overlays: { flowPath: true, heatPath: true, explode: 0 },
        buildNarration: ({ result }) =>
          `Overhead condenser E-102 removes ${result.QcMW.toFixed(2)} MW, and drum V-101 splits condensate between distillate D and liquid reflux L.`,
      },
    ],
  },
  {
    id: 'ch_02_vle_mccabe',
    chapterIndex: 1,
    title: 'VLE & Reading McCabe–Thiele',
    source: 'guide',
    beats: [
      {
        id: 'beat_01_diagram',
        title: 'Equilibrium Curve & Alpha',
        audioKey: 'ch_02_vle_mccabe/beat_01_diagram',
        targetPartId: 'tray_07',
        cameraPreset: 'trays',
        viewMode: 'callout',
        shellMode: 'cutaway',
        colorMode: 'composition',
        overlays: { flowPath: false, heatPath: false, explode: 0 },
        workbenchTab: 'mccabe',
        inputPatch: { ...BASELINE_INPUT },
        buildNarration: ({ result }) =>
          `With relative volatility alpha = ${result.alpha.toFixed(2)}, every step on McCabe–Thiele links one physical tray's vapor and liquid compositions.`,
      },
      {
        id: 'beat_02_top_tray',
        title: 'Rectifying Enrichment at Tray 1',
        audioKey: 'ch_02_vle_mccabe/beat_02_top_tray',
        targetPartId: 'tray_01',
        viewMode: 'callout',
        shellMode: 'cutaway',
        colorMode: 'composition',
        overlays: { flowPath: true, heatPath: false, explode: 0 },
        workbenchTab: 'mccabe',
        buildNarration: ({ result }) =>
          `Near the top on tray_01, liquid reaches ${((result.stages[0]?.x ?? result.xD) * 100).toFixed(1)}% benzene just before total condenser E-102 delivers ${(result.xD * 100).toFixed(1)}% distillate.`,
      },
      {
        id: 'beat_03_fanout',
        title: '14-Stage Stripping Staircase',
        audioKey: 'ch_02_vle_mccabe/beat_03_fanout',
        targetPartId: 'reboiler',
        viewMode: 'overview',
        cameraPreset: 'trays',
        shellMode: 'cutaway',
        colorMode: 'composition',
        overlays: { flowPath: false, heatPath: false, explode: 0.35 },
        workbenchTab: 'mccabe',
        buildNarration: ({ result }) =>
          `Below feed tray ${result.inputs.feedStage}, stripping steps carry benzene down to ${(result.xB * 100).toFixed(2)}% bottoms leaving partial reboiler E-103.`,
      },
    ],
  },
  {
    id: 'ch_03_reflux_energy',
    chapterIndex: 2,
    title: 'Reflux Ratio vs. Energy Duty',
    source: 'guide',
    beats: [
      {
        id: 'beat_01_valve',
        title: 'Reflux Control Valve LV-101',
        audioKey: 'ch_03_reflux_energy/beat_01_valve',
        targetPartId: 'reflux_valve',
        viewMode: 'ghost',
        shellMode: 'cutaway',
        colorMode: 'temperature',
        overlays: { flowPath: false, heatPath: true, explode: 0 },
        workbenchTab: 'operate',
        inputPatch: { ...BASELINE_INPUT },
        pinBaselineBeforePatch: true,
        buildNarration: ({ result }) =>
          `At baseline reflux ratio R = ${result.inputs.refluxRatio.toFixed(2)}, valve LV-101 returns ${result.L.toFixed(0)} kmol/h for ${(result.xD * 100).toFixed(1)}% benzene at ${result.QrMW.toFixed(2)} MW steam duty.`,
      },
      {
        id: 'beat_02_raise_reflux',
        title: 'Steeping Reflux to R = 3.80',
        audioKey: 'ch_03_reflux_energy/beat_02_raise_reflux',
        targetPartId: 'condenser',
        viewMode: 'callout',
        shellMode: 'cutaway',
        colorMode: 'temperature',
        overlays: { flowPath: true, heatPath: true, explode: 0 },
        workbenchTab: 'operate',
        pinBaselineBeforePatch: true,
        inputPatch: { refluxRatio: 3.8 },
        buildNarration: ({ result }) =>
          `Opening reflux to R = ${result.inputs.refluxRatio.toFixed(2)} boosts overhead purity to ${(result.xD * 100).toFixed(1)}% and drops bottoms impurity to ${(result.xB * 100).toFixed(2)}%.`,
      },
      {
        id: 'beat_03_duty_bill',
        title: 'Reboiler & Condenser Energy Bill',
        audioKey: 'ch_03_reflux_energy/beat_03_duty_bill',
        targetPartId: 'reboiler',
        viewMode: 'ghost',
        shellMode: 'cutaway',
        colorMode: 'temperature',
        overlays: { flowPath: false, heatPath: true, explode: 0 },
        workbenchTab: 'operate',
        buildNarration: ({ result }) =>
          `Extra reflux is never free: reboiler steam duty jumped to ${result.QrMW.toFixed(2)} MW and condenser duty hit ${result.QcMW.toFixed(2)} MW.`,
      },
      {
        id: 'beat_04_mccabe_slope',
        title: 'Rectifying Slope Shift on x–y',
        audioKey: 'ch_03_reflux_energy/beat_04_mccabe_slope',
        targetPartId: 'reflux_drum',
        viewMode: 'callout',
        shellMode: 'cutaway',
        colorMode: 'composition',
        overlays: { flowPath: true, heatPath: false, explode: 0 },
        workbenchTab: 'mccabe',
        buildNarration: ({ result }) =>
          `On McCabe–Thiele, higher reflux pulled the rectifying line toward the diagonal, reaching ${(result.xD * 100).toFixed(1)}% across the exact same 14 stages.`,
      },
    ],
  },
  {
    id: 'ch_04_feed_quality',
    chapterIndex: 3,
    title: 'Feed Thermal Quality (q) & Stage Placement',
    source: 'guide',
    beats: [
      {
        id: 'beat_01_preheater',
        title: 'Inline Feed Preheater E-101',
        audioKey: 'ch_04_feed_quality/beat_01_preheater',
        targetPartId: 'feed_preheater',
        viewMode: 'ghost',
        shellMode: 'cutaway',
        colorMode: 'temperature',
        overlays: { flowPath: true, heatPath: false, explode: 0 },
        workbenchTab: 'operate',
        inputPatch: { ...BASELINE_INPUT },
        buildNarration: ({ result }) =>
          `Inline preheater E-101 warms feed to ${result.inputs.feedTempC.toFixed(0)} °C before sparger F-101, setting thermal quality q = ${result.q.toFixed(2)}.`,
      },
      {
        id: 'beat_02_cold_feed',
        title: 'Subcooled Liquid Pour (35 °C)',
        audioKey: 'ch_04_feed_quality/beat_02_cold_feed',
        targetPartId: 'feed_nozzle',
        viewMode: 'callout',
        shellMode: 'glass',
        colorMode: 'temperature',
        overlays: { flowPath: false, heatPath: true, explode: 0 },
        workbenchTab: 'operate',
        inputPatch: { feedTempC: 35, feedStage: 7 },
        buildNarration: ({ result }) =>
          `Cooling feed to 35 °C lifts q to ${result.q.toFixed(2)}: cold liquid dumps downward off F-101 and drives reboiler duty up to ${result.QrMW.toFixed(2)} MW.`,
      },
      {
        id: 'beat_03_hot_vapor_feed',
        title: 'Vaporized Flash at F-101 (145 °C)',
        audioKey: 'ch_04_feed_quality/beat_03_hot_vapor_feed',
        targetPartId: 'feed_nozzle',
        viewMode: 'callout',
        shellMode: 'glass',
        colorMode: 'temperature',
        overlays: { flowPath: true, heatPath: false, explode: 0 },
        workbenchTab: 'operate',
        inputPatch: { feedTempC: 145, feedStage: 7 },
        buildNarration: ({ result }) =>
          `Overheating feed to 145 °C flashes vapor straight upward out of F-101 at q = ${result.q.toFixed(2)}, cutting reboiler duty to ${result.QrMW.toFixed(2)} MW.`,
      },
      {
        id: 'beat_04_optimal_restore',
        title: 'Balanced Design Feed (103 °C)',
        audioKey: 'ch_04_feed_quality/beat_04_optimal_restore',
        targetPartId: 'tray_07',
        viewMode: 'callout',
        shellMode: 'cutaway',
        colorMode: 'composition',
        overlays: { flowPath: false, heatPath: false, explode: 0 },
        workbenchTab: 'mccabe',
        inputPatch: { feedTempC: 103, feedStage: 7 },
        buildNarration: ({ result }) =>
          `Restoring 103 °C onto optimal stage ${result.optimalFeedStage} aligns the q-line with the operating switch at ${(result.xD * 100).toFixed(1)}% distillate purity.`,
      },
    ],
  },
  {
    id: 'ch_05_boundaries',
    chapterIndex: 4,
    title: 'Mass-Balance Ceilings & Model Boundaries',
    source: 'guide',
    beats: [
      {
        id: 'beat_01_lean_feed',
        title: 'Component Conservation Ceiling',
        audioKey: 'ch_05_boundaries/beat_01_lean_feed',
        targetPartId: 'distillate_valve',
        viewMode: 'ghost',
        shellMode: 'cutaway',
        colorMode: 'composition',
        overlays: { flowPath: true, heatPath: false, explode: 0 },
        workbenchTab: 'operate',
        inputPatch: { ...BASELINE_INPUT, zFeed: 0.32, distillateFrac: 0.455 },
        buildNarration: ({ result }) =>
          `Drop feed benzene zF to 32% while still drawing D/F = 0.455 overhead, and distillate purity falls to ${(result.xD * 100).toFixed(1)}%.`,
      },
      {
        id: 'beat_02_max_reflux_wall',
        title: 'Why Reflux Hits a Wall',
        audioKey: 'ch_05_boundaries/beat_02_max_reflux_wall',
        targetPartId: 'tower_shell',
        cameraPreset: 'overview',
        viewMode: 'overview',
        shellMode: 'cutaway',
        colorMode: 'composition',
        overlays: { flowPath: false, heatPath: true, explode: 0 },
        workbenchTab: 'operate',
        inputPatch: { refluxRatio: 6.0 },
        buildNarration: ({ result }) =>
          `Cranking reflux to R = 6.00 still stalls at ${(result.xD * 100).toFixed(1)}% because overall mass balance caps xD at ${(result.xDMaxMassBalance * 100).toFixed(1)}%.`,
      },
      {
        id: 'beat_03_scope_boundaries',
        title: 'Explicit Model Scope & Sources',
        audioKey: 'ch_05_boundaries/beat_03_scope_boundaries',
        targetPartId: 'reboiler',
        viewMode: 'callout',
        shellMode: 'cutaway',
        colorMode: 'composition',
        overlays: { flowPath: false, heatPath: false, explode: 0 },
        workbenchTab: 'provenance',
        inputPatch: { ...BASELINE_INPUT },
        buildNarration: () =>
          `ProcessX couples steady-state Peng–Robinson VLE and Fair/Eduljee hydraulics, while explicitly excluding dynamic PID holdup, 3D CFD, azeotropes, and multicomponent MESH.`,
      },
    ],
  },
  {
    id: 'ch_06_hydraulics',
    chapterIndex: 5,
    title: 'Tray Hydraulics: Flooding & Weeping Live',
    source: 'guide',
    beats: [
      {
        id: 'beat_01_safe_window',
        title: 'Safe Hydraulic Window',
        audioKey: 'ch_06_hydraulics/beat_01_safe_window',
        targetPartId: 'tray_07',
        cameraPreset: 'trays',
        viewMode: 'callout',
        shellMode: 'cutaway',
        colorMode: 'composition',
        overlays: { flowPath: false, heatPath: false, explode: 0 },
        workbenchTab: 'hydraulics',
        inputPatch: { ...BASELINE_INPUT },
        buildNarration: ({ result }) =>
          `At baseline, trays operate at ${(result.hydraulics.maxJetFloodFrac * 100).toFixed(0)}% Fair flood and ${result.hydraulics.maxWeepRatio.toFixed(2)}× weep ratio inside the green window at ${(result.hydraulics.effectiveEfficiency * 100).toFixed(0)}% efficiency.`,
      },
      {
        id: 'beat_02_flooding',
        title: 'Jet Flood & Downcomer Backup',
        audioKey: 'ch_06_hydraulics/beat_02_flooding',
        targetPartId: 'tray_09',
        cameraPreset: 'trays',
        viewMode: 'callout',
        shellMode: 'cutaway',
        colorMode: 'composition',
        overlays: { flowPath: false, heatPath: false, explode: 0 },
        workbenchTab: 'hydraulics',
        inputPatch: { feedFlow: 820, refluxRatio: 3.2 },
        buildNarration: ({ result }) =>
          `Pushing feed to 820 kmol/h and R = 3.20 drives stripping flood to ${(result.hydraulics.maxJetFloodFrac * 100).toFixed(0)}%: orange downcomers back up, froth swells, and purity collapses to ${(result.xD * 100).toFixed(1)}%.`,
      },
      {
        id: 'beat_03_weeping',
        title: 'Low-Turndown Sieve Weeping',
        audioKey: 'ch_06_hydraulics/beat_03_weeping',
        targetPartId: 'tray_10',
        cameraPreset: 'trays',
        viewMode: 'callout',
        shellMode: 'cutaway',
        colorMode: 'composition',
        overlays: { flowPath: false, heatPath: false, explode: 0 },
        workbenchTab: 'hydraulics',
        inputPatch: { feedFlow: 210, refluxRatio: 1.6 },
        buildNarration: ({ result }) =>
          `Cutting feed to 210 kmol/h at low R = 1.60 drops hole vapor below Eduljee's limit (${result.hydraulics.maxWeepRatio.toFixed(2)}× weep): liquid rains under decks and purity drops to ${(result.xD * 100).toFixed(1)}%.`,
      },
      {
        id: 'beat_04_turndown_rescue',
        title: 'Sealing Trays with Recycle',
        audioKey: 'ch_06_hydraulics/beat_04_turndown_rescue',
        targetPartId: 'reflux_valve',
        cameraPreset: 'trays',
        viewMode: 'callout',
        shellMode: 'cutaway',
        colorMode: 'composition',
        overlays: { flowPath: false, heatPath: false, explode: 0 },
        workbenchTab: 'hydraulics',
        inputPatch: { feedFlow: 210, refluxRatio: 4.6 },
        buildNarration: ({ result }) =>
          `Raising internal reflux to R = 4.60 boosts hole velocity back below 1.00× weep (${result.hydraulics.maxWeepRatio.toFixed(2)}×), sealing trays to ${(result.hydraulics.effectiveEfficiency * 100).toFixed(0)}% efficiency and ${(result.xD * 100).toFixed(1)}% purity.`,
      },
    ],
  },
];

export function getDirectorScriptForChapter(
  chapterId: string,
): DistillationDirectorScript | null {
  return DISTILLATION_DIRECTOR_SCRIPTS.find((s) => s.id === chapterId) ?? null;
}

export function buildLiveDemoScript(
  demoTitle: string,
  beats: GibbsDemoBeatAction[],
  startInput: DistillationInput,
): DistillationDirectorScript {
  const safeSlug = demoTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 32) || 'demo';

  let running: DistillationInput = { ...startInput };

  const mappedBeats: DistillationDirectorBeat[] = beats.map((b, idx) => {
    const patch = b.inputPatch ? { ...b.inputPatch } : undefined;
    if (patch) {
      running = { ...running, ...patch };
    }
    return {
      id: `demo_beat_${idx + 1}`,
      title: b.title || `Step ${idx + 1}`,
      targetPartId: b.targetPartId,
      cameraPreset: b.cameraPreset,
      viewMode: b.viewMode ?? (b.targetPartId ? 'callout' : 'overview'),
      shellMode: b.shellMode,
      colorMode: b.colorMode,
      overlays: {
        ...(b.flowPath !== undefined ? { flowPath: b.flowPath } : {}),
        ...(b.heatPath !== undefined ? { heatPath: b.heatPath } : {}),
        ...(b.explode !== undefined ? { explode: b.explode } : {}),
      },
      workbenchTab: b.workbenchTab,
      ...(patch ? { inputPatch: patch } : {}),
      buildNarration: () => b.narration,
    };
  });

  // Unused running suppressed cleanly in strict mode
  void running;

  return {
    id: `live_${safeSlug}_${Date.now()}`,
    title: demoTitle,
    source: 'live_demo',
    beats: mappedBeats,
  };
}
