'use client';

import { ArrowRight, Check, CheckCircle2, Crosshair, Sparkles, X, XCircle } from 'lucide-react';
import { C } from '@/lib/design/tokens';
import type { MissionsController } from '@/lib/missions/useMissions';
import { formatReading } from '@/lib/three/probe';

interface MissionPanelProps<I, R> {
  ctl: MissionsController<I, R>;
  /** Current solver result for the "now" column. */
  result: R;
  onAskGibbs?: (prompt: string) => void;
}

const STEPS = [
  { key: 'predict', label: 'Predict' },
  { key: 'run', label: 'Try it' },
  { key: 'explain', label: 'Why' },
] as const;

/** Mission list and the predict → try it → why card, docked in the lab's left column. */
export function MissionPanel<I, R>({ ctl, result, onAskGibbs }: MissionPanelProps<I, R>) {
  if (!ctl.open) return null;
  const a = ctl.active;

  return (
    <section
      className="glass-strong pointer-events-auto w-[min(calc(100vw-24px),380px)] rounded-2xl border px-3.5 py-3 md:w-[320px]"
      style={{ borderColor: C.glassBorder, color: C.textPrimary }}
      aria-label="Missions"
    >
      {!a ? (
        <>
          <header className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-[14px] font-semibold leading-tight">Missions</h2>
              <p className="mt-0.5 text-[12px] leading-snug" style={{ color: C.textMuted }}>
                Two-minute experiments: predict, try it, see why.
              </p>
            </div>
            <button
              type="button"
              onClick={() => ctl.setOpen(false)}
              aria-label="Close missions"
              className="focus-ring -mr-1 rounded-md p-0.5 hover:opacity-80"
              style={{ color: C.textMuted }}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </header>
          <ol className="mt-2.5 space-y-1.5">
            {ctl.missions.map((m, i) => {
              const done = ctl.doneIds.includes(m.id);
              return (
                <li key={m.id}>
                  <button
                    type="button"
                    onClick={() => ctl.start(m.id)}
                    className="focus-ring hover-band flex w-full items-start gap-2.5 rounded-xl border px-2.5 py-2 text-left"
                    style={{ borderColor: C.glassBorder }}
                  >
                    <span
                      className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold"
                      style={{
                        backgroundColor: done ? C.statusSuccess : C.bgElevated,
                        color: done ? '#04130b' : C.textSecondary,
                      }}
                      aria-hidden="true"
                    >
                      {done ? <Check className="h-3 w-3" /> : i + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-semibold leading-tight">{m.title}</span>
                      <span className="block text-[12px] leading-snug" style={{ color: C.textMuted }}>
                        {m.goal}
                      </span>
                    </span>
                    <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0" style={{ color: C.textMuted }} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ol>
          <button
            type="button"
            onClick={() => ctl.setOpen(false)}
            className="focus-ring mt-2 text-[12px] font-medium hover:underline"
            style={{ color: C.textSecondary }}
          >
            Not now
          </button>
        </>
      ) : (
        <>
          <header className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11.5px] font-medium" style={{ color: C.accentPrimary }}>
                Mission {a.index + 1} of {ctl.total}
              </p>
              <h2 className="truncate text-[14px] font-semibold leading-tight">{a.def.title}</h2>
            </div>
            <button
              type="button"
              onClick={ctl.exit}
              aria-label="Leave this mission"
              title="Skip"
              className="focus-ring -mr-1 rounded-md p-0.5 hover:opacity-80"
              style={{ color: C.textMuted }}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </header>

          <ol className="mt-2 flex items-center gap-1.5 text-[11.5px]" aria-label="Mission steps">
            {STEPS.map((s, i) => {
              const current = s.key === a.step;
              const past = STEPS.findIndex((x) => x.key === a.step) > i;
              return (
                <li key={s.key} className="flex items-center gap-1.5">
                  {i > 0 && <span className="h-px w-3" style={{ backgroundColor: C.glassBorder }} aria-hidden="true" />}
                  <span
                    className="rounded-full px-2 py-0.5 font-medium"
                    style={{
                      backgroundColor: current ? C.accentPrimary : 'transparent',
                      color: current ? '#1a1205' : past ? C.textSecondary : C.textMuted,
                      border: current ? 'none' : `1px solid ${C.glassBorder}`,
                    }}
                    aria-current={current ? 'step' : undefined}
                  >
                    {s.label}
                  </span>
                </li>
              );
            })}
          </ol>

          {a.step === 'predict' && (
            <div className="mt-2.5">
              <p className="text-[13px] leading-snug">{a.def.predict.question}</p>
              <div className="mt-2 space-y-1.5">
                {a.def.predict.options.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => ctl.choose(o.id)}
                    className="focus-ring hover-band flex w-full items-start gap-2 rounded-xl border px-2.5 py-1.5 text-left text-[12.5px]"
                    style={{ borderColor: C.glassBorder }}
                  >
                    <span className="font-semibold uppercase" style={{ color: C.accentPrimary }}>
                      {o.id}
                    </span>
                    <span>{o.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {a.step !== 'predict' && (
            <MetricsTable ctl={ctl} result={result} />
          )}

          {a.step === 'run' && (
            <div className="mt-2.5">
              <p className="text-[13px] font-medium leading-snug">{a.def.run.instruction}</p>
              {a.def.probeHint && (
                <p className="mt-1 flex items-start gap-1.5 text-[12px] leading-snug" style={{ color: C.textMuted }}>
                  <Crosshair className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {a.def.probeHint}
                </p>
              )}
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={ctl.reveal}
                  disabled={!ctl.runDone}
                  className="focus-ring inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12.5px] font-semibold disabled:opacity-45"
                  style={{ borderColor: C.accentPrimary, backgroundColor: C.accentPrimary, color: '#1a1205' }}
                >
                  See why <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                {!ctl.runDone && (
                  <button
                    type="button"
                    onClick={ctl.doItForMe}
                    className="focus-ring hover-band rounded-full border px-3 py-1.5 text-[12.5px] font-medium"
                    style={{ borderColor: C.glassBorder, color: C.textSecondary }}
                  >
                    Do it for me
                  </button>
                )}
              </div>
            </div>
          )}

          {a.step === 'explain' && (
            <div className="mt-2.5">
              {a.choice && (
                <p
                  className="flex items-start gap-1.5 text-[12.5px] font-medium"
                  style={{ color: a.choice === a.def.predict.correct ? C.statusSuccess : C.statusWarning }}
                >
                  {a.choice === a.def.predict.correct ? (
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  )}
                  {a.choice === a.def.predict.correct
                    ? 'You called it.'
                    : `Not quite. The answer was ${a.def.predict.correct.toUpperCase()}: ${
                        a.def.predict.options.find((o) => o.id === a.def.predict.correct)?.label ?? ''
                      }.`}
                </p>
              )}
              <p className="mt-1.5 text-[12.5px] leading-snug" style={{ color: C.textSecondary }}>
                {a.def.explain}
              </p>
              <p
                className="mt-2 rounded-lg border-l-[3px] px-2.5 py-1.5 text-[12.5px] font-semibold leading-snug"
                style={{ borderLeftColor: C.accentPrimary, backgroundColor: C.bgBase }}
              >
                {a.def.takeaway}
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                {ctl.doneCount < ctl.total ? (
                  <button
                    type="button"
                    onClick={ctl.next}
                    className="focus-ring inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12.5px] font-semibold"
                    style={{ borderColor: C.accentPrimary, backgroundColor: C.accentPrimary, color: '#1a1205' }}
                  >
                    Next mission <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={ctl.exit}
                    className="focus-ring inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12.5px] font-semibold"
                    style={{ borderColor: C.accentPrimary, backgroundColor: C.accentPrimary, color: '#1a1205' }}
                  >
                    All missions done
                  </button>
                )}
                {onAskGibbs && (
                  <button
                    type="button"
                    onClick={() =>
                      onAskGibbs(`Explain what happened in the "${a.def.title}" mission, using what is on screen now.`)
                    }
                    className="focus-ring hover-band inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12.5px] font-medium"
                    style={{ borderColor: C.glassBorder, color: C.textSecondary }}
                  >
                    <Sparkles className="h-3.5 w-3.5" style={{ color: C.accentPrimary }} aria-hidden="true" />
                    Ask Gibbs
                  </button>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function MetricsTable<I, R>({ ctl, result }: { ctl: MissionsController<I, R>; result: R }) {
  const a = ctl.active;
  if (!a) return null;
  return (
    <table className="mt-2.5 w-full text-[12px] tabular-nums">
      <thead>
        <tr style={{ color: C.textMuted }}>
          <th className="pb-0.5 text-left font-medium" />
          <th className="pb-0.5 text-right font-medium">Before</th>
          <th className="pb-0.5 text-right font-medium">Now</th>
        </tr>
      </thead>
      <tbody>
        {a.def.metrics.map((m) => {
          const before = m.read(a.before);
          const now = m.read(result);
          const changed = Math.abs(now - before) >= 0.5 * 10 ** -m.digits;
          return (
            <tr key={m.key}>
              <td className="py-0.5 pr-2" style={{ color: C.textSecondary }}>
                {m.label}
              </td>
              <td className="py-0.5 text-right" style={{ color: C.textMuted }}>
                {formatReading({ value: before, unit: m.unit, digits: m.digits })}
              </td>
              <td
                className="py-0.5 pl-2 text-right font-semibold"
                style={{ color: changed ? C.accentPrimary : C.textPrimary }}
              >
                {formatReading({ value: now, unit: m.unit, digits: m.digits })}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
