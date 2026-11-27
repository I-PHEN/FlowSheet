'use client';

/**
 * Interactive flowsheet canvas — pan (drag), zoom (wheel / pinch / buttons /
 * keyboard), hover tooltips fed by the solved base case, click-to-inspect.
 * Chrome (legend, zoom controls, hint) lives in HTML overlays that do not
 * pan with the diagram.
 */

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { C, STREAM_STYLE } from '@/lib/design/tokens';
import type { ColumnColorMode } from '@/lib/flowsheet/colormaps';
import { REFERENCE_LAYOUT, type PlantLayout } from '@/lib/flowsheet/layout';
import { bboxOf, boxToAspect, type Box } from '@/lib/flowsheet/geom';
import { dotColor, type FlowSpec } from '@/lib/flowsheet/flowAnim';
import { SPECIES } from '@/lib/engine/species';
import type { PlantResult } from '@/lib/engine/types';
import type { NarrativeMetric } from '@/lib/narrative/types';
import type { ExplanationScene } from '@/lib/narrative/visuals/types';
import { ExplanationLayer } from '@/components/learn/explanations/ExplanationLayer';
import { Diagram, type Focus } from './Diagram';
import { FlowLayer } from './FlowLayer';
import { LiveBadgeLayer } from './LiveBadgeLayer';

type View = { x: number; y: number; w: number; h: number };

export function cameraEase(frame: number, start: number, duration: number): number {
  const progress = Math.max(0, Math.min(1, (frame - start) / duration));
  return 1 - (1 - progress) ** 3;
}

export interface CanvasHandle {
  panTo: (box: Box, opts?: { immediate?: boolean }) => void;
  fit: (opts?: { immediate?: boolean }) => void;
  zoomBy: (f: number) => void;
}

interface CanvasProps {
  /** the plant to draw (defaults to the SMR reference sheet) */
  layout?: PlantLayout;
  result: PlantResult;
  selected: Focus | null;
  spotlight?: Focus | null;
  spotlights?: Focus[];
  /** Reserve the bottom story rail while a narrated tour is on stage. */
  cinematic?: boolean;
  explanation?: ExplanationScene | null;
  explanationProgress?: number;
  explanationMetrics?: NarrativeMetric[];
  documentarySeconds?: number | null;
  /** Whether the parent workspace is currently in Operate mode (auto-enables on-canvas HUD badges). */
  operateMode?: boolean;
  onSelect: (f: Focus | null) => void;
}

const fmt = (x: number, d = 0) =>
  x.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });

/** friendly legend names for the stream classes a sheet may use */
const LEGEND_LABEL: Record<string, string> = {
  feed: 'FEED',
  syngas: 'PROCESS GAS',
  loopgas: 'LOOP GAS',
  product: 'PRODUCT',
  water: 'CONDENSATE',
  co2: 'CO2',
  purge: 'PURGE',
};

function streamTip(result: PlantResult, id: string) {
  const s = result.streams[id];
  if (!s) return null;
  const tot = s.n.reduce((a, b) => a + b, 0) || 1;
  const top = s.n
    .map((v, i) => ({ sp: SPECIES[i], x: v / tot }))
    .filter((e) => e.x > 0.005)
    .sort((a, b) => b.x - a.x)
    .slice(0, 4);
  return {
    title: `${id} · ${s.name}`,
    rows: [
      { k: 'T', v: `${fmt(s.T - 273.15)} °C` },
      { k: 'P', v: `${fmt(s.P / 1e5, 1)} bar` },
      { k: 'Flow', v: `${fmt(tot)} kmol/h` },
    ],
    foot: top.map((e) => `${e.sp} ${(e.x * 100).toFixed(1)}%`).join(' · '),
  };
}

function unitTip(result: PlantResult, id: string) {
  const u = result.units[id];
  if (!u) return null;
  return { title: u.name, rows: [] as Array<{ k: string; v: string }>, foot: u.model };
}

type TipData = ReturnType<typeof streamTip> | ReturnType<typeof unitTip>;

/** keep a view inside the sheet bounds — never expose the dark void outside */
function clampView(v: View, L: PlantLayout): View {
  const aspect = L.canvas.w / L.canvas.h;
  const maxW = L.canvas.w;
  const w = Math.min(maxW, Math.max(380, v.w));
  const h = w / aspect;
  const maxX = Math.max(0, L.canvas.w - w);
  const maxY = Math.max(0, L.canvas.h - h);
  const x = Math.max(0, Math.min(maxX, v.x));
  const y = Math.max(0, Math.min(maxY, v.y));
  return { x, y, w, h };
}

export const FlowsheetCanvas = forwardRef<CanvasHandle, CanvasProps>(function FlowsheetCanvas(
  { layout, result, selected, spotlight, spotlights = [], cinematic = false,
    explanation = null, explanationProgress = 0, explanationMetrics = [], documentarySeconds = null,
    operateMode = false, onSelect },
  ref,
) {
  const L = layout ?? REFERENCE_LAYOUT;
  const FULL: View = { x: 0, y: 0, w: L.canvas.w, h: L.canvas.h };
  const ASPECT = L.canvas.w / L.canvas.h;
  const legend = (() => {
    const seen: string[] = [];
    for (const s of L.streams) {
      const cls = STREAM_STYLE[s.cls] ? s.cls : 'syngas';
      if (!seen.includes(cls)) seen.push(cls);
    }
    const items = seen.slice(0, 4).map((cls) => ({
      label: LEGEND_LABEL[cls] ?? cls.toUpperCase(),
      color: (STREAM_STYLE[cls] ?? STREAM_STYLE.syngas).color,
      dash: Boolean(STREAM_STYLE[cls]?.dash),
    }));
    const hasCondenser = L.units.some((u) => u.kind === 'condenser');
    const hasChiller = L.units.some((u) => u.kind === 'chiller');
    const hasHeating = L.units.some((u) => u.kind === 'heater' || u.kind === 'reboiler');
    if (hasCondenser) items.push({ label: 'COOLING WATER', color: C.cw, dash: false });
    if (hasChiller) items.push({ label: 'REFRIGERANT', color: C.refrig, dash: false });
    if (hasHeating) items.push({ label: 'STEAM / DUTY', color: C.energy, dash: false });
    return items;
  })();
  const wrapRef = useRef<HTMLDivElement>(null);
  const [viewportPx, setViewportPx] = useState({ width: 1, height: 1 });
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  );
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      setViewportPx({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!media) return;
    const onChange = (event: MediaQueryListEvent) => setReducedMotion(event.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);
  const [view, setView] = useState<View>(FULL);
  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  }, [view]);
  const [hover, setHover] = useState<Focus | null>(null);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const lastClientRef = useRef({ x: 0, y: 0 });
  const draggingRef = useRef(false);
  const [tipPos, setTipPos] = useState({ x: 0, y: 0 });

  const syncTipPosFromLast = useCallback(() => {
    const r = wrapRef.current?.getBoundingClientRect();
    if (!r) return;
    setTipPos({
      x: Math.min(lastClientRef.current.x - r.left + 16, r.width - 250),
      y: lastClientRef.current.y - r.top + 14,
    });
  }, []);

  const handleUnitEnter = useCallback(
    (id: string | null) => {
      if (hoverTimerRef.current) {
        clearTimeout(hoverTimerRef.current);
        hoverTimerRef.current = null;
      }
      if (id) {
        syncTipPosFromLast();
        setHover({ type: 'unit', id });
      } else {
        hoverTimerRef.current = setTimeout(() => {
          setHover((cur) => (cur?.type === 'unit' ? null : cur));
          hoverTimerRef.current = null;
        }, 80);
      }
    },
    [syncTipPosFromLast],
  );

  const handleStreamEnter = useCallback(
    (id: string | null) => {
      if (hoverTimerRef.current) {
        clearTimeout(hoverTimerRef.current);
        hoverTimerRef.current = null;
      }
      if (id) {
        syncTipPosFromLast();
        setHover({ type: 'stream', id });
      } else {
        hoverTimerRef.current = setTimeout(() => {
          setHover((cur) => (cur?.type === 'stream' ? null : cur));
          hoverTimerRef.current = null;
        }, 80);
      }
    },
    [syncTipPosFromLast],
  );

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    };
  }, []);
  const [hinted, setHinted] = useState(true);
  const movedRef = useRef(false);
  const animRef = useRef<number | null>(null);

  // material movement — dots on the solved streams (speed/count/size from
  // real molar flows, product tint from the declared product species).
  // Off by default; click ⌁ to animate stream flows.
  const [flowOn, setFlowOn] = useState(false);
  const [hudOn, setHudOn] = useState(() => Boolean(operateMode));
  useEffect(() => {
    setHudOn(Boolean(operateMode));
  }, [operateMode]);
  const hasColumnProfile = Boolean(result.columnProfile);
  const [colorMode, setColorMode] = useState<ColumnColorMode>('composition');
  const flowSpecs = useMemo<FlowSpec[]>(() => {
    let max = 0;
    const flows = new Map<string, number>();
    for (const s of L.streams) {
      const st = result.streams[s.id];
      if (!st) continue;
      let t = 0;
      for (let i = 0; i < st.n.length; i++) t += st.n[i];
      flows.set(s.id, t);
      if (t > max) max = t;
    }
    const productSpecies = result.kpis.productSpecies;
    const out: FlowSpec[] = [];
    for (const s of L.streams) {
      const flow = flows.get(s.id) ?? 0;
      if (flow <= 1e-6) continue;
      const st = result.streams[s.id];
      out.push({
        id: s.id,
        d: s.pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p[0]} ${p[1]}`).join(' '),
        flow,
        color: dotColor(s.cls, st?.n, productSpecies),
        liquid: s.cls === 'product' || s.cls === 'water',
        pillAt: s.labelAt ?? 0.5,
      });
    }
    return out;
  }, [L, result]);

  const stopAnim = useCallback(() => {
    if (animRef.current != null) cancelAnimationFrame(animRef.current);
    animRef.current = null;
  }, []);

  /** letterbox-aware client→world mapping (view keeps canvas aspect) */
  const worldFromClient = useCallback((cx: number, cy: number) => {
    const el = wrapRef.current!;
    const r = el.getBoundingClientRect();
    let dw = r.width;
    let dh = r.height;
    if (r.width / r.height > ASPECT) dw = r.height * ASPECT;
    else dh = r.width / ASPECT;
    const ox = (r.width - dw) / 2;
    const oy = (r.height - dh) / 2;
    const v = viewRef.current;
    return {
      x: v.x + ((cx - r.left - ox) / dw) * v.w,
      y: v.y + ((cy - r.top - oy) / dh) * v.h,
      pxPerWorld: dw / v.w,
    };
  }, [ASPECT]);

  const zoomAtWorld = useCallback(
    (wx: number, wy: number, factor: number) => {
      stopAnim();
      setView((v) => {
        const k = 1 / factor;
        return clampView({ x: wx - (wx - v.x) * k, y: wy - (wy - v.y) * k, w: v.w * k, h: v.h * k }, L);
      });
    },
    [stopAnim, L],
  );

  const fit = useCallback((opts?: { immediate?: boolean }) => {
    stopAnim();
    // a flight, not a cut — the tour's breathing camera pulls back to the
    // whole sheet between stops, so fit eases like panTo does (reduced
    // motion lands instantly)
    const target: View = { x: 0, y: 0, w: L.canvas.w, h: L.canvas.h };
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced || opts?.immediate) {
      setView(target);
      return;
    }
    const from = viewRef.current;
    const t0 = performance.now();
    const step = (t: number) => {
      const e = cameraEase(t, t0, 560);
      setView({
        x: from.x + (target.x - from.x) * e,
        y: from.y + (target.y - from.y) * e,
        w: from.w + (target.w - from.w) * e,
        h: from.h + (target.h - from.h) * e,
      });
      if (e < 1) animRef.current = requestAnimationFrame(step);
    };
    animRef.current = requestAnimationFrame(step);
  }, [stopAnim, L]);

  const panTo = useCallback(
    (box: Box, opts?: { immediate?: boolean }) => {
      stopAnim();
      const target = clampView(
        boxToAspect(
          bboxOf([[box.x, box.y], [box.x + box.w, box.y + box.h]], 70),
          ASPECT,
        ),
        L,
      );
      if (opts?.immediate || reducedMotion) {
        setView(target);
        return;
      }
      const from = viewRef.current;
      const t0 = performance.now();
      const step = (t: number) => {
        const e = cameraEase(t, t0, 520);
        setView({
          x: from.x + (target.x - from.x) * e,
          y: from.y + (target.y - from.y) * e,
          w: from.w + (target.w - from.w) * e,
          h: from.h + (target.h - from.h) * e,
        });
        if (e < 1) animRef.current = requestAnimationFrame(step);
      };
      animRef.current = requestAnimationFrame(step);
    },
    [stopAnim, L, ASPECT, reducedMotion],
  );

  useImperativeHandle(ref, () => ({
    panTo,
    fit,
    zoomBy: (f: number) => {
      const v = viewRef.current;
      zoomAtWorld(v.x + v.w / 2, v.y + v.h / 2, f);
    },
  }));

  // wheel zoom
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setHinted(false);
      const w = worldFromClient(e.clientX, e.clientY);
      zoomAtWorld(w.x, w.y, e.deltaY < 0 ? 1.14 : 1 / 1.14);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAtWorld, worldFromClient]);

  // drag pan + pinch zoom + drag-vs-click suppression
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const pts = new Map<number, { x: number; y: number }>();
    let moved = 0;
    let lastDist = 0;

    const down = (e: PointerEvent) => {
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      draggingRef.current = true;
      moved = 0;
      movedRef.current = false;
      lastDist = 0;
      stopAnim();
    };
    const move = (e: PointerEvent) => {
      if (!pts.has(e.pointerId)) return;
      const prev = pts.get(e.pointerId)!;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      moved += Math.hypot(e.clientX - prev.x, e.clientY - prev.y);
      if (moved > 4) {
        movedRef.current = true;
        setHinted(false);
      }
      if (pts.size === 1) {
        const v = viewRef.current;
        const px = worldFromClient(prev.x, prev.y).pxPerWorld;
        setView(
          clampView({
            x: v.x - ((e.clientX - prev.x) / px),
            y: v.y - ((e.clientY - prev.y) / px),
            w: v.w,
            h: v.h,
          }, L),
        );
      } else if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (lastDist > 0 && dist > 0) {
          const w = worldFromClient((a.x + b.x) / 2, (a.y + b.y) / 2);
          zoomAtWorld(w.x, w.y, dist / lastDist);
        }
        lastDist = dist;
      }
    };
    const up = (e: PointerEvent) => {
      pts.delete(e.pointerId);
      if (pts.size === 0) draggingRef.current = false;
      lastDist = 0;
      // allow click right after a suppressed drag ends
      window.setTimeout(() => {
        movedRef.current = false;
      }, 60);
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
  }, [zoomAtWorld, worldFromClient]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const v = viewRef.current;
    const pan = (fx: number, fy: number) =>
      setView(clampView({ x: v.x + v.w * fx, y: v.y + v.h * fy, w: v.w, h: v.h }, L));
    if (e.key === '+' || e.key === '=') zoomAtWorld(v.x + v.w / 2, v.y + v.h / 2, 1.2);
    else if (e.key === '-') zoomAtWorld(v.x + v.w / 2, v.y + v.h / 2, 1 / 1.2);
    else if (e.key === 'f' || e.key === '0') fit();
    else if (e.key === 'ArrowLeft') pan(0.08, 0);
    else if (e.key === 'ArrowRight') pan(-0.08, 0);
    else if (e.key === 'ArrowUp') pan(0, 0.08);
    else if (e.key === 'ArrowDown') pan(0, -0.08);
    else return;
    e.preventDefault();
  };

  const tipData: TipData = hover
    ? hover.type === 'stream'
      ? streamTip(result, hover.id)
      : unitTip(result, hover.id)
    : null;

  const focus: Focus | null = selected ?? spotlight ?? null;
  // stream-dimming parity with Diagram: when one stream is focused or
  // hovered, every other stream's dots dim with its line
  const activeStreamIds = hover?.type === 'stream'
    ? [hover.id]
    : focus?.type === 'stream'
      ? [focus.id]
      : spotlights.filter((item) => item.type === 'stream').map((item) => item.id);

  return (
    <div
      ref={wrapRef}
      tabIndex={0}
      onKeyDown={onKeyDown}
      className="relative h-full w-full overflow-hidden outline-none"
      style={{ background: 'transparent', touchAction: 'none', cursor: 'grab' }}
      onPointerMove={(e) => {
        lastClientRef.current = { x: e.clientX, y: e.clientY };
        if (!hover || draggingRef.current) return;
        const r = wrapRef.current?.getBoundingClientRect();
        if (r) {
          setTipPos({
            x: Math.min(e.clientX - r.left + 16, r.width - 250),
            y: e.clientY - r.top + 14,
          });
        }
      }}
    >
      <Diagram
        layout={L}
        view={view}
        result={result}
        colorMode={hasColumnProfile ? colorMode : 'blueprint'}
        focus={focus}
        spotlights={selected ? [] : spotlights}
        hover={hover}
        transparentBg
        onUnitEnter={handleUnitEnter}
        onStreamEnter={handleStreamEnter}
        onUnitClick={(id) => {
          if (!movedRef.current) onSelect({ type: 'unit', id });
        }}
        onStreamClick={(id) => {
          if (!movedRef.current) onSelect({ type: 'stream', id });
        }}
        onBackgroundClick={() => onSelect(null)}
      />

      {/* material movement — an overlay svg sharing the diagram's exact
          viewBox: pixel-locked to the lines, rides pan/zoom for free */}
      <FlowLayer
        view={view}
        streams={flowSpecs}
        // Documentary playback owns the picture. Its explanation layer is
        // the only process motion; ordinary flow dots stay frozen.
        active={documentarySeconds === null && flowOn}
        documentarySeconds={documentarySeconds}
        reducedMotion={reducedMotion}
        dimExcept={activeStreamIds.length > 0 ? activeStreamIds : null}
      />
      <ExplanationLayer
        view={view}
        viewportPx={viewportPx}
        layout={L}
        scene={explanation}
        metrics={explanationMetrics}
        progress={explanationProgress}
        reducedMotion={reducedMotion}
      />
      <LiveBadgeLayer
        layout={L}
        result={result}
        view={view}
        active={!cinematic && hudOn}
      />

      {/* hover tooltip */}
      {hover && tipData && (
        <div
          className="glass-strong pointer-events-none absolute z-20 w-[240px] rounded-[14px] px-3.5 py-2.5 text-[12px] leading-snug"
          style={{
            color: C.textPrimary,
            left: tipPos.x,
            top: tipPos.y,
          }}
        >
          <div className="mb-1 font-mono text-[11px] font-bold tracking-wide">{tipData.title}</div>
          {tipData.rows.map((r) => (
            <div key={r.k} className="flex justify-between gap-4">
              <span style={{ color: C.textSecondary }}>{r.k}</span>
              <span className="font-mono font-semibold">{r.v}</span>
            </div>
          ))}
          {tipData.foot && (
            <div className="mt-1 border-t pt-1 font-mono text-[10.5px]" style={{ borderColor: C.glassBorder, color: C.textSecondary }}>
              {tipData.foot}
            </div>
          )}
        </div>
      )}

      {/* first-visit hint */}
      {hinted && (
        <div
          className="glass-pill pointer-events-none absolute left-1/2 top-3 z-10 -translate-x-1/2 rounded-full px-3.5 py-1.5 text-[11px] font-medium tracking-wide"
          style={{ color: C.textSecondary }}
        >
          Drag to pan · scroll to zoom · click any unit or stream
        </div>
      )}

      {/* legend */}
      <div
        className={`glass-pill absolute bottom-3 left-3 z-10 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-[12px] px-3 py-1.5 text-[10.5px] font-semibold tracking-wide transition-opacity duration-200 ${cinematic ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}
        style={{ color: C.textSecondary }}
      >
        {legend.map((e) => (
          <span key={e.label} className="flex items-center gap-1.5">
            <span
              className={e.dash ? 'w-5 border-t-2 border-dashed' : 'h-[3px] w-5 rounded-full'}
              style={e.dash ? { borderColor: e.color } : { background: e.color }}
            />
            {e.label}
          </span>
        ))}
      </div>

      {/* zoom + flow + column color-mode controls */}
      <div
        className={`absolute right-3 z-10 flex flex-col items-end gap-1.5 transition-[bottom] duration-200 ${cinematic ? 'bottom-[180px] sm:bottom-[72px]' : 'bottom-3'}`}
      >
        {!cinematic && hasColumnProfile && (
          <div
            className="glass hidden overflow-hidden rounded-[12px] sm:flex"
            role="group"
            aria-label="Column tray color mode"
          >
            {(
              [
                ['blueprint', 'Blueprint'],
                ['composition', 'Composition'],
                ['temperature', 'Temp'],
              ] as const
            ).map(([m, label], idx) => (
              <button
                key={m}
                type="button"
                onClick={() => setColorMode(m)}
                aria-pressed={colorMode === m}
                className={`focus-ring hover-band h-8 px-2.5 font-mono text-[10px] font-bold tracking-wider ${idx > 0 ? 'border-l' : ''}`}
                style={{
                  borderColor: C.glassBorder,
                  background: colorMode === m ? C.bgElevated : 'transparent',
                  color: colorMode === m ? C.textPrimary : C.textMuted,
                }}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <div
          className="glass flex overflow-hidden rounded-[12px]"
        >
        {!cinematic && (
          <>
            <button
              aria-label={flowOn ? 'Hide material flow animation' : 'Show material flow animation'}
              title={flowOn ? 'Hide material flow' : 'Show material flow (dot speed = real molar flow)'}
              onClick={() => setFlowOn((v) => !v)}
              className="focus-ring hover-band h-8 w-10 text-[11px] font-bold tracking-wider"
              style={{ color: flowOn ? C.accentSecondary : C.textMuted }}
            >
              ⌁
            </button>
            <button
              aria-label={hudOn ? 'Hide live on-canvas badges' : 'Show live on-canvas badges'}
              title={hudOn ? 'Hide live telemetry badges' : 'Show live telemetry badges on canvas'}
              onClick={() => setHudOn((v) => !v)}
              className="focus-ring hover-band h-8 border-l px-2.5 text-[10px] font-bold tracking-wider font-mono"
              style={{ color: hudOn ? C.accentSecondary : C.textMuted, borderColor: C.glassBorder }}
            >
              HUD
            </button>
          </>
        )}
        <button
          aria-label="Zoom out"
          className={`focus-ring hover-band h-8 w-8 text-sm font-bold ${cinematic ? '' : 'border-l'}`}
          style={{ color: C.textPrimary, borderColor: C.glassBorder }}
          onClick={() => {
            const v = viewRef.current;
            zoomAtWorld(v.x + v.w / 2, v.y + v.h / 2, 1 / 1.2);
          }}
        >
          −
        </button>
        <button
          aria-label="Zoom in"
          className="focus-ring hover-band h-8 w-8 border-l text-sm font-bold"
          style={{ color: C.textPrimary, borderColor: C.glassBorder }}
          onClick={() => {
            const v = viewRef.current;
            zoomAtWorld(v.x + v.w / 2, v.y + v.h / 2, 1.2);
          }}
        >
          +
        </button>
        <button
          aria-label="Fit to screen"
          className="focus-ring hover-band h-8 w-10 border-l text-[11px] font-bold tracking-wider"
          style={{ color: C.textPrimary, borderColor: C.glassBorder }}
          onClick={() => fit()}
        >
          FIT
        </button>
        </div>
      </div>
    </div>
  );
});
