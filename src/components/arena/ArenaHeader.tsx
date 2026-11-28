'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowLeft, Cpu, MessageSquare, PanelRight, PanelRightClose } from 'lucide-react';
import { ProcessXMark } from '@/components/brand/ProcessXMark';
import { ThemeToggle } from '@/components/ThemeToggle';
import type { ArenaMode } from '@/lib/arena/types';
import { C } from '@/lib/design/tokens';

const MODES: Array<{ id: ArenaMode; label: string }> = [
  { id: 'guide', label: 'Guide' },
  { id: 'lab', label: 'Lab' },
  { id: 'autopsy', label: 'Autopsy' },
  { id: 'quiz', label: 'Quiz' },
];

export interface ArenaHeaderProps {
  mode: ArenaMode;
  onModeChange: (mode: ArenaMode) => void;
  equipmentTag: string;
  telemetrySlot?: ReactNode;
  drawerOpen: boolean;
  onToggleDrawer: () => void;
  lowPower: boolean;
  onToggleLowPower: () => void;
  drawerBadgeText?: string | null;
  drawerBadgeTone?: 'warning' | 'chip';
  onOpenFeedback?: () => void;
}

export function ArenaHeader({
  mode,
  onModeChange,
  equipmentTag,
  telemetrySlot,
  drawerOpen,
  onToggleDrawer,
  lowPower,
  onToggleLowPower,
  drawerBadgeText = null,
  drawerBadgeTone = 'chip',
  onOpenFeedback,
}: ArenaHeaderProps) {
  return (
    <header className="pointer-events-none absolute inset-x-2.5 top-2.5 z-30 flex flex-nowrap items-center justify-between gap-1.5 sm:inset-x-3 sm:top-3 sm:gap-2">
      {/* Left: Brand Pill + Live Equipment Telemetry Slot */}
      <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
        <div className="glass pointer-events-auto inline-flex h-[38px] shrink-0 items-center gap-1.5 rounded-full pl-1 pr-2 sm:h-[40px] sm:gap-2 sm:pl-1.5 sm:pr-3.5">
          <Link
            href="/"
            aria-label="Back to ProcessX cover"
            className="focus-ring hover-band flex h-7 w-7 shrink-0 items-center justify-center rounded-full border"
            style={{
              borderColor: C.glassBorder,
              color: C.textPrimary,
              backgroundColor: C.bgElevated,
            }}
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          <ProcessXMark size={20} className="shrink-0" />
          <span
            className="font-display hidden text-[17px] font-medium tracking-tight min-[420px]:inline"
            style={{ color: C.textPrimary }}
          >
            ProcessX
          </span>
          <span
            className="hidden rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-bold tracking-[0.12em] sm:inline-flex"
            style={{
              borderColor: C.glassBorder,
              color: C.textMuted,
              backgroundColor: C.bgBase,
            }}
          >
            {equipmentTag}
          </span>
        </div>

        {telemetrySlot}
      </div>

      {/* Center: 4 Intent-Driven Mode Switcher */}
      <nav
        className="glass pointer-events-auto flex h-[38px] shrink-0 items-center overflow-hidden rounded-full p-0.5 font-mono text-[10px] font-bold tracking-[0.07em] sm:h-[40px] sm:p-1 sm:text-[11px] sm:tracking-[0.08em]"
        aria-label="ProcessX lab modes"
      >
        {MODES.map((m) => {
          const active = mode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => onModeChange(m.id)}
              aria-current={active ? 'page' : undefined}
              className="focus-ring rounded-full px-2 py-1 transition-colors sm:px-3.5 sm:py-1.5"
              style={{
                backgroundColor: active ? C.accentPrimary : 'transparent',
                color: active ? C.onAccentPrimary : C.textSecondary,
              }}
            >
              {m.label.toUpperCase()}
            </button>
          );
        })}
      </nav>

      {/* Right: Workbench Drawer, Feedback, Eco 60 FPS, Theme */}
      <div className="pointer-events-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={onToggleDrawer}
          aria-pressed={drawerOpen}
          aria-label="Toggle engineering workbench"
          className="glass focus-ring hover-band inline-flex h-[38px] items-center gap-1.5 rounded-full px-2.5 font-mono text-[10.5px] font-bold tracking-[0.08em] sm:h-[40px] sm:px-3.5"
          style={{
            color: drawerOpen ? C.accentPrimary : C.textPrimary,
            borderColor: drawerOpen ? C.accentPrimary : undefined,
          }}
        >
          {drawerOpen ? (
            <PanelRightClose className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <PanelRight className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span className="hidden sm:inline">WORKBENCH</span>
          {drawerBadgeText && (
            <span
              className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[9.5px] font-extrabold"
              style={{
                backgroundColor: drawerBadgeTone === 'warning' ? C.statusWarning : C.chipBg,
                color: drawerBadgeTone === 'warning' ? '#0B0D11' : C.chipText,
              }}
            >
              {drawerBadgeText}
            </span>
          )}
        </button>

        {onOpenFeedback && (
          <button
            type="button"
            onClick={onOpenFeedback}
            title="Send quick feedback via WhatsApp"
            className="glass focus-ring hover-band hidden h-[40px] items-center gap-1.5 rounded-full px-3 font-mono text-[10.5px] font-bold tracking-[0.08em] sm:inline-flex"
            style={{
              color: '#25D366',
              borderColor: C.glassBorder,
            }}
          >
            <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden lg:inline">FEEDBACK</span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleLowPower}
          aria-pressed={lowPower}
          title="Low-power 60 FPS graphics profile (disables soft shadows & caps pixel ratio)"
          className="glass focus-ring hover-band hidden h-[40px] items-center gap-1.5 rounded-full px-3 font-mono text-[10.5px] font-bold tracking-[0.08em] sm:inline-flex"
          style={{
            color: lowPower ? C.statusSuccess : C.textSecondary,
            borderColor: lowPower ? C.statusSuccess : undefined,
          }}
        >
          <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden md:inline">{lowPower ? 'ECO ON' : 'ECO'}</span>
        </button>

        <ThemeToggle />
      </div>
    </header>
  );
}
