'use client';

import type { CSSProperties, HTMLAttributes, ReactNode } from 'react';
import { C } from '@/lib/design/tokens';

export interface GlassPanelProps extends HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'strong' | 'pill';
  radius?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
  glow?: boolean;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}

const RADIUS_MAP = {
  sm: C.radiusSm,
  md: C.radiusMd,
  lg: C.radiusLg,
  xl: C.radiusXl,
  full: '9999px',
} as const;

export function GlassPanel({
  variant = 'default',
  radius = 'lg',
  glow = false,
  className = '',
  style,
  children,
  ...rest
}: GlassPanelProps) {
  const variantClass =
    variant === 'strong' ? 'glass-strong' : variant === 'pill' ? 'glass-pill' : 'glass';

  return (
    <div
      className={`${variantClass} ${className}`}
      style={{
        borderRadius: RADIUS_MAP[radius],
        ...(glow
          ? {
              boxShadow: `inset 0 1px 0 0 ${C.glassHighlight}, 0 0 0 1px ${C.glassBorder}, 0 18px 50px -10px ${C.accentGlow}, ${C.glassShadow}`,
            }
          : undefined),
        ...style,
      }}
      {...rest}
    >
      {children}
    </div>
  );
}
