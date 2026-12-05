'use client';

import 'katex/dist/katex.min.css';
import { useEffect, useState, type ReactNode } from 'react';
import { unicodeEquationToTex } from '@/lib/math/toTex';

type KatexModule = typeof import('katex');

let katexPromise: Promise<KatexModule> | null = null;
let katexLoaded: KatexModule | null = null;
const htmlCache = new Map<string, string | null>();

function loadKatex(): Promise<KatexModule> {
  katexPromise ??= import('katex').then((m) => {
    katexLoaded = m;
    return m;
  });
  return katexPromise;
}

function render(k: KatexModule, tex: string, display: boolean): string | null {
  const key = `${display ? 'D' : 'I'}:${tex}`;
  if (htmlCache.has(key)) return htmlCache.get(key) ?? null;
  let html: string | null = null;
  try {
    html = (k.default ?? k).renderToString(tex, {
      displayMode: display,
      throwOnError: true,
      strict: 'ignore',
      output: 'htmlAndMathml',
    });
  } catch {
    html = null;
  }
  htmlCache.set(key, html);
  return html;
}

export interface TexProps {
  /** TeX source. Use `notation` instead for the plain-Unicode notation in the data files. */
  tex?: string;
  /** Plain-Unicode notation (`T_h,in`, `ΔP_col = Σ ΔP_tray`), converted to TeX. */
  notation?: string;
  display?: boolean;
  /** Shown until KaTeX loads, and if the notation can't be typeset. */
  fallback: ReactNode;
  className?: string;
}

/**
 * Typesets maths with KaTeX. KaTeX loads on first use, so pages without equations never pay for
 * it; until then (and for anything KaTeX can't parse) the plain fallback shows.
 */
export function Tex({ tex, notation, display = false, fallback, className }: TexProps) {
  const source = tex ?? (notation ? unicodeEquationToTex(notation) : null);
  const [html, setHtml] = useState<string | null>(() =>
    source && katexLoaded ? render(katexLoaded, source, display) : null,
  );

  useEffect(() => {
    if (!source) return;
    let alive = true;
    void loadKatex().then((k) => {
      if (alive) setHtml(render(k, source, display));
    });
    return () => {
      alive = false;
    };
  }, [source, display]);

  if (!source || !html) {
    return <span className={className}>{fallback}</span>;
  }
  return <span className={`px-tex ${className ?? ''}`} dangerouslySetInnerHTML={{ __html: html }} />;
}
