'use client';

import { useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { EquationBlock, MathText } from '@/components/ui/MathText';
import { C } from '@/lib/design/tokens';
import { getProvenanceCatalog } from '@/lib/distillation/knowledge';
import type { ProvenanceTier } from '@/lib/distillation/schema';
import { TIER_STYLE } from './LabTypes';

export interface ProvenanceDrawerProps {
  focusedId: string | null;
}

export function ProvenanceDrawer({ focusedId }: ProvenanceDrawerProps) {
  const catalog = getProvenanceCatalog();
  const [tierFilter, setTierFilter] = useState<'all' | ProvenanceTier>('all');

  const entries =
    tierFilter === 'all'
      ? catalog.entries
      : catalog.entries.filter((e) => e.tier === tierFilter);

  return (
    <div className="space-y-4">
      {/* Stage-Count Convention */}
      <div
        className="rounded-[14px] border p-3"
        style={{ borderColor: C.glassBorder, backgroundColor: C.bgBase }}
      >
        <div className="font-mono text-[10px] font-bold tracking-[0.14em]" style={{ color: C.accentPrimary }}>
          STAGE-COUNT &amp; PRESSURE CONVENTION
        </div>
        <ul className="mt-2 space-y-1.5 text-[11.5px] leading-relaxed" style={{ color: C.textSecondary }}>
          <li>
            <strong style={{ color: C.textPrimary }}>Condenser:</strong>{' '}
            <MathText text={catalog.stageConvention.condenser} />
          </li>
          <li>
            <strong style={{ color: C.textPrimary }}>Sieve Trays:</strong>{' '}
            <MathText text={catalog.stageConvention.trays} />
          </li>
          <li>
            <strong style={{ color: C.textPrimary }}>Kettle Reboiler:</strong>{' '}
            <MathText text={catalog.stageConvention.reboiler} />
          </li>
          <li>
            <strong style={{ color: C.textPrimary }}>Pressure Profile:</strong>{' '}
            <MathText text={catalog.stageConvention.pressureProfile} />
          </li>
        </ul>
      </div>

      {/* Tier Filter */}
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[10px] font-bold tracking-[0.12em]" style={{ color: C.textMuted }}>
            EVIDENCE &amp; ASSUMPTIONS REGISTER ({entries.length})
          </span>
          <div className="flex flex-wrap gap-1 font-mono text-[9.5px] font-bold">
            {(
              [
                ['all', 'All'],
                ['literature', 'Literature'],
                ['eos_correlation', 'PR-EOS'],
                ['idealization', 'Idealized'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTierFilter(k)}
                className="focus-ring rounded-full border px-2.5 py-0.5"
                style={{
                  borderColor: tierFilter === k ? C.accentPrimary : C.glassBorder,
                  backgroundColor: tierFilter === k ? C.bgElevated : 'transparent',
                  color: tierFilter === k ? C.textPrimary : C.textMuted,
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          {entries.map((entry) => {
            const st = TIER_STYLE[entry.tier];
            const isFocused = focusedId === entry.id;
            return (
              <div
                key={entry.id}
                className="rounded-[14px] border p-3 transition-colors"
                style={{
                  borderColor: isFocused ? C.accentPrimary : C.glassBorder,
                  backgroundColor: isFocused ? C.bgElevated : C.bgBase,
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="text-[12.5px] font-bold" style={{ color: C.textPrimary }}>
                    <MathText text={entry.label} />
                  </span>
                  <span
                    className="rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-bold"
                    style={{
                      backgroundColor: st.bg,
                      color: st.color,
                      borderColor: st.border,
                    }}
                  >
                    {st.label}
                  </span>
                </div>
                <EquationBlock equation={entry.valueSummary} compact className="mt-1.5" />
                <p className="mt-1.5 text-[11px]" style={{ color: C.textSecondary }}>
                  <strong>Source:</strong> {entry.source} · <em><MathText text={entry.validityRange} /></em>
                </p>
                <p className="mt-1 text-[11px] leading-relaxed" style={{ color: C.textMuted }}>
                  <MathText text={entry.notes} />
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Explicit Out-of-Model Physics Boundaries */}
      <div
        className="rounded-[14px] border p-3"
        style={{ borderColor: C.glassBorder, backgroundColor: C.bgBase }}
      >
        <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold tracking-[0.14em]" style={{ color: C.statusWarning }}>
          <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
          EXPLICIT MODEL BOUNDARIES (OUTSIDE SCOPE)
        </div>
        <div className="mt-2 space-y-2">
          {catalog.limitations.map((lim) => (
            <div key={lim.id} className="border-t pt-2 first:border-t-0 first:pt-0" style={{ borderColor: C.glassBorder }}>
              <div className="text-[12px] font-bold" style={{ color: C.textPrimary }}>
                {lim.phenomenon}
              </div>
              <p className="mt-0.5 text-[11px] leading-relaxed" style={{ color: C.textSecondary }}>
                <MathText text={lim.reason} />
              </p>
              <p className="mt-0.5 font-mono text-[10px]" style={{ color: C.textMuted }}>
                Required: {lim.requiredModel}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
