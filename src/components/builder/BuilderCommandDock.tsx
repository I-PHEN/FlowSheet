'use client';

/**
 * BuilderCommandDock — unified bottom-centered `.glass-strong` command dock
 * for AI Plant Studio (max-width 680px).
 *
 * Houses:
 * - Compact inline starter pills when idle with an empty studio
 * - Integrated 5-stage pipeline status + live action line when building
 * - Expanding multiline brief / edit composer with reset, stop, and submit controls
 */

import { useRef, type KeyboardEvent } from 'react';
import { ArrowRight, ArrowUp, Check, RotateCcw, Sparkles, Square, Wand2 } from 'lucide-react';
import type { BuildPhase, LogEntry } from '@/lib/agent/protocol';
import type { RunStatus } from '@/lib/agent/useAgentRun';
import { C } from '@/lib/design/tokens';
import { Button } from '@/components/ui/button';

const DOCK_STARTERS: ReadonlyArray<{ label: string; prompt: string }> = [
  { label: '1,000 t/d ammonia loop', prompt: '1,000 t/d ammonia plant with synthesis recycle' },
  { label: '500 t/d methanol from syngas', prompt: '500 t/d methanol synthesis from syngas' },
  { label: 'Benzene-toluene distillation', prompt: 'Benzene-toluene distillation column' },
];

const PIPELINE_STAGES: ReadonlyArray<{ id: Exclude<BuildPhase, 'done'>; label: string }> = [
  { id: 'architect', label: 'Architect' },
  { id: 'engineer', label: 'Engineer' },
  { id: 'solver', label: 'Solver' },
  { id: 'critic', label: 'Critic' },
  { id: 'docent', label: 'Docent' },
];

export interface BuilderCommandDockProps {
  brief: string;
  onBriefChange: (value: string) => void;
  onSubmit: () => void;
  onStop: () => void;
  onReset: () => void;
  running: boolean;
  hasGraph: boolean;
  hasSession: boolean;
  status: RunStatus;
  phase: BuildPhase | null;
  entries: LogEntry[];
  doneOk: boolean | null;
  latestDetail?: string | null;
  onSelectStarter?: (prompt: string) => void;
  remixName?: string | null;
}

export function BuilderCommandDock({
  brief,
  onBriefChange,
  onSubmit,
  onStop,
  onReset,
  running,
  hasGraph,
  hasSession,
  status,
  phase,
  entries,
  latestDetail,
  onSelectStarter,
  remixName,
}: BuilderCommandDockProps) {
  const taRef = useRef<HTMLTextAreaElement>(null);

  const handleInput = (val: string) => {
    onBriefChange(val);
    const el = taRef.current;
    if (el) {
      el.style.height = 'auto';
      el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!running && brief.trim()) onSubmit();
    }
  };

  const placeholder = hasGraph
    ? remixName
      ? `Edit ${remixName} (e.g. +20% capacity, add heat recovery)...`
      : 'Describe a plant edit (e.g. +20% capacity, add heat recovery)...'
    : 'Describe any chemical plant to engineer...';

  const canSubmit = brief.trim().length > 0;
  const showStarters = !running && !hasGraph && !hasSession && Boolean(onSelectStarter);

  const visited = new Set<BuildPhase>();
  for (const e of entries) {
    if (e.kind === 'phase' && e.phase) visited.add(e.phase);
  }
  if (phase) visited.add(phase);
  const activeIdx = phase
    ? phase === 'done'
      ? PIPELINE_STAGES.length
      : PIPELINE_STAGES.findIndex((s) => s.id === phase)
    : -1;

  return (
    <div
      className="glass-strong pointer-events-auto flex w-[min(680px,calc(100%-24px))] flex-col overflow-hidden transition-[box-shadow,border-color] duration-200 focus-within:ring-2 focus-within:ring-[var(--fs-accent-line)] focus-within:ring-offset-2 focus-within:ring-offset-[var(--bg-base)]"
      style={{
        borderRadius: C.radiusLg,
      }}
    >
      {/* Integrated starter prompt strip (only on empty idle start) */}
      {showStarters && (
        <div
          className="flex flex-wrap items-center gap-1.5 border-b px-3 py-2"
          style={{ borderColor: C.glassBorder }}
        >
          <span
            className="mr-0.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.1em]"
            style={{ color: C.textMuted }}
          >
            Try:
          </span>
          {DOCK_STARTERS.map((s) => (
            <button
              key={s.label}
              type="button"
              onClick={() => onSelectStarter?.(s.prompt)}
              className="hover-band focus-ring inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11.5px] font-semibold transition-colors"
              style={{
                borderColor: C.glassBorder,
                backgroundColor: C.band,
                color: C.textPrimary,
              }}
            >
              <span>{s.label}</span>
              <ArrowRight className="h-3 w-3 opacity-70" aria-hidden="true" />
            </button>
          ))}
        </div>
      )}

      {/* Integrated live 5-stage pipeline strip while running */}
      {running && (
        <div
          role="status"
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2"
          style={{ borderColor: C.glassBorder }}
        >
          <div className="flex items-center gap-1 overflow-x-auto">
            {PIPELINE_STAGES.map((stage, idx) => {
              const isCurrent = phase === stage.id;
              const isDone =
                status === 'finished' ||
                phase === 'done' ||
                (activeIdx > idx && visited.has(stage.id));
              return (
                <span
                  key={stage.id}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10.5px] font-semibold"
                  style={{
                    color: isCurrent
                      ? C.accentPrimary
                      : isDone
                        ? C.statusSuccess
                        : C.textMuted,
                    backgroundColor: isCurrent ? C.band : 'transparent',
                  }}
                >
                  {isCurrent ? (
                    <span
                      className="bd-pulse inline-block h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: C.accentPrimary }}
                      aria-hidden="true"
                    />
                  ) : isDone ? (
                    <Check className="h-3 w-3" strokeWidth={2.6} aria-hidden="true" />
                  ) : (
                    <span
                      className="inline-block h-1 w-1 rounded-full opacity-55"
                      style={{ backgroundColor: C.textMuted }}
                      aria-hidden="true"
                    />
                  )}
                  <span>{stage.label}</span>
                </span>
              );
            })}
          </div>
          {latestDetail && (
            <span
              className="hidden max-w-[230px] truncate font-mono text-[11px] sm:inline"
              style={{ color: C.textSecondary }}
              title={latestDetail}
            >
              {latestDetail}
            </span>
          )}
        </div>
      )}

      {/* Main Prompt Composer Row */}
      <div className="flex items-end gap-2 p-2.5">
        <span
          className="mb-0.5 ml-0.5 flex h-9 w-9 shrink-0 items-center justify-center border"
          style={{
            backgroundColor: C.band,
            borderColor: C.glassBorder,
            borderRadius: C.radiusSm,
            color: C.textPrimary,
          }}
          aria-hidden="true"
        >
          {hasGraph ? <Wand2 className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
        </span>

        <textarea
          ref={taRef}
          rows={1}
          value={brief}
          disabled={running}
          onChange={(e) => handleInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          aria-label={hasGraph ? 'Describe an edit to the plant' : 'Describe a chemical plant to build'}
          className="max-h-[132px] min-h-[38px] flex-1 resize-none overflow-hidden bg-transparent px-1.5 py-2 text-[14px] font-medium leading-[1.4] outline-none placeholder:text-[var(--text-muted)] placeholder:opacity-100 disabled:opacity-60"
          style={{ color: C.textPrimary }}
        />

        <div className="mb-0.5 flex shrink-0 items-center gap-1.5">
          {running ? (
            <button
              type="button"
              onClick={onStop}
              className="focus-ring inline-flex h-9 items-center gap-1.5 border px-3.5 text-[12.5px] font-bold transition-colors hover:bg-[rgba(224,90,90,0.22)]"
              style={{
                backgroundColor: 'rgba(224, 90, 90, 0.12)',
                borderColor: C.statusError,
                color: C.statusError,
                borderRadius: C.radiusMd,
              }}
              title="Stop build"
            >
              <Square className="h-3 w-3 fill-current" aria-hidden="true" />
              <span>Stop</span>
            </button>
          ) : (
            <>
              {hasSession && (
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  onClick={onReset}
                  className="focus-ring hover-band h-9 w-9 rounded-[12px]"
                  style={{ color: C.textSecondary }}
                  title="Reset studio session"
                  aria-label="Reset studio session"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                </Button>
              )}
              <button
                type="button"
                disabled={!canSubmit}
                onClick={onSubmit}
                className="focus-ring inline-flex h-9 items-center gap-1.5 px-4 text-[12.5px] font-bold transition-[transform,opacity,background-color,filter] duration-150 enabled:hover:-translate-y-px enabled:hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
                style={{
                  backgroundColor: canSubmit ? C.ctaBg : C.bgElevated,
                  color: canSubmit ? C.ctaText : C.textMuted,
                  border: `1px solid ${canSubmit ? C.ctaBorder : C.glassBorder}`,
                  borderRadius: C.radiusMd,
                  boxShadow: canSubmit ? C.ctaShadow : undefined,
                }}
              >
                <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{hasGraph ? 'Apply' : 'Build'}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
