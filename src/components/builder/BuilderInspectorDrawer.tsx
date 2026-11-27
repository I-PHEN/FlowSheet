'use client';

/**
 * BuilderInspectorDrawer — floating inset glass inspector panel for AI Plant Studio.
 *
 * - Floating `rounded-[20px]` glass layer inset from viewport edges; never reflows canvas.
 * - Custom sliding-indicator segmented control (`Trace` | `Unit` | `Streams`).
 * - Vertical timeline Trace tab with timestamps, status dots, and conditional accordions
 *   (zero empty accordions).
 */

import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  AlertCircle,
  ArrowRight,
  Box,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  X,
} from 'lucide-react';
import { executeGraph } from '@/lib/engine';
import type { FlowGraph } from '@/lib/engine/graph';
import { getUnitType, resolveSpecs } from '@/lib/engine/registry';
import { SPECIES } from '@/lib/engine/species';
import type { PlantResult } from '@/lib/engine/types';
import type {
  BuildPhase,
  CriticVerdict,
  LogEntry,
  SolveSummary,
} from '@/lib/agent/protocol';
import type { RunStatus } from '@/lib/agent/useAgentRun';
import { C, STREAM_STYLE } from '@/lib/design/tokens';
import { glyphFor } from '@/lib/flowsheet/glyphs';
import { buildUnit3dHref, hasModel } from '@/lib/three/registry';
import { PHASE_LABEL } from '@/components/builder/SessionPanel';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';

export type InspectorTab = 'trace' | 'unit' | 'streams';

const TAB_ITEMS: Array<{ id: InspectorTab; label: string }> = [
  { id: 'trace', label: 'Trace' },
  { id: 'unit', label: 'Unit' },
  { id: 'streams', label: 'Streams' },
];

export interface BuilderInspectorDrawerProps {
  open: boolean;
  onClose: () => void;
  activeTab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
  graph: FlowGraph | null;
  selectedUnitId: string | null;
  onSelectUnit: (id: string | null) => void;
  entries: LogEntry[];
  status: RunStatus;
  phase: BuildPhase | null;
  solve: SolveSummary | null;
  verdict: CriticVerdict | null;
  doneOk: boolean | null;
  plantId?: string | null;
}

interface PhaseGroup {
  id: string;
  phase: BuildPhase;
  label: string;
  thoughts: string[];
  tools: Array<{ key: number; name: string; ok: boolean; target: string; summary: string }>;
}

function trySolveGraph(graph: FlowGraph | null): PlantResult | null {
  if (!graph || graph.units.length === 0) return null;
  try {
    return executeGraph(graph);
  } catch {
    return null;
  }
}

export function BuilderInspectorDrawer({
  open,
  onClose,
  activeTab,
  onTabChange,
  graph,
  selectedUnitId,
  onSelectUnit,
  entries,
  status,
  phase,
  solve,
  verdict,
  doneOk,
  plantId,
}: BuilderInspectorDrawerProps) {
  const reduced = useReducedMotion();
  const [toggledGroups, setToggledGroups] = useState<Record<string, boolean>>({});
  const [phaseTimes, setPhaseTimes] = useState<Record<string, string>>({});
  const running = status === 'running';

  const { latestBrief, groups, alerts } = useMemo(() => {
    let brief = '';
    const lastUserIdx = entries.reduce((acc, e, idx) => (e.kind === 'user' ? idx : acc), -1);
    const slice = lastUserIdx >= 0 ? entries.slice(lastUserIdx) : entries;
    if (lastUserIdx >= 0) {
      brief = entries[lastUserIdx].text ?? '';
    }

    const builtGroups: PhaseGroup[] = [];
    let current: PhaseGroup | null = null;
    const foundAlerts: Array<{ key: number; kind: 'error' | 'note'; text: string }> = [];

    for (const e of slice) {
      if (e.kind === 'phase' && e.phase && e.phase !== 'done') {
        current = {
          id: `${e.phase}-${e.key}`,
          phase: e.phase,
          label: PHASE_LABEL[e.phase] ?? e.phase,
          thoughts: [],
          tools: [],
        };
        builtGroups.push(current);
      } else if (e.kind === 'message' && e.text) {
        if (current) current.thoughts.push(e.text);
      } else if (e.kind === 'tool' && e.tool) {
        if (!current) {
          current = {
            id: `engineer-${e.key}`,
            phase: 'engineer',
            label: PHASE_LABEL.engineer,
            thoughts: [],
            tools: [],
          };
          builtGroups.push(current);
        }
        current.tools.push({
          key: e.key,
          name: e.tool,
          ok: e.ok !== false,
          target: e.target ?? '',
          summary: e.text ?? '',
        });
      } else if ((e.kind === 'error' || e.kind === 'note') && e.text) {
        foundAlerts.push({ key: e.key, kind: e.kind, text: e.text });
      }
    }

    return { latestBrief: brief, groups: builtGroups, alerts: foundAlerts };
  }, [entries]);

  // Record arrival timestamp for each trace step outside render
  useEffect(() => {
    const missing = groups.filter((g) => !phaseTimes[g.id]);
    if (missing.length === 0) return;
    const stamp = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    const timer = window.setTimeout(() => {
      setPhaseTimes((prev) => {
        const next = { ...prev };
        for (const g of missing) {
          if (!next[g.id]) next[g.id] = stamp;
        }
        return next;
      });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [groups, phaseTimes]);

  const liveSolve = useMemo(() => trySolveGraph(graph), [graph]);

  const selectedUnit = useMemo(
    () => (graph && selectedUnitId ? graph.units.find((u) => u.id === selectedUnitId) ?? null : null),
    [graph, selectedUnitId],
  );
  const selectedDef = selectedUnit ? getUnitType(selectedUnit.type) : null;
  const selectedSpecs = selectedUnit && selectedDef ? resolveSpecs(selectedUnit) : null;
  const selectedKind = selectedUnit ? glyphFor(selectedUnit.type) : undefined;
  const can3d = selectedKind ? hasModel(selectedKind) : false;
  const href3d =
    selectedUnit && graph
      ? buildUnit3dHref(graph, selectedUnit.id, plantId ?? undefined)
      : '#';

  const unitConnections = useMemo(() => {
    if (!graph || !selectedUnit) return { incoming: [], outgoing: [] };
    return {
      incoming: graph.streams.filter((s) => !s.implicit && s.to?.unit === selectedUnit.id),
      outgoing: graph.streams.filter((s) => !s.implicit && s.from.unit === selectedUnit.id),
    };
  }, [graph, selectedUnit]);

  const visibleStreams = useMemo(
    () => (graph ? graph.streams.filter((s) => !s.implicit) : []),
    [graph],
  );

  const activeIndex = TAB_ITEMS.findIndex((t) => t.id === activeTab);

  const handleTabKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      onTabChange(TAB_ITEMS[(activeIndex + 1) % TAB_ITEMS.length].id);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      onTabChange(TAB_ITEMS[(activeIndex - 1 + TAB_ITEMS.length) % TAB_ITEMS.length].id);
    }
  };

  const toggleGroup = (id: string, currentlyExpanded: boolean) => {
    setToggledGroups((prev) => ({ ...prev, [id]: !currentlyExpanded }));
  };

  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.aside
          key="studio-inspector"
          initial={reduced ? { opacity: 0 } : { opacity: 0, x: 20, scale: 0.985 }}
          animate={reduced ? { opacity: 1 } : { opacity: 1, x: 0, scale: 1 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, x: 20, scale: 0.985 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          aria-label="Studio inspector"
          className="glass fixed bottom-[96px] right-3 top-[68px] z-30 flex w-[calc(100vw-24px)] flex-col overflow-hidden sm:w-[388px]"
          style={{ borderRadius: C.radiusLg }}
        >
          {/* Floating Panel Header */}
          <div
            className="flex shrink-0 items-center justify-between border-b px-4 py-3"
            style={{ borderColor: C.glassBorder }}
          >
            <div className="flex items-center gap-2">
              <span
                className="text-[14px] font-extrabold tracking-tight"
                style={{ color: C.textPrimary }}
              >
                Inspector
              </span>
              {running && phase && (
                <span
                  className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold"
                  style={{
                    borderColor: C.glassBorder,
                    color: C.accentPrimary,
                    backgroundColor: C.bgBase,
                  }}
                >
                  <span
                    className="bd-pulse inline-block h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: C.accentPrimary }}
                  />
                  {PHASE_LABEL[phase]}
                </span>
              )}
              {!running && doneOk !== null && (
                <span
                  className="rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold"
                  style={{
                    borderColor: doneOk ? C.statusSuccess : C.statusWarning,
                    color: doneOk ? C.statusSuccess : C.statusWarning,
                    backgroundColor: C.bgElevated,
                  }}
                >
                  {doneOk ? 'SOLVED' : 'CHECK'}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close inspector"
              className="focus-ring hover-band flex h-7 w-7 items-center justify-center rounded-lg border transition-colors"
              style={{
                borderColor: C.glassBorder,
                color: C.textSecondary,
                backgroundColor: C.bgElevated,
              }}
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* Segmented Control Tabs with Sliding Glass Pill Indicator */}
          <div className="shrink-0 border-b px-4 py-2.5" style={{ borderColor: C.glassBorder }}>
            <div
              role="tablist"
              aria-label="Inspector views"
              onKeyDown={handleTabKeyDown}
              className="relative grid grid-cols-3 border p-1"
              style={{
                backgroundColor: C.bgBase,
                borderColor: C.glassBorder,
                borderRadius: C.radiusMd,
              }}
            >
              {/* Sliding indicator */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-1 left-1 w-[calc((100%-8px)/3)] border transition-transform duration-200 ease-out"
                style={{
                  transform: `translateX(${activeIndex * 100}%)`,
                  backgroundColor: C.bgElevated,
                  borderColor: C.glassBorder,
                  borderRadius: C.radiusSm,
                  boxShadow: `inset 0 1px 0 0 ${C.glassHighlight}, var(--fs-tip-shadow)`,
                }}
              />
              {TAB_ITEMS.map((item) => {
                const selected = item.id === activeTab;
                const countSuffix =
                  item.id === 'streams' && visibleStreams.length > 0
                    ? ` (${visibleStreams.length})`
                    : '';
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    id={`inspector-tab-${item.id}`}
                    aria-selected={selected}
                    aria-controls={`inspector-panel-${item.id}`}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => onTabChange(item.id)}
                    className="focus-ring relative z-10 flex h-8 items-center justify-center rounded-[10px] text-[12px] font-bold transition-colors"
                    style={{ color: selected ? C.textPrimary : C.textSecondary }}
                  >
                    {item.label}
                    {countSuffix && (
                      <span className="ml-1 font-mono text-[11px]" style={{ color: C.textMuted }}>
                        {visibleStreams.length}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tab Panels */}
          {activeTab === 'trace' && (
            <div
              role="tabpanel"
              id="inspector-panel-trace"
              aria-labelledby="inspector-tab-trace"
              className="min-h-0 flex-1 overflow-hidden"
            >
              <ScrollArea className="h-full">
                <div className="space-y-3.5 p-4">
                  {entries.length === 0 ? (
                    <div
                      className="rounded-2xl border border-dashed p-5 text-[13px] leading-relaxed"
                      style={{
                        borderColor: C.glassBorder,
                        backgroundColor: C.bgElevated,
                        color: C.textSecondary,
                      }}
                    >
                      <div
                        className="mb-1 font-mono text-[11px] font-bold uppercase tracking-[0.1em]"
                        style={{ color: C.textMuted }}
                      >
                        No trace recorded yet
                      </div>
                      Start a build from the command bar below to follow Architect, Engineer, Solver,
                      Critic, and Docent step by step.
                    </div>
                  ) : (
                    <>
                      {/* Brief Card — glass-strong */}
                      {latestBrief && (
                        <div
                          className="glass-strong p-3.5"
                          style={{ borderRadius: C.radiusMd }}
                        >
                          <div
                            className="font-mono text-[11px] font-bold uppercase tracking-[0.12em]"
                            style={{ color: C.accentPrimary }}
                          >
                            Design Brief
                          </div>
                          <p
                            className="mt-1.5 text-[13px] font-medium leading-relaxed"
                            style={{ color: C.textPrimary }}
                          >
                            {latestBrief}
                          </p>
                        </div>
                      )}

                      {/* Vertical Timeline Agent Trace (no empty accordions) */}
                      {groups.length > 0 && (
                        <div className="relative pl-5">
                          {/* Continuous timeline guide line */}
                          <div
                            className="absolute bottom-3 left-[7px] top-3 w-px"
                            style={{ backgroundColor: C.glassBorder }}
                            aria-hidden="true"
                          />

                          <div className="space-y-2.5">
                            {groups.map((g, idx) => {
                              const isLatest = idx === groups.length - 1;
                              const hasDetails = g.thoughts.length > 0 || g.tools.length > 0;
                              const expanded = hasDetails
                                ? (toggledGroups[g.id] ?? (running && isLatest))
                                : false;
                              const isActiveStep = running && isLatest;
                              const hasToolFailure = g.tools.some((t) => !t.ok);
                              const dotColor = hasToolFailure
                                ? C.statusWarning
                                : isActiveStep
                                  ? C.statusRunning
                                  : C.statusSuccess;
                              const actionCount = g.tools.length;
                              const okCount = g.tools.filter((t) => t.ok).length;
                              const summaryLabel =
                                actionCount > 0
                                  ? `${okCount}/${actionCount} actions`
                                  : isActiveStep
                                    ? 'In progress'
                                    : 'Done';

                              return (
                                <div key={g.id} className="relative">
                                  {/* Timeline dot on vertical rail */}
                                  <span
                                    className={`absolute -left-5 top-3.5 flex h-[15px] w-[15px] items-center justify-center rounded-full border ${
                                      isActiveStep ? 'bd-pulse' : ''
                                    }`}
                                    style={{
                                      backgroundColor: C.bgElevated,
                                      borderColor: dotColor,
                                      color: dotColor,
                                    }}
                                    aria-hidden="true"
                                  >
                                    {!isActiveStep ? (
                                      <Check className="h-2.5 w-2.5" strokeWidth={2.75} />
                                    ) : (
                                      <span
                                        className="h-1.5 w-1.5 rounded-full"
                                        style={{ backgroundColor: dotColor }}
                                      />
                                    )}
                                  </span>

                                  <div
                                    className="overflow-hidden border"
                                    style={{
                                      borderColor: C.glassBorder,
                                      backgroundColor: C.bgElevated,
                                      borderRadius: C.radiusMd,
                                    }}
                                  >
                                    {hasDetails ? (
                                      <button
                                        type="button"
                                        onClick={() => toggleGroup(g.id, expanded)}
                                        aria-expanded={expanded}
                                        className="focus-ring hover-band flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left"
                                      >
                                        <div className="flex min-w-0 items-center gap-1.5">
                                          {expanded ? (
                                            <ChevronDown
                                              className="h-3.5 w-3.5 shrink-0"
                                              style={{ color: C.textSecondary }}
                                            />
                                          ) : (
                                            <ChevronRight
                                              className="h-3.5 w-3.5 shrink-0"
                                              style={{ color: C.textSecondary }}
                                            />
                                          )}
                                          <span
                                            className="truncate text-[12.5px] font-bold"
                                            style={{ color: C.textPrimary }}
                                          >
                                            {g.label}
                                          </span>
                                        </div>
                                        <div className="flex shrink-0 items-center gap-2 font-mono text-[11px]">
                                          <span style={{ color: C.textSecondary }}>{summaryLabel}</span>
                                          <span style={{ color: C.textMuted }}>
                                            {phaseTimes[g.id] ?? '···'}
                                          </span>
                                        </div>
                                      </button>
                                    ) : (
                                      <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                                        <span
                                          className="truncate text-[12.5px] font-bold"
                                          style={{ color: C.textPrimary }}
                                        >
                                          {g.label}
                                        </span>
                                        <div className="flex shrink-0 items-center gap-2 font-mono text-[11px]">
                                          <span style={{ color: C.textSecondary }}>{summaryLabel}</span>
                                          <span style={{ color: C.textMuted }}>
                                            {phaseTimes[g.id] ?? '···'}
                                          </span>
                                        </div>
                                      </div>
                                    )}

                                    {hasDetails && expanded && (
                                      <div
                                        className="space-y-2 border-t px-3 py-2.5"
                                        style={{ borderColor: C.glassBorder }}
                                      >
                                        {g.thoughts.slice(-3).map((txt, ti) => (
                                          <p
                                            key={ti}
                                            className="text-[12px] leading-relaxed"
                                            style={{ color: C.textSecondary }}
                                          >
                                            {txt}
                                          </p>
                                        ))}
                                        {g.tools.length > 0 && (
                                          <div className="space-y-1 pt-0.5">
                                            {g.tools.map((tl) => (
                                              <div
                                                key={tl.key}
                                                className="flex items-center justify-between gap-2 font-mono text-[11px]"
                                              >
                                                <span
                                                  className="flex min-w-0 items-center gap-1.5 truncate"
                                                  style={{ color: C.textPrimary }}
                                                >
                                                  <span
                                                    className="inline-block h-1.5 w-1.5 shrink-0 rounded-full"
                                                    style={{
                                                      backgroundColor: tl.ok
                                                        ? C.statusSuccess
                                                        : C.statusError,
                                                    }}
                                                  />
                                                  <span className="font-semibold">{tl.name}</span>
                                                  {tl.target && (
                                                    <span style={{ color: C.textSecondary }}>
                                                      {tl.target}
                                                    </span>
                                                  )}
                                                </span>
                                                <span
                                                  className="shrink-0"
                                                  style={{
                                                    color: tl.ok ? C.textMuted : C.statusError,
                                                  }}
                                                >
                                                  {tl.ok ? 'ok' : 'retry'}
                                                </span>
                                              </div>
                                            ))}
                                          </div>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Solve KPIs */}
                      {solve && (
                        <div
                          className="border p-3.5"
                          style={{
                            borderColor: C.glassBorder,
                            backgroundColor: C.bgElevated,
                            borderRadius: C.radiusMd,
                          }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className="font-mono text-[11px] font-bold uppercase tracking-[0.1em]"
                              style={{ color: C.textMuted }}
                            >
                              Solver Summary
                            </span>
                            <span
                              className="inline-flex items-center gap-1 font-mono text-[11px] font-bold"
                              style={{ color: solve.converged ? C.statusSuccess : C.statusWarning }}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              {solve.converged
                                ? `Converged (${solve.solveMs < 1 ? solve.solveMs.toFixed(2) : Math.round(solve.solveMs)}ms)`
                                : 'Unconverged'}
                            </span>
                          </div>
                          <div className="mt-2.5 grid grid-cols-2 gap-2">
                            {(solve.kpis.familyKpis && solve.kpis.familyKpis.length > 0
                              ? solve.kpis.familyKpis.slice(0, 4).map((f) => ({
                                  label: f.label.toUpperCase(),
                                  value: f.value,
                                }))
                              : [
                                  {
                                    label: 'PRODUCTION',
                                    value: `${Math.round(solve.kpis.productionTpd).toLocaleString()} t/d`,
                                  },
                                  {
                                    label: 'PURITY',
                                    value: `${(solve.kpis.productPurityWt * 100).toFixed(1)} wt%`,
                                  },
                                  {
                                    label: 'CONVERSION',
                                    value: `${(solve.kpis.perPassConv * 100).toFixed(1)}%`,
                                  },
                                  {
                                    label: 'MASS ERR',
                                    value: solve.balanceWorstRelErr.toExponential(1),
                                  },
                                ]
                            ).map((item) => (
                              <div
                                key={item.label}
                                className="rounded-xl border px-2.5 py-2"
                                style={{
                                  borderColor: C.glassBorder,
                                  backgroundColor: C.bgBase,
                                }}
                              >
                                <div
                                  className="font-mono text-[11px] font-bold"
                                  style={{ color: C.textMuted }}
                                >
                                  {item.label}
                                </div>
                                <div
                                  className="mt-0.5 font-mono text-[12.5px] font-bold"
                                  style={{ color: C.textPrimary }}
                                >
                                  {item.value}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Critic Verdict */}
                      {verdict && (
                        <div
                          className="border p-3.5"
                          style={{
                            borderColor: C.glassBorder,
                            backgroundColor: C.bgElevated,
                            borderRadius: C.radiusMd,
                          }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className="font-mono text-[11px] font-bold uppercase tracking-[0.1em]"
                              style={{ color: C.textMuted }}
                            >
                              Critic Verdict
                            </span>
                            <span
                              className="rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold"
                              style={{
                                borderColor:
                                  verdict.verdict === 'pass' ? C.statusSuccess : C.statusWarning,
                                color:
                                  verdict.verdict === 'pass' ? C.statusSuccess : C.statusWarning,
                              }}
                            >
                              {verdict.verdict.toUpperCase()} · {verdict.score}/100
                            </span>
                          </div>
                          <p
                            className="mt-2 text-[12.5px] leading-relaxed"
                            style={{ color: C.textSecondary }}
                          >
                            {verdict.summary}
                          </p>
                          {verdict.issues.length > 0 && (
                            <ul className="mt-2 space-y-1">
                              {verdict.issues.slice(0, 3).map((iss, i) => (
                                <li
                                  key={i}
                                  className="flex gap-1.5 text-[12px] leading-relaxed"
                                  style={{ color: C.textSecondary }}
                                >
                                  <span style={{ color: C.statusWarning }}>·</span>
                                  <span>{iss}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}

                      {/* Alerts / Notes */}
                      {alerts.map((al) => (
                        <div
                          key={al.key}
                          className="flex items-start gap-2 rounded-xl border px-3 py-2.5 text-[12.5px]"
                          style={{
                            borderColor: al.kind === 'error' ? C.statusError : C.glassBorder,
                            backgroundColor: C.bgElevated,
                            color: al.kind === 'error' ? C.statusError : C.textSecondary,
                          }}
                        >
                          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>{al.text}</span>
                        </div>
                      ))}
                    </>
                  )}
                </div>
              </ScrollArea>
            </div>
          )}

          {activeTab === 'unit' && (
            <div
              role="tabpanel"
              id="inspector-panel-unit"
              aria-labelledby="inspector-tab-unit"
              className="min-h-0 flex-1 overflow-hidden"
            >
              <ScrollArea className="h-full">
                <div className="space-y-4 p-4">
                  {selectedUnit && selectedDef && selectedSpecs ? (
                    <>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-baseline gap-2">
                            <span
                              className="font-mono text-[16px] font-extrabold"
                              style={{ color: C.textPrimary }}
                            >
                              {selectedUnit.id}
                            </span>
                            <span
                              className="text-[13.5px] font-bold"
                              style={{ color: C.textSecondary }}
                            >
                              {selectedDef.name}
                            </span>
                          </div>
                          <p
                            className="mt-1 text-[12.5px] leading-relaxed"
                            style={{ color: C.textMuted }}
                          >
                            {selectedDef.model(selectedSpecs)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onSelectUnit(null)}
                          className="focus-ring hover-band shrink-0 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold"
                          style={{ borderColor: C.glassBorder, color: C.textSecondary }}
                        >
                          Clear
                        </button>
                      </div>

                      {can3d && (
                        <Button
                          asChild
                          size="sm"
                          className="focus-ring h-9 w-full rounded-xl border text-[12.5px] font-bold transition-[transform,filter] duration-150 hover:-translate-y-px hover:brightness-110"
                          style={{
                            backgroundColor: C.ctaBg,
                            color: C.ctaText,
                            borderColor: C.ctaBorder,
                            boxShadow: C.ctaShadow,
                          }}
                        >
                          <Link href={href3d}>
                            <Box className="h-3.5 w-3.5" aria-hidden="true" />
                            Inspect in 3D
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                        </Button>
                      )}

                      <Separator style={{ backgroundColor: C.glassBorder }} />

                      <div>
                        <div
                          className="font-mono text-[11px] font-bold uppercase tracking-[0.1em]"
                          style={{ color: C.textMuted }}
                        >
                          Connected Streams
                        </div>
                        <div className="mt-2 grid grid-cols-2 gap-2">
                          <div
                            className="rounded-xl border p-2.5"
                            style={{ borderColor: C.glassBorder, backgroundColor: C.bgBase }}
                          >
                            <div
                              className="font-mono text-[11px] font-bold"
                              style={{ color: C.textMuted }}
                            >
                              IN ({unitConnections.incoming.length})
                            </div>
                            <div className="mt-1.5 flex flex-wrap gap-1">
                              {unitConnections.incoming.length > 0 ? (
                                unitConnections.incoming.map((s) => (
                                  <Badge
                                    key={s.id}
                                    variant="outline"
                                    className="font-mono text-[11px]"
                                    style={{
                                      borderColor: STREAM_STYLE[s.cls]?.color ?? C.glassBorder,
                                      color: C.textPrimary,
                                      backgroundColor: C.bgElevated,
                                    }}
                                  >
                                    {s.id}
                                  </Badge>
                                ))
                              ) : (
                                <span
                                  className="font-mono text-[11px]"
                                  style={{ color: C.textMuted }}
                                >
                                  —
                                </span>
                              )}
                            </div>
                          </div>

                          <div
                            className="rounded-xl border p-2.5"
                            style={{ borderColor: C.glassBorder, backgroundColor: C.bgBase }}
                          >
                            <div
                              className="font-mono text-[11px] font-bold"
                              style={{ color: C.textMuted }}
                            >
                              OUT ({unitConnections.outgoing.length})
                            </div>
                            <div className="mt-1.5 flex flex-wrap gap-1">
                              {unitConnections.outgoing.length > 0 ? (
                                unitConnections.outgoing.map((s) => (
                                  <Badge
                                    key={s.id}
                                    variant="outline"
                                    className="font-mono text-[11px]"
                                    style={{
                                      borderColor: STREAM_STYLE[s.cls]?.color ?? C.glassBorder,
                                      color: C.textPrimary,
                                      backgroundColor: C.bgElevated,
                                    }}
                                  >
                                    {s.id}
                                  </Badge>
                                ))
                              ) : (
                                <span
                                  className="font-mono text-[11px]"
                                  style={{ color: C.textMuted }}
                                >
                                  —
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div>
                        <div
                          className="font-mono text-[11px] font-bold uppercase tracking-[0.1em]"
                          style={{ color: C.textMuted }}
                        >
                          Design Specifications
                        </div>
                        {selectedDef.specFields.length > 0 ? (
                          <div className="mt-2 space-y-1">
                            {selectedDef.specFields.map((f) => {
                              const val = selectedSpecs[f.key];
                              const changed = JSON.stringify(val) !== JSON.stringify(f.default);
                              const shown = Array.isArray(val) ? `[${val.join(', ')}]` : String(val);
                              return (
                                <div
                                  key={f.key}
                                  className="flex items-baseline justify-between gap-3 border-b border-dashed py-1.5"
                                  style={{ borderColor: C.glassBorder }}
                                >
                                  <span
                                    className="font-mono text-[11.5px]"
                                    style={{ color: C.textSecondary }}
                                  >
                                    {f.key}
                                    {f.unit ? ` (${f.unit})` : ''}
                                  </span>
                                  <span
                                    className="font-mono text-[12px] font-bold"
                                    style={{ color: changed ? C.textPrimary : C.textMuted }}
                                  >
                                    {shown}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <p className="mt-1.5 text-[12.5px]" style={{ color: C.textSecondary }}>
                            No configurable design parameters for this unit.
                          </p>
                        )}
                      </div>
                    </>
                  ) : (
                    <div
                      className="rounded-2xl border border-dashed p-5 text-[13px] leading-relaxed"
                      style={{
                        borderColor: C.glassBorder,
                        backgroundColor: C.bgElevated,
                        color: C.textSecondary,
                      }}
                    >
                      Click any unit on the flowsheet canvas to inspect its parameters and open its
                      3D cutaway view.
                    </div>
                  )}
                </div>
              </ScrollArea>
            </div>
          )}

          {activeTab === 'streams' && (
            <div
              role="tabpanel"
              id="inspector-panel-streams"
              aria-labelledby="inspector-tab-streams"
              className="min-h-0 flex-1 overflow-hidden"
            >
              <ScrollArea className="h-full">
                <div className="space-y-2.5 p-4">
                  {visibleStreams.length === 0 ? (
                    <div
                      className="rounded-2xl border border-dashed p-5 text-[13px] leading-relaxed"
                      style={{
                        borderColor: C.glassBorder,
                        backgroundColor: C.bgElevated,
                        color: C.textSecondary,
                      }}
                    >
                      Streams will populate here as the Engineer wires up units on the sheet.
                    </div>
                  ) : (
                    visibleStreams.map((s) => {
                      const stColor = STREAM_STYLE[s.cls]?.color ?? C.accentSecondary;
                      const solved = liveSolve?.streams[s.id];
                      const totFlow = solved ? solved.n.reduce((a, b) => a + b, 0) : 0;
                      const topSpecies =
                        solved && totFlow > 0
                          ? solved.n
                              .map((v, i) => ({ sp: SPECIES[i], pct: (v / totFlow) * 100 }))
                              .filter((x) => x.pct > 0.5)
                              .sort((a, b) => b.pct - a.pct)
                              .slice(0, 2)
                          : [];

                      return (
                        <div
                          key={s.id}
                          className="border p-3"
                          style={{
                            borderColor: C.glassBorder,
                            backgroundColor: C.bgElevated,
                            borderRadius: C.radiusMd,
                          }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2">
                              <span
                                className="shrink-0 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold"
                                style={{
                                  borderColor: stColor,
                                  color: C.textPrimary,
                                  backgroundColor: C.bgBase,
                                }}
                              >
                                {s.id}
                              </span>
                              <span
                                className="truncate text-[12.5px] font-bold"
                                style={{ color: C.textPrimary }}
                              >
                                {s.name || s.cls}
                              </span>
                            </div>
                            <span
                              className="shrink-0 font-mono text-[11px]"
                              style={{ color: C.textMuted }}
                            >
                              {s.from.unit} → {s.to ? s.to.unit : 'sink'}
                            </span>
                          </div>

                          {solved ? (
                            <div className="mt-2 space-y-1">
                              <div
                                className="flex items-center justify-between font-mono text-[11.5px]"
                                style={{ color: C.textSecondary }}
                              >
                                <span>{(solved.T - 273.15).toFixed(0)} °C</span>
                                <span>{(solved.P / 1e5).toFixed(1)} bar</span>
                                <span
                                  style={{ color: C.textPrimary }}
                                  className="font-bold"
                                >
                                  {totFlow.toFixed(0)} kmol/h
                                </span>
                              </div>
                              {topSpecies.length > 0 && (
                                <div
                                  className="font-mono text-[11px]"
                                  style={{ color: C.textMuted }}
                                >
                                  {topSpecies.map((x) => `${x.sp} ${x.pct.toFixed(1)}%`).join(' · ')}
                                </div>
                              )}
                            </div>
                          ) : (
                            <div
                              className="mt-1.5 font-mono text-[11px]"
                              style={{ color: C.textMuted }}
                            >
                              class: {s.cls}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </ScrollArea>
            </div>
          )}
        </motion.aside>
      )}
    </AnimatePresence>
  );
}

function kindParam(k: string): string {
  return encodeURIComponent(k);
}
