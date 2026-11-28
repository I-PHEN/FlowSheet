'use client';

/**
 * AmbientBackground — zero-cost GPU-composited architectural backdrop.
 *
 * Combines subtle studio radial lighting washes with a masked dual-scale
 * engineering grid (140px architectural hairlines + 28px drafting dot grid)
 * so frosted glass panels lift cleanly off both Daylight Gallery and Obsidian themes.
 */

export function AmbientBackground() {
  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
      aria-hidden="true"
      style={{
        backgroundColor: 'var(--bg-base)',
        backgroundImage: [
          'radial-gradient(760px circle at 14% 10%, var(--ambient-blob-1), transparent 68%)',
          'radial-gradient(840px circle at 76% 36%, var(--ambient-blob-2), transparent 64%)',
          'radial-gradient(680px circle at 48% 90%, var(--ambient-blob-3), transparent 70%)',
        ].join(', '),
      }}
    >
      {/* Major 140px architectural blueprint hairline grid */}
      <div
        className="absolute inset-0 opacity-30 dark:opacity-20"
        style={{
          backgroundImage: [
            'linear-gradient(to right, var(--fs-band-line) 1px, transparent 1px)',
            'linear-gradient(to bottom, var(--fs-band-line) 1px, transparent 1px)',
          ].join(', '),
          backgroundSize: '140px 140px',
          WebkitMaskImage:
            'radial-gradient(ellipse 84% 78% at 54% 44%, #000 30%, transparent 100%)',
          maskImage:
            'radial-gradient(ellipse 84% 78% at 54% 44%, #000 30%, transparent 100%)',
        }}
      />

      {/* Fine 28px drafting dot grid */}
      <div
        className="absolute inset-0"
        style={{
          backgroundImage: 'radial-gradient(var(--fs-grid-dot) 1.3px, transparent 1.85px)',
          backgroundSize: '28px 28px',
          backgroundPosition: '14px 14px',
          WebkitMaskImage:
            'radial-gradient(ellipse 82% 76% at 50% 45%, #000 36%, transparent 100%)',
          maskImage:
            'radial-gradient(ellipse 82% 76% at 50% 45%, #000 36%, transparent 100%)',
        }}
      />
    </div>
  );
}
