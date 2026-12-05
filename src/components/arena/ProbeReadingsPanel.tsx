'use client';

import { Sparkles, X } from 'lucide-react';
import { PROBE_PIN_COLORS } from '@/components/three/ProbePins';
import { C } from '@/lib/design/tokens';
import { formatReading, type ProbePin } from '@/lib/three/probe';

interface ProbeReadingsPanelProps {
  pins: ProbePin[];
  onRemove: (id: string) => void;
  onAsk?: () => void;
  /** Hide the notes when another panel shares the column. */
  compact?: boolean;
}

/** Live readings for the probe pins, docked under the lab's top-left controls. */
export function ProbeReadingsPanel({ pins, onRemove, onAsk, compact = false }: ProbeReadingsPanelProps) {
  if (pins.length === 0) return null;
  return (
    <div className="pointer-events-none flex flex-col items-start gap-2">
      <div
        className="pointer-events-auto flex w-[min(calc(100vw-24px),560px)] gap-2 md:w-[292px] md:flex-col"
        aria-label="Probe readings"
      >
        {pins.map((pin) => {
          const color = PROBE_PIN_COLORS[(pin.index - 1) % PROBE_PIN_COLORS.length];
          return (
            <section
              key={pin.id}
              className="glass-strong min-w-0 flex-1 rounded-2xl border px-3 py-2.5"
              style={{ borderColor: color }}
            >
              <header className="flex items-start gap-2">
                <span
                  className="mt-px flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-slate-950"
                  style={{ backgroundColor: color }}
                  aria-hidden="true"
                >
                  {pin.index}
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-[13px] font-semibold leading-tight" style={{ color: C.textPrimary }}>
                    {pin.title}
                  </h3>
                  {pin.subtitle && (
                    <p className="truncate text-[11.5px] leading-tight" style={{ color: C.textMuted }}>
                      {pin.subtitle}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onRemove(pin.id)}
                  aria-label={`Remove probe ${pin.index}`}
                  className="focus-ring -mr-1 shrink-0 rounded-md p-0.5 hover:opacity-80"
                  style={{ color: C.textMuted }}
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </header>

              {pin.readings.length > 0 && (
                <dl className="mt-1.5 space-y-0.5 text-[12px]">
                  {pin.readings.map((r, i) => {
                    const d = pin.delta?.find((x) => x.key === r.key);
                    return (
                      <div
                        key={r.key}
                        className={`grid grid-cols-[1fr_auto] items-baseline gap-x-2 md:grid-cols-[1fr_auto_auto] ${
                          i >= 3 ? 'hidden md:grid' : ''
                        }`}
                      >
                        <dt className="truncate" style={{ color: C.textSecondary }}>
                          {r.label}
                        </dt>
                        <dd className="text-right font-medium tabular-nums" style={{ color: C.textPrimary }}>
                          {formatReading(r)}
                        </dd>
                        <dd
                          className="hidden min-w-[60px] whitespace-nowrap text-right text-[11px] tabular-nums md:block"
                          style={{ color }}
                          title={d ? 'Change from probe 1' : undefined}
                        >
                          {d ? formatReading(d, true) : ''}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              )}

              {pin.delta && pin.delta.length > 0 && (
                <p className="mt-1 hidden text-[10.5px] md:block" style={{ color }}>
                  Coloured column: change from probe 1
                </p>
              )}

              {pin.note && !compact && (
                <p className="mt-1.5 hidden text-[11.5px] leading-snug md:block" style={{ color: C.textMuted }}>
                  {pin.note}
                </p>
              )}
            </section>
          );
        })}
      </div>
      {onAsk && (
        <button
          type="button"
          onClick={onAsk}
          className="glass focus-ring hover-band pointer-events-auto inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-medium"
          style={{ color: C.textPrimary }}
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" style={{ color: C.accentPrimary }} />
          {pins.length === 2 ? 'Ask Gibbs why they differ' : 'Ask Gibbs about this spot'}
        </button>
      )}
    </div>
  );
}
