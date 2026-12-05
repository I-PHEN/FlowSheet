'use client';

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { recordMissedCheck, recordMissionDone } from '@/lib/gibbs/learnerMemory';
import { LAB_TOUR_ID, tourSeen } from '@/lib/tour/progress';
import {
  firstVisitToLab,
  markMissionDone,
  missionsDone,
  missionsDoneServer,
  subscribeMissions,
} from './progress';
import type { MissionDef, OptionId } from './types';

export type MissionStep = 'predict' | 'run' | 'explain';

export interface ActiveMission<I, R> {
  def: MissionDef<I, R>;
  index: number;
  step: MissionStep;
  choice: OptionId | null;
  before: R;
}

interface UseMissionsOptions<I, R> {
  lab: string;
  missions: Array<MissionDef<I, R>>;
  baseline: I;
  input: I;
  solve: (input: I) => R;
  /** Animate the lab's controls to this input. */
  applyInput: (next: I) => void;
  /** Missions only run in the free lab mode. */
  enabled: boolean;
  /** Extra resets when a mission starts (e.g. leave dynamic mode). */
  onStart?: () => void;
}

export function useMissions<I, R>({
  lab,
  missions,
  baseline,
  input,
  solve,
  applyInput,
  enabled,
  onStart,
}: UseMissionsOptions<I, R>) {
  const doneIds = useSyncExternalStore(subscribeMissions, missionsDone, missionsDoneServer);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<ActiveMission<I, R> | null>(null);

  // Greet a first-time visitor with the mission list once. A visitor who hasn't had the
  // guided tour gets the tour instead, and the tour hands over through `afterTour`.
  useEffect(() => {
    if (!enabled) return;
    const t = window.setTimeout(() => {
      if (tourSeen(LAB_TOUR_ID) && firstVisitToLab(lab)) setOpen(true);
    }, 1200);
    return () => window.clearTimeout(t);
  }, [enabled, lab]);

  const afterTour = useCallback(
    (openList: boolean) => {
      firstVisitToLab(lab);
      if (openList) setOpen(true);
    },
    [lab],
  );

  const start = useCallback(
    (id: string) => {
      const index = missions.findIndex((m) => m.id === id);
      if (index < 0) return;
      const def = missions[index];
      const startInput = { ...baseline, ...def.setup } as I;
      onStart?.();
      applyInput(startInput);
      setActive({ def, index, step: 'predict', choice: null, before: solve(startInput) });
      setOpen(true);
    },
    [applyInput, baseline, missions, onStart, solve],
  );

  const choose = useCallback((choice: OptionId) => {
    setActive((a) => (a && a.step === 'predict' ? { ...a, choice, step: 'run' } : a));
  }, []);

  const doItForMe = useCallback(() => {
    if (!active) return;
    applyInput({ ...input, ...active.def.run.target } as I);
  }, [active, applyInput, input]);

  const reveal = useCallback(() => {
    setActive((a) => {
      if (!a) return a;
      markMissionDone(a.def.id);
      recordMissionDone(a.def.title);
      if (a.choice && a.choice !== a.def.predict.correct) recordMissedCheck(a.def.predict.question);
      return { ...a, step: 'explain' };
    });
  }, []);

  const exit = useCallback(() => setActive(null), []);

  const next = useCallback(() => {
    if (!active) return;
    const after = missions.slice(active.index + 1).find((m) => !doneIds.includes(m.id))
      ?? missions.find((m) => !doneIds.includes(m.id) && m.id !== active.def.id);
    if (after) start(after.id);
    else setActive(null);
  }, [active, doneIds, missions, start]);

  const toggle = useCallback(() => setOpen((o) => !o), []);

  const runDone = active ? active.def.run.isDone(input) : false;
  const doneCount = useMemo(
    () => missions.filter((m) => doneIds.includes(m.id)).length,
    [doneIds, missions],
  );

  return {
    open: open && enabled,
    setOpen,
    toggle,
    afterTour,
    active: enabled ? active : null,
    doneIds,
    doneCount,
    total: missions.length,
    missions,
    runDone,
    start,
    choose,
    doItForMe,
    reveal,
    exit,
    next,
  };
}

export type MissionsController<I, R> = ReturnType<typeof useMissions<I, R>>;
