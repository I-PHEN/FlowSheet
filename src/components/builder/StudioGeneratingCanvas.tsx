'use client';

/**
 * StudioGeneratingCanvas — unobstructed centered blueprint skeleton for
 * AI Plant Studio. Starter prompts and live pipeline progress live inside
 * `BuilderCommandDock` so the canvas stays completely calm and uncluttered.
 */

import { motion, useReducedMotion } from 'framer-motion';
import { RotateCcw } from 'lucide-react';
import type { BuildPhase } from '@/lib/agent/protocol';
import type { RunStatus } from '@/lib/agent/useAgentRun';
import { C } from '@/lib/design/tokens';

const GHOST_UNITS = [
  { id: 'F-101', label: 'FEED', x: 110, y: 204, w: 72, h: 72, rx: 36, delay: 0 },
  { id: 'E-101', label: 'PREHEATER', x: 280, y: 210, w: 90, h: 60, rx: 14, delay: 90 },
  { id: 'R-101', label: 'REACTOR / COLUMN', x: 472, y: 146, w: 120, h: 184, rx: 24, delay: 180 },
  { id: 'V-101', label: 'SEPARATOR', x: 702, y: 176, w: 92, h: 128, rx: 22, delay: 270 },
  { id: 'K-101', label: 'RECYCLE', x: 488, y: 388, w: 88, h: 52, rx: 26, delay: 360 },
] as const;

const GHOST_STREAMS = [
  'M 182 240 H 280',
  'M 370 240 H 472',
  'M 592 240 H 702',
  'M 794 228 H 964',
  'M 748 304 V 414 H 576',
  'M 488 414 H 232 V 256 H 280',
] as const;

function GhostFlowsheetSkeleton({ active }: { active: boolean }) {
  const strokeColor = active ? C.accentSecondary : C.textMuted;
  const labelColor = active ? C.textPrimary : C.textSecondary;

  return (
    <div
      className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden p-6 sm:p-14"
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 1080 490"
        className="h-full max-h-[560px] w-full max-w-[1040px]"
        style={{ opacity: active ? 0.94 : 0.62 }}
      >
        <rect
          x="24"
          y="20"
          width="1032"
          height="450"
          rx="18"
          fill="var(--sheet-glass-fill)"
          strokeWidth="1.2"
          strokeDasharray="6 6"
          style={{ stroke: C.glassBorder }}
        />

        {GHOST_STREAMS.map((d, i) => (
          <path
            key={i}
            d={d}
            fill="none"
            strokeWidth={active ? 2.4 : 1.7}
            strokeDasharray={active ? '8 10' : '6 8'}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="fs-ghost-flow"
            style={{
              stroke: strokeColor,
              opacity: active ? 0.9 : 0.45,
            }}
          />
        ))}

        {GHOST_UNITS.map((u) => (
          <g
            key={u.id}
            className={active ? 'bd-unit-in' : undefined}
            style={active ? { animationDelay: `${u.delay}ms` } : undefined}
          >
            <rect
              x={u.x}
              y={u.y}
              width={u.w}
              height={u.h}
              rx={u.rx}
              strokeWidth={active ? 2 : 1.5}
              strokeDasharray="6 5"
              style={{
                fill: 'var(--glass-bg)',
                stroke: active ? C.accentPrimary : C.glassBorder,
              }}
            />
            <text
              x={u.x + u.w / 2}
              y={u.y + u.h / 2 + 4}
              textAnchor="middle"
              fontSize="12"
              fontWeight="700"
              style={{
                fill: labelColor,
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              }}
            >
              {u.id}
            </text>
            <text
              x={u.x + u.w / 2}
              y={u.y + u.h + 18}
              textAnchor="middle"
              fontSize="10.5"
              fontWeight="600"
              letterSpacing="0.06em"
              style={{
                fill: labelColor,
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              }}
            >
              {u.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export interface StudioGeneratingCanvasProps {
  status: RunStatus;
  phase: BuildPhase | null;
  doneOk: boolean | null;
  latestDetail?: string | null;
  onReset: () => void;
}

export function StudioGeneratingCanvas({
  status,
  doneOk,
  latestDetail,
  onReset,
}: StudioGeneratingCanvasProps) {
  const reduced = useReducedMotion();
  const running = status === 'running';

  return (
    <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
      {/* Unobstructed centered animated ghost flowsheet */}
      <GhostFlowsheetSkeleton active={running} />

      {/* Compact inline retry banner if an initial build finishes incomplete */}
      {status === 'finished' && doneOk === false && (
        <motion.div
          key="studio-stopped-pill"
          initial={reduced ? { opacity: 1 } : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="glass-strong pointer-events-auto absolute bottom-[96px] left-1/2 z-20 flex w-[min(640px,calc(100vw-24px))] -translate-x-1/2 items-center justify-between gap-3 rounded-full px-4 py-2"
        >
          <span className="truncate text-[12.5px] font-medium" style={{ color: C.textSecondary }}>
            {latestDetail?.trim() || 'Build did not complete — describe a plant below to try again.'}
          </span>
          <button
            type="button"
            onClick={onReset}
            className="glass-pill focus-ring inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-semibold"
            style={{ color: C.textPrimary }}
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            Reset
          </button>
        </motion.div>
      )}
    </div>
  );
}
