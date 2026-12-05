'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import { C } from '@/lib/design/tokens';

export interface TourStep {
  /** `data-tour` value of the control to point at. No target, or a hidden one, centres the card. */
  target?: string;
  title: string;
  body: string;
  /** Leave the step out when its control isn't on screen (e.g. desktop-only toolbars on a phone). */
  optional?: boolean;
}

interface GuidedTourProps {
  open: boolean;
  steps: TourStep[];
  /** `finished` is true when the visitor reached the last step rather than skipping. */
  onClose: (finished: boolean) => void;
  /** Main button on the last step, e.g. "Start a mission". Without it the last step says "Got it". */
  finalAction?: { label: string; onClick: () => void };
}

interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const EDGE = 12;
const GAP = 12;
const PAD = 6;

function findTarget(id: string | undefined): Rect | null {
  if (!id || typeof document === 'undefined') return null;
  const el = document.querySelector<HTMLElement>(`[data-tour="${id}"]`);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (r.width < 4 || r.height < 4) return null;
  if (r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw) return null;
  if (getComputedStyle(el).visibility === 'hidden') return null;
  return { top: r.top, left: r.left, width: r.width, height: r.height };
}

/**
 * A short first-visit walkthrough: dims the lab, rings one control at a time and explains it.
 * Keyboard: arrows or Enter to move, Escape to skip.
 */
export function GuidedTour(props: GuidedTourProps) {
  // Mounting fresh on every open resets the step and re-reads which controls are on screen.
  return props.open ? <TourOverlay {...props} /> : null;
}

function TourOverlay({ open, steps, onClose, finalAction }: GuidedTourProps) {
  const [index, setIndex] = useState(0);
  // Only the steps whose controls exist on this screen size (the tour mounts client-side).
  const [shown] = useState<TourStep[]>(() => steps.filter((s) => !s.optional || findTarget(s.target)));
  const [rect, setRect] = useState<Rect | null>(null);
  const [cardSize, setCardSize] = useState({ w: 340, h: 180 });
  const [viewport, setViewport] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  const [reduceMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const cardRef = useRef<HTMLDivElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);

  const step = shown[index];
  const last = index === shown.length - 1;

  // Follow the target through resizes and late layout (drawers sliding, fonts loading).
  useEffect(() => {
    if (!open || !step) return;
    const measure = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
      setRect((prev) => {
        const next = findTarget(step.target);
        if (
          prev &&
          next &&
          Math.abs(prev.top - next.top) < 0.5 &&
          Math.abs(prev.left - next.left) < 0.5 &&
          Math.abs(prev.width - next.width) < 0.5 &&
          Math.abs(prev.height - next.height) < 0.5
        ) {
          return prev;
        }
        return next;
      });
    };
    measure();
    const id = window.setInterval(measure, 250);
    window.addEventListener('resize', measure);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('resize', measure);
    };
  }, [open, step]);

  useLayoutEffect(() => {
    if (!open || !cardRef.current) return;
    const r = cardRef.current.getBoundingClientRect();
    setCardSize((prev) =>
      Math.abs(prev.w - r.width) < 1 && Math.abs(prev.h - r.height) < 1 ? prev : { w: r.width, h: r.height },
    );
  }, [open, index, step, viewport.w]);

  useEffect(() => {
    // Keyboard users land on the main button; no focus ring is drawn for mouse and touch.
    if (open) primaryRef.current?.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
  }, [open, index]);

  const next = useCallback(() => {
    if (last) {
      onClose(true);
      finalAction?.onClick();
    } else {
      setIndex((i) => Math.min(i + 1, shown.length - 1));
    }
  }, [finalAction, last, onClose, shown.length]);

  const back = useCallback(() => setIndex((i) => Math.max(0, i - 1)), []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose(false);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        next();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        back();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [back, next, onClose, open]);

  if (!open || !step) return null;

  const vw = viewport.w;
  const vh = viewport.h;
  const cardW = Math.min(340, vw - EDGE * 2);

  // Card sits below the ringed control when it fits, otherwise above, otherwise centred.
  let cardTop: number;
  let cardLeft: number;
  if (rect) {
    const below = rect.top + rect.height + PAD + GAP;
    const above = rect.top - PAD - GAP - cardSize.h;
    if (below + cardSize.h <= vh - EDGE) cardTop = below;
    else if (above >= EDGE) cardTop = above;
    else cardTop = Math.max(EDGE, (vh - cardSize.h) / 2);
    cardLeft = rect.left + rect.width / 2 - cardW / 2;
    cardLeft = Math.min(Math.max(EDGE, cardLeft), vw - cardW - EDGE);
  } else {
    cardTop = Math.max(EDGE, (vh - cardSize.h) / 2);
    cardLeft = (vw - cardW) / 2;
  }

  const ease = reduceMotion ? 'none' : 'top 260ms ease, left 260ms ease, width 260ms ease, height 260ms ease';
  const ringH = rect ? rect.height + PAD * 2 : 0;

  return (
    <div className="fixed inset-0 z-[70]" role="presentation">
      {/* Click-catcher, so a stray tap doesn't change the lab mid-tour. */}
      <div
        className="absolute inset-0"
        style={{ backgroundColor: rect ? 'transparent' : 'rgba(5, 7, 10, 0.58)' }}
        aria-hidden="true"
      />
      {rect && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute"
          style={{
            top: rect.top - PAD,
            left: rect.left - PAD,
            width: rect.width + PAD * 2,
            height: ringH,
            borderRadius: ringH <= 64 ? ringH / 2 : 18,
            boxShadow: `0 0 0 2px ${C.accentPrimary}, 0 0 0 9999px rgba(5, 7, 10, 0.58)`,
            transition: ease,
          }}
        />
      )}

      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="guided-tour-title"
        aria-describedby="guided-tour-body"
        className="glass-strong absolute rounded-2xl border px-4 pb-3.5 pt-3.5"
        style={{
          top: cardTop,
          left: cardLeft,
          width: cardW,
          borderColor: C.glassBorder,
          color: C.textPrimary,
          transition: reduceMotion ? 'none' : 'top 260ms ease, left 260ms ease',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11.5px] font-medium tabular-nums" style={{ color: C.textMuted }}>
            {index + 1} of {shown.length}
          </span>
          <button
            type="button"
            onClick={() => onClose(false)}
            aria-label="Close the tour"
            className="focus-ring -mr-1 rounded-md p-0.5 hover:opacity-80"
            style={{ color: C.textMuted }}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <h2 id="guided-tour-title" className="mt-1 text-[15px] font-semibold leading-snug">
          {step.title}
        </h2>
        <p id="guided-tour-body" className="mt-1 text-[13px] leading-relaxed" style={{ color: C.textSecondary }}>
          {step.body}
        </p>

        <div className="mt-3 flex items-center justify-between gap-2">
          {index > 0 ? (
            <button
              type="button"
              onClick={back}
              className="focus-ring inline-flex items-center gap-1 whitespace-nowrap rounded-full px-1.5 py-1.5 text-[12.5px] font-medium hover:opacity-80"
              style={{ color: C.textSecondary }}
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onClose(false)}
              className="focus-ring rounded-full px-2 py-1.5 text-[12.5px] font-medium hover:opacity-80"
              style={{ color: C.textSecondary }}
            >
              Skip tour
            </button>
          )}
          <div className="flex items-center gap-2">
            {last && finalAction && (
              <button
                type="button"
                onClick={() => onClose(true)}
                className="focus-ring hover-band whitespace-nowrap rounded-full border px-3 py-1.5 text-[12.5px] font-medium"
                style={{ borderColor: C.glassBorder, color: C.textSecondary }}
              >
                Explore first
              </button>
            )}
            <button
              ref={primaryRef}
              type="button"
              onClick={next}
              className="focus-ring inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[12.5px] font-semibold"
              style={{ borderColor: C.accentPrimary, backgroundColor: C.accentPrimary, color: '#1a1205' }}
            >
              {last ? (finalAction?.label ?? 'Got it') : 'Next'}
              {!last && <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
