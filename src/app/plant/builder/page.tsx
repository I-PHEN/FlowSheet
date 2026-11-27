'use client';

/**
 * /plant/builder — Canvas-First AI Plant Studio: BUILD, then EDIT.
 *
 * Floating inset glass chrome over an ambient backdrop and crisp, zero-blur
 * flowsheet diagram stage:
 * - Detached top glass islands + prominent centered 5-stage pipeline stepper
 * - Animated ghost PFD skeleton + live agent status card during Architect/Engineer phase
 * - Collapsible floating right Inspector panel (`Trace` | `Unit` | `Streams`)
 * - Bottom-centered floating `glass-strong` command bar
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import type { FlowGraph } from '@/lib/engine/graph';
import { AmbientBackground } from '@/components/ui/ambient-background';
import { BuildCanvas, type BuildCanvasHandle } from '@/components/builder/BuildCanvas';
import { BuilderStudioHeader } from '@/components/builder/BuilderStudioHeader';
import {
  BuilderInspectorDrawer,
  type InspectorTab,
} from '@/components/builder/BuilderInspectorDrawer';
import { BuilderCommandDock } from '@/components/builder/BuilderCommandDock';
import { StudioGeneratingCanvas } from '@/components/builder/StudioGeneratingCanvas';
import { C } from '@/lib/design/tokens';
import { getFamily } from '@/lib/families';
import { findLegacyBySlug, getPlant, putPlant } from '@/lib/projects/store';
import {
  getOwnerId,
  newPlantId,
  PLANT_SCHEMA_VERSION,
  type PlantRecord,
} from '@/lib/projects/record';
import { generateTour } from '@/lib/projects/tour';
import { useAgentRun } from '@/lib/agent/useAgentRun';

export default function BuilderPage() {
  const router = useRouter();

  const [brief, setBrief] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [familyChip, setFamilyChip] = useState<{ id: string; label: string } | null>(null);
  const [remixSource, setRemixSource] = useState<{ name: string; graph: FlowGraph } | null>(null);

  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('trace');

  const canvasRef = useRef<BuildCanvasHandle>(null);
  const promptStartedRef = useRef(false);
  const autoSavedRef = useRef(false);

  const run = useAgentRun({
    onDone: (_ev, finalGraph) => {
      canvasRef.current?.fit();
      if (remixSource && finalGraph) {
        setRemixSource({ name: remixSource.name, graph: finalGraph });
      }
    },
  });

  const graph = run.graph ?? remixSource?.graph ?? null;

  // Auto-fit on relayout tool
  const entriesLen = run.entries.length;
  const lastEntry = run.entries[entriesLen - 1];
  useEffect(() => {
    if (lastEntry && lastEntry.kind === 'tool' && lastEntry.tool === 'relayout') {
      canvasRef.current?.fit();
    }
  }, [entriesLen, lastEntry]);

  // Restore saved plant (?load=<id>)
  const runRestore = run.restore;
  const runSeedEntries = run.seedEntries;
  useEffect(() => {
    const loadId = new URLSearchParams(window.location.search).get('load');
    if (!loadId) return;
    let alive = true;
    void (async () => {
      const rec = await getPlant(loadId);
      if (!alive) return;
      if (rec) {
        setBrief(rec.brief);
        runRestore({
          brief: rec.brief,
          graph: rec.graph,
          verdict: rec.verdict,
          kpis: rec.kpis,
          name: rec.name,
          tour: rec.tour ?? generateTour(rec),
        });
        if (rec.session && rec.session.entries.length > 0) {
          runSeedEntries(rec.session.entries);
        }
        setSavedId(rec.id);
        setInspectorTab('trace');
        setInspectorOpen(true);
        return;
      }
      const legacy = findLegacyBySlug(loadId);
      if (legacy) {
        setBrief(legacy.brief);
        runRestore({
          brief: legacy.brief,
          graph: legacy.graph,
          verdict: legacy.verdict,
          kpis: legacy.kpis,
          name: legacy.name,
        });
        setSavedId(loadId);
        setInspectorTab('trace');
        setInspectorOpen(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [runRestore, runSeedEntries]);

  // Remix entry (?remix=reference or ?remix=<savedId>)
  useEffect(() => {
    const remixId = new URLSearchParams(window.location.search).get('remix');
    if (!remixId) return;
    let alive = true;
    void (async () => {
      if (remixId === 'reference') {
        const fam = getFamily('ammonia');
        if (!alive) return;
        setRemixSource({ name: 'The reference plant', graph: fam.referenceGraph() });
        setFamilyChip({ id: 'ammonia', label: `${fam.name} — ${fam.route}` });
        setInspectorTab('trace');
        setInspectorOpen(true);
        return;
      }
      const rec = await getPlant(remixId);
      if (!alive) return;
      if (rec) {
        router.replace(`/plant/p/${rec.id}`);
      }
    })();
    return () => {
      alive = false;
    };
  }, [router]);

  // Auto-launch from Home (?prompt=<brief>)
  const runStart = run.start;
  useEffect(() => {
    if (promptStartedRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const initialPrompt = params.get('prompt')?.trim();
    if (!initialPrompt) return;

    const raf = requestAnimationFrame(() => {
      if (promptStartedRef.current) return;
      promptStartedRef.current = true;
      setInspectorTab('trace');
      void runStart(initialPrompt, null);
      params.delete('prompt');
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}`;
      window.history.replaceState(null, '', nextUrl);
    });
    return () => cancelAnimationFrame(raf);
  }, [runStart]);

  const launchBrief = useCallback(
    (text: string) => {
      const cleaned = text.trim();
      if (!cleaned) return;
      const onTable = run.graph ?? remixSource?.graph ?? null;
      autoSavedRef.current = false;
      setSavedId(null);
      setInspectorTab('trace');
      void run.start(cleaned, onTable);
      setBrief('');
    },
    [run, remixSource],
  );

  const startBuild = useCallback(() => {
    launchBrief(brief);
  }, [launchBrief, brief]);

  const stopBuild = useCallback(() => run.stop(), [run]);

  const resetToIdle = useCallback(() => {
    autoSavedRef.current = false;
    setSavedId(null);
    setSelected(null);
    run.reset(remixSource?.graph ?? null);
    setBrief('');
    setInspectorTab('trace');
    if (!remixSource) setInspectorOpen(false);
  }, [run, remixSource]);

  const saveProject = useCallback(async (): Promise<PlantRecord | null> => {
    if (!run.graph) return null;
    const now = new Date().toISOString();
    const firstAsk = run.entries.find((e) => e.kind === 'user')?.text ?? brief;
    const rec: PlantRecord = {
      id: newPlantId(),
      name: remixSource
        ? `${remixSource.name.slice(0, 40)} — remixed`
        : firstAsk.trim().slice(0, 48) || 'Agent-built plant',
      brief: firstAsk.trim(),
      createdAt: now,
      updatedAt: now,
      schemaVersion: PLANT_SCHEMA_VERSION,
      ownerId: getOwnerId(),
      graph: run.graph,
      kpis: run.solve?.kpis ?? null,
      verdict: run.verdict,
      productionTpd: run.solve?.kpis.productionTpd ?? null,
      source: 'user',
      family: run.family?.id ?? run.graph.family,
      tour: run.tour,
      session: { entries: run.entries },
    };
    try {
      await putPlant(rec);
      setSavedId(rec.id);
      toast.success('Saved to library', {
        action: {
          label: 'Open',
          onClick: () => {
            window.location.href = `/plant/p/${rec.id}`;
          },
        },
      });
      return rec;
    } catch {
      run.note('Could not save in this browser (storage unavailable).');
      return null;
    }
  }, [run, brief, remixSource]);

  const saveRef = useRef(saveProject);
  useEffect(() => {
    saveRef.current = saveProject;
  }, [saveProject]);

  // Auto-save passing build once so Learn & Operate handoff buttons appear
  useEffect(() => {
    if (
      run.status === 'finished' &&
      run.doneOk === true &&
      run.graph &&
      !autoSavedRef.current &&
      !savedId
    ) {
      autoSavedRef.current = true;
      const id = window.setTimeout(() => void saveRef.current(), 0);
      return () => window.clearTimeout(id);
    }
  }, [run.status, run.doneOk, run.graph, savedId]);

  const handleUnitClick = useCallback(
    (id: string) => {
      if (selected === id) {
        setSelected(null);
      } else {
        setSelected(id);
        setInspectorTab('unit');
        setInspectorOpen(true);
      }
    },
    [selected],
  );

  // Latest plain-language agent status line for the generating card / assembly pill
  const latestDetail = useMemo(() => {
    for (let i = run.entries.length - 1; i >= 0; i--) {
      const e = run.entries[i];
      if ((e.kind === 'message' || e.kind === 'error') && e.text) {
        return e.text;
      }
      if (e.kind === 'tool' && e.tool) {
        return `${e.tool}${e.target ? ` · ${e.target}` : ''}${e.text ? ` — ${e.text}` : ''}`;
      }
    }
    return null;
  }, [run.entries]);

  const running = run.running;
  const unitCount = graph?.units.length ?? 0;
  const streamCount = graph?.streams.length ?? 0;
  const status = run.status;
  const phase = run.phase;
  const family = familyChip ?? run.family;
  const built = status === 'finished' && unitCount > 0;
  const hasSession = run.entries.length > 0 || status !== 'idle';

  return (
    <div
      className="relative flex h-dvh flex-col overflow-hidden"
      style={{ backgroundColor: C.bgBase }}
    >
      <AmbientBackground />

      <main className="relative z-10 flex min-h-0 flex-1 overflow-hidden">
        {/* Calm two-corner floating glass header */}
        <BuilderStudioHeader
          unitCount={unitCount}
          streamCount={streamCount}
          phase={phase}
          running={running}
          built={built}
          savedId={savedId}
          verdict={run.verdict}
          family={family}
          remixSource={remixSource}
          inspectorOpen={inspectorOpen}
          onToggleInspector={() => setInspectorOpen((o) => !o)}
          onSave={() => void saveProject()}
        />

        {/* Full-bleed crisp flowsheet canvas stage */}
        <section
          className="relative flex h-full min-w-0 flex-1 flex-col pt-12"
          aria-label="Live flowsheet studio canvas"
        >
          <div className="relative min-h-0 flex-1 pb-20">
            <BuildCanvas
              studioMode
              ref={canvasRef}
              plantTitle={remixSource?.name ?? run.entries.find((e) => e.kind === 'user')?.text ?? family?.id}
              graph={graph}
              selected={selected}
              warm={status === 'finished'}
              onUnitClick={handleUnitClick}
              onBackgroundClick={() => setSelected(null)}
            />
          </div>

          {/* Idle & initial building skeleton */}
          {unitCount === 0 && (
            <StudioGeneratingCanvas
              status={status}
              phase={phase}
              doneOk={run.doneOk}
              latestDetail={latestDetail}
              onReset={resetToIdle}
            />
          )}

          {/* Unified bottom centered glass command dock */}
          <div className="pointer-events-none absolute inset-x-0 bottom-4 z-20 flex justify-center px-3">
            <BuilderCommandDock
              brief={brief}
              onBriefChange={setBrief}
              onSubmit={startBuild}
              onStop={stopBuild}
              onReset={resetToIdle}
              running={running}
              hasGraph={unitCount > 0}
              hasSession={hasSession}
              status={status}
              phase={phase}
              entries={run.entries}
              doneOk={run.doneOk}
              latestDetail={latestDetail}
              onSelectStarter={launchBrief}
              remixName={remixSource?.name ?? null}
            />
          </div>
        </section>

        {/* Floating inset glass inspector panel (never reflows canvas) */}
        <BuilderInspectorDrawer
          open={inspectorOpen}
          onClose={() => setInspectorOpen(false)}
          activeTab={inspectorTab}
          onTabChange={setInspectorTab}
          graph={graph}
          selectedUnitId={selected}
          onSelectUnit={setSelected}
          entries={run.entries}
          status={status}
          phase={phase}
          solve={run.solve}
          verdict={run.verdict}
          doneOk={run.doneOk}
          plantId={savedId}
        />
      </main>
    </div>
  );
}
