'use client';

/**
 * TopBar — inset rounded floating glass navigation bar for Flowsheet.
 * Shifts smoothly from `.glass` at rest to `.glass-strong` when scrolled.
 */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Layers, Sparkles } from 'lucide-react';
import { C } from '@/lib/design/tokens';
import { ThemeToggle } from '@/components/ThemeToggle';

export function TopBar() {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div className="sticky top-3 z-50 mx-auto w-full max-w-[1240px] px-4 sm:px-6">
      <header
        className={`${scrolled ? 'glass-strong' : 'glass'} flex h-[56px] w-full items-center justify-between px-4 transition-[background-color,box-shadow,border-color] duration-200 ease-out sm:px-5`}
        style={{
          borderRadius: C.radiusLg,
          backgroundColor: C.navBg,
          borderColor: C.navBorder,
          boxShadow: C.navShadow,
        }}
      >
        <Link
          href="/"
          className="focus-ring group flex items-center gap-2.5 rounded-lg py-1 pr-2"
        >
          <span
            className="flex h-8 w-8 items-center justify-center border shadow-xs transition-transform duration-200 group-hover:scale-105"
            style={{
              backgroundColor: C.bgElevated,
              borderColor: C.glassBorder,
              borderRadius: C.radiusSm,
              color: C.accentPrimary,
            }}
          >
            <Layers className="h-4 w-4" aria-hidden="true" />
          </span>
          <span
            className="text-[16px] font-extrabold tracking-tight"
            style={{ color: C.textPrimary }}
          >
            Flowsheet
          </span>
        </Link>

        <nav className="hidden items-center gap-1 md:flex" aria-label="Primary navigation">
          <Link
            href="/plant/builder"
            className="focus-ring hover-band rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors duration-150"
            style={{ color: C.textSecondary }}
          >
            AI Studio
          </Link>
          <Link
            href="/plant/distillation/3d/COLUMN"
            className="focus-ring hover-band rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors duration-150"
            style={{ color: C.textSecondary }}
          >
            3D Lab
          </Link>
          <a
            href="#curriculum"
            className="focus-ring hover-band rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors duration-150"
            style={{ color: C.textSecondary }}
          >
            Curriculum
          </a>
        </nav>

        <div className="flex items-center gap-2">
          <Link
            href="/plant/builder"
            className="focus-ring inline-flex h-8 items-center gap-1.5 rounded-full border px-3.5 text-[12.5px] font-semibold transition-[transform,filter] duration-150 hover:-translate-y-px hover:brightness-110"
            style={{
              backgroundColor: C.ctaBg,
              borderColor: C.ctaBorder,
              color: C.ctaText,
              boxShadow: C.ctaShadow,
            }}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Open Studio</span>
          </Link>
          <ThemeToggle />
        </div>
      </header>
    </div>
  );
}
