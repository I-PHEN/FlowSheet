'use client';

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { EquipmentArenaShell } from '@/components/arena/EquipmentArenaShell';
import { FeedbackModal } from '@/components/feedback/FeedbackModal';
import { ComponentInspector } from '@/components/lab/ComponentInspector';
import { GibbsVoiceBar, type PendingGibbsPrompt } from '@/components/lab/GibbsVoiceBar';
import { DistillationTelemetryStrip } from '@/components/lab/LabHeader';
import type { LabMode, WorkbenchTab } from '@/components/lab/LabTypes';
import {
  DISTILLATION_COLOR_OPTIONS,
  DISTILLATION_TEARDOWN_CONFIG,
} from '@/components/lab/PrincipleAidsBar';
import { WorkbenchDrawer } from '@/components/lab/WorkbenchDrawer';
import {
  PersistentStageViewport,
  usePersistentStageReady,
} from '@/components/three/PersistentStageProvider';
import { StageLoader } from '@/components/three/StageLoader';
import { useDeviceGraphicsProfile } from '@/lib/three/deviceProfile';
import autopsyCatalogJson from '@/data/distillation/autopsy-cases.json';
import guideCatalogJson from '@/data/distillation/guide-chapters.json';
import quizCatalogJson from '@/data/distillation/quiz-items.json';
import type { GibbsClientAction, GibbsUiContext } from '@/lib/distillation/gibbs';
import { getComponentRecord, resultTo3dState } from '@/lib/distillation/knowledge';
import { getDistillationPresets } from '@/lib/distillation/presets';
import {
  BASELINE_INPUT,
  type AutopsyCase,
  type AutopsyCasesCatalog,
  type DistillationInput,
  type GuideChapter,
  type GuideChaptersCatalog,
  type QuizItem,
  type QuizItemsCatalog,
} from '@/lib/distillation/schema';
import { solveDistillation } from '@/lib/distillation/solver';
import {
  DEFAULT_OVERLAYS_3D,
  DISTILLATION_MODEL_ENTRY,
  type ColorMode3D,
  type ShellMode,
  type StageOverlays3D,
} from '@/lib/three/types';

const autopsyCatalog = autopsyCatalogJson as AutopsyCasesCatalog;
const guideCatalog = guideCatalogJson as GuideChaptersCatalog;
const quizCatalog = quizCatalogJson as QuizItemsCatalog;

function parseInitialMode(raw: string | null): LabMode {
  if (raw === 'guide' || raw === 'lab' || raw === 'autopsy' || raw === 'quiz') {
    return raw;
  }
  return 'lab';
}

export function DistillationLabArena() {
  const searchParams = useSearchParams();
  const initialMode = parseInitialMode(searchParams.get('mode'));
  const { isMobile, isConstrained } = useDeviceGraphicsProfile();

  const [mode, setMode] = useState<LabMode>(initialMode);
  const [drawerOverride, setDrawerOverride] = useState<boolean | null>(null);
  const [workbenchTab, setWorkbenchTab] = useState<WorkbenchTab>('operate');
  const [lowPowerOverride, setLowPowerOverride] = useState<boolean | null>(null);
  const drawerOpen = drawerOverride ?? !isMobile;
  const lowPower = lowPowerOverride ?? isConstrained;

  const [input, setInput] = useState<DistillationInput>(BASELINE_INPUT);
  const [baselineInput, setBaselineInput] = useState<DistillationInput | null>(null);
  const [viewingBaseline, setViewingBaseline] = useState<boolean>(false);

  const [shellMode, setShellMode] = useState<ShellMode>('cutaway');
  const [colorMode, setColorMode] = useState<ColorMode3D>('composition');
  const [overlays, setOverlays] = useState<StageOverlays3D>(DEFAULT_OVERLAYS_3D);
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [trayExtractEnabled, setTrayExtractEnabled] = useState<boolean>(true);
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(false);
  const [activePresetId, setActivePresetId] = useState<string>('overview');
  const [focusNonce, setFocusNonce] = useState<number>(0);

  const [focusedProvenanceId, setFocusedProvenanceId] = useState<string | null>(null);
  const [chapterIndex, setChapterIndex] = useState<number>(0);
  const [activeAutopsyId, setActiveAutopsyId] = useState<string | null>(null);
  const [revealedCluesByCase, setRevealedCluesByCase] = useState<Record<string, number>>({});
  const [autopsySolvedIds, setAutopsySolvedIds] = useState<string[]>([]);
  const [activeQuizId, setActiveQuizId] = useState<string | null>(null);
  const [quizCompletedIds, setQuizCompletedIds] = useState<string[]>([]);

  const [pendingGibbsPrompt, setPendingGibbsPrompt] = useState<PendingGibbsPrompt | null>(null);
  const [aiHighlightedFields, setAiHighlightedFields] = useState<Set<keyof DistillationInput>>(
    () => new Set(),
  );
  const [feedbackOpen, setFeedbackOpen] = useState<boolean>(false);

  // Auto-prompt for feedback after exploring the 3D lab for 45s (if not dismissed in this session)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (sessionStorage.getItem('processx_feedback_dismissed')) return;

    const timer = setTimeout(() => {
      setFeedbackOpen(true);
    }, 45000);

    return () => clearTimeout(timer);
  }, []);

  const inputRef = useRef(input);
  const modeRef = useRef(mode);
  const isMobileRef = useRef(isMobile);
  const animRafRef = useRef<number | null>(null);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    inputRef.current = input;
  }, [input]);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    isMobileRef.current = isMobile;
  }, [isMobile]);

  useEffect(() => {
    return () => {
      if (animRafRef.current !== null) cancelAnimationFrame(animRafRef.current);
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    };
  }, []);

  const deferredInput = useDeferredValue(input);
  const currentResult = useMemo(() => solveDistillation(deferredInput), [deferredInput]);
  const baselineResult = useMemo(
    () => (baselineInput ? solveDistillation(baselineInput) : null),
    [baselineInput],
  );

  const displayedResult = viewingBaseline && baselineResult ? baselineResult : currentResult;
  const displayedResultRef = useRef(displayedResult);
  useEffect(() => {
    displayedResultRef.current = displayedResult;
  }, [displayedResult]);
  const distillState = useMemo(() => resultTo3dState(displayedResult), [displayedResult]);

  const cameraPresets = useMemo(
    () =>
      getDistillationPresets(
        displayedResult.inputs.feedStage,
        displayedResult.inputs.stages,
        selectedPartId,
      ),
    [displayedResult.inputs.feedStage, displayedResult.inputs.stages, selectedPartId],
  );

  const selectedRecord = useMemo(
    () => (selectedPartId ? getComponentRecord(selectedPartId, displayedResult) : null),
    [selectedPartId, displayedResult],
  );

  const applyGuideChapter = useCallback((idx: number, chapter: GuideChapter) => {
    setChapterIndex(idx);
    setActivePresetId(chapter.cameraPreset);
    setFocusNonce((n) => n + 1);
    setShellMode(chapter.shellMode);
    setColorMode(chapter.colorMode);
    setOverlays({
      flowPath: chapter.overlays.flowPath,
      heatPath: chapter.overlays.heatPath,
      isolate: false,
      explode: chapter.overlays.explode,
    });
    setSelectedPartId(chapter.highlightPart);
    setInspectorOpen(true);
    setInput(chapter.specOverride ? { ...BASELINE_INPUT, ...chapter.specOverride } : BASELINE_INPUT);
    setBaselineInput(null);
    setViewingBaseline(false);
  }, []);

  const handleModeChange = useCallback(
    (nextMode: LabMode) => {
      setMode(nextMode);
      setDrawerOverride(true);
      if (isMobileRef.current) setInspectorOpen(false);
      setWorkbenchTab('operate');
      setViewingBaseline(false);
      if (nextMode === 'guide') {
        const ch = guideCatalog.chapters[chapterIndex] ?? guideCatalog.chapters[0];
        applyGuideChapter(chapterIndex, ch);
      } else if (nextMode === 'lab') {
        setOverlays(DEFAULT_OVERLAYS_3D);
      }
    },
    [applyGuideChapter, chapterIndex],
  );

  const handleSelectPart = useCallback((id: string | null) => {
    setSelectedPartId(id);
    if (id) {
      if (isMobileRef.current) setDrawerOverride(false);
      setInspectorOpen(true);
      setTrayExtractEnabled(true);
      const rec = getComponentRecord(id, displayedResultRef.current);
      if (rec?.presetId) {
        setActivePresetId(rec.presetId);
        setFocusNonce((n) => n + 1);
      }
    }
  }, []);

  const handleOpenProvenance = useCallback((provId: string) => {
    setFocusedProvenanceId(provId);
    setDrawerOverride(true);
    if (isMobileRef.current) setInspectorOpen(false);
    setWorkbenchTab('provenance');
  }, []);

  const handleLoadAutopsyCase = useCallback((ac: AutopsyCase) => {
    setActiveAutopsyId(ac.id);
    setBaselineInput(BASELINE_INPUT);
    setInput(ac.faultyInput);
    setViewingBaseline(false);
    setOverlays(DEFAULT_OVERLAYS_3D);
    setShellMode('cutaway');
    setColorMode('composition');
    setSelectedPartId(ac.clues[0]?.focusPart ?? null);
    setActivePresetId(ac.clues[0]?.presetId ?? 'overview');
    setFocusNonce((n) => n + 1);
  }, []);

  const handleLoadQuizItem = useCallback((q: QuizItem) => {
    setActiveQuizId(q.id);
    setBaselineInput(null);
    setViewingBaseline(false);
    setInput(q.setupInput);
    setOverlays(DEFAULT_OVERLAYS_3D);
    setShellMode(q.shellMode ?? 'cutaway');
    setActivePresetId(q.cameraPreset ?? 'overview');
    setFocusNonce((n) => n + 1);
  }, []);

  const animateInputTransition = useCallback((targetInput: DistillationInput) => {
    if (animRafRef.current !== null) {
      cancelAnimationFrame(animRafRef.current);
      animRafRef.current = null;
    }
    const startInput = inputRef.current;
    const changed = new Set<keyof DistillationInput>();
    (Object.keys(targetInput) as Array<keyof DistillationInput>).forEach((k) => {
      if (Math.abs(targetInput[k] - startInput[k]) > 1e-9) changed.add(k);
    });

    setViewingBaseline(false);
    if (!isMobileRef.current) {
      setDrawerOverride(true);
    }
    setWorkbenchTab('operate');
    if (modeRef.current === 'guide') {
      setMode('lab');
    }

    if (changed.size > 0) {
      setAiHighlightedFields(changed);
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = setTimeout(() => {
        setAiHighlightedFields(new Set());
      }, 2200);
    }

    const startMs = performance.now();
    const durationMs = 420;
    const tick = (now: number) => {
      const u = Math.min(1, (now - startMs) / durationMs);
      const eased = 1 - Math.pow(1 - u, 3);
      const stagesNow = Math.round(
        startInput.stages + (targetInput.stages - startInput.stages) * eased,
      );
      const rawFeedStage = Math.round(
        startInput.feedStage + (targetInput.feedStage - startInput.feedStage) * eased,
      );
      const feedStageNow = Math.max(2, Math.min(Math.max(2, stagesNow - 1), rawFeedStage));

      const nextFrame: DistillationInput = {
        feedFlow: startInput.feedFlow + (targetInput.feedFlow - startInput.feedFlow) * eased,
        zFeed: startInput.zFeed + (targetInput.zFeed - startInput.zFeed) * eased,
        feedTempC: startInput.feedTempC + (targetInput.feedTempC - startInput.feedTempC) * eased,
        feedPressureBar:
          startInput.feedPressureBar +
          (targetInput.feedPressureBar - startInput.feedPressureBar) * eased,
        distillateFrac:
          startInput.distillateFrac +
          (targetInput.distillateFrac - startInput.distillateFrac) * eased,
        refluxRatio:
          startInput.refluxRatio + (targetInput.refluxRatio - startInput.refluxRatio) * eased,
        stages: stagesNow,
        feedStage: feedStageNow,
      };

      if (u < 1) {
        setInput(nextFrame);
        animRafRef.current = requestAnimationFrame(tick);
      } else {
        setInput(targetInput);
        animRafRef.current = null;
      }
    };

    animRafRef.current = requestAnimationFrame(tick);
  }, []);

  const handleAskGibbs = useCallback((prompt: string) => {
    setPendingGibbsPrompt({ nonce: Date.now(), text: prompt });
  }, []);

  const handleGibbsAction = useCallback(
    (action: GibbsClientAction) => {
      if (action.kind === 'update_sliders') {
        if (action.pinBaselineFirst) {
          setBaselineInput((prev) => prev ?? action.prevInput);
        }
        animateInputTransition(action.nextInput);
        return;
      }

      if (action.kind === 'viewport') {
        if (action.shellMode) setShellMode(action.shellMode);
        if (action.colorMode) setColorMode(action.colorMode);
        if (
          action.flowPath !== undefined ||
          action.heatPath !== undefined ||
          action.isolate !== undefined ||
          action.explode !== undefined
        ) {
          setOverlays((prev) => ({
            flowPath: action.flowPath ?? prev.flowPath,
            heatPath: action.heatPath ?? prev.heatPath,
            isolate: action.isolate ?? prev.isolate,
            explode: action.explode ?? prev.explode,
          }));
        }
        if (action.trayExtractEnabled !== undefined) {
          setTrayExtractEnabled(action.trayExtractEnabled);
        }
        if (action.workbenchTab) {
          setDrawerOverride(true);
          if (isMobileRef.current) setInspectorOpen(false);
          setWorkbenchTab(action.workbenchTab);
        }
        if (action.focusedProvenanceId) {
          setFocusedProvenanceId(action.focusedProvenanceId);
          setDrawerOverride(true);
          if (isMobileRef.current) setInspectorOpen(false);
          setWorkbenchTab('provenance');
        }
        let implicitPreset: string | undefined;
        if (action.selectPartId !== undefined) {
          setSelectedPartId(action.selectPartId);
          if (action.selectPartId) {
            if (isMobileRef.current) setDrawerOverride(false);
            setInspectorOpen(true);
            setTrayExtractEnabled(true);
            const rec = getComponentRecord(action.selectPartId, displayedResultRef.current);
            implicitPreset = rec?.presetId;
          }
        }
        const targetPreset = action.cameraPreset ?? implicitPreset;
        if (targetPreset) {
          setActivePresetId(targetPreset);
          setFocusNonce((n) => n + 1);
        }
        return;
      }

      if (action.kind === 'navigate_mode') {
        if (action.mode === 'guide') {
          setMode('guide');
          setDrawerOverride(true);
          if (isMobileRef.current) setInspectorOpen(false);
          setWorkbenchTab('operate');
          const ch =
            guideCatalog.chapters[action.chapterIndex ?? chapterIndex] ?? guideCatalog.chapters[0];
          applyGuideChapter(ch.index - 1, ch);
        } else if (action.mode === 'autopsy') {
          setMode('autopsy');
          setDrawerOverride(true);
          if (isMobileRef.current) setInspectorOpen(false);
          setWorkbenchTab('operate');
          if (action.autopsyCaseId) {
            const ac = autopsyCatalog.cases.find((c) => c.id === action.autopsyCaseId);
            if (ac) handleLoadAutopsyCase(ac);
          }
        } else if (action.mode === 'quiz') {
          setMode('quiz');
          setDrawerOverride(true);
          if (isMobileRef.current) setInspectorOpen(false);
          setWorkbenchTab('operate');
          if (action.quizItemId) {
            const qi = quizCatalog.items.find((q) => q.id === action.quizItemId);
            if (qi) handleLoadQuizItem(qi);
          }
        } else {
          handleModeChange('lab');
          if (action.nextInput) {
            setInput(action.nextInput);
          }
        }
      }
    },
    [
      animateInputTransition,
      applyGuideChapter,
      chapterIndex,
      handleLoadAutopsyCase,
      handleLoadQuizItem,
      handleModeChange,
    ],
  );

  const gibbsUiContext: GibbsUiContext = useMemo(
    () => ({
      mode,
      workbenchTab,
      drawerOpen,
      inspectorOpen,
      input,
      baselineInput,
      viewingBaseline,
      shellMode,
      colorMode,
      overlays,
      trayExtractEnabled,
      activePresetId,
      selectedPartId,
      chapterIndex,
      activeAutopsyId,
      revealedClueCount: activeAutopsyId ? revealedCluesByCase[activeAutopsyId] ?? 0 : 0,
      autopsySolved: activeAutopsyId ? autopsySolvedIds.includes(activeAutopsyId) : false,
      activeQuizId,
    }),
    [
      mode,
      workbenchTab,
      drawerOpen,
      inspectorOpen,
      input,
      baselineInput,
      viewingBaseline,
      shellMode,
      colorMode,
      overlays,
      trayExtractEnabled,
      activePresetId,
      selectedPartId,
      chapterIndex,
      activeAutopsyId,
      revealedCluesByCase,
      autopsySolvedIds,
      activeQuizId,
    ],
  );

  const stageReady = usePersistentStageReady();
  const warningCount = displayedResult.diagnostics.warnings.length;
  const hasBaseline = baselineInput !== null;
  const drawerBadgeText = warningCount > 0 ? String(warningCount) : hasBaseline ? 'Δ' : null;
  const drawerBadgeTone = warningCount > 0 ? 'warning' : 'chip';

  return (
    <>
      <EquipmentArenaShell
      stageSlot={
        <div className="relative h-full w-full">
          <PersistentStageViewport
            model={DISTILLATION_MODEL_ENTRY}
            shellMode={shellMode}
            colorMode={colorMode}
            distillState={distillState}
            overlays={overlays}
            trayExtractEnabled={trayExtractEnabled}
            lowPower={lowPower}
            drawerOffsetPx={drawerOpen ? 364 : 0}
            cameraPresets={cameraPresets}
            activePresetId={activePresetId}
            focusNonce={focusNonce}
            selectedPartId={selectedPartId}
            onPartSelect={handleSelectPart}
          />
          <StageLoader visible={!stageReady} label="Initializing 3D Column..." />
        </div>
      }
      headerProps={{
        mode,
        onModeChange: handleModeChange,
        equipmentTag: 'T-101',
        telemetrySlot: (
          <DistillationTelemetryStrip
            result={displayedResult}
            viewingBaseline={viewingBaseline}
          />
        ),
        drawerOpen,
        onToggleDrawer: () => {
          const next = !drawerOpen;
          setDrawerOverride(next);
          if (isMobile && next) setInspectorOpen(false);
        },
        lowPower,
        onToggleLowPower: () => setLowPowerOverride(!lowPower),
        drawerBadgeText,
        drawerBadgeTone,
        onOpenFeedback: () => setFeedbackOpen(true),
      }}
      principleAidsProps={{
        shellMode,
        onShellModeChange: setShellMode,
        colorMode,
        onColorModeChange: setColorMode,
        colorModeOptions: DISTILLATION_COLOR_OPTIONS,
        teardownConfig: DISTILLATION_TEARDOWN_CONFIG,
        overlays,
        onOverlaysChange: setOverlays,
        hasSelectedPart: Boolean(selectedPartId),
        hasBaseline,
        viewingBaseline,
        onToggleViewingBaseline: () => setViewingBaseline((v) => !v),
      }}
      workbenchSlot={
        <WorkbenchDrawer
          open={drawerOpen}
          onClose={() => setDrawerOverride(false)}
          mode={mode}
          tab={workbenchTab}
          onTabChange={setWorkbenchTab}
          input={input}
          onInputChange={(next) => {
            setViewingBaseline(false);
            setInput(next);
          }}
          onAnimateInput={(next) => animateInputTransition(next)}
          aiHighlightedFields={aiHighlightedFields}
          onResetToBaseline={() => {
            setViewingBaseline(false);
            setInput(BASELINE_INPUT);
          }}
          result={currentResult}
          baselineInput={baselineInput}
          baselineResult={baselineResult}
          onPinBaseline={() => {
            setBaselineInput(input);
            setViewingBaseline(false);
          }}
          onClearBaseline={() => {
            setBaselineInput(null);
            setViewingBaseline(false);
          }}
          selectedPartId={selectedPartId}
          onSelectStagePart={handleSelectPart}
          focusedProvenanceId={focusedProvenanceId}
          onOpenProvenance={handleOpenProvenance}
          onAskGibbs={handleAskGibbs}
          chapterIndex={chapterIndex}
          onSelectChapter={applyGuideChapter}
          onResetChapter={(ch) => applyGuideChapter(ch.index - 1, ch)}
          activeAutopsyId={activeAutopsyId}
          onLoadAutopsyCase={handleLoadAutopsyCase}
          onClearAutopsyCase={() => setActiveAutopsyId(null)}
          revealedClueCount={activeAutopsyId ? revealedCluesByCase[activeAutopsyId] ?? 0 : 0}
          onRevealAutopsyClue={(cid, nextCount) =>
            setRevealedCluesByCase((prev) => ({ ...prev, [cid]: nextCount }))
          }
          autopsySolvedIds={autopsySolvedIds}
          onMarkAutopsySolved={(cid) =>
            setAutopsySolvedIds((prev) => (prev.includes(cid) ? prev : [...prev, cid]))
          }
          activeQuizId={activeQuizId}
          onLoadQuizItem={handleLoadQuizItem}
          onClearQuizItem={() => setActiveQuizId(null)}
          quizCompletedIds={quizCompletedIds}
          onMarkQuizCompleted={(qid) =>
            setQuizCompletedIds((prev) => (prev.includes(qid) ? prev : [...prev, qid]))
          }
        />
      }
      inspectorSlot={
        <ComponentInspector
          record={selectedRecord}
          open={inspectorOpen}
          onClose={() => {
            if (selectedPartId) setSelectedPartId(null);
            else setInspectorOpen(false);
          }}
          onFocusCamera={(presetId) => {
            setActivePresetId(presetId);
            setFocusNonce((n) => n + 1);
          }}
          onOpenProvenance={handleOpenProvenance}
          trayExtractEnabled={trayExtractEnabled}
          onToggleTrayExtract={() => setTrayExtractEnabled((v) => !v)}
          onAskGibbs={handleAskGibbs}
        />
      }
      inspectorOpen={inspectorOpen}
      onOpenInspector={() => {
        if (isMobile) setDrawerOverride(false);
        setInspectorOpen(true);
      }}
      copilotSlot={
        <GibbsVoiceBar
          context={gibbsUiContext}
          pendingPrompt={pendingGibbsPrompt}
          onExecuteAction={handleGibbsAction}
          onFocusPart={(pid) => handleSelectPart(pid)}
          onOpenProvenance={handleOpenProvenance}
        />
      }
      cameraPresets={cameraPresets}
      activePresetId={activePresetId}
      onSelectPreset={(presetId) => {
        setActivePresetId(presetId);
        setFocusNonce((n) => n + 1);
      }}
    />
    <FeedbackModal
      isOpen={feedbackOpen}
      onClose={() => setFeedbackOpen(false)}
      equipmentTag="T-101"
    />
  </>
  );
}
