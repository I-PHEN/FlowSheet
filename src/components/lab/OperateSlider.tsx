'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { C } from '@/lib/design/tokens';

export interface OperateSliderProps {
  label: ReactNode;
  ariaLabel?: string;
  value: number;
  unit: ReactNode;
  min: number;
  max: number;
  step: number;
  fmt: (v: number) => string;
  onChange: (v: number) => void;
  aiHighlighted?: boolean;
  disabled?: boolean;
  lockedBadge?: string;
}

export function OperateSlider({
  label,
  ariaLabel,
  value,
  unit,
  min,
  max,
  step,
  fmt,
  onChange,
  aiHighlighted = false,
  disabled = false,
  lockedBadge,
}: OperateSliderProps) {
  const [dragVal, setDragVal] = useState<number | null>(null);
  const displayVal = dragVal ?? value;
  const draggingRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const pendingRef = useRef<number>(value);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const scheduleEmit = (next: number) => {
    pendingRef.current = next;
    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      onChangeRef.current(pendingRef.current);
    });
  };

  const endDrag = () => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    onChangeRef.current(pendingRef.current);
    setDragVal(null);
  };

  const pct = ((displayVal - min) / Math.max(1e-9, max - min)) * 100;

  return (
    <div
      className={`rounded-xl transition-all duration-300 ${
        aiHighlighted ? 'ring-1 ring-[var(--accent-primary)] px-2 py-1.5 -mx-2' : ''
      }`}
      style={{
        backgroundColor: aiHighlighted ? 'var(--bg-elevated)' : 'transparent',
      }}
    >
      <div className="flex items-baseline justify-between gap-2 text-[11.5px]">
        <span className="flex items-center gap-1.5 font-semibold" style={{ color: C.textPrimary }}>
          {label}
          {aiHighlighted && (
            <span
              className="rounded-full px-1.5 py-0.5 font-mono text-[8.5px] font-extrabold tracking-wider"
              style={{ backgroundColor: C.accentPrimary, color: C.onAccentPrimary }}
            >
              GIBBS
            </span>
          )}
          {lockedBadge && (
            <span
              className="rounded-full border px-1.5 py-0.5 font-mono text-[8.5px] font-bold tracking-wider"
              style={{ borderColor: C.glassBorder, color: C.statusWarning }}
            >
              {lockedBadge}
            </span>
          )}
        </span>
        <span className="font-mono font-bold" style={{ color: aiHighlighted ? C.accentPrimary : C.textPrimary }}>
          {fmt(displayVal)}{' '}
          <span className="text-[10px] font-normal" style={{ color: C.textMuted }}>
            {unit}
          </span>
        </span>
      </div>
      <input
        type="range"
        className="op-slider mt-1 disabled:cursor-not-allowed disabled:opacity-55"
        min={min}
        max={max}
        step={step}
        value={displayVal}
        disabled={disabled}
        aria-label={ariaLabel ?? (typeof label === 'string' ? label : undefined)}
        onPointerDown={() => {
          draggingRef.current = true;
          pendingRef.current = displayVal;
        }}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onBlur={endDrag}
        onChange={(e) => {
          const next = Number(e.target.value);
          if (draggingRef.current) {
            setDragVal(next);
            scheduleEmit(next);
          } else {
            pendingRef.current = next;
            onChangeRef.current(next);
          }
        }}
        style={
          {
            '--op-fill': aiHighlighted
              ? `linear-gradient(to right, var(--accent-primary) 0%, var(--accent-primary) ${pct}%, var(--fs-band-line) ${pct}%, var(--fs-band-line) 100%)`
              : `linear-gradient(to right, var(--fs-ink) 0%, var(--fs-ink) ${pct}%, var(--fs-band-line) ${pct}%, var(--fs-band-line) 100%)`,
          } as React.CSSProperties
        }
      />
    </div>
  );
}
