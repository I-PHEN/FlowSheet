'use client';

import { C } from '@/lib/design/tokens';
import { MathText } from './MathText';
import { Tex } from './Tex';

export interface SliderLabelProps {
  /** Plain name in sentence case: "Feed temperature". */
  name: string;
  /** Symbol in the plain-Unicode notation: "T_0", "ṁ_cw", "R_f × 10^4". */
  sym?: string;
  /** Instrument tag the control drives: "FV-100". */
  tag?: string;
}

/** Control label: the name, then its typeset symbol, then the instrument tag. No brackets. */
export function SliderLabel({ name, sym, tag }: SliderLabelProps) {
  return (
    <span className="inline-flex min-w-0 items-baseline gap-1.5">
      <span>{name}</span>
      {sym && (
        <Tex
          notation={sym}
          className="px-tex-inline"
          fallback={<MathText text={sym} />}
        />
      )}
      {tag && (
        <span className="text-[11px] font-normal" style={{ color: C.textMuted }}>
          {tag}
        </span>
      )}
    </span>
  );
}
