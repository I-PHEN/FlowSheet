'use client';

import type { ReactNode } from 'react';
import { C } from '@/lib/design/tokens';
import { splitEquationClauses, unicodeEquationToTex } from '@/lib/math/toTex';
import { Tex } from './Tex';

export interface MathTextProps {
  text: string;
  /**
   * 'prose': only converts unambiguous engineering notations (underscores, ^exponents,
   * chemical formulas, and established tokens like xD, xB, Rf, Qr, Qc, Tsp) so ordinary
   * English words ("hi", "do", "vs", "ho") are never altered.
   * 'equation': additionally converts bare physics variables (ho, hi, do, di, kw, Cp, Tc, Pc).
   */
  mode?: 'prose' | 'equation';
  className?: string;
}

const ITALIC_VAR_CHARS = new Set([
  'T',
  'Q',
  'X',
  'C',
  'R',
  'U',
  'h',
  'm',
  'P',
  'V',
  'D',
  'N',
  'A',
  'k',
  'd',
  't',
  'x',
  'y',
  'z',
  'q',
  'v',
  'L',
  'F',
  'H',
  'K',
  'J',
  'u',
  'p',
  'f',
  'g',
  'c',
  'r',
  'n',
  'a',
  'b',
  'w',
  'l',
  's',
  'e',
]);

const CHEMICAL_SUBS: Record<string, Array<[string, string | null]>> = {
  C6H6: [
    ['C', '6'],
    ['H', '6'],
  ],
  C7H8: [
    ['C', '7'],
    ['H', '8'],
  ],
  H2SO4: [
    ['H', '2'],
    ['SO', '4'],
  ],
  H2O: [
    ['H', '2'],
    ['O', null],
  ],
  CO2: [
    ['CO', '2'],
  ],
  N2: [
    ['N', '2'],
  ],
};

interface ShorthandSpec {
  prefix?: string;
  base: string;
  italicBase: boolean;
  sub?: string;
  suffix?: string;
  equationOnly?: boolean;
}

const SHORTHAND_TOKENS: Record<string, ShorthandSpec> = {
  // Safe in both prose and equation modes
  xD: { base: 'x', italicBase: true, sub: 'D' },
  xB: { base: 'x', italicBase: true, sub: 'B' },
  zF: { base: 'z', italicBase: true, sub: 'F' },
  Rmin: { base: 'R', italicBase: true, sub: 'min' },
  Nmin: { base: 'N', italicBase: true, sub: 'min' },
  Qr: { base: 'Q', italicBase: true, sub: 'r' },
  Qc: { base: 'Q', italicBase: true, sub: 'c' },
  Rf: { base: 'R', italicBase: true, sub: 'f' },
  Uo: { base: 'U', italicBase: true, sub: 'o' },
  Ft: { base: 'F', italicBase: true, sub: 't' },
  Cr: { base: 'C', italicBase: true, sub: 'r' },
  Nb: { base: 'N', italicBase: true, sub: 'b' },
  Tsp: { base: 'T', italicBase: true, sub: 'sp' },
  'Th,out': { base: 'T', italicBase: true, sub: 'h,out' },
  'Tj,out': { base: 'T', italicBase: true, sub: 'j,out' },
  T0: { base: 'T', italicBase: true, sub: '0' },
  Ea: { base: 'E', italicBase: true, sub: 'a' },
  ΔTlm: { prefix: 'Δ', base: 'T', italicBase: true, sub: 'lm' },
  ΔPs: { prefix: 'Δ', base: 'P', italicBase: true, sub: 's' },
  ΔPt: { prefix: 'Δ', base: 'P', italicBase: true, sub: 't' },
  Jc: { base: 'J', italicBase: true, sub: 'c' },
  Jl: { base: 'J', italicBase: true, sub: 'l' },
  Jb: { base: 'J', italicBase: true, sub: 'b' },
  Jr: { base: 'J', italicBase: true, sub: 'r' },
  Js: { base: 'J', italicBase: true, sub: 's' },
  TtopC: { base: 'T', italicBase: true, sub: 'top' },
  TdewTopC: { base: 'T', italicBase: true, sub: 'dew,top' },
  feedPressureBar: { base: 'P', italicBase: true, sub: 'top' },

  // Equation mode only (prevents transforming English words like "hi", "do", "vs")
  ho: { base: 'h', italicBase: true, sub: 'o', equationOnly: true },
  hi: { base: 'h', italicBase: true, sub: 'i', equationOnly: true },
  do: { base: 'd', italicBase: true, sub: 'o', equationOnly: true },
  di: { base: 'd', italicBase: true, sub: 'i', equationOnly: true },
  kw: { base: 'k', italicBase: true, sub: 'w', equationOnly: true },
  np: { base: 'n', italicBase: true, sub: 'p', equationOnly: true },
  Cp: { base: 'C', italicBase: true, sub: 'p', equationOnly: true },
  vs: { base: 'v', italicBase: true, sub: 's', equationOnly: true },
  vt: { base: 'v', italicBase: true, sub: 't', equationOnly: true },
  Tc: { base: 'T', italicBase: true, sub: 'c', equationOnly: true },
  Pc: { base: 'P', italicBase: true, sub: 'c', equationOnly: true },
  'ΔHf°': { prefix: 'Δ', base: 'H', italicBase: true, sub: 'f', suffix: '°', equationOnly: true },
  ΔPc: { prefix: 'Δ', base: 'P', italicBase: true, sub: 'c', equationOnly: true },
  ΔPw: { prefix: 'Δ', base: 'P', italicBase: true, sub: 'w', equationOnly: true },
  ΔPend: { prefix: 'Δ', base: 'P', italicBase: true, sub: 'end', equationOnly: true },
  ΔPnozzles: { prefix: 'Δ', base: 'P', italicBase: true, sub: 'nozzles', equationOnly: true },
  hi_ideal: { base: 'h', italicBase: true, sub: 'id', equationOnly: true },
  effectiveMixFrac: { base: 'f', italicBase: true, sub: 'mix', equationOnly: true },
};

function normalizeOperators(raw: string, mode: 'prose' | 'equation'): string {
  let out = raw
    .replace(/->/g, '→')
    .replace(/<=/g, '≤')
    .replace(/>=/g, '≥')
    .replace(/ - /g, ' − ')
    .replace(/W\/m²K\b/g, 'W/(m²·K)')
    .replace(/W\/m²·K\b/g, 'W/(m²·K)')
    .replace(/m²K\/W\b/g, 'm²·K/W')
    .replace(/×10/g, '× 10')
    .replace(/<(\d+(?:\.\d+)?)e([+-]?\d+)\b/g, (_, m: string, exp: string) =>
      m === '1' ? `< 10^${exp}` : `< ${m} × 10^${exp}`,
    )
    .replace(/\b(\d+(?:\.\d+)?)e([+-]?\d+)\b/g, (_, m: string, exp: string) =>
      m === '1' ? `10^${exp}` : `${m} × 10^${exp}`,
    );

  if (mode === 'equation') {
    out = out.replace(/ ~ /g, ' ≈ ');
  }
  return out;
}

function renderVarBase(base: string): ReactNode {
  // Split leading Greek uppercase Delta etc. from Latin letter
  if (base.startsWith('Δ') && base.length > 1) {
    const rest = base.slice(1);
    return (
      <>
        Δ{renderVarBase(rest)}
      </>
    );
  }
  if (base.length === 1 && ITALIC_VAR_CHARS.has(base)) {
    return <i className="italic">{base}</i>;
  }
  return base;
}

function findBalancedParen(str: string, openIdx: number): number {
  let depth = 0;
  for (let i = openIdx; i < str.length; i++) {
    if (str[i] === '(') depth++;
    else if (str[i] === ')') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function isWordStart(str: string, idx: number): boolean {
  if (idx <= 0) return true;
  return !/[A-Za-z0-9_ΔαβγδεηθλμρστφωΩ]/.test(str[idx - 1]);
}

function isWordEnd(str: string, idx: number): boolean {
  if (idx >= str.length) return true;
  return !/[A-Za-z0-9_°]/.test(str[idx]);
}

const CHEM_KEYS = Object.keys(CHEMICAL_SUBS).sort((a, b) => b.length - a.length);
const SHORTHAND_KEYS = Object.keys(SHORTHAND_TOKENS).sort((a, b) => b.length - a.length);

function parseMathNodes(text: string, mode: 'prose' | 'equation', keyPrefix = ''): ReactNode[] {
  const nodes: ReactNode[] = [];
  let buf = '';
  let i = 0;
  let k = 0;

  const flush = () => {
    if (buf) {
      nodes.push(buf);
      buf = '';
    }
  };

  while (i < text.length) {
    const atWordStart = isWordStart(text, i);

    // 1. Chemical formulas at word boundary
    if (atWordStart) {
      const chemMatch = CHEM_KEYS.find(
        (key) => text.startsWith(key, i) && isWordEnd(text, i + key.length),
      );
      if (chemMatch) {
        flush();
        const parts = CHEMICAL_SUBS[chemMatch];
        nodes.push(
          <span key={`${keyPrefix}c${k++}`}>
            {parts.map(([el, sub], idx) => (
              <span key={idx}>
                {el}
                {sub && <sub className="text-[0.74em] leading-none">{sub}</sub>}
              </span>
            ))}
          </span>,
        );
        i += chemMatch.length;
        continue;
      }

      // 2. Shorthand variables (explicit allowlist)
      const shortKey = SHORTHAND_KEYS.find((key) => {
        const spec = SHORTHAND_TOKENS[key];
        if (spec.equationOnly && mode !== 'equation') return false;
        return text.startsWith(key, i) && isWordEnd(text, i + key.length);
      });
      if (shortKey) {
        flush();
        const spec = SHORTHAND_TOKENS[shortKey];
        nodes.push(
          <span key={`${keyPrefix}s${k++}`}>
            {spec.prefix ?? null}
            {spec.italicBase ? <i className="italic">{spec.base}</i> : spec.base}
            {spec.sub ? <sub className="text-[0.74em] leading-none">{spec.sub}</sub> : null}
            {spec.suffix ?? null}
          </span>,
        );
        i += shortKey.length;
        continue;
      }
    }

    // 3. Explicit subscript notation: base_sub (optionally chained with ^exponent)
    const rest = text.slice(i);
    if (atWordStart) {
      const subMatch = /^([A-Za-zΔαβγδεηθλμρστφωΩ]+)_([A-Za-z0-9,]+(?:\.[0-9]+)?)/.exec(rest);
      if (subMatch && subMatch[1] !== 'tray') {
        const [full, base, subRaw] = subMatch;
        const formattedSub = subRaw.replace(/-/g, '−');
        flush();
        i += full.length;

        // Check for immediate superscript right after subscript (e.g., Re_j^0.8, N_p^(1/3))
        if (text[i] === '^') {
          let supContent: ReactNode | null = null;
          let consumed = 0;
          if (text[i + 1] === '(') {
            const closeIdx = findBalancedParen(text, i + 1);
            if (closeIdx > i + 1) {
              const inner = text.slice(i + 2, closeIdx);
              supContent = parseMathNodes(inner, mode, `${keyPrefix}u${k}_`);
              consumed = closeIdx - i + 1;
            }
          } else {
            const expMatch = /^(-?[0-9]+(?:\.[0-9]+)?|[A-Za-z])/.exec(text.slice(i + 1));
            if (expMatch) {
              supContent = expMatch[1].replace(/-/g, '−');
              consumed = 1 + expMatch[1].length;
            }
          }

          if (supContent !== null) {
            nodes.push(
              <span key={`${keyPrefix}b${k++}`}>
                {renderVarBase(base)}
                <sub className="text-[0.74em] leading-none">{formattedSub}</sub>
                <sup className="text-[0.74em] leading-none">{supContent}</sup>
              </span>,
            );
            i += consumed;
            continue;
          }
        }

        nodes.push(
          <span key={`${keyPrefix}b${k++}`}>
            {renderVarBase(base)}
            <sub className="text-[0.74em] leading-none">{formattedSub}</sub>
          </span>,
        );
        continue;
      }
    }

    // 4. Standalone caret superscript: ^(...) or ^-1.5 or ^n
    if (text[i] === '^') {
      if (text[i + 1] === '(') {
        const closeIdx = findBalancedParen(text, i + 1);
        if (closeIdx > i + 1) {
          flush();
          const inner = text.slice(i + 2, closeIdx);
          nodes.push(
            <sup key={`${keyPrefix}p${k++}`} className="text-[0.74em] leading-none">
              {parseMathNodes(inner, mode, `${keyPrefix}pe${k}_`)}
            </sup>,
          );
          i = closeIdx + 1;
          continue;
        }
      } else {
        const expMatch = /^(-?[0-9]+(?:\.[0-9]+)?|[A-Za-z])/.exec(text.slice(i + 1));
        if (expMatch) {
          flush();
          nodes.push(
            <sup key={`${keyPrefix}p${k++}`} className="text-[0.74em] leading-none">
              {expMatch[1].replace(/-/g, '−')}
            </sup>,
          );
          i += 1 + expMatch[1].length;
          continue;
        }
      }
    }

    // 5. In equation mode, italicize single standalone mathematical variable letters
    if (mode === 'equation' && atWordStart && ITALIC_VAR_CHARS.has(text[i])) {
      const nextIsWordEnd = isWordEnd(text, i + 1);
      const prevChar = i > 0 ? text[i - 1] : '';
      const precededByNumberUnitSpace = i >= 2 && /\d\s$/.test(text.slice(0, i));
      const isStandaloneVar =
        nextIsWordEnd &&
        text[i] !== 'a' &&
        text[i] !== 'K' &&
        text[i] !== 'W' &&
        prevChar !== '/' &&
        prevChar !== '°' &&
        !precededByNumberUnitSpace;
      if (isStandaloneVar) {
        flush();
        nodes.push(
          <i key={`${keyPrefix}v${k++}`} className="italic">
            {text[i]}
          </i>,
        );
        i += 1;
        continue;
      }
    }

    buf += text[i];
    i += 1;
  }

  flush();
  return nodes;
}

export function MathText({ text, mode = 'prose', className }: MathTextProps) {
  const normalized = normalizeOperators(text, mode);
  const content = parseMathNodes(normalized, mode);
  if (className) {
    return <span className={className}>{content}</span>;
  }
  return <>{content}</>;
}

export interface EquationBlockProps {
  equation: string;
  label?: string;
  compact?: boolean;
  className?: string;
}

export function EquationBlock({
  equation,
  label,
  compact = false,
  className = '',
}: EquationBlockProps) {
  const clauses = splitEquationClauses(equation);

  return (
    <div
      className={`rounded-xl border border-l-[3px] ${
        compact ? 'px-3 py-2 text-[12px]' : 'px-3.5 py-2.5 text-[13px]'
      } ${className}`}
      style={{
        borderColor: C.glassBorder,
        borderLeftColor: C.accentPrimary,
        backgroundColor: C.bgBase,
        color: C.textPrimary,
      }}
    >
      {label && (
        <div className="mb-1 text-[11px] font-medium" style={{ color: C.textMuted }}>
          {label}
        </div>
      )}
      <div className="no-scrollbar space-y-1.5 overflow-x-auto leading-snug">
        {clauses.map((clause, idx) => {
          const tex = unicodeEquationToTex(clause);
          return (
            <div key={idx} className="whitespace-nowrap">
              <Tex
                tex={tex ? `\\displaystyle ${tex}` : undefined}
                fallback={<MathText text={clause} mode="equation" />}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function formatSciNotation(value: number, sigFigs = 1): ReactNode {
  if (!Number.isFinite(value)) return '—';
  if (Math.abs(value) < 1e-15) {
    return (
      <span>
        &lt; 10<sup className="text-[0.74em] leading-none">−15</sup>
      </span>
    );
  }
  const exp = Math.floor(Math.log10(Math.abs(value)));
  const mantissa = value / Math.pow(10, exp);
  const expText = String(exp).replace('-', '−');
  if (exp === 0) {
    return mantissa.toFixed(sigFigs);
  }
  return (
    <span>
      {mantissa.toFixed(sigFigs)} × 10
      <sup className="text-[0.74em] leading-none">{expText}</sup>
    </span>
  );
}
