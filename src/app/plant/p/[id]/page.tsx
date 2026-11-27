'use client';

/**
 * /plant/p/[id] — a saved plant as a first-class citizen, and its ONE home.
 *
 * Same stage as the prebuilts: the live BuildCanvas renderer (pan, zoom,
 * hover streams, click units), an inspector, a narrated guided tour, and
 * the Operate control room. And the third mode: EDIT WITH AI — the same
 * agent session the builder runs (composer, quiet thinking, one-by-one
 * assembly) mounted right here, editing THIS plant in place: the run is
 * page-level so the canvas assembles in every mode, and when it finishes
 * the record itself is updated (same id — graph, kpis, verdict, tour), so
 * Learn and Operate immediately reflect the new plant. No second pane, no
 * dead ends: the owner's law — the plant always has a way back to where
 * the building happened, because the building happens HERE.
 *
 * THE ONE CONVERSATION LAW: the transcript travels with the record
 * (session.entries, written by the builder's save and by every edit run's
 * save-back), so the Edit tab opens on the very conversation that built
 * the plant — not a cold chat box. A tour started from Edit plays on the
 * stage and lands BACK in Edit when it ends.
 *
 * The tour runs as CINEMA: the director flies the camera stop-to-stop,
 * captions stream in the CinemaBar at the bottom of the stage, and
 * clicking any unit mid-tour drops into free roam. The record in the
 * local project store is the only input; nothing here knows or cares
 * that the plant was drawn by AI agents rather than shipped in code.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Download, PanelRight, Wand2 } from 'lucide-react';
import { toast } from 'sonner';
import { C } from '@/lib/design/tokens';
import { executeGraph } from '@/lib/engine';
import type { FlowGraph } from '@/lib/engine/graph';
import type { PlantResult } from '@/lib/engine/types';
import { compileGraphToPlantLayout } from '@/lib/flowsheet/graphLayout';
import { compilePlantDocumentary } from '@/lib/narrative/generalize';
import { BuildCanvas, UnitInspector, type BuildCanvasHandle } from '@/components/builder/BuildCanvas';
import { PlantOperate } from '@/components/builder/PlantOperate';
import { SessionPanel } from '@/components/builder/SessionPanel';
import { ThemeToggle } from '@/components/ThemeToggle';
import { AmbientBackground } from '@/components/ui/ambient-background';
import { CinemaBar } from '@/components/learn/CinemaBar';
import { TourIndex } from '@/components/learn/TourIndex';
import { useTourDirector } from '@/lib/ui/tourDirector';
import { useCinemaPanel } from '@/lib/ui/useCinemaPanel';
import { getPlant, ensureMigrated, exportRecord, putPlant } from '@/lib/projects/store';
import { effectiveFamily, getOwnerId, newPlantId, type PlantRecord } from '@/lib/projects/record';
import { patchSpec } from '@/lib/projects/operate';
import { getFamily } from '@/lib/families';
import { generateTour, roamStep } from '@/lib/projects/tour';
import { useAgentRun } from '@/lib/agent/useAgentRun';

type Mode = 'learn' | 'operate' | 'edit';

/** the edit chat's size law — same as the builder: readable minimum,
 *  never more than 40% of the screen */
const PANEL_MIN = 360;
const PANEL_DEFAULT = 400;
const panelMax = (): number => Math.min(window.innerWidth * 0.4, 760);

/** solve, or null when this combination doesn't — honesty over fake numbers */
function trySolve(g: FlowGraph): PlantResult | null {
  try {
    const r = executeGraph(g);
    return r.ok ? r : null;
  } catch {
    return null;
  }
}

export default function ProjectPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? '';
  const [rec, setRec] = useState<PlantRecord | null | 'missing'>(null);
  const [userSelected, setUserSelected] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>('learn');
  const [editBrief, setEditBrief] = useState('');
  // null = the saved design point; a patched graph once a lever has moved
  const [liveGraph, setLiveGraph] = useState<FlowGraph | null>(null);
  const canvasRef = useRef<BuildCanvasHandle>(null);

  // deep links: /plant/p/<id>?mode=operate (or learn|edit) — the builder's
  // Learn / Operate handoff buttons land here (deferred one frame so the
  // record's own mode renders first, then the link refines it)
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const m = new URLSearchParams(window.location.search).get('mode');
      if (m === 'operate' || m === 'edit' || m === 'learn') setMode(m);
    });
    return () => cancelAnimationFrame(id);
  }, []);

  // ── the resizable edit chat (desktop widths only; mobile is a sheet) ──
  const [lg, setLg] = useState(false);
  const [panelW, setPanelW] = useState(PANEL_DEFAULT);
  const panelWRef = useRef(panelW);
  useEffect(() => {
    panelWRef.current = panelW;
  }, [panelW]);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const on = () => setLg(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  useEffect(() => {
    // deferred so the stored width lands after hydration
    const id = requestAnimationFrame(() => {
      try {
        const w = Number(window.localStorage.getItem('fs-chat-w'));
        if (Number.isFinite(w) && w >= PANEL_MIN && w <= panelMax()) setPanelW(w);
      } catch {
        /* private mode — the default width is fine */
      }
    });
    return () => cancelAnimationFrame(id);
  }, []);
  const startPanelResize = useCallback((e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = panelWRef.current;
    let w = startW; // tracked locally — the state ref lags a frame behind the drag
    const move = (ev: PointerEvent) => {
      w = Math.max(PANEL_MIN, Math.min(panelMax(), startW + (startX - ev.clientX)));
      setPanelW(w);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      try {
        window.localStorage.setItem('fs-chat-w', String(Math.round(w)));
      } catch {
        /* keep the width in memory only */
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }, []);

  useEffect(() => {
    let alive = true;
    void ensureMigrated().then(async () => {
      const r = await getPlant(id);
      if (alive) setRec(r ?? 'missing');
    });
    return () => {
      alive = false;
    };
  }, [id]);

  // the record, kept fresh for the edit-run's save-back (a ref so the
  // onDone callback always sees the latest without re-subscribing)
  const recRef = useRef<PlantRecord | null | 'missing'>(null);
  useEffect(() => {
    recRef.current = rec;
  }, [rec]);

  // EDIT WITH AI — the same agent session the builder runs, page-level so
  // it keeps assembling in every mode. On done, the RECORD updates in
  // place: same id, new graph/kpis/verdict/tour — Learn and Operate pick
  // it up instantly, and nothing navigates anywhere.
  const editRun = useAgentRun({
    onDone: (_ev, finalGraph) => {
      canvasRef.current?.fit();
      const cur = recRef.current;
      if (!cur || cur === 'missing' || !finalGraph) return;
      const now = new Date().toISOString();
      const viewerOwner = getOwnerId();
      const isOwner = cur.ownerId === viewerOwner;
      const nextId = isOwner ? cur.id : newPlantId();
      const updated: PlantRecord = {
        ...cur,
        id: nextId,
        ownerId: viewerOwner,
        name: isOwner || cur.name.endsWith(' (Remix)') ? cur.name : `${cur.name.slice(0, 140)} (Remix)`,
        createdAt: isOwner ? cur.createdAt : now,
        graph: finalGraph,
        kpis: editRunRef.current?.solve?.kpis ?? cur.kpis,
        verdict: editRunRef.current?.verdict ?? cur.verdict,
        tour: editRunRef.current?.tour ?? cur.tour,
        // THE ONE CONVERSATION LAW: the transcript keeps traveling with the
        // plant — the next visit opens the chat where this one left it
        session: { entries: editRunRef.current?.entries ?? cur.session?.entries ?? [] },
        updatedAt: now,
      };
      void putPlant(updated)
        .then(() => {
          setRec(updated);
          if (!isOwner && typeof window !== 'undefined') {
            window.history.replaceState(null, '', `/plant/p/${updated.id}`);
            toast.success('Saved your edited copy — the tour reflects it');
          } else {
            toast.success('Plant updated — the tour reflects it');
          }
        })
        .catch(() => {
          toast.error('Could not save the update in this browser');
        });
    },
  });
  // the run object for onDone (stable ref — same pattern as recRef)
  const editRunRef = useRef<typeof editRun | null>(null);
  useEffect(() => {
    editRunRef.current = editRun;
  }, [editRun]);

  // the relayout tool re-emits the sheet — meet it with a fresh camera fit
  // so "straighten the lines" visibly redraws the drawing
  const editEntriesLen = editRun.entries.length;
  useEffect(() => {
    const last = editRun.entries[editRun.entries.length - 1];
    if (last && last.kind === 'tool' && last.tool === 'relayout') canvasRef.current?.fit();
     
  }, [editEntriesLen]);

  // THE ONE CONVERSATION LAW: a record saved with a session opens its Edit
  // tab on the very conversation the builder had — seeded once; "Done
  // editing" starts a fresh one, and it never reseeds behind the user's back
  const seedSession = editRun.seedEntries;
  const sessionSeededRef = useRef(false);
  useEffect(() => {
    if (sessionSeededRef.current || !rec || rec === 'missing') return;
    sessionSeededRef.current = true;
    if (rec.session && rec.session.entries.length > 0 && editRun.entries.length === 0) {
      seedSession(rec.session.entries);
    }
  }, [rec, seedSession, editRun.entries.length]);

  const startEdit = useCallback(() => {
    const cur = recRef.current;
    if (!cur || cur === 'missing') return;
    void editRun.start(editBrief, cur.graph);
    setEditBrief('');
  }, [editRun, editBrief]);

  // the docent's authored tour (saved with the record) beats the auto-tour
  const tour = useMemo(
    () => (rec && rec !== 'missing' ? (rec.tour ?? generateTour(rec)) : null),
    [rec],
  );
  const fam = useMemo(
    () => (rec && rec !== 'missing' ? getFamily(effectiveFamily(rec)) : null),
    [rec],
  );

  // the tour brain — page level, panel-independent. Free-roam captions for
  // units without an authored stop are synthesized from registry facts.
  const graph = rec && rec !== 'missing' ? rec.graph : null;
  const synthesize = useCallback(
    (ref: { type: 'unit' | 'stream'; id: string }): { title: string; text: string } | null => {
      if (!graph || ref.type !== 'unit') return null;
      return roamStep(graph, ref.id);
    },
    [graph],
  );
  const questionTarget = useMemo(
    () =>
      rec && rec !== 'missing'
        ? { plantId: rec.id, graph: liveGraph ?? rec.graph }
        : undefined,
    [rec, liveGraph],
  );
  const director = useTourDirector(synthesize, questionTarget);

  // camera choreography: the director emits intents, this canvas executes
  useEffect(() => {
    const cam = director.cam;
    if (!cam) return;
    if (cam.kind === 'fit') canvasRef.current?.fit({ immediate: cam.immediate });
    else canvasRef.current?.flyToRef(cam.ref, { immediate: cam.immediate });
  }, [director.cam]);

  // the tour owns the spotlight while it runs; the user owns it otherwise
  const spotlightUnit =
    director.tour && director.stop && director.stop.ref.type === 'unit'
      ? director.stop.ref.id
      : userSelected;
  const touring = director.tour !== null;
  // tours collapse the panel for a full-screen view; the user's toggle still
  // works mid-tour and an untouched panel returns when the tour ends
  const { showPanel, togglePanel } = useCinemaPanel(touring);

  // --- operate: the live control room over the saved graph -----------------
  // (`graph` is the record's design-point graph, declared above for the
  // tour's roam synthesis — the same object feeds the solve baseline)
  // the design-point solve: the delta baseline (fallback: the saved kpis)
  const baseResult = useMemo(() => (graph ? trySolve(graph) : null), [graph]);
  // the live graph: the record's own object until a lever moves (so the
  // canvas and its solve cache keep their identity), then immutable patches
  const opGraph = liveGraph ?? graph;
  const liveResult = useMemo(() => (opGraph ? trySolve(opGraph) : null), [opGraph]);

  const activeStageGraph = editRun.graph ?? opGraph ?? graph;
  const stageLayout = useMemo(
    () =>
      activeStageGraph && rec && rec !== 'missing'
        ? compileGraphToPlantLayout(activeStageGraph, { title: rec.name })
        : undefined,
    [activeStageGraph, rec],
  );
  const documentary = useMemo(
    () =>
      rec && rec !== 'missing' && stageLayout
        ? compilePlantDocumentary(rec, liveResult ?? baseResult, stageLayout)
        : null,
    [rec, liveResult, baseResult, stageLayout],
  );

  const startTour = useCallback(() => {
    const chosen = documentary ?? tour;
    if (!chosen) return;
    // unlockAudio() fires inside director.start() — this click is the gesture
    setUserSelected(null);
    director.start(chosen);
  }, [documentary, tour, director]);

  const enterOperate = useCallback(() => {
    director.end();
    setUserSelected(null);
    setMode('operate');
  }, [director]);
  const enterLearn = useCallback(() => {
    director.end();
    setMode('learn');
    setLiveGraph(null); // the book mode always shows the saved design point
  }, [director]);
  const enterEdit = useCallback(() => {
    director.end();
    setUserSelected(null);
    setMode('edit');
  }, [director]);
  const onLever = useCallback(
    (unitId: string, specKey: string, value: number) => {
      setLiveGraph((cur) => {
        const base = cur ?? (rec && rec !== 'missing' ? rec.graph : null);
        return base ? patchSpec(base, unitId, specKey, value) : cur;
      });
    },
    [rec],
  );
  const resetLever = useCallback(() => setLiveGraph(null), []);

  if (rec === null) {
    return (
      <div className="flex min-h-dvh items-center justify-center" style={{ background: C.canvas }}>
        <span className="bd-pulse font-mono text-[11px] font-bold tracking-[0.18em]" style={{ color: C.inkSoft }}>
          LOADING PROJECT…
        </span>
      </div>
    );
  }

  if (rec === 'missing') {
    return (
      <div className="flex min-h-dvh items-center justify-center px-6" style={{ background: C.canvas }}>
        <div
          className="flex max-w-[420px] flex-col items-center gap-4 rounded-2xl border p-8 text-center shadow-xl"
          style={{ background: C.paper, borderColor: C.bandLine }}
        >
          <div className="text-[20px] font-extrabold" style={{ color: C.ink }}>Project not found</div>
          <p className="text-[13px] leading-relaxed" style={{ color: C.inkSoft }}>
            It may have been deleted in this browser, or the link belongs to another browser&apos;s
            library. Exported plants travel as files — import one from the home page.
          </p>
          <Link
            href="/"
            className="mt-1 flex h-11 items-center rounded-full border px-6 text-[13.5px] font-bold"
            style={{ background: C.accent, color: C.onAccent, borderColor: C.accentLine }}
          >
            Back to Flowsheet
          </Link>
        </div>
      </div>
    );
  }

  const unitCount = rec.graph.units.length;
  const streamCount = rec.graph.streams.filter((s) => !s.implicit).length;
  const k = rec.kpis;

  // the stage: the edit run's LIVE graph while one exists (it assembles in
  // every mode), the operate graph when levers have moved, else the record
  const stageGraph = editRun.graph ?? opGraph ?? rec.graph;
  const editingLive = editRun.status !== 'idle';

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden" style={{ backgroundColor: C.bgBase }}>
      <AmbientBackground />

      {/* floating Apple glass header */}
      <header
        className="glass relative z-20 mx-3 mt-2.5 flex h-[52px] shrink-0 items-center gap-3 rounded-[16px] px-3.5 sm:px-4"
      >
        <Link
          href="/"
          className="focus-ring hover-band flex h-8 w-8 items-center justify-center rounded-[10px] border text-[14px] font-bold"
          style={{ borderColor: C.glassBorder, color: C.textPrimary, backgroundColor: C.bgElevated }}
          title="Back to Flowsheet"
          aria-label="Back to Flowsheet"
        >
          ←
        </Link>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate text-[14.5px] font-bold leading-tight" style={{ color: C.textPrimary }}>
              {rec.name}
            </span>
            {fam && (
              <span
                className="hidden shrink-0 rounded-full border px-2 py-0.5 font-mono text-[9px] font-extrabold tracking-[0.12em] sm:inline"
                style={{ borderColor: C.accentPrimary, color: C.accentPrimary }}
                title={fam.route}
              >
                {fam.name.toUpperCase()} · {fam.id === 'general' ? (rec.graph.product?.species ?? 'CUSTOM') : fam.productSpecies}
              </span>
            )}
          </div>
          <div className="hidden truncate text-[11px] leading-tight sm:block" style={{ color: C.textSecondary }}>
            {unitCount} units · {streamCount} streams · saved{' '}
            {new Date(rec.updatedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
          </div>
        </div>
        <div className="ml-auto flex items-center gap-2">
        {/* mode switch — Learn | Operate | Edit with AI: the plant's whole
            life on one stage, the owner's law: always a way back to the
            building, because the building happens here */}
          <div
            className="glass-pill flex items-center rounded-full p-0.5"
            role="tablist"
            aria-label="Project mode"
          >
            <button
              role="tab"
              aria-selected={mode === 'learn'}
              onClick={enterLearn}
              className="focus-ring rounded-full px-3 py-1 text-[12px] font-bold"
              style={mode === 'learn' ? { background: C.bgElevated, color: C.textPrimary } : { color: C.textSecondary }}
            >
              Learn
            </button>
            <button
              role="tab"
              aria-selected={mode === 'operate'}
              onClick={enterOperate}
              className="focus-ring rounded-full px-3 py-1 text-[12px] font-bold"
              style={mode === 'operate' ? { background: C.bgElevated, color: C.textPrimary } : { color: C.textSecondary }}
            >
              Operate
            </button>
            <button
              role="tab"
              aria-selected={mode === 'edit'}
              onClick={enterEdit}
              className="focus-ring flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-bold"
              style={mode === 'edit' ? { background: C.bgElevated, color: C.textPrimary } : { color: C.textSecondary }}
              title="Edit this plant with AI — describe changes, the agents apply them here"
            >
              {(mode === 'edit' || editingLive) && editRun.running ? (
                <span className="bd-pulse inline-block h-1.5 w-1.5 rounded-full" style={{ background: C.accentSecondary }} aria-hidden="true" />
              ) : (
                <Wand2 className="h-3 w-3" aria-hidden="true" />
              )}
              Edit <span className="hidden sm:inline">with AI</span>
            </button>
          </div>
          <button
            onClick={togglePanel}
            aria-label={showPanel ? 'Hide the side panel' : 'Show the side panel'}
            title={showPanel ? 'Hide the side panel' : 'Show the side panel'}
            className="focus-ring hover-band flex h-8 w-8 items-center justify-center rounded-[10px] border"
            style={{
              borderColor: showPanel ? C.accentPrimary : C.glassBorder,
              color: showPanel ? C.textPrimary : C.textSecondary,
              backgroundColor: showPanel ? C.bgElevated : 'transparent',
            }}
          >
            <PanelRight size={15} />
          </button>
          <button
            type="button"
            onClick={() => exportRecord(rec)}
            className="focus-ring hover-band flex h-8 items-center gap-1.5 rounded-[10px] border px-2.5 text-[11.5px] font-bold"
            style={{ borderColor: C.glassBorder, color: C.textPrimary, backgroundColor: C.bgElevated }}
            title="Export as .flowsheet.json"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Export</span>
          </button>
          <ThemeToggle />
        </div>
      </header>

      {/* the studio: stage + project panel */}
      <main className="relative z-10 flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* stage */}
        <section className="relative flex min-h-0 flex-1 flex-col" aria-label="Project flowsheet">
          <div className="relative min-h-0 flex-1">
            <BuildCanvas
              ref={canvasRef}
              layout={stageLayout}
              plantTitle={rec.name}
              graph={stageGraph}
              selected={touring && director.pace === 'guided' ? null : spotlightUnit}
              spotlights={director.spotlights}
              cinematic={touring}
              explanation={director.activeExplanation}
              explanationProgress={director.explanationProgress}
              explanationMetrics={director.activeMetrics}
              documentarySeconds={director.documentarySeconds}
              operateMode={mode === 'operate'}
              warm={mode !== 'edit' || editRun.status === 'finished'}
              onUnitClick={(uid) => {
                if (touring) {
                  // a click during a documentary = bookmark pause on this unit
                  director.pauseAt({ type: 'unit', id: uid });
                  setUserSelected(uid);
                  return;
                }
                setUserSelected((cur) => (cur === uid ? null : uid));
              }}
              onStreamClick={(sid) => {
                if (touring) {
                  director.pauseAt({ type: 'stream', id: sid });
                }
              }}
              onBackgroundClick={() => setUserSelected(null)}
            />
            {/* the tour lives on the stage — captions at the bottom, narration
                owned by the page: it survives everything */}
            <CinemaBar director={director} />
          </div>
          <div
            className="glass-pill pointer-events-none absolute left-3 top-3 z-10 rounded-full px-3 py-1 font-mono text-[10px] font-extrabold tracking-[0.14em]"
            style={{ color: C.textSecondary }}
          >
            YOUR PLANT · {unitCount} UNITS · {streamCount} STREAMS
          </div>
          {rec.graph && userSelected && !touring && (
            <UnitInspector
              graph={stageGraph}
              unitId={userSelected}
              plantId={rec.id}
              onClose={() => setUserSelected(null)}
            />
          )}
        </section>

        {/* project panel — the mode axis owns it: the book in Learn, the
            control room in Operate, the agent session in Edit. During a tour
            the cinema takes the width (useCinemaPanel); the header toggle
            brings it back anytime. */}
        {showPanel && (
        <aside
          className={
            mode === 'edit'
              ? 'glass relative z-20 m-3 mt-0 flex h-[40dvh] w-auto shrink-0 flex-col rounded-[20px] lg:ml-0 lg:mt-3 lg:h-auto'
              : 'glass relative z-20 m-3 mt-0 flex h-[52dvh] w-auto shrink-0 flex-col overflow-y-auto rounded-[20px] lg:ml-0 lg:mt-3 lg:h-auto lg:w-[380px]'
          }
          style={
            mode === 'edit'
              ? { ...(lg ? { width: panelW, maxWidth: '40vw' } : {}) }
              : undefined
          }
          aria-label="Project details"
        >
          {mode === 'edit' ? (
            <>
              {/* the same resize handle the builder chat wears */}
              <div
                onPointerDown={startPanelResize}
                onDoubleClick={() => setPanelW(PANEL_DEFAULT)}
                className="absolute left-0 top-0 z-20 hidden h-full w-[9px] cursor-col-resize lg:block"
                title="Drag to resize the chat · double-click to reset"
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize the edit panel"
              >
                <span
                  className="absolute left-1/2 top-1/2 h-14 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full"
                  style={{ background: 'var(--fs-band-line)' }}
                />
              </div>
              <div className="flex h-full min-h-0 flex-col">
              {touring && (
                <div className="max-h-[38%] shrink-0 overflow-y-auto border-b p-3" style={{ borderColor: C.bandLine }}>
                  <TourIndex director={director} />
                </div>
              )}
              <SessionPanel
                entries={editRun.entries}
                status={editRun.status}
                phase={editRun.phase}
                brief={editBrief}
                onBriefChange={setEditBrief}
                onStart={startEdit}
                onStop={editRun.stop}
                onReset={() => {
                  editRun.reset(rec.graph);
                  setEditBrief('');
                }}
                resetLabel="Done editing"
                onSave={() => {
                  /* the record saves itself when a run finishes */
                  toast.success('The plant saves itself when a run finishes');
                }}
                onCollapse={togglePanel}
                saved={editRun.status === 'finished'}
                hasGraph={(editRun.graph ?? rec.graph).units.length > 0}
                unitCount={(editRun.graph ?? rec.graph).units.length}
                streamCount={(editRun.graph ?? rec.graph).streams.length}
                doneOk={editRun.doneOk}
                remixName={rec.name}
              />
              </div>
            </>
          ) : mode === 'operate' ? (
            <div className="p-5">
              <PlantOperate
                graph={opGraph ?? rec.graph}
                result={liveResult}
                baseResult={baseResult}
                designKpis={rec.kpis}
                dirty={liveGraph !== null}
                onChange={onLever}
                onReset={resetLever}
              />
            </div>
          ) : (
            <>
          {/* brief */}
          <div className="border-b p-4" style={{ borderColor: C.bandLine }}>
            <div className="font-mono text-[9.5px] font-bold tracking-[0.16em]" style={{ color: C.inkFaint }}>
              THE BRIEF
            </div>
            <p className="mt-2 text-[12.5px] leading-relaxed" style={{ color: C.ink }}>
              {rec.brief || 'No brief was recorded for this plant.'}
            </p>
            {/* the invitation to keep going — the edit mode is one chip away */}
            <button
              type="button"
              onClick={enterEdit}
              className="mt-3 flex h-9 w-full items-center justify-center gap-2 rounded-full border text-[12.5px] font-bold"
              style={{ background: C.accent, color: C.onAccent, borderColor: C.accentLine }}
            >
              <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
              Edit this plant with AI
            </button>
          </div>

          {/* the numbers */}
          <div className="border-b p-4" style={{ borderColor: C.bandLine }}>
            <div className="font-mono text-[9.5px] font-bold tracking-[0.16em]" style={{ color: C.inkFaint }}>
              THE NUMBERS
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {(k?.familyKpis && k.familyKpis.length > 0
                ? k.familyKpis.map((f) => ({
                    label: f.label.toUpperCase(),
                    value: f.value,
                  }))
                : [
                    { label: 'PRODUCTION', value: k ? `${Math.round(k.productionTpd).toLocaleString()} t/d` : '—' },
                    { label: 'PRODUCT PURITY', value: k ? `${(k.productPurityWt * 100).toFixed(1)} wt%` : '—' },
                    { label: 'PER-PASS CONVERSION', value: k ? `${(k.perPassConv * 100).toFixed(1)}%` : '—' },
                  ]
              ).map((f) => (
                <Stat key={f.label} label={f.label} value={f.value} />
              ))}
              <Stat label="UNITS · STREAMS" value={`${unitCount} · ${streamCount}`} />
            </div>
            {k && (
              <div
                className="mt-2.5 rounded-lg border px-2.5 py-1.5 font-mono text-[10px] font-bold tracking-wider"
                style={{ borderColor: C.nh3, color: C.nh3 }}
              >
                MASS + ENERGY BALANCE CONVERGED
              </div>
            )}
          </div>

          {/* the critic */}
          {rec.verdict && (
            <div className="border-b p-4" style={{ borderColor: C.bandLine }}>
              <div className="font-mono text-[9.5px] font-bold tracking-[0.16em]" style={{ color: C.inkFaint }}>
                THE CRITIC
              </div>
              <div className="mt-2 flex items-center gap-2">
                <span
                  className="rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold tracking-wider"
                  style={{
                    borderColor: rec.verdict.verdict === 'pass' ? C.nh3 : C.warn,
                    color: rec.verdict.verdict === 'pass' ? C.nh3 : C.warn,
                  }}
                >
                  {rec.verdict.verdict.toUpperCase()} · {rec.verdict.score}/100
                </span>
              </div>
              <p className="mt-2 text-[12px] leading-relaxed" style={{ color: C.inkSoft }}>
                {rec.verdict.summary}
              </p>
              {rec.verdict.issues.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {rec.verdict.issues.slice(0, 3).map((issue, i) => (
                    <li key={i} className="flex gap-1.5 text-[11.5px] leading-relaxed" style={{ color: C.inkSoft }}>
                      <span style={{ color: C.warn }}>·</span>
                      {issue}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* the tour */}
          <div className="p-4">
            <div className="font-mono text-[9.5px] font-bold tracking-[0.16em]" style={{ color: C.inkFaint }}>
              {'GUIDED TOUR · ' + (rec.tour ? 'WRITTEN BY THE DOCENT FOR THIS PLANT' : 'GENERATED FROM YOUR BUILD')}
            </div>

            {!touring ? (
              <>
                <p className="mt-2 text-[12px] leading-relaxed" style={{ color: C.inkSoft }}>
                  A narrated walk down the process path — Orion flies the camera unit to unit,
                  captions arrive as he speaks them at the bottom of the sheet, and you can pause
                  anytime to explore on your own. Voice and a soft instrumental bed, just like the
                  prebuilt plants.
                </p>
                <button
                  type="button"
                  onClick={startTour}
                  disabled={!tour}
                  className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-full border text-[13px] font-bold disabled:opacity-40"
                  style={{ background: C.accent, color: C.onAccent, borderColor: C.accentLine }}
                >
                  <span aria-hidden="true">▶</span>
                  {tour ? tour.chip : 'No tour available'}
                </button>
              </>
            ) : (
              <div className="mt-2">
                <TourIndex director={director} />
              </div>
            )}
          </div>
            </>
          )}
        </aside>
        )}
      </main>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border px-2.5 py-2" style={{ borderColor: C.bandLine, background: C.canvas }}>
      <div className="font-mono text-[8.5px] font-bold tracking-[0.14em]" style={{ color: C.inkFaint }}>
        {label}
      </div>
      <div className="mt-0.5 font-mono text-[13px] font-bold" style={{ color: C.ink }}>
        {value}
      </div>
    </div>
  );
}
