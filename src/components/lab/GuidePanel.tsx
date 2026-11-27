'use client';

import { ArrowLeft, ArrowRight, RotateCcw, Sparkles } from 'lucide-react';
import { C } from '@/lib/design/tokens';
import guideCatalogJson from '@/data/distillation/guide-chapters.json';
import { resolveProvenanceEntries } from '@/lib/distillation/knowledge';
import type { GuideChapter, GuideChaptersCatalog } from '@/lib/distillation/schema';
import { TIER_STYLE } from './LabTypes';

const guideCatalog = guideCatalogJson as GuideChaptersCatalog;

export interface GuidePanelProps {
  chapterIndex: number;
  onSelectChapter: (idx: number, chapter: GuideChapter) => void;
  onResetChapter: (chapter: GuideChapter) => void;
  onOpenProvenance: (provenanceId: string) => void;
  onAskGibbs?: (prompt: string) => void;
}

export function GuidePanel({
  chapterIndex,
  onSelectChapter,
  onResetChapter,
  onOpenProvenance,
  onAskGibbs,
}: GuidePanelProps) {
  const chapters = guideCatalog.chapters;
  const active = chapters[chapterIndex] ?? chapters[0];
  const provenance = resolveProvenanceEntries(active.provenanceIds);

  return (
    <div className="space-y-4">
      {/* Chapter progress strip */}
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] font-bold tracking-[0.14em]" style={{ color: C.accentPrimary }}>
          GUIDED STORY · CHAPTER {String(active.index).padStart(2, '0')} / {String(chapters.length).padStart(2, '0')}
        </span>
        <button
          type="button"
          onClick={() => onResetChapter(active)}
          className="focus-ring hover-band inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[9.5px] font-bold"
          style={{ borderColor: C.glassBorder, color: C.textSecondary }}
        >
          <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" />
          RESET STAGE
        </button>
      </div>

      {/* Chapter selector pills */}
      <div className="grid grid-cols-5 gap-1.5">
        {chapters.map((ch, idx) => {
          const isCur = idx === chapterIndex;
          return (
            <button
              key={ch.id}
              type="button"
              onClick={() => onSelectChapter(idx, ch)}
              className="focus-ring rounded-lg border py-1.5 font-mono text-[10.5px] font-bold transition-colors"
              style={{
                borderColor: isCur ? C.accentPrimary : C.glassBorder,
                backgroundColor: isCur ? C.accentPrimary : C.bgBase,
                color: isCur ? C.onAccentPrimary : C.textSecondary,
              }}
            >
              0{ch.index}
            </button>
          );
        })}
      </div>

      {/* Active Chapter Card */}
      <div
        className="rounded-[16px] border p-4"
        style={{ borderColor: C.glassBorder, backgroundColor: C.bgBase }}
      >
        <h3 className="font-display text-[22px] font-medium leading-tight" style={{ color: C.textPrimary }}>
          {active.title}
        </h3>
        <p className="mt-1.5 text-[12.5px] font-semibold leading-snug" style={{ color: C.textPrimary }}>
          {active.subtitle}
        </p>
        <p className="mt-2.5 text-[12.5px] leading-relaxed" style={{ color: C.textSecondary }}>
          {active.body}
        </p>

        <div
          className="mt-3 rounded-xl border px-3 py-2 font-mono text-[11px] font-bold"
          style={{ borderColor: C.glassBorder, backgroundColor: C.bgElevated, color: C.textPrimary }}
        >
          {active.equation}
        </div>

        {/* Provenance links */}
        <div className="mt-3 flex flex-wrap gap-1">
          {provenance.map((p) => {
            const st = TIER_STYLE[p.tier];
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onOpenProvenance(p.id)}
                className="focus-ring rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-bold"
                style={{ backgroundColor: st.bg, color: st.color, borderColor: st.border }}
              >
                {st.label} · {p.label}
              </button>
            );
          })}
        </div>

        {onAskGibbs && (
          <div className="mt-3 flex flex-wrap gap-1.5 border-t pt-2.5" style={{ borderColor: C.glassBorder }}>
            <button
              type="button"
              onClick={() =>
                onAskGibbs(
                  `Explain Chapter ${active.index} (${active.title}) interactively using the live column telemetry.`,
                )
              }
              className="focus-ring hover-band inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold"
              style={{ borderColor: C.chipBorder, backgroundColor: C.chipBg, color: C.chipText }}
            >
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              ASK GIBBS
            </button>
            <button
              type="button"
              onClick={() =>
                onAskGibbs(
                  `Quiz me with a 3-option concept check on Chapter ${active.index} (${active.title}).`,
                )
              }
              className="focus-ring hover-band inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold"
              style={{ borderColor: C.glassBorder, backgroundColor: C.bgElevated, color: C.textPrimary }}
            >
              QUIZ ME ON CH. 0{active.index}
            </button>
          </div>
        )}
      </div>

      {/* Prev / Next Navigation */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          disabled={chapterIndex <= 0}
          onClick={() => onSelectChapter(chapterIndex - 1, chapters[chapterIndex - 1])}
          className="focus-ring hover-band inline-flex items-center gap-1.5 rounded-full border px-4 py-2 font-mono text-[11px] font-bold disabled:opacity-40"
          style={{ borderColor: C.glassBorder, color: C.textPrimary, backgroundColor: C.bgBase }}
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          PREVIOUS
        </button>
        <button
          type="button"
          disabled={chapterIndex >= chapters.length - 1}
          onClick={() => onSelectChapter(chapterIndex + 1, chapters[chapterIndex + 1])}
          className="focus-ring inline-flex items-center gap-1.5 rounded-full border px-4 py-2 font-mono text-[11px] font-bold disabled:opacity-40"
          style={{
            borderColor: C.ctaBorder,
            backgroundColor: C.ctaBg,
            color: C.ctaText,
          }}
        >
          NEXT CHAPTER
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
