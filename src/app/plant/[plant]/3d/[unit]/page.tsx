'use client';

/**
 * /plant/[plant]/3d/[unit] — full-bleed educational 3D equipment viewer.
 *
 * Features:
 * - Assembled / Cutaway / Borosilicate Glass shell modes
 * - Realistic / Composition / Temperature colormaps (Distillation Assembly)
 * - Smooth camera preset rail (Overview, Tray Close-Up, Feed Stage, Condenser & Reflux, Reboiler)
 * - Direct click-to-inspect 3D hardware assemblies with textbook governing equations
 * - Locked 60 FPS Live Distillation operating sliders via deferred physics updates
 */

import { Suspense, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  Box,
  ChevronDown,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { C } from '@/lib/design/tokens';
import { ThemeToggle } from '@/components/ThemeToggle';
import { AmbientBackground } from '@/components/ui/ambient-background';
import { DISTILL_BASE, distillModel, type DistillSpec } from '@/lib/plants/distillation';
import { getPlant } from '@/lib/projects/store';
import {
  modelForKind,
  resolveUnit3d,
  resolveUnit3dFromRecord,
  type Resolved3dTarget,
} from '@/lib/three/registry';
import {
  DISTILLATION_PARTS,
  getDistillationPresets,
} from '@/components/three/models/DistillationColumn';
import {
  SHELL_AND_TUBE_PARTS,
  SHELL_AND_TUBE_PRESETS,
} from '@/components/three/models/ShellAndTube';
import {
  OrionDirector3D,
  type OrionDirectorHandle,
  type OrionGuideSyncState,
} from '@/components/three/OrionDirector3D';
import { StageLoader } from '@/components/three/StageLoader';
import type { Orion3dActions } from '@/lib/three/orion3d';
import type {
  ColorMode3D,
  Distill3dState,
  EquipmentPart3D,
  ShellMode,
} from '@/lib/three/types';

const ModelStage = dynamic(() => import('@/components/three/ModelStage'), {
  ssr: false,
  loading: () => <StageLoader visible label="Loading 3D model..." />,
});

function numParam(
  sp: URLSearchParams,
  key: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const raw = sp.get(key);
  if (raw == null) return fallback;
  const v = Number(raw);
  if (!Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

function parseInitialSpec(sp: URLSearchParams): DistillSpec {
  const stages = Math.round(numParam(sp, 'stages', DISTILL_BASE.stages, 6, 20));
  const feedStage = Math.round(
    numParam(sp, 'feedStage', DISTILL_BASE.feedStage, 2, Math.max(2, stages - 1)),
  );
  return {
    ...DISTILL_BASE,
    reflux: numParam(sp, 'reflux', DISTILL_BASE.reflux, 0.4, 6.0),
    stages,
    feedStage,
    heaterT: numParam(sp, 'heaterT', DISTILL_BASE.heaterT, 25, 160),
    zBenzene: numParam(sp, 'zBenzene', DISTILL_BASE.zBenzene, 0.25, 0.65),
    xD: numParam(sp, 'xD', DISTILL_BASE.xD, 0.9, 0.995),
    feedFlow: numParam(sp, 'feedFlow', DISTILL_BASE.feedFlow, 100, 1200),
  };
}

function ViewerSlider({
  label,
  value,
  unit,
  min,
  max,
  step,
  fmt,
  onChange,
}: {
  label: string;
  value: number;
  unit: string;
  min: number;
  max: number;
  step: number;
  fmt: (v: number) => string;
  onChange: (v: number) => void;
}) {
  const pct = ((value - min) / Math.max(1e-9, max - min)) * 100;
  return (
    <div>
      <div className="flex items-baseline justify-between text-[11.5px]">
        <span className="font-semibold" style={{ color: C.ink }}>
          {label}
        </span>
        <span className="font-mono font-bold" style={{ color: C.ink }}>
          {fmt(value)}{' '}
          <span className="text-[10px] font-normal" style={{ color: C.inkSoft }}>
            {unit}
          </span>
        </span>
      </div>
      <input
        type="range"
        className="op-slider mt-1"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))}
        style={
          {
            '--op-fill': `linear-gradient(to right, var(--fs-ink) 0%, var(--fs-ink) ${pct}%, var(--fs-band-line) ${pct}%, var(--fs-band-line) 100%)`,
          } as React.CSSProperties
        }
      />
    </div>
  );
}

function Unit3dContent() {
  const params = useParams<{ plant: string; unit: string }>();
  const searchParams = useSearchParams();

  const plantId = params?.plant ?? '';
  const unitId = params?.unit ?? '';
  const qKind = searchParams.get('kind');
  const qTag = searchParams.get('tag');
  const qName = searchParams.get('name');
  const isSavedRoute = plantId.startsWith('p-');
  const routeKey = `${plantId}::${unitId}`;

  const staticResolved = useMemo(
    () => resolveUnit3d(plantId, unitId, { kind: qKind, tag: qTag, name: qName }),
    [plantId, unitId, qKind, qTag, qName],
  );
  const [savedFetch, setSavedFetch] = useState<{
    key: string;
    hit: { target: Resolved3dTarget; distillSpec: Partial<DistillSpec> | null } | null;
  } | null>(null);

  const savedMatch = isSavedRoute && savedFetch?.key === routeKey ? savedFetch : null;
  const loadingSaved = isSavedRoute && savedMatch === null;
  const resolved = savedMatch?.hit?.target ?? (isSavedRoute && !qKind ? null : staticResolved);

  const isDistillAssembly = resolved?.model?.component === 'distillation-column';
  const [orionGuideState, setOrionGuideState] = useState<OrionGuideSyncState>({
    liveMode: false,
    mode: 'idle',
    focusPart: null,
  });
  const isLiveMode = orionGuideState.liveMode;

  const [spec, setSpec] = useState<DistillSpec>(() => parseInitialSpec(searchParams));

  useEffect(() => {
    if (!isSavedRoute) return;
    const savedId = plantId.slice(2);
    let alive = true;
    void getPlant(savedId).then((rec) => {
      if (!alive) return;
      if (rec) {
        const hit = resolveUnit3dFromRecord(rec, unitId);
        setSavedFetch({ key: routeKey, hit });
        if (hit?.distillSpec) {
          const urlOverrides: Partial<DistillSpec> = {};
          const parsedFromUrl = parseInitialSpec(searchParams);
          for (const key of [
            'reflux',
            'stages',
            'feedStage',
            'heaterT',
            'zBenzene',
            'xD',
            'feedFlow',
          ] as const) {
            if (searchParams.get(key) != null) {
              urlOverrides[key] = parsedFromUrl[key];
            }
          }
          setSpec((prev) => {
            const next = { ...prev, ...hit.distillSpec, ...urlOverrides };
            next.stages = Math.max(6, Math.min(20, Math.round(next.stages)));
            next.feedStage = Math.max(2, Math.min(next.stages - 1, Math.round(next.feedStage)));
            return next;
          });
        }
      } else {
        setSavedFetch({ key: routeKey, hit: null });
      }
    });
    return () => {
      alive = false;
    };
  }, [isSavedRoute, plantId, unitId, routeKey, searchParams]);
  const deferredSpec = useDeferredValue(spec);
  const [shellMode, setShellMode] = useState<ShellMode>('cutaway');
  const [colorMode, setColorMode] = useState<ColorMode3D>('composition');
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [highlightedPartId, setHighlightedPartId] = useState<string | null>(null);
  const [orionActive, setOrionActive] = useState(false);
  const [activePresetId, setActivePresetId] = useState<string>(
    resolved?.initialPresetId ?? 'overview',
  );
  const [infoOpen, setInfoOpen] = useState(true);
  const [slidersOpen, setSlidersOpen] = useState(false);
  const orionRef = useRef<OrionDirectorHandle>(null);

  const handleOrionActions = useCallback(
    (actions: Orion3dActions) => {
      if (actions.cameraPreset) setActivePresetId(actions.cameraPreset);
      if (actions.shellMode) setShellMode(actions.shellMode);
      if (actions.colorMode && isDistillAssembly) setColorMode(actions.colorMode);
      if (actions.resetSpec && isDistillAssembly) {
        setSpec(DISTILL_BASE);
      } else if (actions.specPatch && isDistillAssembly) {
        setSpec((prev) => {
          const nextStages = actions.specPatch?.stages ?? prev.stages;
          const rawFeedStage = actions.specPatch?.feedStage ?? prev.feedStage;
          return {
            ...prev,
            ...actions.specPatch,
            stages: nextStages,
            feedStage: Math.max(2, Math.min(Math.round(nextStages) - 1, Math.round(rawFeedStage))),
          };
        });
      }
      if (typeof actions.openSliders === 'boolean' && isDistillAssembly) {
        setSlidersOpen(actions.openSliders);
      }
    },
    [isDistillAssembly],
  );

  const stageGuideProp = useMemo(
    () => ({
      visible:
        orionGuideState.liveMode ||
        orionGuideState.mode === 'speaking' ||
        orionGuideState.mode === 'thinking',
      mode: orionGuideState.mode,
      focusPart: orionGuideState.focusPart,
      onAvatarClick: () => orionRef.current?.interruptAndListen(),
    }),
    [orionGuideState],
  );

  // Solve distillation stages cleanly with deferred spec so slider drags stay locked at 60 FPS
  const colResult = useMemo(
    () => (isDistillAssembly ? distillModel(deferredSpec) : null),
    [isDistillAssembly, deferredSpec],
  );

  const distillState = useMemo<Distill3dState | undefined>(() => {
    if (!colResult) return undefined;
    return {
      stages: Math.round(deferredSpec.stages),
      feedStage: Math.min(Math.round(deferredSpec.stages) - 1, Math.round(deferredSpec.feedStage)),
      reflux: deferredSpec.reflux,
      rmin: colResult.Rmin,
      pinched: colResult.pinched,
      xD: colResult.xD,
      xB: colResult.xB,
      Vbar: colResult.Vbar,
      L: colResult.L,
      QcMW: colResult.QcKJh / 3.6e6,
      QrMW: colResult.QrKJh / 3.6e6,
      stageX: colResult.stageX,
      stageT: colResult.stageT,
      heaterTC: deferredSpec.heaterT,
      feedBenzene: deferredSpec.zBenzene,
    };
  }, [colResult, deferredSpec]);

  const modelComponent = resolved?.model?.component;

  const cameraPresets = useMemo(() => {
    if (modelComponent === 'distillation-column') {
      return getDistillationPresets(spec.feedStage, spec.stages);
    }
    if (modelComponent === 'shell-and-tube') {
      return SHELL_AND_TUBE_PRESETS;
    }
    return undefined;
  }, [modelComponent, spec.feedStage, spec.stages]);

  const parts: EquipmentPart3D[] | undefined =
    modelComponent === 'distillation-column'
      ? DISTILLATION_PARTS
      : modelComponent === 'shell-and-tube'
        ? SHELL_AND_TUBE_PARTS
        : undefined;

  const activePart = useMemo(
    () => parts?.find((p) => p.id === selectedPartId) ?? null,
    [parts, selectedPartId],
  );

  const handleSelectPart = (id: string | null) => {
    setSelectedPartId(id);
    if (id) {
      setInfoOpen(true);
      const part = parts?.find((p) => p.id === id);
      if (part?.presetId) setActivePresetId(part.presetId);
    }
  };

  // ---- compact floating corner title pill (leaves top-center 3D unobstructed)
  const cornerTitlePill = (
    <div className="glass pointer-events-auto inline-flex h-[42px] max-w-[min(360px,calc(100vw-88px))] items-center gap-2.5 rounded-full pl-1.5 pr-4">
      <Link
        href={resolved?.plant.home ?? '/'}
        aria-label="Back to the plant"
        className="focus-ring hover-band flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-[13px] font-bold"
        style={{ borderColor: C.glassBorder, color: C.textPrimary, backgroundColor: C.bgElevated }}
      >
        ←
      </Link>
      <div className="truncate text-[13.5px] font-bold leading-tight" style={{ color: C.textPrimary }}>
        {resolved ? `${resolved.node.tag} · ${resolved.node.label}` : '3D component viewer'}
      </div>
    </div>
  );

  // ---- honest empty / loading states --------------------------------------
  if (loadingSaved && !resolved) {
    return (
      <div className="relative flex h-dvh flex-col overflow-hidden" style={{ backgroundColor: C.bgBase }}>
        <AmbientBackground />
        <StageLoader visible label="Loading saved 3D equipment..." />
      </div>
    );
  }

  if (!resolved) {
    return (
      <div className="relative flex h-dvh flex-col overflow-hidden" style={{ backgroundColor: C.bgBase }}>
        <AmbientBackground />
        <div className="pointer-events-none absolute inset-x-3 top-3 z-30 flex items-center justify-between gap-2">
          {cornerTitlePill}
          <div className="pointer-events-auto">
            <ThemeToggle />
          </div>
        </div>
        <div className="relative z-10 flex flex-1 flex-col items-center justify-center gap-4 px-6 pt-16 text-center">
          <Box className="h-8 w-8" aria-hidden="true" style={{ color: C.textMuted }} />
          <div className="text-[20px] font-extrabold" style={{ color: C.textPrimary }}>
            Nothing to render here
          </div>
          <p className="max-w-[400px] text-[13px] leading-relaxed" style={{ color: C.textSecondary }}>
            That plant or unit doesn&apos;t exist. Open a flowsheet, click a unit, and look for the
            &ldquo;View in 3D&rdquo; button.
          </p>
          <Link
            href="/"
            className="focus-ring mt-1 rounded-full border px-5 py-2.5 text-[13px] font-bold"
            style={{ backgroundColor: C.accent, color: C.onAccent, borderColor: C.accentLine }}
          >
            Back to Flowsheet
          </Link>
        </div>
      </div>
    );
  }

  const { plant, node, model } = resolved;

  if (!model) {
    const withModels = Object.values(plant.unitMap).filter((u) => modelForKind(u.kind));
    return (
      <div className="relative flex h-dvh flex-col overflow-hidden" style={{ backgroundColor: C.bgBase }}>
        <AmbientBackground />
        <div className="pointer-events-none absolute inset-x-3 top-3 z-30 flex items-center justify-between gap-2">
          {cornerTitlePill}
          <div className="pointer-events-auto">
            <ThemeToggle />
          </div>
        </div>
        <div className="relative z-10 flex flex-1 flex-col items-center justify-center gap-4 px-6 pt-16 text-center">
          <Box className="h-8 w-8" aria-hidden="true" style={{ color: C.textMuted }} />
          <div className="text-[20px] font-extrabold" style={{ color: C.textPrimary }}>
            No 3D model for {node.tag} yet
          </div>
          <p className="max-w-[420px] text-[13px] leading-relaxed" style={{ color: C.textSecondary }}>
            3D models ship unit by unit — distillation columns, condensers, reboilers, and shell-and-tube
            exchangers are ready today. Everything else keeps its crisp 2D textbook symbol.
          </p>
          {withModels.length > 0 && (
            <div className="mt-1 flex flex-wrap items-center justify-center gap-1.5">
              <span className="text-[11.5px]" style={{ color: C.textMuted }}>
                on this plant, see:
              </span>
              {withModels.map((u) => (
                <Link
                  key={u.id}
                  href={`/plant/${plant.id}/3d/${u.id}`}
                  className="glass focus-ring hover-band rounded-full px-3 py-1 font-mono text-[11px] font-bold"
                  style={{ color: C.textPrimary }}
                >
                  {u.tag} · {modelForKind(u.kind)?.title ?? ''}
                </Link>
              ))}
            </div>
          )}
          <Link
            href={plant.home}
            className="focus-ring mt-2 rounded-full border px-5 py-2.5 text-[13px] font-bold"
            style={{ backgroundColor: C.accent, color: C.onAccent, borderColor: C.accentLine }}
          >
            Back to the flowsheet
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden" style={{ backgroundColor: C.bgBase }}>
      <main className="relative min-h-0 flex-1">
        <ModelStage
          model={model}
          shellMode={shellMode}
          colorMode={colorMode}
          distillState={distillState}
          cameraPresets={cameraPresets}
          activePresetId={activePresetId}
          selectedPartId={selectedPartId}
          highlightedPartId={highlightedPartId}
          onPartSelect={handleSelectPart}
          orionGuide={stageGuideProp}
        />

        {/* TOP-LEFT HUD: compact title pill + live distillation readouts */}
        <div className="pointer-events-none absolute left-3 top-3 z-30 flex flex-col items-start gap-2">
          {cornerTitlePill}

          {distillState && (
            <div
              className="glass flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[14px] px-3 py-1.5 font-mono text-[11px]"
              style={{ color: C.textPrimary }}
            >
              {distillState.pinched ? (
                <span className="flex items-center gap-1 font-bold" style={{ color: C.statusWarning }}>
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  PINCHED (R {distillState.reflux.toFixed(2)} &lt; Rmin {distillState.rmin.toFixed(2)})
                </span>
              ) : (
                <>
                  <span>
                    xD <strong>{(distillState.xD * 100).toFixed(1)}%</strong>
                  </span>
                  <span>
                    xB <strong>{(distillState.xB * 100).toFixed(2)}%</strong>
                  </span>
                  <span>
                    R/Rmin <strong>{(distillState.reflux / Math.max(1e-6, distillState.rmin)).toFixed(2)}</strong>
                  </span>
                  <span style={{ color: C.cw }}>
                    Qc <strong>{distillState.QcMW.toFixed(2)} MW</strong>
                  </span>
                  <span style={{ color: C.energy }}>
                    Qr <strong>{distillState.QrMW.toFixed(2)} MW</strong>
                  </span>
                </>
              )}
            </div>
          )}
        </div>

        {/* TOP-RIGHT HUD: Shell Mode + Color Mode + Sliders + Theme */}
        <div className="pointer-events-none absolute right-3 top-3 z-30 flex flex-wrap items-center justify-end gap-2">
          {model.cutaway && (
            <div
              className="glass pointer-events-auto flex overflow-hidden rounded-full font-mono text-[10.5px] font-extrabold tracking-[0.1em]"
              role="group"
              aria-label="Shell display mode"
            >
              {(
                [
                  ['assembled', 'ASSEMBLED'],
                  ['cutaway', 'CUTAWAY'],
                  ['glass', 'GLASS'],
                ] as const
              ).map(([modeVal, label], idx) => (
                <button
                  key={modeVal}
                  type="button"
                  onClick={() => setShellMode(modeVal)}
                  aria-pressed={shellMode === modeVal}
                  className={`focus-ring px-3 py-1.5 transition-colors ${idx > 0 ? 'border-l' : ''}`}
                  style={{
                    borderColor: C.glassBorder,
                    background: shellMode === modeVal ? C.bgElevated : 'transparent',
                    color: shellMode === modeVal ? C.textPrimary : C.textSecondary,
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {isDistillAssembly && (
            <div
              className="glass pointer-events-auto hidden overflow-hidden rounded-full font-mono text-[10.5px] font-extrabold tracking-[0.1em] md:flex"
              role="group"
              aria-label="Tray colormap mode"
            >
              {(
                [
                  ['realistic', 'REAL'],
                  ['composition', 'BENZENE %'],
                  ['temperature', 'TEMP °C'],
                ] as const
              ).map(([cm, label], idx) => (
                <button
                  key={cm}
                  type="button"
                  onClick={() => setColorMode(cm)}
                  aria-pressed={colorMode === cm}
                  className={`focus-ring px-3 py-1.5 transition-colors ${idx > 0 ? 'border-l' : ''}`}
                  style={{
                    borderColor: C.glassBorder,
                    background: colorMode === cm ? C.bgElevated : 'transparent',
                    color: colorMode === cm ? C.textPrimary : C.textSecondary,
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {isDistillAssembly && (
            <button
              type="button"
              onClick={() => setSlidersOpen((v) => !v)}
              aria-pressed={slidersOpen}
              className="glass focus-ring hover-band pointer-events-auto flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-mono text-[10.5px] font-extrabold tracking-[0.1em]"
              style={{
                borderColor: slidersOpen ? C.accentPrimary : undefined,
                color: slidersOpen ? C.accentPrimary : C.textPrimary,
              }}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              OPERATE
            </button>
          )}

          <div className="pointer-events-auto">
            <ThemeToggle />
          </div>
        </div>

        {/* COLLAPSIBLE RIGHT OPERATING SLIDERS DRAWER (Distillation) */}
        {isDistillAssembly && slidersOpen && (
          <aside
            className="glass-strong absolute right-3 top-[56px] z-20 w-[276px] rounded-[20px] p-4"
            aria-label="Live column operating levers"
          >
            <div className="mb-2.5 flex items-center justify-between">
              <span
                className="font-mono text-[10.5px] font-extrabold tracking-[0.12em]"
                style={{ color: C.textSecondary }}
              >
                LIVE COLUMN LEVERS
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSpec(DISTILL_BASE)}
                  title="Reset to design point"
                  className="focus-ring hover-band rounded-md border p-1"
                  style={{ borderColor: C.glassBorder, color: C.textSecondary }}
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setSlidersOpen(false)}
                  aria-label="Close sliders"
                  className="focus-ring hover-band rounded-md border p-1"
                  style={{ borderColor: C.glassBorder, color: C.textSecondary }}
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="space-y-3">
              <ViewerSlider
                label="Reflux ratio R"
                value={spec.reflux}
                unit="L/D"
                min={0.4}
                max={6.0}
                step={0.05}
                fmt={(v) => v.toFixed(2)}
                onChange={(v) => setSpec((s) => ({ ...s, reflux: v }))}
              />
              <ViewerSlider
                label="Stages N"
                value={spec.stages}
                unit="trays"
                min={6}
                max={20}
                step={1}
                fmt={(v) => v.toFixed(0)}
                onChange={(v) =>
                  setSpec((s) => ({
                    ...s,
                    stages: v,
                    feedStage: Math.min(s.feedStage, Math.max(2, v - 1)),
                  }))
                }
              />
              <ViewerSlider
                label="Feed tray"
                value={spec.feedStage}
                unit="from top"
                min={2}
                max={Math.max(2, Math.round(spec.stages) - 1)}
                step={1}
                fmt={(v) => v.toFixed(0)}
                onChange={(v) => setSpec((s) => ({ ...s, feedStage: v }))}
              />
              <ViewerSlider
                label="Feed temperature"
                value={spec.heaterT}
                unit="°C"
                min={25}
                max={160}
                step={1}
                fmt={(v) => v.toFixed(0)}
                onChange={(v) => setSpec((s) => ({ ...s, heaterT: v }))}
              />
              <ViewerSlider
                label="Feed benzene"
                value={spec.zBenzene}
                unit="mol %"
                min={0.25}
                max={0.65}
                step={0.01}
                fmt={(v) => (v * 100).toFixed(0)}
                onChange={(v) => setSpec((s) => ({ ...s, zBenzene: v }))}
              />
            </div>
          </aside>
        )}

        {/* LIVE EMBODIED ORION DIRECTOR */}
        {(modelComponent === 'distillation-column' || modelComponent === 'shell-and-tube') && (
          <OrionDirector3D
            ref={orionRef}
            modelId={modelComponent}
            unitTag={node.tag}
            unitName={node.label}
            shellMode={shellMode}
            colorMode={colorMode}
            distillState={distillState}
            selectedPartId={selectedPartId}
            onApplyActions={handleOrionActions}
            onHighlightChange={setHighlightedPartId}
            onActiveChange={setOrionActive}
            onGuideChange={setOrionGuideState}
          />
        )}

        {/* BOTTOM-CENTER: Camera Preset Rail (hidden in Live Mode so captions own the bottom edge) */}
        {!isLiveMode && (
          <div className="pointer-events-none absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-1.5">
            {cameraPresets && cameraPresets.length > 0 && (
              <div
                className="glass pointer-events-auto flex max-w-[92vw] overflow-x-auto rounded-full font-mono text-[10.5px] font-extrabold tracking-[0.08em]"
                role="group"
                aria-label="Camera presets"
              >
                {cameraPresets.map((p, idx) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setActivePresetId(p.id)}
                    aria-pressed={activePresetId === p.id}
                    className={`focus-ring whitespace-nowrap px-3.5 py-1.5 transition-colors ${idx > 0 ? 'border-l' : ''}`}
                    style={{
                      borderColor: C.glassBorder,
                      background: activePresetId === p.id ? C.bgElevated : 'transparent',
                      color: activePresetId === p.id ? C.textPrimary : C.textSecondary,
                    }}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* BOTTOM-RIGHT: Dimensions + Controls Hint */}
        {!isLiveMode && (
          <div className="pointer-events-none absolute bottom-3 right-3 z-10 hidden flex-col items-end gap-1 lg:flex">
            <div
              className="glass rounded-full px-3 py-1 font-mono text-[10.5px] font-bold tracking-wider"
              style={{ color: C.textSecondary }}
            >
              {model.dims[0].toFixed(2)} × {model.dims[1].toFixed(2)} × {model.dims[2].toFixed(2)} m
            </div>
            <div className="px-1 text-[10.5px]" style={{ color: C.textMuted }}>
              drag to orbit · scroll to zoom · right-drag to pan
            </div>
          </div>
        )}

        {/* BOTTOM-LEFT COLLAPSIBLE INSPECTOR / COMPONENT CARD */}
        {!isLiveMode &&
          (infoOpen ? (
            <aside
              className={`glass-strong absolute bottom-14 left-3 z-20 w-[min(308px,calc(100vw-24px))] rounded-[20px] p-4 ${orionActive ? 'hidden lg:block' : ''}`}
              aria-label={activePart ? activePart.title : 'About this model'}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div
                    className="font-mono text-[10px] font-bold tracking-[0.14em]"
                    style={{ color: C.textMuted }}
                  >
                    {activePart ? `${activePart.tag} · ENGINEERING INSPECTOR` : 'THE COMPONENT'}
                  </div>
                  <h2 className="mt-0.5 text-[15px] font-bold leading-tight" style={{ color: C.textPrimary }}>
                    {activePart ? activePart.title : model.title}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (activePart) setSelectedPartId(null);
                    else setInfoOpen(false);
                  }}
                  aria-label={activePart ? 'Back to component summary' : 'Hide model info'}
                  className="focus-ring hover-band rounded-md border px-1.5 py-0.5 text-[11px] font-bold"
                  style={{ borderColor: C.glassBorder, color: C.textSecondary }}
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
              {activePart ? (
                <>
                  <p className="mt-2 text-[12.5px] font-semibold leading-snug" style={{ color: C.textPrimary }}>
                    {activePart.summary}
                  </p>
                  <p className="mt-1.5 text-[12px] leading-relaxed" style={{ color: C.textSecondary }}>
                    {activePart.detail}
                  </p>
                  {activePart.equation && (
                    <div
                      className="mt-2 rounded-xl border px-2.5 py-1.5 font-mono text-[11px] font-bold"
                      style={{ backgroundColor: C.bgBase, borderColor: C.glassBorder, color: C.textPrimary }}
                    >
                      {activePart.equation}
                    </div>
                  )}
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    {activePart.presetId && (
                      <button
                        type="button"
                        onClick={() => setActivePresetId(activePart.presetId!)}
                        className="focus-ring hover-band rounded-full border px-3 py-1 font-mono text-[10.5px] font-bold tracking-wider"
                        style={{ borderColor: C.glassBorder, color: C.textPrimary, backgroundColor: C.bgElevated }}
                      >
                        FOCUS CAMERA →
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        orionRef.current?.ask(
                          `Explain ${activePart.title} and how it connects to the unit's live operating behavior`,
                          activePart.id,
                        )
                      }
                      className="focus-ring flex items-center gap-1 rounded-full border px-3 py-1 font-mono text-[10.5px] font-bold tracking-wider transition-opacity hover:opacity-90"
                      style={{
                        backgroundColor: C.accent,
                        borderColor: C.accentLine,
                        color: C.onAccent,
                      }}
                    >
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                      ASK ORION →
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p className="mt-2 text-[12px] leading-relaxed" style={{ color: C.textSecondary }}>
                    {model.blurb}
                  </p>
                  <div
                    className="mt-2.5 rounded-xl border px-2.5 py-1.5 text-[11.5px] font-medium"
                    style={{ backgroundColor: C.band, borderColor: C.glassBorder, color: C.textPrimary }}
                  >
                    Click any vessel, tray, or exchanger directly in 3D to inspect how it works.
                  </div>
                  <div
                    className="mt-2.5 border-t pt-2 font-mono text-[10.5px] leading-relaxed"
                    style={{ borderColor: C.glassBorder, color: C.textMuted }}
                  >
                    {model.credit}
                  </div>
                </>
              )}
            </aside>
          ) : (
            <button
              type="button"
              onClick={() => setInfoOpen(true)}
              className={`glass focus-ring hover-band absolute bottom-14 left-3 z-20 items-center gap-1.5 rounded-full px-3.5 py-1.5 font-mono text-[10.5px] font-bold tracking-wider ${orionActive ? 'hidden lg:flex' : 'flex'}`}
              style={{ color: C.textSecondary }}
            >
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              ABOUT THIS MODEL
            </button>
          ))}
      </main>
    </div>
  );
}

export default function Unit3dPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-dvh items-center justify-center" style={{ background: C.canvas }}>
          <span
            className="bd-pulse font-mono text-[11px] font-bold tracking-[0.18em]"
            style={{ color: C.inkSoft }}
          >
            LOADING 3D VIEWER…
          </span>
        </div>
      }
    >
      <Unit3dContent />
    </Suspense>
  );
}
