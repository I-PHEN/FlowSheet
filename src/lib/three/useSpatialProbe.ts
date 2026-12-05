'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import {
  buildProbePins,
  type ProbeSampler,
  type ProbeStageEvent,
  probesForGibbs,
  type StageProbeHit,
} from './probe';

/** Probe state for one lab: up to two pins whose readings follow the live solver result. */
export function useSpatialProbe<TResult>(result: TResult, sampler: ProbeSampler<TResult>) {
  const [active, setActive] = useState(false);
  const [hits, setHits] = useState<Array<StageProbeHit & { id: string }>>([]);
  const counter = useRef(0);

  const pins = useMemo(() => buildProbePins(hits, result, sampler), [hits, result, sampler]);
  const gibbsProbes = useMemo(() => probesForGibbs(pins), [pins]);

  const onProbeEvent = useCallback((ev: ProbeStageEvent) => {
    if (ev.kind === 'place') {
      counter.current += 1;
      const next = { ...ev.hit, id: `probe_${counter.current}` };
      setHits((prev) => (prev.length >= 2 ? [prev[1], next] : [...prev, next]));
    } else {
      setHits((prev) => prev.filter((h) => h.id !== ev.id));
    }
  }, []);

  const toggle = useCallback(() => setActive((a) => !a), []);
  const clear = useCallback(() => setHits([]), []);

  return { active, setActive, toggle, pins, gibbsProbes, onProbeEvent, clear, count: hits.length };
}
