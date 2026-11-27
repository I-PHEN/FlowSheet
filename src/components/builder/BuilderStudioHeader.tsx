'use client';

/**
 * BuilderStudioHeader — calm two-corner floating glass controls at the top of
 * AI Plant Studio (leaving the top-center canvas open):
 * - Top-Left glass pill: Back link, studio title, plant family / remix badge, unit count
 * - Top-Right glass pill: Verdict, Learn / Operate / Save, Inspector toggle, Theme toggle
 */

import Link from 'next/link';
import {
  ArrowLeft,
  BookOpen,
  PanelRight,
  Save,
  SlidersHorizontal,
} from 'lucide-react';
import type { BuildPhase, CriticVerdict } from '@/lib/agent/protocol';
import { C } from '@/lib/design/tokens';
import { ThemeToggle } from '@/components/ThemeToggle';
import { Button } from '@/components/ui/button';

export interface BuilderStudioHeaderProps {
  unitCount: number;
  streamCount: number;
  phase: BuildPhase | null;
  running: boolean;
  built: boolean;
  savedId: string | null;
  verdict: CriticVerdict | null;
  family: { id: string; label: string } | null;
  remixSource: { name: string } | null;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
  onSave: () => void;
}

export function BuilderStudioHeader({
  unitCount,
  streamCount,
  phase,
  running,
  built,
  savedId,
  verdict,
  family,
  remixSource,
  inspectorOpen,
  onToggleInspector,
  onSave,
}: BuilderStudioHeaderProps) {
  return (
    <header className="pointer-events-none absolute inset-x-0 top-3 z-30 flex items-center justify-between gap-2 px-3 sm:px-4">
      {/* 1. Top-Left Floating Glass Pill */}
      <div
        className="glass pointer-events-auto flex min-w-0 items-center gap-2 px-2 py-1.5"
        style={{ borderRadius: C.radiusMd }}
      >
        <Link
          href="/"
          className="focus-ring hover-band flex h-8 w-8 shrink-0 items-center justify-center border transition-colors"
          style={{
            borderColor: C.glassBorder,
            borderRadius: C.radiusSm,
            color: C.textPrimary,
            backgroundColor: C.bgElevated,
          }}
          title="Back to Flowsheet home"
          aria-label="Back to Flowsheet home"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        </Link>

        <div className="min-w-0 pr-1">
          <div className="flex items-center gap-2">
            <span
              className="truncate text-[13.5px] font-extrabold tracking-tight"
              style={{ color: C.textPrimary }}
            >
              AI Plant Studio
            </span>
            {remixSource && (
              <span
                className="hidden shrink-0 rounded-full border px-2 py-0.5 font-mono text-[10.5px] font-bold sm:inline-flex"
                style={{
                  borderColor: C.glassBorder,
                  backgroundColor: C.bgBase,
                  color: C.textSecondary,
                }}
              >
                Remix · {remixSource.name.slice(0, 20)}
              </span>
            )}
            {family && !remixSource && (
              <span
                className="hidden shrink-0 rounded-full border px-2 py-0.5 font-mono text-[10.5px] font-bold sm:inline-flex"
                style={{
                  borderColor: C.glassBorder,
                  backgroundColor: C.bgBase,
                  color: C.accentPrimary,
                }}
              >
                {family.id === 'general'
                  ? 'General Build'
                  : `${family.label.split(' — ')[0]}`}
              </span>
            )}
            {unitCount > 0 && (
              <span
                className="hidden shrink-0 font-mono text-[11px] font-semibold md:inline"
                style={{ color: C.textMuted }}
              >
                {unitCount}u · {streamCount}s
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 2. Top-Right Floating Glass Pill */}
      <div
        className="glass pointer-events-auto flex shrink-0 items-center gap-1.5 px-2 py-1.5"
        style={{ borderRadius: C.radiusMd }}
      >
        {verdict && (
          <span
            className="hidden rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold sm:inline-flex"
            style={{
              borderColor: verdict.verdict === 'pass' ? C.statusSuccess : C.statusWarning,
              color: verdict.verdict === 'pass' ? C.statusSuccess : C.statusWarning,
              backgroundColor: C.bgBase,
            }}
          >
            {verdict.verdict.toUpperCase()} · {verdict.score}/100
          </span>
        )}

        {built && savedId && (
          <div className="flex items-center gap-1.5">
            <Button
              asChild
              size="sm"
              className="focus-ring h-8 rounded-full border px-3 text-[12px] font-bold transition-[transform,filter] duration-150 hover:-translate-y-px hover:brightness-110"
              style={{
                backgroundColor: C.ctaBg,
                color: C.ctaText,
                borderColor: C.ctaBorder,
                boxShadow: C.ctaShadow,
              }}
              title="Open the project page — guided tour and numbers"
            >
              <Link href={`/plant/p/${savedId}`}>
                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                Learn
              </Link>
            </Button>
            <Button
              asChild
              variant="outline"
              size="sm"
              className="focus-ring hover-band hidden h-8 rounded-full px-3 text-[12px] font-semibold sm:inline-flex"
              style={{
                borderColor: C.glassBorder,
                color: C.textPrimary,
                backgroundColor: C.bgElevated,
              }}
              title="Open the control room"
            >
              <Link href={`/plant/p/${savedId}?mode=operate`}>
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                Operate
              </Link>
            </Button>
          </div>
        )}

        {built && !savedId && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onSave}
            className="focus-ring hover-band h-8 rounded-full px-3 text-[12px] font-semibold"
            style={{
              borderColor: C.glassBorder,
              color: C.textPrimary,
              backgroundColor: C.bgElevated,
            }}
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            Save
          </Button>
        )}

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onToggleInspector}
          aria-pressed={inspectorOpen}
          className="focus-ring hover-band h-8 rounded-full px-3 text-[12px] font-semibold transition-colors"
          style={{
            borderColor: inspectorOpen ? C.accentPrimary : C.glassBorder,
            backgroundColor: inspectorOpen ? C.bgElevated : 'transparent',
            color: C.textPrimary,
          }}
        >
          {running && (
            <span
              className="bd-pulse inline-block h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: C.accentPrimary }}
              aria-hidden="true"
            />
          )}
          <PanelRight className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">
            {running && !inspectorOpen && phase && phase !== 'done'
              ? `${phase.charAt(0).toUpperCase()}${phase.slice(1)}…`
              : 'Inspector'}
          </span>
        </Button>

        <ThemeToggle />
      </div>
    </header>
  );
}
