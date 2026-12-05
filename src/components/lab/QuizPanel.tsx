'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Crosshair,
  HelpCircle,
  Play,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { C } from '@/lib/design/tokens';
import { resolveProvenanceEntries } from '@/lib/distillation/knowledge';
import {
  DEFAULT_TRAY_DESIGN,
  type DistillationInput,
  type DistillationResult,
  type QuizItem,
} from '@/lib/distillation/schema';
import { TIER_STYLE } from './LabTypes';
import { OperateSlider } from './OperateSlider';
import { MathText } from '@/components/ui/MathText';
import { SliderLabel } from '@/components/ui/SliderLabel';

export interface QuizPanelProps {
  items: QuizItem[];
  activeQuizId: string | null;
  onLoadQuiz: (q: QuizItem) => void;
  onClearQuiz: () => void;
  input: DistillationInput;
  onInputChange: (next: DistillationInput) => void;
  onAnimateInput: (next: DistillationInput) => void;
  result: DistillationResult;
  selectedPartId: string | null;
  completedIds: string[];
  onMarkCompleted: (quizId: string) => void;
  onOpenProvenance: (provId: string) => void;
  onAskGibbs: (prompt: string) => void;
  aiHighlightedFields?: Set<keyof DistillationInput>;
}

export function QuizPanel({
  items,
  activeQuizId,
  onLoadQuiz,
  onClearQuiz,
  input,
  onInputChange,
  onAnimateInput,
  result,
  selectedPartId,
  completedIds,
  onMarkCompleted,
  onOpenProvenance,
  onAskGibbs,
  aiHighlightedFields,
}: QuizPanelProps) {
  const [selectedChoiceById, setSelectedChoiceById] = useState<Record<string, string | undefined>>({});
  const [testedIds, setTestedIds] = useState<Record<string, boolean>>({});
  const [showHintById, setShowHintById] = useState<Record<string, boolean>>({});

  const activeQuiz = useMemo(
    () => (activeQuizId ? items.find((q) => q.id === activeQuizId) ?? null : null),
    [items, activeQuizId],
  );

  const click3dMatch = Boolean(
    activeQuiz?.type === 'click_3d' &&
      selectedPartId &&
      activeQuiz.acceptedPartIds?.includes(selectedPartId),
  );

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

  const dialTargetMet = useMemo(() => {
    if (!activeQuiz || activeQuiz.type !== 'dial_solver' || !activeQuiz.targetCheck || !resultMatchesInput) {
      return false;
    }
    const tc = activeQuiz.targetCheck;
    if (tc.kind === 'optimal_feed_stage') {
      const tol = tc.toleranceStages ?? 0;
      return Math.abs(input.feedStage - result.optimalFeedStage) <= tol;
    }
    if (tc.kind === 'spec_recovery') {
      const minXD = tc.minXD ?? 0.95;
      const maxXB = tc.maxXB ?? 0.05;
      return result.feasible && result.xD >= minXD && result.xB <= maxXB;
    }
    return false;
  }, [activeQuiz, input.feedStage, result, resultMatchesInput]);

  useEffect(() => {
    if (!activeQuiz) return;
    if (completedIds.includes(activeQuiz.id)) return;
    if (activeQuiz.type === 'click_3d' && click3dMatch) {
      onMarkCompleted(activeQuiz.id);
    } else if (activeQuiz.type === 'dial_solver' && dialTargetMet) {
      onMarkCompleted(activeQuiz.id);
    } else if (
      activeQuiz.type === 'concept_boundary' &&
      selectedChoiceById[activeQuiz.id] &&
      selectedChoiceById[activeQuiz.id] === activeQuiz.correctOptionId
    ) {
      onMarkCompleted(activeQuiz.id);
    } else if (
      activeQuiz.type === 'predict_then_test' &&
      testedIds[activeQuiz.id] &&
      selectedChoiceById[activeQuiz.id] === activeQuiz.correctOptionId
    ) {
      onMarkCompleted(activeQuiz.id);
    }
  }, [
    activeQuiz,
    click3dMatch,
    dialTargetMet,
    selectedChoiceById,
    testedIds,
    completedIds,
    onMarkCompleted,
  ]);

  if (!activeQuiz) {
    return (
      <div className="space-y-3">
        <div
          className="rounded-[14px] border p-3"
          style={{ borderColor: C.glassBorder, backgroundColor: C.bgBase }}
        >
          <div className="font-mono text-[10px] font-bold tracking-[0.14em]" style={{ color: C.accentPrimary }}>
            MASTERY CHECKS · {completedIds.length} / {items.length} MASTERED
          </div>
          <p className="mt-1.5 text-[12px] leading-relaxed" style={{ color: C.textSecondary }}>
            Test 3D anatomy recognition, predict–then–test column upsets, live operating dial tuning,
            and thermodynamic conservation boundaries.
          </p>
        </div>

        {items.map((q, idx) => {
          const done = completedIds.includes(q.id);
          return (
            <button
              key={q.id}
              type="button"
              onClick={() => onLoadQuiz(q)}
              className="focus-ring hover-band w-full rounded-[14px] border p-3 text-left transition-colors"
              style={{
                borderColor: done ? C.statusSuccess : C.glassBorder,
                backgroundColor: C.bgBase,
              }}
            >
              <div className="flex items-center justify-between font-mono text-[9.5px] font-bold">
                <span style={{ color: C.textMuted }}>CHECK 0{idx + 1}</span>
                <div className="flex items-center gap-1.5">
                  {done && (
                    <span
                      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[9px]"
                      style={{ backgroundColor: 'rgba(22, 101, 52, 0.14)', color: C.statusSuccess }}
                    >
                      <CheckCircle2 className="h-2.5 w-2.5" aria-hidden="true" />
                      PASSED
                    </span>
                  )}
                  <span className="uppercase" style={{ color: C.accentPrimary }}>
                    {q.type.replace(/_/g, ' ')}
                  </span>
                </div>
              </div>
              <div className="mt-1 text-[13px] font-bold" style={{ color: C.textPrimary }}>
                {q.title}
              </div>
              <p className="mt-1 text-[11.5px] leading-snug" style={{ color: C.textSecondary }}>
                <MathText text={q.prompt} />
              </p>
            </button>
          );
        })}
      </div>
    );
  }

  const chosen = selectedChoiceById[activeQuiz.id];
  const hasTested = Boolean(testedIds[activeQuiz.id]);
  const hintVisible = Boolean(showHintById[activeQuiz.id]);
  const isPassed =
    completedIds.includes(activeQuiz.id) ||
    click3dMatch ||
    dialTargetMet ||
    (activeQuiz.type === 'concept_boundary' && chosen === activeQuiz.correctOptionId) ||
    (activeQuiz.type === 'predict_then_test' && hasTested && chosen === activeQuiz.correctOptionId);

  const showExplanation =
    isPassed ||
    (activeQuiz.type === 'predict_then_test' && hasTested) ||
    (activeQuiz.type === 'concept_boundary' && Boolean(chosen));

  const provenance = resolveProvenanceEntries(activeQuiz.provenanceIds);

  return (
    <div className="space-y-3.5">
      {/* Nav Row */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onClearQuiz}
          className="focus-ring hover-band inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold"
          style={{ borderColor: C.glassBorder, color: C.textSecondary, backgroundColor: C.bgBase }}
        >
          <ArrowLeft className="h-3 w-3" aria-hidden="true" />
          ALL CHECKS
        </button>
        <button
          type="button"
          onClick={() => {
            setTestedIds((p) => ({ ...p, [activeQuiz.id]: false }));
            setSelectedChoiceById((p) => ({ ...p, [activeQuiz.id]: undefined }));
            onLoadQuiz(activeQuiz);
          }}
          className="focus-ring hover-band inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold"
          style={{ borderColor: C.glassBorder, color: C.textSecondary, backgroundColor: C.bgBase }}
        >
          <RotateCcw className="h-3 w-3" aria-hidden="true" />
          RESET
        </button>
      </div>

      {/* Question Card */}
      <div
        className="rounded-[16px] border p-3.5"
        style={{
          borderColor: isPassed ? C.statusSuccess : C.glassBorder,
          backgroundColor: C.bgBase,
        }}
      >
        <div className="flex items-center justify-between gap-2 font-mono text-[10px] font-bold">
          <span style={{ color: C.accentPrimary }}>{activeQuiz.type.replace(/_/g, ' ').toUpperCase()}</span>
          {isPassed && (
            <span className="inline-flex items-center gap-1" style={{ color: C.statusSuccess }}>
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              MASTERED
            </span>
          )}
        </div>
        <h3 className="mt-1 text-[14px] font-bold" style={{ color: C.textPrimary }}>
          {activeQuiz.title}
        </h3>
        <p className="mt-1.5 text-[12px] leading-relaxed" style={{ color: C.textSecondary }}>
          <MathText text={activeQuiz.prompt} />
        </p>

        {/* Type 1: click_3d */}
        {activeQuiz.type === 'click_3d' && (
          <div className="mt-3 rounded-xl border p-2.5" style={{ borderColor: C.glassBorder, backgroundColor: C.bgElevated }}>
            <div className="flex items-center justify-between font-mono text-[10.5px]">
              <span className="inline-flex items-center gap-1" style={{ color: C.textMuted }}>
                <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
                3D SELECTION
              </span>
              <strong style={{ color: click3dMatch ? C.statusSuccess : C.textPrimary }}>
                {selectedPartId ?? 'Click any 3D part'}
              </strong>
            </div>
            {selectedPartId && !click3dMatch && (
              <p className="mt-1.5 text-[11px]" style={{ color: C.statusError }}>
                You clicked <code>{selectedPartId}</code>. Inspect the column geometry or reveal the hint!
              </p>
            )}
          </div>
        )}

        {/* Type 2 & 4: options */}
        {(activeQuiz.type === 'predict_then_test' || activeQuiz.type === 'concept_boundary') &&
          activeQuiz.options && (
            <div className="mt-3 space-y-1.5">
              {activeQuiz.options.map((opt) => {
                const picked = chosen === opt.id;
                const revealGrade = activeQuiz.type === 'concept_boundary' ? Boolean(chosen) : hasTested;
                const isRight = opt.id === activeQuiz.correctOptionId;
                let borderColor: string = picked ? C.accentPrimary : C.glassBorder;
                let bg: string = C.bgElevated;
                if (revealGrade && isRight) {
                  borderColor = C.statusSuccess;
                  bg = 'rgba(22, 101, 52, 0.10)';
                } else if (revealGrade && picked && !isRight) {
                  borderColor = C.statusError;
                  bg = 'rgba(176, 62, 32, 0.10)';
                }
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={activeQuiz.type === 'predict_then_test' && hasTested}
                    onClick={() =>
                      setSelectedChoiceById((p) => ({ ...p, [activeQuiz.id]: opt.id }))
                    }
                    className="focus-ring flex w-full items-start gap-2 rounded-xl border px-2.5 py-2 text-left text-[11.5px] leading-snug"
                    style={{ borderColor, backgroundColor: bg, color: C.textPrimary }}
                  >
                    <span className="font-mono font-bold uppercase">{opt.id}.</span>
                    <span className="flex-1">
                      <MathText text={opt.label} />
                    </span>
                  </button>
                );
              })}

              {activeQuiz.type === 'predict_then_test' && activeQuiz.testInput && (
                <button
                  type="button"
                  disabled={!chosen || hasTested}
                  onClick={() => {
                    setTestedIds((p) => ({ ...p, [activeQuiz.id]: true }));
                    onAnimateInput(activeQuiz.testInput!);
                  }}
                  className="focus-ring mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-full border px-3 py-2 font-mono text-[10.5px] font-bold disabled:opacity-45"
                  style={{
                    borderColor: C.ctaBorder,
                    backgroundColor: C.ctaBg,
                    color: C.ctaText,
                  }}
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  {hasTested ? 'EXPERIMENT EXECUTED ON T-101' : 'LOCK PREDICTION & RUN TEST ON COLUMN'}
                </button>
              )}
            </div>
          )}

        {/* Type 3: dial_solver */}
        {activeQuiz.type === 'dial_solver' && (
          <div className="mt-3 space-y-3 rounded-xl border p-3" style={{ borderColor: C.glassBorder, backgroundColor: C.bgElevated }}>
            {activeQuiz.targetCheck?.kind === 'optimal_feed_stage' ? (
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
            ) : (
              <>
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
              </>
            )}

            <div className="flex items-center justify-between font-mono text-[10.5px]" style={{ color: C.textSecondary }}>
              <span>
                <MathText text="xD" />{' '}
                <strong style={{ color: C.textPrimary }}>{(result.xD * 100).toFixed(1)}%</strong> ·{' '}
                <MathText text="xB" />{' '}
                <strong style={{ color: C.textPrimary }}>{(result.xB * 100).toFixed(2)}%</strong>
              </span>
              <span style={{ color: dialTargetMet ? C.statusSuccess : C.statusWarning }}>
                {dialTargetMet ? 'TARGET MET ✓' : 'ADJUST SLIDER'}
              </span>
            </div>
          </div>
        )}

        {/* Hint & Ask Gibbs actions */}
        <div className="mt-3 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setShowHintById((p) => ({ ...p, [activeQuiz.id]: !p[activeQuiz.id] }))}
            className="focus-ring hover-band inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold"
            style={{ borderColor: C.glassBorder, color: C.textSecondary, backgroundColor: C.bgElevated }}
          >
            <HelpCircle className="h-3 w-3" aria-hidden="true" />
            {hintVisible ? 'HIDE HINT' : 'HINT'}
          </button>
          <button
            type="button"
            onClick={() =>
              onAskGibbs(
                `Give me Socratic coaching for Quiz Check "${activeQuiz.title}" without giving away the final answer.`,
              )
            }
            className="focus-ring hover-band inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold"
            style={{ borderColor: C.chipBorder, backgroundColor: C.chipBg, color: C.chipText }}
          >
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            ASK GIBBS COACH
          </button>
        </div>

        {hintVisible && (
          <div
            className="mt-2 rounded-xl border px-2.5 py-2 text-[11.5px]"
            style={{ borderColor: C.glassBorder, backgroundColor: C.bgElevated, color: C.textSecondary }}
          >
            <MathText text={activeQuiz.hintPrompt} />
          </div>
        )}
      </div>

      {/* Feedback & Explanation */}
      {showExplanation && (
        <div
          className="rounded-[16px] border p-3.5"
          style={{
            borderColor: isPassed ? C.statusSuccess : C.statusError,
            backgroundColor: isPassed ? 'rgba(22, 101, 52, 0.10)' : 'rgba(176, 62, 32, 0.08)',
          }}
        >
          <div
            className="flex items-center gap-1.5 font-mono text-[10px] font-extrabold tracking-wider"
            style={{ color: isPassed ? C.statusSuccess : C.statusError }}
          >
            {isPassed ? (
              <>
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                CORRECT · ENGINEERING BASIS
              </>
            ) : (
              <>
                <XCircle className="h-4 w-4" aria-hidden="true" />
                CHECK RESULTS · OBSERVE THE COLUMN
              </>
            )}
          </div>
          <p className="mt-1.5 text-[12px] leading-relaxed" style={{ color: C.textPrimary }}>
            <MathText text={activeQuiz.explanation} />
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
        </div>
      )}
    </div>
  );
}
