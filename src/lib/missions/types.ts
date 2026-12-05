/**
 * A mission is a two-minute experiment with a point: predict what will happen, make one change,
 * see the before and after from the solver, and leave with one sentence worth remembering.
 */

export type OptionId = 'a' | 'b' | 'c';

export interface MissionMetric<R> {
  key: string;
  label: string;
  unit: string;
  digits: number;
  read: (r: R) => number;
}

export interface MissionDef<I, R> {
  id: string;
  title: string;
  /** What the student will find out, in one line. */
  goal: string;
  /** Applied over the design point when the mission starts. */
  setup?: Partial<I>;
  predict: {
    question: string;
    options: Array<{ id: OptionId; label: string }>;
    correct: OptionId;
  };
  run: {
    instruction: string;
    target: Partial<I>;
    isDone: (input: I) => boolean;
  };
  metrics: Array<MissionMetric<R>>;
  probeHint?: string;
  explain: string;
  takeaway: string;
  /** The claim behind the correct answer, checked against the solver by scripts/validate-missions.ts. */
  verify: (solve: (patch: Partial<I>) => R) => boolean;
}
