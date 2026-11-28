import { C } from '@/lib/design/tokens';

export interface CoverColumnBackdropProps {
  ready?: boolean;
}

/**
 * Instant SSR-rendered architectural schematic of the T-101 distillation assembly
 * displayed at 0ms on the cover stage while the live WebGL canvas compiles frame 1.
 */
export function CoverColumnBackdrop({ ready = false }: CoverColumnBackdropProps) {
  return (
    <div
      className={`pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden bg-[#B7C4D4] transition-opacity duration-500 dark:bg-[#131A24] ${
        ready ? 'opacity-0' : 'opacity-100'
      }`}
      aria-hidden="true"
    >
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_54%_44%,rgba(217,119,6,0.14),transparent_56%)] dark:bg-[radial-gradient(circle_at_54%_44%,rgba(245,158,11,0.13),transparent_56%)]"
      />
      {/* Blueprint technical dot-grid */}
      <svg className="absolute inset-0 h-full w-full opacity-35" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <pattern id="cover-dot-grid" width="24" height="24" patternUnits="userSpaceOnUse">
            <circle cx="1.5" cy="1.5" r="1" fill="currentColor" style={{ color: C.bandLine }} />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#cover-dot-grid)" />
      </svg>

      {/* Cutaway T-101 Pilot Skid Schematic */}
      <svg
        viewBox="0 0 420 420"
        className="relative h-[82%] w-auto max-w-[90%] drop-shadow-sm"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id="stage-tray-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#06B6D4" />
            <stop offset="50%" stopColor="#10B981" />
            <stop offset="100%" stopColor="#F59E0B" />
          </linearGradient>
        </defs>

        {/* Skid concrete pad & OSHA perimeter accent */}
        <ellipse cx="210" cy="368" rx="158" ry="18" fill="currentColor" fillOpacity="0.08" style={{ color: C.ink }} />
        <rect x="66" y="356" width="288" height="10" rx="5" fill="currentColor" fillOpacity="0.16" style={{ color: C.bandLine }} />
        <rect x="66" y="356" width="288" height="2.5" rx="1.25" fill="#EAB308" fillOpacity="0.7" />

        {/* Feed pump P-101 & preheater E-101 skid (left) */}
        <rect x="78" y="294" width="38" height="58" rx="8" fill="currentColor" fillOpacity="0.12" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.5" style={{ color: C.inkSoft }} />
        <circle cx="97" cy="323" r="10" stroke="#10B981" strokeWidth="2" />
        <path d="M97 294 V212 H152" stroke="#10B981" strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round" />

        {/* Tower shell & cutaway */}
        <path
          d="M152 84 C152 50, 224 50, 224 84 V324 C224 346, 152 346, 152 324 Z"
          fill="currentColor"
          fillOpacity="0.08"
          stroke="currentColor"
          strokeOpacity="0.45"
          strokeWidth="2.2"
          style={{ color: C.ink }}
        />
        <rect x="176" y="338" width="24" height="18" rx="3" fill="currentColor" fillOpacity="0.22" style={{ color: C.inkSoft }} />
        <rect x="161" y="92" width="54" height="224" rx="8" fill="currentColor" fillOpacity="0.07" stroke="currentColor" strokeOpacity="0.24" strokeWidth="1.2" style={{ color: C.ink }} />

        {/* Sieve trays (13 trays in composition gradient) */}
        <g stroke="url(#stage-tray-grad)" strokeWidth="3" strokeLinecap="round">
          <line x1="168" y1="112" x2="208" y2="112" />
          <line x1="168" y1="130" x2="208" y2="130" />
          <line x1="168" y1="148" x2="208" y2="148" />
          <line x1="168" y1="166" x2="208" y2="166" />
          <line x1="168" y1="184" x2="208" y2="184" />
          <line x1="168" y1="202" x2="208" y2="202" />
          <line x1="168" y1="220" x2="208" y2="220" />
          <line x1="168" y1="238" x2="208" y2="238" />
          <line x1="168" y1="256" x2="208" y2="256" />
          <line x1="168" y1="274" x2="208" y2="274" />
          <line x1="168" y1="292" x2="208" y2="292" />
          <line x1="168" y1="310" x2="208" y2="310" />
        </g>

        {/* Overhead vapor line -> Condenser E-102 -> Reflux Drum V-101 */}
        <path d="M188 58 V36 H286 V86" stroke="#06B6D4" strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="262" y="86" width="48" height="24" rx="10" fill="currentColor" fillOpacity="0.12" stroke="#06B6D4" strokeWidth="1.8" style={{ color: C.inkSoft }} />
        <path d="M286 110 V138" stroke="#06B6D4" strokeWidth="2.2" />
        <rect x="256" y="138" width="60" height="36" rx="14" fill="currentColor" fillOpacity="0.12" stroke="#0EA5E9" strokeWidth="1.8" style={{ color: C.inkSoft }} />
        <path d="M256 156 H224" stroke="#38BDF8" strokeWidth="2.4" strokeLinecap="round" />

        {/* Kettle Reboiler E-103 (bottom right) */}
        <path d="M224 318 H274 V294" stroke="#F59E0B" strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="252" y="264" width="66" height="36" rx="13" fill="currentColor" fillOpacity="0.12" stroke="#F59E0B" strokeWidth="1.8" style={{ color: C.inkSoft }} />
        <path d="M252 276 H224" stroke="#FB923C" strokeWidth="2.4" strokeLinecap="round" />
      </svg>

      {/* Subtle corner initialization pill */}
      <div
        className="glass absolute right-4 top-4 inline-flex items-center gap-2 rounded-full px-3 py-1 font-mono text-[10px] font-bold tracking-[0.12em]"
        style={{ color: C.textSecondary }}
      >
        <span className="bd-pulse h-1.5 w-1.5 rounded-full" style={{ backgroundColor: 'var(--accent-primary)' }} />
        PREPARING 3D STAGE
      </div>
    </div>
  );
}
