/**
 * Converts ProcessX's plain-Unicode equation notation (as written in the unit data files) into
 * TeX for KaTeX. The notation: `_` starts a subscript (`T_h,in`, `C_A0`, `K_C6H6`), `^` a
 * superscript (`10^-4`, `^0.2`, `^(1/3)`), `·` multiplies, `−` subtracts, `√(...)` is a root and a
 * combining macron marks a bar (`L̄`). Anything the converter can't place returns null, and the
 * caller falls back to the plain renderer.
 */

const GREEK: Record<string, string> = {
  α: '\\alpha',
  β: '\\beta',
  γ: '\\gamma',
  δ: '\\delta',
  ε: '\\varepsilon',
  ζ: '\\zeta',
  η: '\\eta',
  θ: '\\theta',
  κ: '\\kappa',
  λ: '\\lambda',
  μ: '\\mu',
  ν: '\\nu',
  ξ: '\\xi',
  π: '\\pi',
  ρ: '\\rho',
  σ: '\\sigma',
  τ: '\\tau',
  φ: '\\varphi',
  ϕ: '\\phi',
  χ: '\\chi',
  ψ: '\\psi',
  ω: '\\omega',
  Γ: '\\Gamma',
  Δ: '\\Delta',
  Θ: '\\Theta',
  Λ: '\\Lambda',
  Π: '\\Pi',
  Σ: '\\Sigma',
  Φ: '\\Phi',
  Ψ: '\\Psi',
  Ω: '\\Omega',
};

const OPERATORS: Record<string, string> = {
  '·': ' \\cdot ',
  '⋅': ' \\cdot ',
  '−': ' - ',
  '–': '\\text{–}',
  '×': ' \\times ',
  '≥': ' \\geq ',
  '≤': ' \\leq ',
  '≈': ' \\approx ',
  '≠': ' \\neq ',
  '→': ' \\rightarrow ',
  '⇒': ' \\Rightarrow ',
  '±': ' \\pm ',
  '∝': ' \\propto ',
  '∞': '\\infty ',
  '∂': '\\partial ',
  '∫': '\\int ',
  '∑': '\\sum ',
  '∇': '\\nabla ',
  '<': ' < ',
  '>': ' > ',
  '=': ' = ',
  '+': ' + ',
  '%': '\\%',
  '~': ' \\sim ',
  '|': ' \\vert ',
  '∈': ' \\in ',
  '′': "'",
  '≡': ' \\equiv ',
  '≪': ' \\ll ',
  '≫': ' \\gg ',
  '⁻': '^{-}',
  '$': '\\$',
  '&': '\\&',
};

const SUPERSCRIPT_DIGITS: Record<string, string> = {
  '⁰': '0',
  '¹': '1',
  '²': '2',
  '³': '3',
  '⁴': '4',
  '⁵': '5',
  '⁶': '6',
  '⁷': '7',
  '⁸': '8',
  '⁹': '9',
  '⁻': '-',
};

const SUBSCRIPT_DIGITS: Record<string, string> = {
  '₀': '0',
  '₁': '1',
  '₂': '2',
  '₃': '3',
  '₄': '4',
  '₅': '5',
  '₆': '6',
  '₇': '7',
  '₈': '8',
  '₉': '9',
  '₋': '-',
};

const FUNCTIONS = new Set(['ln', 'log', 'exp', 'sin', 'cos', 'tan', 'max', 'min', 'lim', 'tanh', 'sinh', 'cosh', 'coth']);
/** Multi-letter names typeset upright: dimensionless groups and acronyms. */
const UPRIGHT_WORDS = /^[A-Za-z]{2,}$/;

const MACRON = '\u0304';
const DOT_ABOVE = '\u0307';
const LETTER = /[A-Za-zΑ-Ωα-ωϕ]/;
const CHEM_FORMULA = /^(?:[A-Z][a-z]?\d*){2,}$/;

function escapeText(s: string): string {
  return s.replace(/([#$&{}_%])/g, '\\$1');
}

/** Subscript body → TeX. Descriptive subscripts (in, out, sp, lm) and formulas are upright. */
function subscriptTex(raw: string): string {
  if (/^\d+$/.test(raw)) return raw;
  if (CHEM_FORMULA.test(raw) && /\d/.test(raw)) {
    return `\\mathrm{${raw.replace(/(\d+)/g, '_{$1}')}}`;
  }
  if (raw.length === 1) {
    return GREEK[raw] ?? raw;
  }
  const parts = raw.split(/([Α-Ωα-ω])/).filter(Boolean);
  return parts.map((p) => (GREEK[p] ? GREEK[p] : `\\mathrm{${escapeText(p)}}`)).join('');
}

function findClose(s: string, open: number, o: string, c: string): number {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === o) depth++;
    else if (s[i] === c) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function convert(src: string): string {
  let out = '';
  let i = 0;
  while (i < src.length) {
    const ch = src[i];

    if (ch === ' ') {
      out += ' ';
      i++;
      continue;
    }

    // √(…) and √x
    if (ch === '√') {
      if (src[i + 1] === '(' || src[i + 1] === '[') {
        const close = findClose(src, i + 1, src[i + 1], src[i + 1] === '(' ? ')' : ']');
        if (close < 0) throw new Error('unbalanced root');
        out += `\\sqrt{${convert(src.slice(i + 2, close))}}`;
        i = close + 1;
      } else {
        let j = i + 1;
        while (j < src.length && /[A-Za-z0-9_.]/.test(src[j])) j++;
        out += `\\sqrt{${convert(src.slice(i + 1, j))}}`;
        i = j;
      }
      continue;
    }

    // Superscripts: ^-4, ^0.2, ^(…), ^n, and Unicode superscript digits
    if (ch === '^') {
      if (src[i + 1] === '(') {
        const close = findClose(src, i + 1, '(', ')');
        if (close < 0) throw new Error('unbalanced superscript');
        out += `^{${convert(src.slice(i + 2, close))}}`;
        i = close + 1;
      } else {
        let j = i + 1;
        if (src[j] === '-' || src[j] === '−' || src[j] === '+') j++;
        while (j < src.length && /[A-Za-z0-9.]/.test(src[j])) j++;
        const body = src.slice(i + 1, j).replace('−', '-');
        out += `^{${body.replace(/\.$/, '')}}`;
        if (body.endsWith('.')) out += '.';
        i = j;
      }
      continue;
    }
    if (SUPERSCRIPT_DIGITS[ch]) {
      let j = i;
      let body = '';
      while (j < src.length && SUPERSCRIPT_DIGITS[src[j]]) {
        body += SUPERSCRIPT_DIGITS[src[j]];
        j++;
      }
      out += `^{${body}}`;
      i = j;
      continue;
    }
    if (SUBSCRIPT_DIGITS[ch]) {
      let j = i;
      let body = '';
      while (j < src.length && SUBSCRIPT_DIGITS[src[j]]) {
        body += SUBSCRIPT_DIGITS[src[j]];
        j++;
      }
      out += `_{${body}}`;
      i = j;
      continue;
    }

    // Degrees: °C, °F, bare °
    if (ch === '°') {
      if (src[i + 1] === 'C' || src[i + 1] === 'F') {
        out += `\\,{}^{\\circ}\\mathrm{${src[i + 1]}}`;
        i += 2;
      } else {
        out += '^{\\circ}';
        i++;
      }
      continue;
    }

    // Numbers (with decimals)
    if (/[0-9]/.test(ch)) {
      let j = i;
      while (j < src.length && /[0-9.]/.test(src[j])) j++;
      let num = src.slice(i, j);
      let trailingDot = '';
      if (num.endsWith('.')) {
        num = num.slice(0, -1);
        trailingDot = '.';
      }
      out += num + trailingDot;
      i = j;
      // "8.0 s", "2.50 m³", "120 rpm": units after a number are upright, with a thin space
      const unit = trailingDot ? null : /^ ((?:kg|kmol|mol|m|L|W|kW|MW|J|kJ|GJ|K|Pa|kPa|bar|s|h|min|mm|rpm|RPM)(?:[\/·](?:s|h|min|m³|m²|m|K|kg|mol))*[³²]?)(?![A-Za-z0-9_])/.exec(src.slice(i));
      if (unit) {
        out += `\\,\\mathrm{${unit[1].replace('³', '^3').replace('²', '^2').replace('·', '\\cdot ')}}`;
        i += unit[0].length;
      }
      continue;
    }

    // Identifiers: a run of letters, optional macron, optional _subscript
    if (LETTER.test(ch)) {
      let j = i;
      while (j < src.length && LETTER.test(src[j])) j++;
      let word = src.slice(i, j);
      let bar = false;
      let dot = false;
      if (src[j] === MACRON) {
        bar = true;
        j++;
      } else if (src[j] === DOT_ABOVE) {
        dot = true;
        j++;
      }
      let tex: string;
      if (FUNCTIONS.has(word)) {
        tex = `\\${word}`;
      } else if (word.length === 1) {
        tex = GREEK[word] ?? word;
      } else if ([...word].every((c) => GREEK[c])) {
        tex = [...word].map((c) => GREEK[c]).join(' ');
      } else if (/^[Α-Ωα-ω][A-Za-z]+$/.test(word)) {
        // ΔP, ΔT, ΔH: a Greek prefix on a symbol
        const rest = word.slice(1);
        tex = `${GREEK[word[0]]} ${rest.length === 1 ? rest : `\\mathrm{${rest}}`}`;
      } else if (UPRIGHT_WORDS.test(word)) {
        tex = `\\mathrm{${word}}`;
      } else {
        // Mixed Greek/Latin runs: typeset letter by letter
        tex = [...word].map((c) => (GREEK[c] ? `${GREEK[c]} ` : c)).join('');
        word = tex;
      }
      if (bar) tex = `\\bar{${tex}}`;
      if (dot) tex = `\\dot{${tex}}`;
      out += tex;
      i = j;

      if (src[i] === '_') {
        let k = i + 1;
        if (src[k] === '(') {
          const close = findClose(src, k, '(', ')');
          if (close < 0) throw new Error('unbalanced subscript');
          out += `_{${subscriptTex(src.slice(k + 1, close))}}`;
          i = close + 1;
        } else {
          // Subscript runs over letters, digits and inner commas (T_h,in) but not ", " list commas
          while (
            k < src.length &&
            (/[A-Za-z0-9Α-Ωα-ω]/.test(src[k]) || (src[k] === ',' && /[A-Za-z0-9]/.test(src[k + 1] ?? '')))
          ) {
            k++;
          }
          const body = src.slice(i + 1, k);
          if (!body) throw new Error('empty subscript');
          out += `_{${subscriptTex(body)}}`;
          i = k;
        }
      }
      continue;
    }

    if (ch === '_') throw new Error('stray subscript');
    if (ch === '{' || ch === '}') {
      out += `\\${ch}`;
      i++;
      continue;
    }
    if (ch === '[') {
      out += '\\left[';
      const close = findClose(src, i, '[', ']');
      if (close < 0) throw new Error('unbalanced bracket');
      out += convert(src.slice(i + 1, close)) + '\\right]';
      i = close + 1;
      continue;
    }
    if (ch === '(') {
      const close = findClose(src, i, '(', ')');
      if (close < 0) throw new Error('unbalanced paren');
      out += `\\left(${convert(src.slice(i + 1, close))}\\right)`;
      i = close + 1;
      continue;
    }
    if (OPERATORS[ch]) {
      out += OPERATORS[ch];
      i++;
      continue;
    }
    if (ch === '/' || ch === ',' || ch === ':' || ch === ';' || ch === '-' || ch === '*' || ch === '!' || ch === "'" || ch === '.') {
      out += ch === '*' ? ' \\cdot ' : ch === ',' ? ',\\;' : ch;
      i++;
      continue;
    }
    throw new Error(`unsupported character ${ch}`);
  }
  return out;
}

/** Plain-Unicode equation → TeX, or null when the notation can't be converted safely. */
export function unicodeEquationToTex(src: string): string | null {
  // A clause that reads as words (a standard's title, a note) is set as text, not maths.
  if (!/[=≥≤≈∝<>]/.test(src) && /[A-Za-z]{3,} [A-Za-z]{3,}/.test(src)) {
    return `\\text{${escapeText(src.trim())}}`;
  }
  try {
    const tex = convert(src.trim().normalize('NFD'));
    return tex.replace(/\s+/g, ' ').trim();
  } catch (err) {
    if (process.env.NODE_ENV === 'test') console.warn(err);
    return null;
  }
}

/** Splits an equation string into display lines at `;` or a comma followed by 2+ spaces. */
export function splitEquationClauses(equation: string): string[] {
  return equation
    .split(/\s*(?:;|,\s{2,})\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
}
