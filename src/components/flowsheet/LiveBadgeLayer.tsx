'use client';

/**
 * LiveBadgeLayer — on-canvas textbook telemetry badges (Learn & Operate).
 *
 * Architecture:
 * - Rendered as an SVG overlay sharing the diagram's exact viewBox.
 * - Supports rich domain telemetry for Distillation, Flash, and Reference Ammonia
 *   (plus a clean fallback for any other flowsheet).
 * - Runs a 10-iteration pairwise repulsion pass so badges never stack on top
 *   of one another, clamped cleanly inside the drawing sheet.
 */

import { C } from '@/lib/design/tokens';
import { SPECIES } from '@/lib/engine/species';
import { pointAt } from '@/lib/flowsheet/geom';
import type { PlantLayout } from '@/lib/flowsheet/layout';
import type { PlantResult } from '@/lib/engine/types';

interface LiveBadgeLayerProps {
  layout: PlantLayout;
  result: PlantResult;
  view: { x: number; y: number; w: number; h: number };
  active: boolean;
}

interface BadgeDef {
  x: number;
  y: number;
  text: string;
  tone?: 'normal' | 'product' | 'warn';
}

function repelBadges(badges: BadgeDef[], canvasW: number, canvasH: number): BadgeDef[] {
  const out = badges.map((b) => ({ ...b }));
  const bw = (b: BadgeDef) => Math.max(76, b.text.length * 6.4 + 16);
  const bh = 22;

  for (let iter = 0; iter < 10; iter++) {
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const a = out[i];
        const b = out[j];
        const minX = (bw(a) + bw(b)) / 2 + 8;
        const minY = bh + 6;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        if (Math.abs(dx) < minX && Math.abs(dy) < minY) {
          const pushY = (minY - Math.abs(dy)) * 0.55;
          const signY = dy === 0 ? (i % 2 === 0 ? -1 : 1) : Math.sign(dy);
          a.y -= signY * pushY;
          b.y += signY * pushY;
        }
      }
      const padX = bw(out[i]) / 2 + 18;
      out[i].x = Math.max(padX, Math.min(canvasW - padX, out[i].x));
      out[i].y = Math.max(28, Math.min(canvasH - 28, out[i].y));
    }
  }
  return out;
}

export function LiveBadgeLayer({ layout, result, view, active }: LiveBadgeLayerProps) {
  if (!active) return null;

  const k = result.kpis;
  const titleLower = layout.titleBlock?.title?.toLowerCase() ?? '';
  const isHandDistillation =
    layout.units.some((u) => u.id === 'RDRUM') &&
    layout.units.some((u) => u.id === 'REB') &&
    (k.family === 'distillation' || titleLower.includes('distillation') || titleLower.includes('benzene'));
  const isHandFlash =
    !isHandDistillation &&
    layout.canvas.w === 1200 &&
    layout.units.length === 3 &&
    layout.units.some((u) => u.id === 'CHILL') &&
    titleLower.includes('flash');

  const rawBadges: BadgeDef[] = [];

  if (isHandDistillation) {
    const s1 = result.streams.S01;
    const s2 = result.streams.S02;
    const s3 = result.streams.S03;
    const s4 = result.streams.S04;
    const s6 = result.streams.S06;
    const s9 = result.streams.S09;

    const fTot = s1?.n?.reduce((a, b) => a + b, 0) ?? 500;
    const zBz = s1?.n ? (s1.n[9] ?? 0) / (fTot || 1) : 0.45;
    const T2 = s2?.T ?? 376.15;
    const qVal = k.q ?? 0.88;
    const Rmin = k.rmin ?? 1.71;
    const Rval = result.units.RDRUM?.metrics?.find((m) => m.label.includes('Reflux ratio'))?.raw ?? 2.5;
    const pinched =
      Rval < Rmin - 1e-6 ||
      Boolean(result.columnProfile?.pinched) ||
      result.warnings.some((w) => w.toLowerCase().includes('pinched'));

    const xD = (k.xD ?? 0.97) * 100;
    const xB = (k.xB ?? 0.051) * 100;
    const D = s3?.n?.reduce((a, b) => a + b, 0) ?? 0;
    const B = s4?.n?.reduce((a, b) => a + b, 0) ?? 0;
    const L = s6?.n?.reduce((a, b) => a + b, 0) ?? 0;
    const Vbar = s9?.n?.reduce((a, b) => a + b, 0) ?? 0;
    const stages = result.columnProfile?.stages ?? 14;
    const feedStage = result.columnProfile?.feedStage ?? 7;

    rawBadges.push(
      {
        x: 158,
        y: 286,
        text: `${fTot.toFixed(0)} kmol/h · ${(zBz * 100).toFixed(0)}% C6H6`,
        tone: 'normal',
      },
      {
        x: 344,
        y: 286,
        text: `${(T2 - 273.15).toFixed(0)} °C · q = ${qVal.toFixed(2)}`,
        tone: 'normal',
      },
      pinched
        ? {
            x: 518,
            y: 112,
            text: `⚠ PINCHED (R < ${Rmin.toFixed(2)})`,
            tone: 'warn',
          }
        : {
            x: 518,
            y: 112,
            text: `N=${stages} · Feed #${feedStage} · Top ${(s3?.T ? s3.T - 273.15 : 89).toFixed(0)} °C`,
            tone: 'normal',
          },
      {
        x: 518,
        y: 578,
        text: `Bot ${(s4?.T ? s4.T - 273.15 : 121).toFixed(0)} °C`,
        tone: 'normal',
      },
      {
        x: 750,
        y: 214,
        text: `R = ${Rval.toFixed(2)} · L = ${L.toFixed(0)} kmol/h`,
        tone: 'normal',
      },
      pinched
        ? {
            x: 1030,
            y: 112,
            text: `D = 0 kmol/h · NO SPLIT`,
            tone: 'warn',
          }
        : {
            x: 1030,
            y: 112,
            text: `${xD.toFixed(1)}% C6H6 · ${D.toFixed(0)} kmol/h`,
            tone: 'product',
          },
      {
        x: 660,
        y: 486,
        text: pinched ? `V̄ = 0 kmol/h` : `V̄ = ${Vbar.toFixed(0)} kmol/h`,
        tone: pinched ? 'warn' : 'normal',
      },
      {
        x: 924,
        y: 636,
        text: `${xB.toFixed(1)}% C6H6 · ${B.toFixed(0)} kmol/h`,
        tone: 'normal',
      },
    );
  } else if (isHandFlash) {
    const s1 = result.streams.S01;
    const s2 = result.streams.S02;
    const s3 = result.streams.S03;
    const s4 = result.streams.S04;
    const f1 = s1?.n.reduce((a, b) => a + b, 0) ?? 0;
    const f3 = s3?.n.reduce((a, b) => a + b, 0) ?? 0;
    const f4 = s4?.n.reduce((a, b) => a + b, 0) ?? 0;
    const xNh3 = f4 > 0 ? ((s4?.n[6] ?? 0) / f4) * 100 : 0;

    rawBadges.push(
      {
        x: 242,
        y: 274,
        text: `${f1.toFixed(0)} kmol/h · ${(s1 ? s1.T - 273.15 : 30).toFixed(0)} °C · ${(s1 ? s1.P / 1e5 : 140).toFixed(0)} bar`,
        tone: 'normal',
      },
      {
        x: 520,
        y: 274,
        text: `Chilled ${(s2 ? s2.T - 273.15 : -20).toFixed(0)} °C · β = ${(f1 > 0 ? f3 / f1 : 0).toFixed(2)}`,
        tone: 'normal',
      },
      {
        x: 865,
        y: 86,
        text: `Vapor ${f3.toFixed(0)} kmol/h`,
        tone: 'normal',
      },
      {
        x: 865,
        y: 422,
        text: `${xNh3.toFixed(1)}% NH3 · ${f4.toFixed(0)} kmol/h`,
        tone: 'product',
      },
    );
  } else {
    // Generalized live badges for ANY computed PlantLayout (Ammonia, Methanol, Hydrogen, Sulphur, Distillation, General)
    const dcol = layout.units.find((u) => u.kind === 'dcolumn');
    const prof = result.columnProfile;
    if (dcol && prof) {
      rawBadges.push({
        x: dcol.x + dcol.w / 2,
        y: Math.max(36, dcol.y - 20),
        text: prof.pinched
          ? `⚠ PINCHED (R=${prof.reflux.toFixed(2)} < ${prof.rmin.toFixed(2)})`
          : `N=${prof.stages} · Feed #${prof.feedStage} · R=${prof.reflux.toFixed(2)}`,
        tone: prof.pinched ? 'warn' : 'normal',
      });
    }

    const prodSpIdx = k.productSpecies ? SPECIES.indexOf(k.productSpecies as (typeof SPECIES)[number]) : -1;
    const prioritized = [...layout.streams].sort((a, b) => {
      const rank = (cls: string) =>
        cls === 'product' ? 0 : cls === 'loopgas' ? 1 : cls === 'feed' ? 2 : cls === 'purge' ? 3 : 4;
      return rank(a.cls) - rank(b.cls);
    });

    for (const stream of prioritized) {
      if (rawBadges.length >= 8) break;
      const st = result.streams[stream.id];
      if (!st) continue;
      let tot = 0;
      for (const val of st.n) tot += val;
      if (tot <= 0.1) continue;
      const mid = pointAt(stream.pts, stream.labelAt ?? 0.5);
      const tStr = `${(st.T - 273.15).toFixed(0)} °C`;
      const fStr = `${tot.toFixed(0)} kmol/h`;
      const extra =
        stream.cls === 'product' && prodSpIdx >= 0 && tot > 0
          ? ` · ${((st.n[prodSpIdx] / tot) * 100).toFixed(1)}% ${k.productSpecies}`
          : '';
      rawBadges.push({
        x: mid.x,
        y: mid.y - 22,
        text: `${tStr} · ${fStr}${extra}`,
        tone: stream.cls === 'product' ? 'product' : 'normal',
      });
    }
  }

  const badges = repelBadges(rawBadges, layout.canvas.w, layout.canvas.h);

  return (
    <svg
      viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full select-none"
    >
      <defs>
        <filter id="liveBadgeShadow" x="-15%" y="-25%" width="130%" height="160%">
          <feDropShadow dx="0" dy="1.5" stdDeviation="2.5" floodColor="rgba(0,0,0,0.12)" />
        </filter>
      </defs>
      {badges.map((b, i) => {
        const textLen = b.text.length;
        const w = Math.max(76, textLen * 6.4 + 16);
        const h = 20;

        let strokeColor: string = C.bandLine;
        let fillColor: string = C.paper;
        let textColor: string = C.ink;

        if (b.tone === 'product') {
          strokeColor = C.nh3;
          textColor = C.nh3;
        } else if (b.tone === 'warn') {
          strokeColor = C.warn;
          fillColor = C.energyBg;
          textColor = C.warn;
        }

        return (
          <g key={i} transform={`translate(${b.x}, ${b.y})`} filter="url(#liveBadgeShadow)">
            <rect
              x={-w / 2}
              y={-h / 2}
              width={w}
              height={h}
              rx={10}
              style={{
                fill: fillColor,
                stroke: strokeColor,
                strokeWidth: b.tone === 'warn' ? 1.8 : 1.3,
                transition: 'all 200ms ease',
              }}
            />
            <text
              x={0}
              y={3.5}
              textAnchor="middle"
              fontSize={9.8}
              fontWeight={700}
              style={{
                fill: textColor,
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                letterSpacing: '0.02em',
              }}
            >
              {b.text}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
