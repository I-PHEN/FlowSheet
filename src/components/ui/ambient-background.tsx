'use client';

/**
 * AmbientBackground — zero-cost GPU-composited atmospheric backdrop.
 *
 * Uses static layered radial gradients + an edge-faded engineering dot grid
 * so floating Apple-glass panels refract vivid emerald, sky, and indigo highlights
 * with 0 per-frame Gaussian blur repaints and 60 FPS scrolling/pan/zoom.
 */

export function AmbientBackground() {
  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
      aria-hidden="true"
      style={{
        backgroundColor: 'var(--bg-base)',
        backgroundImage: [
          'radial-gradient(740px circle at 14% 12%, var(--ambient-blob-1), transparent 70%)',
          'radial-gradient(680px circle at 86% 16%, var(--ambient-blob-2), transparent 70%)',
          'radial-gradient(760px circle at 50% 84%, var(--ambient-blob-3), transparent 72%)',
        ].join(', '),
      }}
    >
      <div
        className="absolute inset-0"
        style={{
          backgroundImage: 'radial-gradient(var(--fs-grid-dot) 1.45px, transparent 2.0px)',
          backgroundSize: '26px 26px',
          backgroundPosition: '13px 13px',
          WebkitMaskImage:
            'radial-gradient(ellipse 82% 76% at 50% 45%, #000 38%, transparent 100%)',
          maskImage:
            'radial-gradient(ellipse 82% 76% at 50% 45%, #000 38%, transparent 100%)',
        }}
      />
    </div>
  );
}
