import { useId } from 'react';

export interface ProcessXMarkProps {
  size?: number;
  className?: string;
}

/**
 * Geometric ProcessX brand emblem: precision P×X flow-node monogram
 * engineered to stay crisp from 16×16 favicons up to header & cover displays.
 */
export function ProcessXMark({ size = 28, className }: ProcessXMarkProps) {
  const uid = useId().replace(/:/g, '');
  const bgId = `px-bg-${uid}`;
  const flowId = `px-flow-${uid}`;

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
        <linearGradient id={bgId} x1="2" y1="2" x2="30" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#162235" />
          <stop offset="100%" stopColor="#0B111C" />
        </linearGradient>
        <linearGradient id={flowId} x1="16" y1="24" x2="25" y2="11" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#10B981" />
          <stop offset="100%" stopColor="#06B6D4" />
        </linearGradient>
      </defs>

      <rect
        x="1"
        y="1"
        width="30"
        height="30"
        rx="7.5"
        fill={`url(#${bgId})`}
        stroke="#334155"
        strokeWidth="1.2"
      />

      {/* Precision P vessel stem + return loop */}
      <path
        d="M7.5 23.5V8.5H13C15.7 8.5 17.3 10.1 17.3 12.6C17.3 15.1 15.7 16.7 13 16.7H7.5"
        stroke="#F8FAFC"
        strokeWidth="2.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Counter-current X cross arms */}
      <line
        x1="16.4"
        y1="12.2"
        x2="24.4"
        y2="23.5"
        stroke="#CBD5E1"
        strokeWidth="2.55"
        strokeLinecap="round"
      />
      <line
        x1="16.4"
        y1="23.5"
        x2="24.4"
        y2="12.2"
        stroke={`url(#${flowId})`}
        strokeWidth="2.8"
        strokeLinecap="round"
      />

      {/* Center process junction node */}
      <circle cx="20.4" cy="17.85" r="2.25" fill="#10B981" stroke="#0B111C" strokeWidth="1" />
    </svg>
  );
}
