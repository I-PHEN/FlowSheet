'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Crosshair,
  Eye,
  Lightbulb,
  RotateCcw,
  Sparkles,
  Wrench,
  XCircle,
} from 'lucide-react';
import { C } from '@/lib/design/tokens';
import { resolveProvenanceEntries } from '@/lib/distillation/knowledge';
import {
  DEFAULT_TRAY_DESIGN,
  type AutopsyCase,
  type DistillationInput,
  type DistillationResult,
} from '@/lib/distillation/schema';
import { TIER_STYLE } from './LabTypes';
import { OperateSlider } from './OperateSlider';
import { MathText } from '@/components/ui/MathText';
import { SliderLabel } from '@/components/ui/SliderLabel';

const ROOT_CAUSE_OPTIONS: Array<{
  id: string;
  label: string;
}> = [
  { id: 'refluxRatio', label: 'Reflux return control valve slipped (low R)' },
  { id: 'feedTempC', label: 'Feed preheater E-101 tripped (subcooled feed)' },
  { id: 'feedStage', label: 'Feed nozzle switched to wrong tray height' },
  { id: 'zFeed', label: 'Upstream feed benzene composition turned lean' },
  { id: 'flooding_overload', label: 'High throughput & reflux pushed trays past Fair flooding limit' },
  { id: 'weeping_turndown', label: 'Low turndown vapor velocity dropped below Eduljee weep limit' },
];

export interface AutopsyPanelProps {
  cases: AutopsyCase[];
  activeAutopsyId: string | null;
  onLoadCase: (ac: AutopsyCase) => void;
  onClearCase: () => void;
  input: DistillationInput;
  onInputChange: (next: DistillationInput) => void;
  onAnimateInput: (next: DistillationInput) => void;
  result: DistillationResult;
  revealedClueCount: number;
  onRevealClue: (caseId: string, nextCount: number) => void;
  solvedIds: string[];
  onMarkSolved: (caseId: string) => void;
  onSelectStagePart: (partId: string) => void;
  onOpenProvenance: (provId: string) => void;
  onAskGibbs: (prompt: string) => void;
  aiHighlightedFields?: Set<keyof DistillationInput>;
}

export function AutopsyPanel({
  cases,
  activeAutopsyId,
  onLoadCase,
  onClearCase,
  input,
  onInputChange,
  onAnimateInput,
  result,
  revealedClueCount,
  onRevealClue,
  solvedIds,
  onMarkSolved,
  onSelectStagePart,
  onOpenProvenance,
  onAskGibbs,
  aiHighlightedFields,
}: AutopsyPanelProps) {
  const [diagnosedFieldByCase, setDiagnosedFieldByCase] = useState<
    Record<string, string | undefined>
  >({});

  const activeCase = useMemo(
    () => (activeAutopsyId ? cases.find((c) => c.id === activeAutopsyId) ?? null : null),
    [cases, activeAutopsyId],
  );

  // Guard against stale useDeferredValue result frame when switching cases or inputs
  const resultMatchesInput =
    Math.abs(result.inputs.refluxRatio - input.refluxRatio) < 1e-6 &&
    Math.abs(result.inputs.distillateFrac - input.distillateFrac) < 1e-6 &&
    Math.abs(result.inputs.feedTempC - input.feedTempC) < 1e-6 &&
    Math.abs(result.inputs.zFeed - input.zFeed) < 1e-6 &&
    Math.abs(result.inputs.feedFlow - input.feedFlow) < 1e-6 &&
    Math.abs(
      (result.inputs.columnDiameterM ?? DEFAULT_TRAY_DESIGN.columnDiameterM) -
        (input.columnDiameterM ?? DEFAULT_TRAY_DESIGN.columnDiameterM),
    ) < 1e-4 &&
    Math.abs(
      (result.inputs.traySpacingM ?? DEFAULT_TRAY_DESIGN.traySpacingM) -
        (input.traySpacingM ?? DEFAULT_TRAY_DESIGN.traySpacingM),
    ) < 1e-4 &&
    Math.abs(
      (result.inputs.weirHeightM ?? DEFAULT_TRAY_DESIGN.weirHeightM) -
        (input.weirHeightM ?? DEFAULT_TRAY_DESIGN.weirHeightM),
    ) < 1e-4 &&
    Math.abs(
      (result.inputs.holeAreaFrac ?? DEFAULT_TRAY_DESIGN.holeAreaFrac) -
        (input.holeAreaFrac ?? DEFAULT_TRAY_DESIGN.holeAreaFrac),
    ) < 1e-4 &&
    result.inputs.stages === input.stages &&
    result.inputs.feedStage === input.feedStage;

  const maxFloodFrac = Math.max(
    result.hydraulics.maxJetFloodFrac,
    result.hydraulics.maxDowncomerBackupFrac,
  );
  const xDMet = activeCase ? result.feasible && result.xD >= activeCase.recoveryTarget.minXD : false;
  const xBMet = activeCase ? result.feasible && result.xB <= activeCase.recoveryTarget.maxXB : false;
  const qrMet = activeCase
    ? activeCase.recoveryTarget.maxQrMW == null || result.QrMW <= activeCase.recoveryTarget.maxQrMW
    : false;
  const floodMet = activeCase
    ? activeCase.recoveryTarget.maxFloodFrac == null ||
      maxFloodFrac <= activeCase.recoveryTarget.maxFloodFrac
    : false;
  const weepMet = activeCase
    ? activeCase.recoveryTarget.maxWeepRatio == null ||
      result.hydraulics.maxWeepRatio <= activeCase.recoveryTarget.maxWeepRatio
    : false;
  const zFeedKept =
    activeCase && activeCase.id === 'case_04_lean_feed_balance'
      ? Math.abs(input.zFeed - activeCase.faultyInput.zFeed) < 0.02
      : true;
  const feedFlowKept =
    activeCase && activeCase.id === 'case_06_tray_weeping'
      ? Math.abs(input.feedFlow - activeCase.faultyInput.feedFlow) < 5
      : true;

  const isRecovered = Boolean(
    activeCase &&
      resultMatchesInput &&
      xDMet &&
      xBMet &&
      qrMet &&
      floodMet &&
      weepMet &&
      zFeedKept &&
      feedFlowKept,
  );
  const alreadySolved = Boolean(activeCase && solvedIds.includes(activeCase.id));

  useEffect(() => {
    if (activeCase && resultMatchesInput && isRecovered && !alreadySolved) {
      onMarkSolved(activeCase.id);
    }
  }, [activeCase, resultMatchesInput, isRecovered, alreadySolved, onMarkSolved]);

  if (!activeCase) {
    return (
      <div className="space-y-3">
        <div
          className="rounded-[14px] border p-3"
          style={{ borderColor: C.glassBorder, backgroundColor: C.bgBase }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold tracking-[0.14em]" style={{ color: C.accentPrimary }}>
              <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
              COLUMN AUTOPSY · {solvedIds.length}/{cases.length} RESCUED
            </div>
          </div>
          <p className="mt-1.5 text-[12px] leading-relaxed" style={{ color: C.textSecondary }}>
            Choose a disturbed plant scenario below, inspect 3D internals and progressive clues,
            identify the root fault, and operate the column back inside specification.
          </p>
        </div>

        {cases.map((ac) => {
          const solved = solvedIds.includes(ac.id);
          return (
            <button
              key={ac.id}
              type="button"
              onClick={() => onLoadCase(ac)}
              className="focus-ring hover-band w-full rounded-[14px] border p-3 text-left transition-colors"
              style={{
                borderColor: solved ? C.statusSuccess : C.glassBorder,
                backgroundColor: C.bgBase,
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-bold tracking-wider" style={{ color: C.accentPrimary }}>
                  CASE {ac.number}
                </span>
                <div className="flex items-center gap-1.5">
                  {solved && (
                    <span
                      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[9px] font-bold"
                      style={{ backgroundColor: 'rgba(22, 101, 52, 0.14)', color: C.statusSuccess }}
                    >
                      <CheckCircle2 className="h-2.5 w-2.5" aria-hidden="true" />
                      RESCUED
                    </span>
                  )}
                  <span
                    className="rounded-full px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase"
                    style={{
                      backgroundColor:
                        ac.severity === 'critical' ? 'rgba(176, 62, 32, 0.14)' : 'rgba(180, 83, 9, 0.14)',
                      color: ac.severity === 'critical' ? C.statusError : C.statusWarning,
                    }}
                  >
                    {ac.severity}
                  </span>
                </div>
              </div>
              <div className="mt-1 text-[13.5px] font-bold" style={{ color: C.textPrimary }}>
                {ac.title}
              </div>
              <p className="mt-1 text-[11.5px] leading-snug" style={{ color: C.textSecondary }}>
                {ac.tagline}
              </p>
            </button>
          );
        })}
      </div>
    );
  }

  const expectedFaultOptionId = activeCase.faultOptionId ?? activeCase.hiddenFaultField;
  const chosenFault = diagnosedFieldByCase[activeCase.id];
  const faultCorrect = chosenFault === expectedFaultOptionId;
  const visibleClues = activeCase.clues.slice(0, revealedClueCount);
  const provenance = resolveProvenanceEntries(activeCase.provenanceIds);
  const lockedZFeed = activeCase.id === 'case_04_lean_feed_balance';
  const lockedFeedFlow = activeCase.id === 'case_06_tray_weeping';

  return (
    <div className="space-y-3.5">
      {/* Top nav + case title */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onClearCase}
          className="focus-ring hover-band inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold"
          style={{ borderColor: C.glassBorder, color: C.textSecondary, backgroundColor: C.bgBase }}
        >
          <ArrowLeft className="h-3 w-3" aria-hidden="true" />
          ALL CASES
        </button>
        <button
          type="button"
          onClick={() => onLoadCase(activeCase)}
          className="focus-ring hover-band inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold"
          style={{ borderColor: C.glassBorder, color: C.textSecondary, backgroundColor: C.bgBase }}
        >
          <RotateCcw className="h-3 w-3" aria-hidden="true" />
          RESET FAULT
        </button>
      </div>

      {/* Plant Brief & Live Recovery Status */}
      <div
        className="rounded-[16px] border p-3.5"
        style={{
          borderColor: isRecovered ? C.statusSuccess : C.glassBorder,
          backgroundColor: C.bgBase,
        }}
      >
        <div className="flex items-center justify-between gap-2 font-mono text-[10px] font-bold tracking-wider">
          <span style={{ color: C.accentPrimary }}>CASE {activeCase.number} · PLANT BRIEF</span>
          {isRecovered ? (
            <span className="inline-flex items-center gap-1" style={{ color: C.statusSuccess }}>
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              SPEC RESTORED
            </span>
          ) : (
            <span className="inline-flex items-center gap-1" style={{ color: C.statusError }}>
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              UPSET ACTIVE
            </span>
          )}
        </div>

        <h3 className="mt-1 text-[14px] font-bold" style={{ color: C.textPrimary }}>
          {activeCase.title}
        </h3>
        <p className="mt-1 text-[12px] leading-relaxed" style={{ color: C.textSecondary }}>
          {activeCase.plantBrief}
        </p>

        {/* Live Spec Checklist */}
        <div className="mt-2.5 space-y-1 rounded-xl border p-2.5 font-mono text-[10.5px]" style={{ borderColor: C.glassBorder, backgroundColor: C.bgElevated }}>
          <div className="flex items-center justify-between">
            <span style={{ color: C.textSecondary }}>
              <MathText text={`Distillate xD ≥ ${(activeCase.recoveryTarget.minXD * 100).toFixed(0)}%`} />
            </span>
            <strong style={{ color: xDMet ? C.statusSuccess : C.statusError }}>
              {(result.xD * 100).toFixed(1)}% {xDMet ? '✓' : '✗'}
            </strong>
          </div>
          <div className="flex items-center justify-between">
            <span style={{ color: C.textSecondary }}>
              <MathText text={`Bottoms xB ≤ ${(activeCase.recoveryTarget.maxXB * 100).toFixed(0)}%`} />
            </span>
            <strong style={{ color: xBMet ? C.statusSuccess : C.statusError }}>
              {(result.xB * 100).toFixed(2)}% {xBMet ? '✓' : '✗'}
            </strong>
          </div>
          {activeCase.recoveryTarget.maxQrMW != null && (
            <div className="flex items-center justify-between">
              <span style={{ color: C.textSecondary }}>
                <MathText text={`Reboiler Qr ≤ ${activeCase.recoveryTarget.maxQrMW.toFixed(1)} MW`} />
              </span>
              <strong style={{ color: qrMet ? C.statusSuccess : C.statusError }}>
                {result.QrMW.toFixed(2)} MW {qrMet ? '✓' : '✗'}
              </strong>
            </div>
          )}
          {activeCase.recoveryTarget.maxFloodFrac != null && (
            <div className="flex items-center justify-between">
              <span style={{ color: C.textSecondary }}>
                Max Flood ≤ {(activeCase.recoveryTarget.maxFloodFrac * 100).toFixed(0)}%
              </span>
              <strong style={{ color: floodMet ? C.statusSuccess : C.statusError }}>
                {(maxFloodFrac * 100).toFixed(0)}% {floodMet ? '✓' : '✗'}
              </strong>
            </div>
          )}
          {activeCase.recoveryTarget.maxWeepRatio != null && (
            <div className="flex items-center justify-between">
              <span style={{ color: C.textSecondary }}>
                Weep Ratio ≤ {activeCase.recoveryTarget.maxWeepRatio.toFixed(2)}×
              </span>
              <strong style={{ color: weepMet ? C.statusSuccess : C.statusError }}>
                {result.hydraulics.maxWeepRatio.toFixed(2)}× {weepMet ? '✓' : '✗'}
              </strong>
            </div>
          )}
        </div>

        <div className="mt-2.5 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() =>
              onAskGibbs(
                `Coach me on Column Autopsy Case ${activeCase.number} (${activeCase.title}) using current live telemetry without giving away the answer yet.`,
              )
            }
            className="focus-ring hover-band inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold"
            style={{ borderColor: C.chipBorder, backgroundColor: C.chipBg, color: C.chipText }}
          >
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            ASK GIBBS FOR A HINT
          </button>
        </div>
      </div>

      {/* Progressive Investigation Clues */}
      <div
        className="rounded-[16px] border p-3"
        style={{ borderColor: C.glassBorder, backgroundColor: C.bgBase }}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] font-bold tracking-wider" style={{ color: C.textMuted }}>
            EVIDENCE LOG ({visibleClues.length}/{activeCase.clues.length})
          </span>
          {revealedClueCount < activeCase.clues.length && (
            <button
              type="button"
              onClick={() => onRevealClue(activeCase.id, revealedClueCount + 1)}
              className="focus-ring hover-band inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[9.5px] font-bold"
              style={{ borderColor: C.accentPrimary, color: C.accentPrimary }}
            >
              <Eye className="h-3 w-3" aria-hidden="true" />
              REVEAL CLUE {revealedClueCount + 1}
            </button>
          )}
        </div>

        {visibleClues.length === 0 ? (
          <p className="mt-2 text-[11.5px]" style={{ color: C.textMuted }}>
            Inspect McCabe–Thiele &amp; the 3D cutaway first, or reveal Clue 1 when ready.
          </p>
        ) : (
          <div className="mt-2 space-y-2">
            {visibleClues.map((clue) => (
              <div
                key={clue.step}
                className="rounded-xl border p-2.5 text-[11.5px]"
                style={{ borderColor: C.glassBorder, backgroundColor: C.bgElevated }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-bold" style={{ color: C.accentPrimary }}>
                    CLUE {clue.step} · {clue.label}
                  </span>
                  <button
                    type="button"
                    onClick={() => onSelectStagePart(clue.focusPart)}
                    className="focus-ring inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold"
                    style={{ borderColor: C.glassBorder, color: C.textPrimary }}
                  >
                    <Crosshair className="h-2.5 w-2.5" aria-hidden="true" />
                    FOCUS 3D
                  </button>
                </div>
                <p className="mt-1 leading-snug" style={{ color: C.textSecondary }}>
                  <MathText text={clue.clueText} />
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Step 1: Root Cause Diagnosis */}
      <div
        className="rounded-[16px] border p-3"
        style={{ borderColor: C.glassBorder, backgroundColor: C.bgBase }}
      >
        <div className="font-mono text-[10px] font-bold tracking-wider" style={{ color: C.textMuted }}>
          STEP 1 · IDENTIFY THE ROOT FAULT
        </div>
        <div className="mt-2 space-y-1.5">
          {ROOT_CAUSE_OPTIONS.map((opt) => {
            const selected = chosenFault === opt.id;
            const right = selected && opt.id === expectedFaultOptionId;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() =>
                  setDiagnosedFieldByCase((prev) => ({ ...prev, [activeCase.id]: opt.id }))
                }
                className="focus-ring flex w-full items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-[11.5px]"
                style={{
                  borderColor: selected
                    ? right
                      ? C.statusSuccess
                      : C.statusError
                    : C.glassBorder,
                  backgroundColor: selected
                    ? right
                      ? 'rgba(22, 101, 52, 0.10)'
                      : 'rgba(176, 62, 32, 0.10)'
                    : C.bgElevated,
                  color: C.textPrimary,
                }}
              >
                {selected ? (
                  right ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" style={{ color: C.statusSuccess }} />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 shrink-0" style={{ color: C.statusError }} />
                  )
                ) : (
                  <span className="h-3 w-3 shrink-0 rounded-full border" style={{ borderColor: C.textMuted }} />
                )}
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        {chosenFault && !faultCorrect && (
          <p className="mt-2 text-[11px]" style={{ color: C.statusError }}>
            <MathText text="Not quite — compare current duties, Q_r, q, and Feed Tray against the pinned baseline." />
          </p>
        )}
        {faultCorrect && (
          <div
            className="mt-2 rounded-xl border px-2.5 py-2 text-[11.5px] leading-snug"
            style={{ borderColor: 'rgba(22, 101, 52, 0.35)', backgroundColor: 'rgba(22, 101, 52, 0.08)', color: C.textPrimary }}
          >
            <strong>Confirmed Fault:</strong> {activeCase.faultLabel}.{' '}
            <MathText text={activeCase.faultDiagnosis} />
          </div>
        )}
      </div>

      {/* Step 2: Recovery Controls */}
      <div
        className="rounded-[16px] border p-3"
        style={{ borderColor: C.glassBorder, backgroundColor: C.bgBase }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[10px] font-bold tracking-wider" style={{ color: C.textMuted }}>
            STEP 2 · RESTORE COLUMN OPERATION
          </span>
          <button
            type="button"
            onClick={() =>
              onAnimateInput({
                ...activeCase.faultyInput,
                ...activeCase.recommendedFix,
              })
            }
            className="focus-ring hover-band inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[9.5px] font-bold"
            style={{ borderColor: C.glassBorder, color: C.textPrimary, backgroundColor: C.bgElevated }}
          >
            <Lightbulb className="h-3 w-3" aria-hidden="true" />
            DEMO FIX
          </button>
        </div>

        <div className="mt-3 space-y-3">
          <OperateSlider
            label={<SliderLabel name="Reflux ratio" sym="R" />}
            ariaLabel="Reflux ratio R"
            value={input.refluxRatio}
            unit={
              <>
                <i className="italic">L</i>/<i className="italic">D</i>
              </>
            }
            min={0.3}
            max={7.5}
            step={0.05}
            fmt={(v) => v.toFixed(2)}
            onChange={(v) => onInputChange({ ...input, refluxRatio: v })}
            aiHighlighted={aiHighlightedFields?.has('refluxRatio')}
          />
          <OperateSlider
            label={
              <>
                Distillate split <i className="italic">D</i>/<i className="italic">F</i>
              </>
            }
            ariaLabel="Distillate split D/F"
            value={input.distillateFrac}
            unit="frac"
            min={0.15}
            max={0.85}
            step={0.005}
            fmt={(v) => v.toFixed(3)}
            onChange={(v) => onInputChange({ ...input, distillateFrac: v })}
            aiHighlighted={aiHighlightedFields?.has('distillateFrac')}
          />
          <OperateSlider
            label="Feed temperature"
            value={input.feedTempC}
            unit="°C"
            min={25}
            max={155}
            step={1}
            fmt={(v) => v.toFixed(0)}
            onChange={(v) => onInputChange({ ...input, feedTempC: v })}
            aiHighlighted={aiHighlightedFields?.has('feedTempC')}
          />
          <OperateSlider
            label="Feed tray"
            value={input.feedStage}
            unit={`of ${input.stages - 1}`}
            min={2}
            max={Math.max(2, input.stages - 1)}
            step={1}
            fmt={(v) => v.toFixed(0)}
            onChange={(v) => onInputChange({ ...input, feedStage: v })}
            aiHighlighted={aiHighlightedFields?.has('feedStage')}
          />
          <OperateSlider
            label={<SliderLabel name="Feed benzene" sym="z_F" />}
            ariaLabel="Feed benzene z_F"
            value={input.zFeed}
            unit="mol %"
            min={0.15}
            max={0.75}
            step={0.01}
            fmt={(v) => (v * 100).toFixed(0)}
            disabled={lockedZFeed}
            lockedBadge={lockedZFeed ? 'UPSTREAM FIXED' : undefined}
            onChange={(v) => onInputChange({ ...input, zFeed: v })}
            aiHighlighted={aiHighlightedFields?.has('zFeed')}
          />
          <OperateSlider
            label={
              <>
                Feed flow <i className="italic">F</i>
              </>
            }
            ariaLabel="Feed flow F"
            value={input.feedFlow}
            unit="kmol/h"
            min={100}
            max={1200}
            step={10}
            fmt={(v) => v.toFixed(0)}
            disabled={lockedFeedFlow}
            lockedBadge={lockedFeedFlow ? 'TURNDOWN FIXED' : undefined}
            onChange={(v) => onInputChange({ ...input, feedFlow: v })}
            aiHighlighted={aiHighlightedFields?.has('feedFlow')}
          />
        </div>
      </div>

      {/* Post-Mortem Celebration Card */}
      {(isRecovered || alreadySolved) && (
        <div
          className="rounded-[16px] border p-3.5"
          style={{
            borderColor: C.statusSuccess,
            backgroundColor: 'rgba(22, 101, 52, 0.10)',
          }}
        >
          <div className="flex items-center gap-1.5 font-mono text-[10px] font-extrabold tracking-wider" style={{ color: C.statusSuccess }}>
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            COLUMN RESCUED · POST-MORTEM DEBRIEF
          </div>
          <p className="mt-1.5 text-[12px] leading-relaxed" style={{ color: C.textPrimary }}>
            <MathText text={activeCase.postMortem} />
          </p>
          <div className="mt-2.5 flex flex-wrap gap-1">
            {provenance.map((p) => {
              const st = TIER_STYLE[p.tier];
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onOpenProvenance(p.id)}
                  className="focus-ring rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold"
                  style={{ backgroundColor: st.bg, color: st.color, borderColor: st.border }}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() =>
              onAskGibbs(
                `I solved Case ${activeCase.number} (${activeCase.title})! Give me a brief engineering debrief connecting my final recovery numbers to McCabe-Thiele.`,
              )
            }
            className="focus-ring hover-band mt-2.5 inline-flex items-center gap-1 rounded-full border px-3 py-1 font-mono text-[10px] font-bold"
            style={{ borderColor: C.statusSuccess, color: C.statusSuccess, backgroundColor: C.bgElevated }}
          >
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            DEBRIEF WITH GIBBS
          </button>
        </div>
      )}
    </div>
  );
}
