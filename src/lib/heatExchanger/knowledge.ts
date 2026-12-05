import componentsCatalogJson from '@/data/heat-exchanger/components.json';
import provenanceCatalogJson from '@/data/heat-exchanger/provenance.json';
import {
  buildHeatExchangerSpatialTargets,
  resolveSpatialAlias,
} from '@/lib/three/spatialRegistry';
import type { HeatExchanger3dState } from '@/lib/three/types';
import type {
  HeatExchangerResult,
  HxComponentRecord,
  HxComponentsCatalog,
  HxProvenanceCatalog,
  HxProvenanceEntry,
} from './schema';

const componentsCatalog = componentsCatalogJson as HxComponentsCatalog;
const provenanceCatalog = provenanceCatalogJson as HxProvenanceCatalog;

const PROVENANCE_BY_ID = new Map<string, HxProvenanceEntry>(
  provenanceCatalog.entries.map((entry) => [entry.id, entry]),
);

const DEFAULT_HX_TARGETS = buildHeatExchangerSpatialTargets();

export function normalizeHxComponentId(rawId: string): string {
  const trimmed = rawId.trim().toLowerCase();
  if (!trimmed) return trimmed;
  return resolveSpatialAlias(trimmed, DEFAULT_HX_TARGETS)?.id ?? trimmed;
}

export function resolveHxProvenanceEntries(ids: string[]): HxProvenanceEntry[] {
  const out: HxProvenanceEntry[] = [];
  for (const id of ids) {
    const found = PROVENANCE_BY_ID.get(id);
    if (found) out.push(found);
  }
  return out;
}

export function getHxProvenanceCatalog(): HxProvenanceCatalog {
  return provenanceCatalog;
}

export function resultToHx3dState(res: HeatExchangerResult): HeatExchanger3dState {
  const maxFlux = res.axialProfile.reduce((m, n) => Math.max(m, n.localFluxKWm2), 1);
  return {
    tHotInC: res.inputs.tHotInC,
    tHotOutC: res.tHotOutC,
    tColdInC: res.inputs.tColdInC,
    tColdOutC: res.tColdOutC,
    dutyMW: res.dutyMW,
    uOverall: res.uOverallWm2K,
    foulingFactor: res.inputs.foulingFactor,
    foulingSharePct: res.resistances.foulingPct,
    baffleCount: res.inputs.baffleCount,
    baffleCutPct: res.inputs.baffleCutPct,
    pluggedTubePct: res.inputs.pluggedTubePct,
    flowArrangement: res.inputs.flowArrangement,
    tubePasses: res.tubeSide.effectivePasses,
    vShellMs: res.bellDelaware.vShellMs,
    vTubeMs: res.tubeSide.vTubeMs,
    deltaPShellKPa: res.bellDelaware.deltaPShellKPa,
    deltaPTubeKPa: res.tubeSide.deltaPTubeKPa,
    bypassFraction: res.bellDelaware.bypassFraction,
    axialTempsHot: res.axialProfile.map((n) => n.tHotC),
    axialTempsCold: res.axialProfile.map((n) => n.tColdC),
    axialFluxNorm: res.axialProfile.map((n) => Math.max(0.05, Math.min(1, n.localFluxKWm2 / maxFlux))),
    warnings: res.warnings,
  };
}

function buildLiveTelemetry(
  id: string,
  solved?: HeatExchangerResult,
): Record<string, string | number | boolean> {
  if (!solved) return {};
  switch (id) {
    case 'shell':
      return {
        dutyMW: Number(solved.dutyMW.toFixed(3)),
        uOverallWm2K: Number(solved.uOverallWm2K.toFixed(1)),
        shellDpKPa: Number(solved.bellDelaware.deltaPShellKPa.toFixed(1)),
        reShell: Math.round(solved.bellDelaware.reShell),
        hoWm2K: Number(solved.bellDelaware.hoWm2K.toFixed(1)),
        tHotOutC: Number(solved.tHotOutC.toFixed(1)),
      };
    case 'bundle':
      return {
        activeTubes: solved.tubeSide.activeTubes,
        pluggedPct: Number(solved.inputs.pluggedTubePct.toFixed(0)),
        hiWm2K: Math.round(solved.tubeSide.hiWm2K),
        foulingPct: Number(solved.resistances.foulingPct.toFixed(1)),
        cleanlinessPct: Number(solved.foulingCleanlinessPct.toFixed(0)),
        vTubeMs: Number(solved.tubeSide.vTubeMs.toFixed(2)),
      };
    case 'baffles':
      return {
        baffleCount: solved.inputs.baffleCount,
        baffleCutPct: Number(solved.inputs.baffleCutPct.toFixed(0)),
        baffleSpacingMm: Math.round(solved.bellDelaware.baffleSpacingM * 1000),
        Jc: Number(solved.bellDelaware.Jc.toFixed(2)),
        Jb: Number(solved.bellDelaware.Jb.toFixed(2)),
        bypassPct: Number((solved.bellDelaware.bypassFraction * 100).toFixed(0)),
      };
    case 'bonnet':
    case 'rear_head':
      return {
        tubePasses: solved.tubeSide.effectivePasses,
        arrangement: solved.inputs.flowArrangement === 'co-current' ? 'Co-current' : 'Counter',
        ftFactor: Number(solved.ftCorrection.toFixed(3)),
        tubeDpKPa: Number(solved.tubeSide.deltaPTubeKPa.toFixed(1)),
        tubesPerPass: solved.tubeSide.tubesPerPass,
      };
    case 'tubesheet_front':
    case 'tubesheet_rear':
      return {
        activeTubes: solved.tubeSide.activeTubes,
        pluggedPct: Number(solved.inputs.pluggedTubePct.toFixed(0)),
        areaActiveM2: Number(solved.areaActiveM2.toFixed(1)),
        tubeDpKPa: Number(solved.tubeSide.deltaPTubeKPa.toFixed(1)),
      };
    case 'shell_inlet':
      return {
        tHotInC: Number(solved.inputs.tHotInC.toFixed(1)),
        mHotKgS: Number(solved.inputs.mHotKgS.toFixed(2)),
        shellFilmPct: Number(solved.resistances.shellFilmPct.toFixed(1)),
        vShellMs: Number(solved.bellDelaware.vShellMs.toFixed(2)),
      };
    case 'shell_outlet':
    case 'ti_201':
      return {
        tHotOutC: Number(solved.tHotOutC.toFixed(1)),
        targetMaxC: 70.0,
        dutyMW: Number(solved.dutyMW.toFixed(3)),
        lmtdC: Number(solved.lmtdCounterC.toFixed(1)),
        effectiveDtC: Number(solved.effectiveDeltaTC.toFixed(1)),
      };
    case 'tube_inlet':
      return {
        tColdInC: Number(solved.inputs.tColdInC.toFixed(1)),
        mColdKgS: Number(solved.inputs.mColdKgS.toFixed(2)),
        reTube: Math.round(solved.tubeSide.reTube),
        vTubeMs: Number(solved.tubeSide.vTubeMs.toFixed(2)),
      };
    case 'tube_outlet':
      return {
        tColdOutC: Number(solved.tColdOutC.toFixed(1)),
        mColdKgS: Number(solved.inputs.mColdKgS.toFixed(2)),
        tubeDpKPa: Number(solved.tubeSide.deltaPTubeKPa.toFixed(1)),
        effectivenessPct: Number((solved.effectiveness * 100).toFixed(1)),
      };
    case 'pi_201':
      return {
        shellDpKPa: Number(solved.bellDelaware.deltaPShellKPa.toFixed(1)),
        tubeDpKPa: Number(solved.tubeSide.deltaPTubeKPa.toFixed(1)),
        baffleSpacingMm: Math.round(solved.bellDelaware.baffleSpacingM * 1000),
        Jl: Number(solved.bellDelaware.Jl.toFixed(2)),
      };
    case 'bolts':
    case 'saddles':
      return {
        dutyMW: Number(solved.dutyMW.toFixed(3)),
        shellPressureBar: 4.0,
        tubePressureBar: 3.5,
      };
    default:
      return {};
  }
}

export function getHxComponentRecord(
  rawId: string | null,
  solved?: HeatExchangerResult,
): HxComponentRecord | null {
  if (!rawId) return null;
  const id = normalizeHxComponentId(rawId);
  const found = componentsCatalog.components.find((c) => c.id === id);
  if (!found) return null;
  return {
    ...found,
    liveValues: buildLiveTelemetry(found.id, solved),
  };
}

export function formatHxCalloutTelemetry(
  rawId: string | null,
  solved: HeatExchangerResult,
): Array<{ label: string; value: string; accent?: boolean }> {
  const id = normalizeHxComponentId(rawId ?? '');
  switch (id) {
    case 'bundle':
    case 'tubesheet_front':
    case 'tubesheet_rear':
      return [
        { label: 'Active Tubes', value: `${solved.tubeSide.activeTubes}/128` },
        { label: 'Fouling Rf', value: `${(solved.inputs.foulingFactor * 1e4).toFixed(1)}e-4`, accent: solved.resistances.foulingPct >= 30 },
        { label: 'Rf Share', value: `${solved.resistances.foulingPct.toFixed(0)}%`, accent: solved.resistances.foulingPct >= 30 },
        { label: 'hi', value: `${Math.round(solved.tubeSide.hiWm2K)} W/m²K` },
      ];
    case 'baffles':
      return [
        { label: 'Baffles Nb', value: `${solved.inputs.baffleCount}` },
        { label: 'Cut / Spacing', value: `${solved.inputs.baffleCutPct}% · ${Math.round(solved.bellDelaware.baffleSpacingM * 1000)} mm` },
        { label: 'Jc · Jb', value: `${solved.bellDelaware.Jc.toFixed(2)} · ${solved.bellDelaware.Jb.toFixed(2)}`, accent: solved.bellDelaware.Jb < 0.82 },
        { label: 'ho', value: `${solved.bellDelaware.hoWm2K.toFixed(0)} W/m²K` },
      ];
    case 'bonnet':
    case 'rear_head':
      return [
        { label: 'Passes', value: `${solved.tubeSide.effectivePasses} (${solved.inputs.flowArrangement === 'co-current' ? 'Co' : 'Counter'})` },
        { label: 'Ft Factor', value: solved.ftCorrection.toFixed(3), accent: solved.ftCorrection < 0.8 },
        { label: 'Tube ΔP', value: `${solved.tubeSide.deltaPTubeKPa.toFixed(1)} kPa`, accent: solved.tubeSide.deltaPTubeKPa > 35 },
      ];
    case 'shell_inlet':
      return [
        { label: 'Toluene In', value: `${solved.inputs.tHotInC.toFixed(1)} °C` },
        { label: 'Flow m_h', value: `${solved.inputs.mHotKgS.toFixed(1)} kg/s` },
        { label: 'vs', value: `${solved.bellDelaware.vShellMs.toFixed(2)} m/s` },
      ];
    case 'shell_outlet':
    case 'ti_201':
      return [
        { label: 'Toluene Out', value: `${solved.tHotOutC.toFixed(1)} °C`, accent: solved.tHotOutC > 70 },
        { label: 'Duty Q', value: `${solved.dutyMW.toFixed(2)} MW` },
        { label: 'Eff. ΔT', value: `${solved.effectiveDeltaTC.toFixed(1)} °C` },
      ];
    case 'tube_inlet':
    case 'tube_outlet':
      return [
        { label: 'CW In → Out', value: `${solved.inputs.tColdInC.toFixed(0)} → ${solved.tColdOutC.toFixed(1)} °C` },
        { label: 'v_t', value: `${solved.tubeSide.vTubeMs.toFixed(2)} m/s` },
        { label: 'Re_t', value: `${Math.round(solved.tubeSide.reTube)}` },
        { label: 'Tube ΔP', value: `${solved.tubeSide.deltaPTubeKPa.toFixed(1)} kPa`, accent: solved.tubeSide.deltaPTubeKPa > 35 },
      ];
    default:
      return [
        { label: 'Duty Q', value: `${solved.dutyMW.toFixed(2)} MW` },
        { label: 'U_o', value: `${solved.uOverallWm2K.toFixed(0)} W/m²K` },
        { label: 'T_h,out', value: `${solved.tHotOutC.toFixed(1)} °C`, accent: solved.tHotOutC > 70 },
        { label: 'ΔPs / ΔPt', value: `${solved.bellDelaware.deltaPShellKPa.toFixed(1)} / ${solved.tubeSide.deltaPTubeKPa.toFixed(1)} kPa` },
      ];
  }
}
