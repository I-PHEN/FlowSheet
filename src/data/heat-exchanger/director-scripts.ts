import type { DirectorBeat, DirectorScript } from '@/lib/arena/directorTypes';
import type { HxGibbsDemoBeatAction } from '@/lib/heatExchanger/gibbs';
import {
  BASELINE_HX_INPUT,
  type HeatExchangerInput,
  type HeatExchangerResult,
} from '@/lib/heatExchanger/schema';

export type HxDirectorBeat = DirectorBeat<HeatExchangerInput, HeatExchangerResult>;
export type HxDirectorScript = DirectorScript<HeatExchangerInput, HeatExchangerResult>;

export const HX_DIRECTOR_SCRIPTS: HxDirectorScript[] = [
  {
    id: 'ch1_anatomy',
    chapterIndex: 0,
    title: 'TEMA-AES Exchanger Anatomy',
    source: 'guide',
    beats: [
      {
        id: 'beat_01_overview',
        title: 'Channel Head & Bolted Flange',
        audioKey: 'ch1_anatomy/beat_01_overview',
        targetPartId: 'bonnet',
        cameraPreset: 'bonnet',
        viewMode: 'callout',
        shellMode: 'cutaway',
        colorMode: 'realistic',
        overlays: { flowPath: false, heatPath: false, explode: 0.35 },
        workbenchTab: 'operate',
        inputPatch: { ...BASELINE_HX_INPUT },
        buildNarration: ({ result }) =>
          `Stage one unthreads eighteen alloy flange studs and slides the front channel bonnet forward, revealing the pass partition that routes ${result.tubeSide.effectivePasses}-pass cooling water at ${result.tubeSide.vTubeMs.toFixed(2)} meters per second.`,
      },
      {
        id: 'beat_02_shell_lift',
        title: 'Carbon Steel Shell & Baffle Staging',
        audioKey: 'ch1_anatomy/beat_02_shell_lift',
        targetPartId: 'shell',
        cameraPreset: 'teardown',
        viewMode: 'overview',
        shellMode: 'cutaway',
        colorMode: 'realistic',
        overlays: { flowPath: false, heatPath: false, explode: 0.7 },
        workbenchTab: 'operate',
        buildNarration: ({ result }) =>
          `Stage two lifts the 368-millimeter carbon steel shell barrel clear, exposing ${result.inputs.baffleCount} segmental baffles spaced every ${Math.round(result.bellDelaware.baffleSpacingM * 1000)} millimeters along the 4-meter span.`,
      },
      {
        id: 'beat_03_bundle_pull',
        title: 'Pull-Through C12200 Copper Bundle',
        audioKey: 'ch1_anatomy/beat_03_bundle_pull',
        targetPartId: 'bundle',
        cameraPreset: 'teardown',
        viewMode: 'callout',
        shellMode: 'cutaway',
        colorMode: 'realistic',
        overlays: { flowPath: false, heatPath: false, explode: 1.0 },
        workbenchTab: 'operate',
        buildNarration: ({ result }) =>
          `Stage three pulls all ${result.tubeSide.activeTubes} copper tubes and floating rear tubesheet free of the shell, giving maintenance full access for turnaround hydro-blasting and ${result.areaActiveM2.toFixed(1)} square meters of heat transfer area.`,
      },
    ],
  },
  {
    id: 'ch2_lmtd_ntu',
    chapterIndex: 1,
    title: 'Counter-Current, Co-Current & Ft',
    source: 'guide',
    beats: [
      {
        id: 'beat_01_counter_2pass',
        title: '2-Pass TEMA-E Temperature Cross',
        audioKey: 'ch2_lmtd_ntu/beat_01_counter_2pass',
        targetPartId: 'bonnet',
        cameraPreset: 'overview',
        viewMode: 'overview',
        shellMode: 'glass',
        colorMode: 'temperature',
        overlays: { flowPath: true, heatPath: true, explode: 0 },
        workbenchTab: 'profile',
        inputPatch: {
          ...BASELINE_HX_INPUT,
          flowArrangement: 'counter-current',
          tubePasses: 2,
        },
        buildNarration: ({ result }) =>
          `In 2-pass counter-current service, E-100 cools toluene from ${result.inputs.tHotInC.toFixed(0)} down to ${result.tHotOutC.toFixed(1)} °C, transferring ${result.dutyMW.toFixed(2)} megawatts with a Bowman Ft factor of ${result.ftCorrection.toFixed(3)}.`,
      },
      {
        id: 'beat_02_cocurrent_pinch',
        title: 'Equilibrium Pinch in Co-Current Flow',
        audioKey: 'ch2_lmtd_ntu/beat_02_cocurrent_pinch',
        targetPartId: 'shell_outlet',
        cameraPreset: 'overview',
        viewMode: 'callout',
        shellMode: 'glass',
        colorMode: 'temperature',
        overlays: { flowPath: true, heatPath: true, explode: 0 },
        workbenchTab: 'profile',
        inputPatch: {
          mHotKgS: 7.2,
          mColdKgS: 6.8,
          flowArrangement: 'co-current',
          tubePasses: 1,
        },
        buildNarration: ({ result }) =>
          `Reversing cooling water into co-current parallel flow pinches both streams toward ${result.tColdOutC.toFixed(1)} °C at the right end, forcing toluene off-spec to ${result.tHotOutC.toFixed(1)} °C because cold and hot outlets can never cross.`,
      },
      {
        id: 'beat_03_counter_rescue',
        title: 'Counter-Current Temperature Cross Rescue',
        audioKey: 'ch2_lmtd_ntu/beat_03_counter_rescue',
        targetPartId: 'shell_outlet',
        cameraPreset: 'overview',
        viewMode: 'callout',
        shellMode: 'glass',
        colorMode: 'temperature',
        overlays: { flowPath: true, heatPath: true, explode: 0 },
        workbenchTab: 'profile',
        inputPatch: {
          mHotKgS: 7.2,
          mColdKgS: 6.8,
          flowArrangement: 'counter-current',
          tubePasses: 1,
        },
        buildNarration: ({ result }) =>
          `Flipping the piping back to 1-pass counter-current sets Ft = 1.000, bringing toluene back in spec at ${result.tHotOutC.toFixed(1)} °C as cold 25 °C water meets chilled toluene at the outlet.`,
      },
    ],
  },
  {
    id: 'ch3_bell_delaware',
    chapterIndex: 2,
    title: 'Bell–Delaware Baffle Hydrodynamics',
    source: 'guide',
    beats: [
      {
        id: 'beat_01_baffle_bypass',
        title: 'Wide Baffles & Bundle Bypass Leakage',
        audioKey: 'ch3_bell_delaware/beat_01_baffle_bypass',
        targetPartId: 'baffles',
        cameraPreset: 'baffles',
        viewMode: 'callout',
        shellMode: 'glass',
        colorMode: 'temperature',
        overlays: { flowPath: true, heatPath: false, explode: 0 },
        workbenchTab: 'hydraulics',
        inputPatch: {
          ...BASELINE_HX_INPUT,
          baffleCount: 3,
          baffleCutPct: 43,
        },
        buildNarration: ({ result }) =>
          `With only 3 baffles and a 43% cut, toluene sneaks around the outer bypass gap (Jb = ${result.bellDelaware.Jb.toFixed(2)}, Jc = ${result.bellDelaware.Jc.toFixed(2)}), collapsing ho to ${result.bellDelaware.hoWm2K.toFixed(0)} watts per square meter Kelvin and raising outlet temp to ${result.tHotOutC.toFixed(1)} °C.`,
      },
      {
        id: 'beat_02_optimal_baffles',
        title: 'Balanced 10-Baffle Cross-Flow',
        audioKey: 'ch3_bell_delaware/beat_02_optimal_baffles',
        targetPartId: 'baffles',
        cameraPreset: 'baffles',
        viewMode: 'callout',
        shellMode: 'glass',
        colorMode: 'temperature',
        overlays: { flowPath: true, heatPath: false, explode: 0 },
        workbenchTab: 'hydraulics',
        inputPatch: {
          ...BASELINE_HX_INPUT,
          baffleCount: 10,
          baffleCutPct: 25,
        },
        buildNarration: ({ result }) =>
          `Restoring 10 baffles at a 25% cut snaps toluene back into vigorous cross-flow across all tube rows, nearly tripling ho to ${result.bellDelaware.hoWm2K.toFixed(0)} and restoring ${result.tHotOutC.toFixed(1)} °C at just ${result.bellDelaware.deltaPShellKPa.toFixed(1)} kilopascals.`,
      },
      {
        id: 'beat_03_tight_dp',
        title: 'Tight-Spacing ΔP Penalty',
        audioKey: 'ch3_bell_delaware/beat_03_tight_dp',
        targetPartId: 'pi_201',
        cameraPreset: 'nozzles',
        viewMode: 'callout',
        shellMode: 'cutaway',
        colorMode: 'temperature',
        overlays: { flowPath: true, heatPath: false, explode: 0 },
        workbenchTab: 'hydraulics',
        inputPatch: {
          mHotKgS: 12.5,
          baffleCount: 14,
          baffleCutPct: 16,
        },
        buildNarration: ({ result }) =>
          `Cranking baffle count to 14 with a tight 16% cut at higher flow boosts shell velocity to ${result.bellDelaware.vShellMs.toFixed(2)} meters per second, surging shell ΔPs up to ${result.bellDelaware.deltaPShellKPa.toFixed(1)} kilopascals.`,
      },
    ],
  },
  {
    id: 'ch4_fouling_hydraulics',
    chapterIndex: 3,
    title: 'Fouling Resistance & Plugged Tubes',
    source: 'guide',
    beats: [
      {
        id: 'beat_01_mineral_scale',
        title: 'Scale Deposition Inside Copper Tubes',
        audioKey: 'ch4_fouling_hydraulics/beat_01_mineral_scale',
        targetPartId: 'bundle',
        cameraPreset: 'bundle',
        viewMode: 'callout',
        shellMode: 'cutaway',
        colorMode: 'fouling',
        overlays: { flowPath: false, heatPath: true, explode: 0.25 },
        workbenchTab: 'profile',
        inputPatch: {
          ...BASELINE_HX_INPUT,
          foulingFactor: 0.0016,
          pluggedTubePct: 0,
        },
        buildNarration: ({ result }) =>
          `Heavy cooling-water scale at Rf = 0.0016 creates ${result.resistances.foulingPct.toFixed(0)}% of total thermal resistance, halving Uo to ${result.uOverallWm2K.toFixed(0)} and pushing toluene off-spec to ${result.tHotOutC.toFixed(1)} °C with zero pressure-drop warning.`,
      },
      {
        id: 'beat_02_plugged_tubes',
        title: 'Plugged Tube Pass & Darcy ΔP Surge',
        audioKey: 'ch4_fouling_hydraulics/beat_02_plugged_tubes',
        targetPartId: 'tubesheet_front',
        cameraPreset: 'bonnet',
        viewMode: 'callout',
        shellMode: 'cutaway',
        colorMode: 'realistic',
        overlays: { flowPath: true, heatPath: false, explode: 0.32 },
        workbenchTab: 'hydraulics',
        inputPatch: {
          ...BASELINE_HX_INPUT,
          foulingFactor: 0.00015,
          pluggedTubePct: 52,
        },
        buildNarration: ({ result }) =>
          `Driving plugs into 52% of the copper tubes cuts area to ${result.tubeSide.activeTubes} active tubes and doubles water velocity to ${result.tubeSide.vTubeMs.toFixed(2)} meters per second, spiking Darcy tube ΔPt to ${result.tubeSide.deltaPTubeKPa.toFixed(1)} kilopascals.`,
      },
      {
        id: 'beat_03_clean_restore',
        title: 'Hydro-Blasted Clean Baseline',
        audioKey: 'ch4_fouling_hydraulics/beat_03_clean_restore',
        targetPartId: 'shell_outlet',
        cameraPreset: 'overview',
        viewMode: 'overview',
        shellMode: 'cutaway',
        colorMode: 'temperature',
        overlays: { flowPath: true, heatPath: true, explode: 0 },
        workbenchTab: 'operate',
        inputPatch: { ...BASELINE_HX_INPUT },
        buildNarration: ({ result }) =>
          `Clearing plugged tubes and hydro-blasting scale returns E-100 to ${result.foulingCleanlinessPct.toFixed(0)}% cleanliness, delivering ${result.dutyMW.toFixed(2)} megawatts and crisp ${result.tHotOutC.toFixed(1)} °C toluene discharge.`,
      },
    ],
  },
];

export function getHxDirectorScriptForChapter(chapterId: string): HxDirectorScript | null {
  return HX_DIRECTOR_SCRIPTS.find((s) => s.id === chapterId) ?? null;
}

export function buildHxLiveDemoScript(
  demoTitle: string,
  beats: HxGibbsDemoBeatAction[],
  startInput: HeatExchangerInput,
): HxDirectorScript {
  const safeSlug =
    demoTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 32) || 'demo';

  let running: HeatExchangerInput = { ...startInput };
  const mappedBeats: HxDirectorBeat[] = beats.map((b, idx) => {
    const patch = b.inputPatch ? { ...b.inputPatch } : undefined;
    if (patch) running = { ...running, ...patch };
    return {
      id: `hx_demo_beat_${idx + 1}`,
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

  void running;

  return {
    id: `hx_live_${safeSlug}_${Date.now()}`,
    title: demoTitle,
    source: 'live_demo',
    beats: mappedBeats,
  };
}
