'use client';

/**
 * BuildCanvas — unified textbook PFD canvas for AI-built & saved plants.
 *
 * Uses the exact same common ground truth (`compileGraphToPlantLayout` ->
 * `<Diagram>` -> `<FlowLayer>` -> `<ExplanationLayer>` -> `<LiveBadgeLayer>`)
 * as the prebuilt curriculum plants, while preserving piece-by-piece entrance
 * choreography during live multi-agent building and full interactive pan/zoom/fly.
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
import Link from 'next/link';
import { Box as BoxIcon } from 'lucide-react';
import type { FlowGraph, StreamEdge } from '@/lib/engine/graph';
import { executeGraph } from '@/lib/engine';
import type { PlantResult } from '@/lib/engine/types';
import { SPECIES } from '@/lib/engine/species';
import { getUnitType, resolveSpecs } from '@/lib/engine/registry';
import { C, STREAM_STYLE } from '@/lib/design/tokens';
import type { ColumnColorMode } from '@/lib/flowsheet/colormaps';
import { compileGraphToPlantLayout } from '@/lib/flowsheet/graphLayout';
import type { PlantLayout } from '@/lib/flowsheet/layout';
import { bboxOf, boxToAspect, type Box } from '@/lib/flowsheet/geom';
import { tweenView } from '@/lib/flowsheet/camera';
import { dotColor, type FlowSpec } from '@/lib/flowsheet/flowAnim';
import { glyphFor } from '@/lib/flowsheet/glyphs';
import { buildUnit3dHref, hasModel } from '@/lib/three/registry';
import type { NarrativeMetric } from '@/lib/narrative/types';
import type { ExplanationScene } from '@/lib/narrative/visuals/types';
import { Diagram, type Focus } from '@/components/flowsheet/Diagram';
import { FlowLayer } from '@/components/flowsheet/FlowLayer';
import { LiveBadgeLayer } from '@/components/flowsheet/LiveBadgeLayer';
import { ExplanationLayer } from '@/components/learn/explanations/ExplanationLayer';

const ASPECT_DEFAULT = 1.85;

const LEGEND_LABEL: Record<string, string> = {
  feed: 'FEED',
  syngas: 'PROCESS GAS',
  loopgas: 'LOOP GAS',
  product: 'PRODUCT',
  water: 'CONDENSATE',
  co2: 'CO2',
  purge: 'PURGE',
};

const fmt = (x: number, d = 0) =>
  x.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });

type View = { x: number; y: number; w: number; h: number };
type Hover = Focus | null;

function clampView(v: View, L: PlantLayout): View {
  const aspect = L.canvas.w / L.canvas.h;
  const maxW = L.canvas.w;
  const w = Math.min(maxW, Math.max(360, v.w));
  const h = w / aspect;
  const maxX = Math.max(0, L.canvas.w - w);
  const maxY = Math.max(0, L.canvas.h - h);
  const x = Math.max(0, Math.min(maxX, v.x));
  const y = Math.max(0, Math.min(maxY, v.y));
  return { x, y, w, h };
}

/** Live-value solves memoized per graph snapshot (null cached when unsolvable mid-build). */
const solveCache = new WeakMap<FlowGraph, PlantResult | null>();

function solveFor(g: FlowGraph): PlantResult | null {
  if (!solveCache.has(g)) {
    let r: PlantResult | null = null;
    try {
      r = executeGraph(g);
    } catch {
      r = null;
    }
    solveCache.set(g, r);
  }
  return solveCache.get(g) ?? null;
}

function streamTip(s: StreamEdge, result: PlantResult | null) {
  const rows: Array<{ k: string; v: string }> = [];
  const live = result?.streams[s.id];
  if (live) {
    const tot = live.n.reduce((a, b) => a + b, 0) || 1;
    const top = live.n
      .map((v, i) => ({ sp: SPECIES[i], x: v / tot }))
      .filter((e) => e.x > 0.005)
      .sort((a, b) => b.x - a.x)
      .slice(0, 4);
    rows.push(
      { k: 'T', v: `${fmt(live.T - 273.15)} °C` },
      { k: 'P', v: `${fmt(live.P / 1e5, 1)} bar` },
      { k: 'Flow', v: `${fmt(tot)} kmol/h` },
    );
    return {
      title: `${s.id} · ${s.name || s.cls}`,
      rows,
      foot: top.map((e) => `${e.sp} ${(e.x * 100).toFixed(1)}%`).join(' · '),
    };
  }
  rows.push(
    { k: 'from', v: s.from.unit },
    { k: 'to', v: s.to ? s.to.unit : 'sink' },
    { k: 'class', v: s.cls },
  );
  return { title: `${s.id} · ${s.name || s.cls}`, rows, foot: 'values appear once this snapshot solves' };
}

export interface BuildCanvasHandle {
  fit: (opts?: { immediate?: boolean }) => void;
  /** Learn-mode camera: fly (animated, user-cancellable) to a unit or stream */
  flyToRef: (ref: { type: 'unit' | 'stream'; id: string }, opts?: { immediate?: boolean }) => void;
}

export interface BuildCanvasProps {
  graph: FlowGraph | null;
  selected: string | null;
  plantTitle?: string;
  /** optional pre-compiled layout shared with parent documentary compiler */
  layout?: PlantLayout;
  spotlights?: Focus[];
  cinematic?: boolean;
  explanation?: ExplanationScene | null;
  explanationProgress?: number;
  explanationMetrics?: NarrativeMetric[];
  documentarySeconds?: number | null;
  operateMode?: boolean;
  onUnitClick?: (id: string) => void;
  onStreamClick?: (id: string) => void;
  onBackgroundClick?: () => void;
  /** when true (post-build) the live-value cache is warmed in the background */
  warm?: boolean;
  /** canvas-first studio layout: clean dot-grid empty state and top-anchored HUD clear of bottom dock */
  studioMode?: boolean;
}

export const BuildCanvas = forwardRef<BuildCanvasHandle, BuildCanvasProps>(function BuildCanvas(
  {
    graph,
    selected,
    plantTitle,
    layout: suppliedLayout,
    spotlights = [],
    cinematic = false,
    explanation = null,
    explanationProgress = 0,
    explanationMetrics = [],
    documentarySeconds = null,
    operateMode = false,
    onUnitClick,
    onStreamClick,
    onBackgroundClick,
    warm,
    studioMode,
  },
  ref,
) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [stageAspect, setStageAspect] = useState(ASPECT_DEFAULT);
  const [viewportPx, setViewportPx] = useState({ width: 1, height: 1 });
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  );

  const hasContent = !!graph && graph.units.length > 0;
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const apply = (w: number, h: number) => {
      if (w < 40 || h < 40) return;
      setViewportPx({ width: w, height: h });
      const q = Math.round(w / h / 0.05) * 0.05;
      setStageAspect((prev) => (Math.abs(prev - q) < 0.01 ? prev : q));
    };
    const r0 = el.getBoundingClientRect();
    apply(r0.width, r0.height);
    const observer = new ResizeObserver((entries) => {
      const r = entries[entries.length - 1].contentRect;
      apply(r.width, r.height);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasContent]);

  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!media) return;
    const onChange = (event: MediaQueryListEvent) => setReducedMotion(event.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  const plantLayout = useMemo(() => {
    if (suppliedLayout) return suppliedLayout;
    if (!graph) return null;
    return compileGraphToPlantLayout(graph, { stageAspect, title: plantTitle });
  }, [suppliedLayout, graph, stageAspect, plantTitle]);

  const solvedResult = useMemo(() => (graph ? solveFor(graph) : null), [graph]);

  // Material movement dots off by default; toggled via ⌁
  const [flowOn, setFlowOn] = useState(false);
  const [hudOn, setHudOn] = useState(() => Boolean(operateMode));
  useEffect(() => {
    setHudOn(Boolean(operateMode));
  }, [operateMode]);

  const hasColumnProfile = Boolean(solvedResult?.columnProfile);
  const [colorMode, setColorMode] = useState<ColumnColorMode>('composition');

  const flowSpecs = useMemo<FlowSpec[]>(() => {
    if (!plantLayout || !solvedResult) return [];
    let max = 0;
    const flows = new Map<string, number>();
    for (const s of plantLayout.streams) {
      const st = solvedResult.streams[s.id];
      if (!st) continue;
      let t = 0;
      for (let i = 0; i < st.n.length; i++) t += st.n[i];
      flows.set(s.id, t);
      if (t > max) max = t;
    }
    const productSpecies = solvedResult.kpis.productSpecies;
    const out: FlowSpec[] = [];
    for (const s of plantLayout.streams) {
      const flow = flows.get(s.id) ?? 0;
      if (flow <= 1e-6) continue;
      const st = solvedResult.streams[s.id];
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
  }, [plantLayout, solvedResult]);

  const legend = useMemo(() => {
    if (!plantLayout) return [];
    const seen: string[] = [];
    for (const s of plantLayout.streams) {
      const cls = STREAM_STYLE[s.cls] ? s.cls : 'syngas';
      if (!seen.includes(cls)) seen.push(cls);
    }
    const items = seen.slice(0, 4).map((cls) => ({
      label: LEGEND_LABEL[cls] ?? cls.toUpperCase(),
      color: (STREAM_STYLE[cls] ?? STREAM_STYLE.syngas).color,
      dash: Boolean(STREAM_STYLE[cls]?.dash),
    }));
    const hasCondenser = plantLayout.units.some((u) => u.kind === 'condenser');
    const hasChiller = plantLayout.units.some((u) => u.kind === 'chiller');
    const hasHeating = plantLayout.units.some((u) => u.kind === 'heater' || u.kind === 'reboiler');
    if (hasCondenser) items.push({ label: 'COOLING WATER', color: C.cw, dash: false });
    if (hasChiller) items.push({ label: 'REFRIGERANT', color: C.refrig, dash: false });
    if (hasHeating) items.push({ label: 'STEAM / DUTY', color: C.energy, dash: false });
    return items;
  }, [plantLayout]);

  const [view, setView] = useState<View | null>(null);
  const effView = useMemo<View>(
    () =>
      plantLayout
        ? view
          ? clampView(view, plantLayout)
          : { x: 0, y: 0, w: plantLayout.canvas.w, h: plantLayout.canvas.h }
        : { x: 0, y: 0, w: 900, h: 360 },
    [view, plantLayout],
  );
  const viewRef = useRef(effView);
  useEffect(() => {
    viewRef.current = effView;
  }, [effView]);

  const animRef = useRef<(() => void) | null>(null);
  const stopAnim = useCallback(() => {
    if (animRef.current) {
      animRef.current();
      animRef.current = null;
    }
  }, []);

  const [hover, setHover] = useState<Hover>(null);
  const lastClientRef = useRef({ x: 0, y: 0 });
  const [tipPos, setTipPos] = useState({ x: 0, y: 0 });
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
  const [dragging, setDragging] = useState(false);
  const movedRef = useRef(false);

  // Piece-by-piece entrance choreography for live AI building
  const doneRef = useRef<Set<string>>(new Set());
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!graph || graph.units.length === 0) {
      doneRef.current = new Set();
      const tClear = window.setTimeout(() => setFresh(new Set()), 0);
      return () => window.clearTimeout(tClear);
    }
    const ids: string[] = [];
    for (const u of graph.units) if (!doneRef.current.has(u.id)) ids.push(u.id);
    for (const s of graph.streams) if (!doneRef.current.has(s.id)) ids.push(s.id);
    if (ids.length === 0) return;
    ids.forEach((id) => doneRef.current.add(id));
    const tAdd = window.setTimeout(() => {
      setFresh((prev) => {
        const n = new Set(prev);
        ids.forEach((id) => n.add(id));
        return n;
      });
    }, 0);
    const tRelease = window.setTimeout(() => {
      setFresh((prev) => {
        const n = new Set(prev);
        ids.forEach((id) => n.delete(id));
        return n;
      });
    }, 760);
    return () => {
      window.clearTimeout(tAdd);
      window.clearTimeout(tRelease);
    };
  }, [graph]);

  // Post-build warm-up so first hover & Live HUD are instant
  useEffect(() => {
    if (!warm || !graph) return;
    const g = graph;
    const t = window.setTimeout(() => solveFor(g), 350);
    return () => window.clearTimeout(t);
  }, [warm, graph]);

  const fitView = useCallback(
    () =>
      plantLayout
        ? { x: 0, y: 0, w: plantLayout.canvas.w, h: plantLayout.canvas.h }
        : { x: 0, y: 0, w: 900, h: 360 },
    [plantLayout],
  );

  const worldFromClient = useCallback(
    (cx: number, cy: number) => {
      const el = wrapRef.current!;
      const r = el.getBoundingClientRect();
      const L = plantLayout!;
      const aspect = L.canvas.w / L.canvas.h;
      let dw = r.width;
      let dh = r.height;
      if (r.width / r.height > aspect) dw = r.height * aspect;
      else dh = r.width / aspect;
      const ox = (r.width - dw) / 2;
      const oy = (r.height - dh) / 2;
      const v = viewRef.current;
      return {
        x: v.x + ((cx - r.left - ox) / dw) * v.w,
        y: v.y + ((cy - r.top - oy) / dh) * v.h,
        pxPerWorld: dw / v.w,
      };
    },
    [plantLayout],
  );

  const zoomAtWorld = useCallback(
    (wx: number, wy: number, factor: number) => {
      stopAnim();
      setHinted(false);
      setView((v) => {
        const base = v ?? fitView();
        const nw = base.w / factor;
        const k = nw / base.w;
        const next = {
          x: wx - (wx - base.x) * k,
          y: wy - (wy - base.y) * k,
          w: nw,
          h: nw * (base.h / base.w),
        };
        return plantLayout ? clampView(next, plantLayout) : next;
      });
    },
    [stopAnim, fitView, plantLayout],
  );

  const fit = useCallback(
    (opts?: { immediate?: boolean }) => {
      stopAnim();
      setHinted(false);
      const to = fitView();
      if (opts?.immediate || reducedMotion) {
        setView(null);
        return;
      }
      const cancel = tweenView(viewRef.current, to, {
        ms: 560,
        onUpdate: (v) => setView(v),
      });
      const done = window.setTimeout(() => {
        animRef.current = null;
        setView(null);
      }, 580);
      animRef.current = () => {
        cancel();
        window.clearTimeout(done);
      };
    },
    [stopAnim, fitView, reducedMotion],
  );

  const flyToRef = useCallback(
    (f: { type: 'unit' | 'stream'; id: string }, opts?: { immediate?: boolean }) => {
      if (!plantLayout) return;
      let box: Box | null = null;
      if (f.type === 'unit') {
        const u = plantLayout.units.find((item) => item.id === f.id);
        if (u) box = { x: u.x, y: u.y, w: u.w, h: u.h + 34 };
      } else {
        const s = plantLayout.streams.find((item) => item.id === f.id);
        if (s && s.pts.length > 0) box = bboxOf(s.pts, 30);
      }
      if (!box) return;
      stopAnim();
      const target = clampView(
        boxToAspect(
          bboxOf([[box.x, box.y], [box.x + box.w, box.y + box.h]], 70),
          plantLayout.canvas.w / plantLayout.canvas.h,
        ),
        plantLayout,
      );
      if (opts?.immediate || reducedMotion) {
        setView(target);
        return;
      }
      animRef.current = tweenView(viewRef.current, target, {
        ms: 620,
        onUpdate: (v) => setView(v),
      });
    },
    [plantLayout, stopAnim, reducedMotion],
  );

  useImperativeHandle(ref, () => ({ fit, flyToRef }), [fit, flyToRef]);

  // Wheel zoom
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || !plantLayout) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const w = worldFromClient(e.clientX, e.clientY);
      zoomAtWorld(w.x, w.y, e.deltaY < 0 ? 1.14 : 1 / 1.14);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAtWorld, worldFromClient, plantLayout]);

  // Drag pan + pinch zoom
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || !plantLayout) return;
    const pts = new Map<number, { x: number; y: number }>();
    let moved = 0;
    let lastDist = 0;

    const down = (e: PointerEvent) => {
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      moved = 0;
      movedRef.current = false;
      lastDist = 0;
      stopAnim(); // the user owns the camera now
      if (pts.size === 1) setDragging(true);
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
          clampView(
            {
              x: v.x - (e.clientX - prev.x) / px,
              y: v.y - (e.clientY - prev.y) / px,
              w: v.w,
              h: v.h,
            },
            plantLayout,
          ),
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
      lastDist = 0;
      if (pts.size === 0) setDragging(false);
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
  }, [zoomAtWorld, worldFromClient, plantLayout, stopAnim]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!plantLayout) return;
    const v = viewRef.current;
    const pan = (fx: number, fy: number) =>
      setView(clampView({ x: v.x + v.w * fx, y: v.y + v.h * fy, w: v.w, h: v.h }, plantLayout));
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

  if (!graph || !plantLayout || graph.units.length === 0) {
    if (studioMode) {
      return (
        <div
          className="relative h-full w-full"
          aria-label="Studio process canvas"
        />
      );
    }
    return (
      <div className="relative h-full w-full" style={{ background: C.canvas }}>
        <svg
          viewBox="0 0 900 360"
          preserveAspectRatio="xMidYMid meet"
          style={{ display: 'block', width: '100%', height: '100%' }}
          aria-hidden="true"
        >
          <defs>
            <filter id="bcSheetShadow" x="-4%" y="-4%" width="108%" height="112%">
              <feDropShadow dx="0" dy="4" stdDeviation="7" floodOpacity="0.2" />
            </filter>
          </defs>
          <rect
            x={10}
            y={10}
            width={880}
            height={340}
            rx={6}
            strokeWidth={1.8}
            filter="url(#bcSheetShadow)"
            style={{ fill: C.sheet, stroke: C.bandLine }}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="text-center">
            <div className="font-mono text-[13px] font-bold tracking-widest" style={{ color: C.inkFaint }}>
              THE SHEET IS WAITING
            </div>
            <div className="mt-2 max-w-[300px] text-[12.5px]" style={{ color: C.inkSoft }}>
              Units the engineer places will appear here, live, on one sheet — as the build runs.
            </div>
          </div>
        </div>
      </div>
    );
  }

  const hoveredStream = hover?.type === 'stream' ? graph.streams.find((x) => x.id === hover.id) : undefined;
  const hoveredUnit = hover?.type === 'unit' ? graph.units.find((x) => x.id === hover.id) : undefined;

  const tipData = (() => {
    if (hoveredStream) return streamTip(hoveredStream, solvedResult);
    if (hoveredUnit) {
      const def = getUnitType(hoveredUnit.type);
      return {
        title: `${hoveredUnit.id} · ${def?.name ?? hoveredUnit.type}`,
        rows: [] as Array<{ k: string; v: string }>,
        foot: def ? def.model(resolveSpecs(hoveredUnit)) : hoveredUnit.type,
      };
    }
    return null;
  })();

  const focus: Focus | null = selected
    ? { type: 'unit', id: selected }
    : (spotlights[0] ?? null);
  const activeStreamIds =
    hover?.type === 'stream'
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
      style={{
        background: 'transparent',
        touchAction: 'none',
        cursor: dragging ? 'grabbing' : 'grab',
      }}
      onPointerMove={(e) => {
        lastClientRef.current = { x: e.clientX, y: e.clientY };
        if (!hover || dragging) return;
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
        layout={plantLayout}
        view={effView}
        result={solvedResult ?? undefined}
        colorMode={hasColumnProfile ? colorMode : 'blueprint'}
        focus={focus}
        spotlights={selected ? [] : spotlights}
        hover={hover}
        freshIds={fresh}
        transparentBg
        hideTitleBlock={studioMode}
        onUnitEnter={handleUnitEnter}
        onStreamEnter={handleStreamEnter}
        onUnitClick={(id) => {
          if (!movedRef.current) onUnitClick?.(id);
        }}
        onStreamClick={(id) => {
          if (!movedRef.current) onStreamClick?.(id);
        }}
        onBackgroundClick={() => {
          if (!movedRef.current) onBackgroundClick?.();
        }}
      />

      <FlowLayer
        view={effView}
        streams={flowSpecs}
        active={documentarySeconds === null && flowOn}
        documentarySeconds={documentarySeconds}
        reducedMotion={reducedMotion}
        dimExcept={activeStreamIds.length > 0 ? activeStreamIds : null}
      />
      <ExplanationLayer
        view={effView}
        viewportPx={viewportPx}
        layout={plantLayout}
        scene={explanation}
        metrics={explanationMetrics}
        progress={explanationProgress}
        reducedMotion={reducedMotion}
      />
      <LiveBadgeLayer
        layout={plantLayout}
        result={solvedResult!}
        view={effView}
        active={Boolean(solvedResult && !cinematic && hudOn)}
      />

      {/* hover tooltip */}
      {hover && tipData && (
        <div
          className="glass-strong pointer-events-none absolute z-30 w-[248px] px-3.5 py-2.5 text-[12px] leading-snug"
          style={{
            borderRadius: C.radiusMd,
            color: C.textPrimary,
            left: tipPos.x,
            top: tipPos.y,
          }}
        >
          <div className="mb-1.5 font-mono text-[11.5px] font-bold tracking-wide" style={{ color: C.textPrimary }}>
            {tipData.title}
          </div>
          {tipData.rows.map((r) => (
            <div key={r.k} className="flex justify-between gap-4">
              <span style={{ color: C.textSecondary }}>{r.k}</span>
              <span className="font-mono font-semibold">{r.v}</span>
            </div>
          ))}
          {tipData.foot && (
            <div
              className="mt-1.5 border-t pt-1.5 font-mono text-[11px]"
              style={{ borderColor: C.glassBorder, color: C.textSecondary }}
            >
              {tipData.foot}
            </div>
          )}
        </div>
      )}

      {/* first-visit hint */}
      {!studioMode && hinted && !cinematic && (
        <div
          className="glass-strong pointer-events-none absolute left-1/2 top-3 z-10 -translate-x-1/2 rounded-full px-3.5 py-1.5 text-[11.5px] font-medium tracking-wide"
          style={{ color: C.textSecondary }}
        >
          Drag to pan · scroll to zoom · hover a stream · click a unit
        </div>
      )}

      {/* legend (omitted in compact studioMode; streams carry hover tooltips & Inspector tab) */}
      {!studioMode && (
        <div
          className={`glass-pill absolute bottom-3 left-3 z-10 flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-1.5 text-[11px] font-semibold tracking-wide transition-opacity duration-200 ${cinematic ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}
          style={{
            borderRadius: C.radiusSm,
            color: C.textSecondary,
          }}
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
      )}

      {/* zoom + flow + HUD + column color-mode controls */}
      <div
        className={
          studioMode
            ? 'absolute left-3 top-[64px] z-20 flex flex-col items-start gap-2 sm:top-auto sm:bottom-4'
            : `absolute right-3 z-10 flex flex-col items-end gap-2 transition-[bottom] duration-200 ${cinematic ? 'bottom-[180px] sm:bottom-[72px]' : 'bottom-3'}`
        }
      >
        {!cinematic && hasColumnProfile && (
          <div
            className="glass hidden overflow-hidden sm:flex"
            style={{ borderRadius: C.radiusMd }}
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
                className={`focus-ring hover-band h-8 px-2.5 font-mono text-[11px] font-bold tracking-wider ${idx > 0 ? 'border-l' : ''}`}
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
          className="glass flex overflow-hidden"
          style={{ borderRadius: C.radiusMd }}
        >
          {!cinematic && (
            <>
              <button
                type="button"
                aria-label={flowOn ? 'Hide material flow animation' : 'Show material flow animation'}
                title={flowOn ? 'Hide material flow' : 'Show material flow (dot speed = real molar flow)'}
                onClick={() => setFlowOn((v) => !v)}
                className="focus-ring hover-band h-8 w-10 text-[12px] font-bold tracking-wider"
                style={{ color: flowOn ? C.accentSecondary : C.textMuted }}
              >
                ⌁
              </button>
              {solvedResult && (
                <button
                  type="button"
                  aria-label={hudOn ? 'Hide live on-canvas badges' : 'Show live on-canvas badges'}
                  title={hudOn ? 'Hide live telemetry badges' : 'Show live telemetry badges on canvas'}
                  onClick={() => setHudOn((v) => !v)}
                  className="focus-ring hover-band h-8 border-l px-2.5 font-mono text-[11px] font-bold tracking-wider"
                  style={{ color: hudOn ? C.accentSecondary : C.textMuted, borderColor: C.glassBorder }}
                >
                  HUD
                </button>
              )}
            </>
          )}
          <button
            type="button"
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
            type="button"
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
            type="button"
            aria-label="Fit to screen"
            className="focus-ring hover-band h-8 w-10 border-l font-mono text-[11px] font-bold tracking-wider"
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

/** compact spec inspector for the selected unit (pure registry reads) */
export function UnitInspector({
  graph,
  unitId,
  plantId,
  onClose,
}: {
  graph: FlowGraph;
  unitId: string;
  plantId?: string;
  onClose: () => void;
}) {
  const u = graph.units.find((x) => x.id === unitId);
  if (!u) return null;
  const def = getUnitType(u.type);
  if (!def) return null;
  const specs = resolveSpecs(u);
  const kind = glyphFor(u.type);
  const can3d = hasModel(kind);
  const href3d = buildUnit3dHref(graph, u.id, plantId);

  return (
    <div className="glass-strong relative mx-3 mb-3 rounded-[18px] px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-baseline gap-2">
            <span className="font-mono text-[15px] font-extrabold" style={{ color: C.ink }}>
              {u.id}
            </span>
            <span className="text-[13px] font-bold" style={{ color: C.inkSoft }}>
              {def.name}
            </span>
          </div>
          <div className="mt-0.5 text-[11.5px]" style={{ color: C.inkFaint }}>
            {def.model(specs)}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {can3d && (
            <Link
              href={href3d}
              className="hover-band flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold"
              style={{ borderColor: C.bandLine, color: C.ink, background: C.band }}
            >
              <BoxIcon className="h-3 w-3" aria-hidden="true" />
              View in 3D
            </Link>
          )}
          <button
            onClick={onClose}
            className="hover-band shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-bold"
            style={{ borderColor: C.bandLine, color: C.inkSoft }}
          >
            close
          </button>
        </div>
      </div>
      {def.specFields.length > 0 && (
        <div className="mt-2.5 grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-3 lg:grid-cols-4">
          {def.specFields.map((f) => {
            const val = specs[f.key];
            const changed = JSON.stringify(val) !== JSON.stringify(f.default);
            const shown = Array.isArray(val) ? `[${val.join(', ')}]` : String(val);
            return (
              <div key={f.key} className="flex items-baseline justify-between gap-2 border-b border-dashed py-0.5" style={{ borderColor: 'var(--fs-band-line)' }}>
                <span className="font-mono text-[11px]" style={{ color: C.inkSoft }}>
                  {f.key}
                  {f.unit ? ` (${f.unit})` : ''}
                </span>
                <span className="font-mono text-[11px] font-bold" style={{ color: changed ? C.ink : C.inkFaint }}>
                  {shown}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
