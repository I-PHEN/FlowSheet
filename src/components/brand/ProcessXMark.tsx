import { useId } from 'react';

export interface ProcessXMarkProps {
  size?: number;
  className?: string;
}

const BOLT_COUNT = 8;
const BOLT_RADIUS = 11.4;
const BOLTS = Array.from({ length: BOLT_COUNT }, (_, i) => {
  const a = (i * Math.PI * 2) / BOLT_COUNT + Math.PI / BOLT_COUNT;
  return [16 + BOLT_RADIUS * Math.cos(a), 16 + BOLT_RADIUS * Math.sin(a)] as const;
});

/**
 * ProcessX sight-glass mark: the bolted window fitted to a process vessel so
 * operators can see the liquid inside. The flange takes `currentColor`, the
 * liquid takes the theme accent, and the bolt holes and glass are cut out so
 * the mark sits cleanly on any surface.
 */
export function ProcessXMark({ size = 28, className }: ProcessXMarkProps) {
  const uid = useId().replace(/:/g, '');
  const maskId = `px-flange-${uid}`;
  const glassId = `px-glass-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <mask id={maskId}>
          <rect width="32" height="32" fill="#fff" />
          <circle cx="16" cy="16" r="8.2" fill="#000" />
          {BOLTS.map(([x, y]) => (
            <circle key={`${x}-${y}`} cx={x} cy={y} r="1.05" fill="#000" />
          ))}
        </mask>
        <clipPath id={glassId}>
          <circle cx="16" cy="16" r="8.2" />
        </clipPath>
      </defs>

      <circle cx="16" cy="16" r="14" fill="currentColor" mask={`url(#${maskId})`} />
      <g clipPath={`url(#${glassId})`}>
        <path
          d="M6 16.6C9 15.2 12 18 16 16.6S23 15.2 26 16.6V26H6Z"
          fill="var(--accent-primary, #F59E0B)"
        />
      </g>
      <path
        d="M11.2 13.4A5.6 5.6 0 0 1 14.6 10.6"
        stroke="currentColor"
        strokeOpacity="0.4"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** "ProcessX" set as the brand wordmark: roman "Process", italic accent "X". */
export function ProcessXName() {
  return (
    <>
      Process
      <span className="italic" style={{ color: 'var(--accent-primary)' }}>
        X
      </span>
    </>
  );
}
