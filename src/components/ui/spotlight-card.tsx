'use client';

/**
 * SpotlightCard — tactile Magic-UI / Aceternity-inspired card container.
 *
 * Uses framer-motion MotionValues (`useMotionValue` + `useMotionTemplate`) so
 * pointer-tracking radial wash and illuminated hairline border run at 60 FPS
 * with ZERO React re-renders on mouse movement.
 */

import type { CSSProperties, MouseEvent, ReactNode } from 'react';
import { motion, useMotionTemplate, useMotionValue, useReducedMotion } from 'framer-motion';
import { C } from '@/lib/design/tokens';

export interface SpotlightCardProps {
  children: ReactNode;
  className?: string;
  /** RGB triplet string, e.g. '16, 185, 129' */
  accentRgb?: string;
  /** Animate a subtle traveling gradient beam along the card perimeter */
  beam?: boolean;
  style?: CSSProperties;
}

export function SpotlightCard({
  children,
  className = '',
  accentRgb = '236, 236, 238',
  beam = false,
  style,
}: SpotlightCardProps) {
  const reduced = useReducedMotion();
  const mouseX = useMotionValue(-400);
  const mouseY = useMotionValue(-400);

  const surfaceGlow = useMotionTemplate`radial-gradient(280px circle at ${mouseX}px ${mouseY}px, rgba(${accentRgb}, 0.11), transparent 72%)`;
  const borderGlow = useMotionTemplate`radial-gradient(220px circle at ${mouseX}px ${mouseY}px, rgba(${accentRgb}, 0.62), transparent 70%)`;

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (reduced) return;
    const rect = e.currentTarget.getBoundingClientRect();
    mouseX.set(e.clientX - rect.left);
    mouseY.set(e.clientY - rect.top);
  };

  return (
    <div
      onMouseMove={handleMouseMove}
      className={`glass group relative flex flex-col overflow-hidden transition-[transform,border-color,box-shadow] duration-200 ease-out hover:-translate-y-1 ${className}`}
      style={{
        borderRadius: C.radiusLg,
        ...style,
      }}
    >
      {/* Top specular hairline sheen */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 z-20 h-px"
        style={{
          background: `linear-gradient(90deg, transparent 8%, rgba(${accentRgb}, 0.55) 50%, transparent 92%)`,
        }}
      />

      {/* Optional orbiting perimeter BorderBeam (visible only on hover to avoid idle Hero GPU spin) */}
      {beam && !reduced && (
        <div
          className="fs-border-beam-mask z-20 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
          aria-hidden="true"
        >
          <div
            className="fs-border-beam"
            style={{
              background: `linear-gradient(135deg, rgba(${accentRgb}, 0.75), rgba(255, 255, 255, 0.2), transparent 70%)`,
            }}
          />
        </div>
      )}

      {/* Pointer-tracking surface spotlight wash */}
      {!reduced && (
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
          style={{ background: surfaceGlow }}
        />
      )}

      {/* Pointer-tracking illuminated border */}
      {!reduced && (
        <motion.div
          aria-hidden="true"
          className="fs-border-beam-mask z-20 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
          style={{ background: borderGlow }}
        />
      )}

      <div className="relative z-10 flex h-full flex-col">{children}</div>
    </div>
  );
}
