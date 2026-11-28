export interface CoverColumnBackdropProps {
  ready?: boolean;
}

/**
 * Instant 0ms SSR-rendered WebP poster matched 1:1 to the overview WebGL camera
 * in both Daylight Gallery and Obsidian themes, crossfading smoothly when live.
 */
export function CoverColumnBackdrop({ ready = false }: CoverColumnBackdropProps) {
  return (
    <div
      className={`pointer-events-none absolute inset-0 overflow-hidden bg-[#B7C4D4] transition-opacity duration-300 dark:bg-[#131A24] ${
        ready ? 'opacity-0' : 'opacity-100'
      }`}
      aria-hidden="true"
    >
      <img
        src="/hero-t101-light.webp"
        alt=""
        fetchPriority="high"
        decoding="sync"
        className="h-full w-full object-cover dark:hidden"
      />
      <img
        src="/hero-t101-dark.webp"
        alt=""
        fetchPriority="high"
        decoding="sync"
        className="hidden h-full w-full object-cover dark:block"
      />
    </div>
  );
}
