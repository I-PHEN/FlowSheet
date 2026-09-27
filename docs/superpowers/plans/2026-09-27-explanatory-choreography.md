# Explanatory Choreography Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add seekable documentary playback and a reusable, graph-anchored visual-explanation blueprint, then author the first complete instance for the reference ammonia walkthrough.

**Architecture:** A pure timeline module performs cross-beat time math, while the tour director owns one live documentary clock and applies pending seeks to the narrator. Declarative cue instructions expand through a plant-agnostic preset registry into generic visual primitives, which render in an SVG layer sharing the flowsheet viewBox; reference-ammonia IDs exist only in a dedicated authoring file.

**Tech Stack:** TypeScript, React 19, Next.js 16, SVG, Tailwind CSS, Lucide icons, Bun script tests, existing `Narrator`, `useTourDirector`, and `FlowsheetCanvas` APIs.

## Global Constraints

- The flowsheet remains the primary spatial map.
- One master clock drives audio, captions, camera, spotlights, music, metrics, and explanatory visuals.
- Seeking is ten seconds and must work during audio playback, silent fallback, TTS failure, and pause.
- The renderer must contain no ammonia beat IDs, unit IDs, stream IDs, or ammonia-specific conditionals.
- Plant-specific behavior belongs in declarative cue data and solved-value bindings.
- Visuals are explanatory, deterministic, seekable, and do not claim physically exact simulation.
- Do not add new production walkthroughs, 3D models, learner memory, or voice questions in this slice.
- Preserve text interruptions, project saving, existing tours, voice-disabled playback, and graph immutability.
- Use `apply_patch` for source edits and keep unrelated dirty-worktree changes intact.

---

## File Map

**Create**

- `src/lib/narrative/timeline.ts`: pure documentary time and cross-beat seek math.
- `src/lib/narrative/visuals/types.ts`: plant-agnostic authoring and expanded-scene types.
- `src/lib/narrative/visuals/presets.ts`: exhaustive domain-preset registry and expansion.
- `src/lib/flowsheet/explanationGeometry.ts`: converts graph references into unit boxes and stream paths.
- `src/components/learn/explanations/ExplanationLayer.tsx`: selects and positions one active explanation scene.
- `src/components/learn/explanations/ExplanationBoundary.tsx`: isolates failures inside the optional explanation overlay without taking down the flowsheet.
- `src/components/learn/explanations/ProcessParticles.tsx`: generic path, species, heat, capture, and phase markers.
- `src/components/learn/explanations/UnitCutaway.tsx`: generic temporary cutaway shell and internal-state primitives.
- `src/components/learn/explanations/MetricCallout.tsx`: solved-value count-up driven only by cue progress.
- `src/lib/narrative/referenceVisuals.ts`: reference-ammonia cue instructions and IDs.
- `scripts/explanatory-choreography-tests.ts`: focused blueprint, timeline, validation, and source-boundary gate.

**Modify**

- `src/lib/audio/narration.ts`: expose duration/current time and guarded media seeking.
- `src/lib/narrative/types.ts`: attach optional explanation instructions to `NarrativeCue`.
- `src/lib/narrative/choreography.ts`: expose cue-relative progress and resolved cue state.
- `src/lib/narrative/reference.ts`: merge reference visual instructions into generated cues.
- `src/lib/narrative/validate.ts`: validate preset names, refs, metric IDs, and cue coverage.
- `src/lib/ui/tourDirector.ts`: own documentary seeking, pending audio seeks, and active visual state.
- `src/lib/ui/useSyncedCaption.ts`: derive subtitle reveal from the director's master progress instead of a private timer.
- `src/components/learn/CinemaBar.tsx`: add persistent ten-second transport controls.
- `src/components/flowsheet/Canvas.tsx`: mount the explanation layer in the shared viewBox.
- `src/components/workspace/Workspace.tsx`: pass active reference explanation data to the canvas.
- `src/components/flash/FlashWorkspace.tsx`: preserve optional explanation prop compatibility.
- `src/components/distillation/DistillationWorkspace.tsx`: preserve optional explanation prop compatibility.
- `scripts/narrative-tests.ts`: retain narrative contract checks for the extended cue schema.
- `scripts/cinema-polish-tests.ts`: assert persistent seek controls and visual safe zones.
- `package.json`: add the focused choreography test command.

---

### Task 1: Pure Documentary Timeline And Narrator Seek API

**Files:**
- Create: `src/lib/narrative/timeline.ts`
- Modify: `src/lib/audio/narration.ts`
- Create: `scripts/explanatory-choreography-tests.ts`
- Modify: `package.json`

**Interfaces:**
- Produces: `TimelineBeat`, `TimelinePosition`, `TimelineSeekResult`, `seekTimeline()`, `documentarySeconds()`, `Narrator.currentSeconds()`, `Narrator.durationSeconds()`, and `Narrator.seekToSeconds()`.
- Consumes: authored `estimatedSeconds` from `NarrativeBeat` and the narrator's live `HTMLAudioElement`.

- [ ] **Step 1: Add failing pure timeline tests**

Create the focused test harness and assert exact local seeking, previous/next beat overflow, clamping, and paused-state independence:

```ts
import { seekTimeline } from '../src/lib/narrative/timeline';

const beats = [{ estimatedSeconds: 60 }, { estimatedSeconds: 40 }, { estimatedSeconds: 80 }];

check('forward ten seconds stays in beat',
  deepEqual(seekTimeline(beats, { beatIndex: 1, secondsIntoBeat: 12 }, 10),
    { beatIndex: 1, secondsIntoBeat: 22, beatProgress: 0.55 }));
check('forward overflow carries into next beat',
  deepEqual(seekTimeline(beats, { beatIndex: 1, secondsIntoBeat: 35 }, 10),
    { beatIndex: 2, secondsIntoBeat: 5, beatProgress: 0.0625 }));
check('backward overflow carries into previous beat',
  deepEqual(seekTimeline(beats, { beatIndex: 1, secondsIntoBeat: 4 }, -10),
    { beatIndex: 0, secondsIntoBeat: 54, beatProgress: 0.9 }));
check('documentary bounds clamp',
  seekTimeline(beats, { beatIndex: 0, secondsIntoBeat: 2 }, -10).secondsIntoBeat === 0 &&
  seekTimeline(beats, { beatIndex: 2, secondsIntoBeat: 79 }, 10).secondsIntoBeat === 80);
```

- [ ] **Step 2: Run the new gate and verify it fails**

Run: `bun scripts/explanatory-choreography-tests.ts`

Expected: FAIL because `src/lib/narrative/timeline.ts` does not exist.

- [ ] **Step 3: Implement pure cross-beat timeline math**

Use these exported contracts:

```ts
export interface TimelineBeat { estimatedSeconds: number }
export interface TimelinePosition { beatIndex: number; secondsIntoBeat: number }
export interface TimelineSeekResult extends TimelinePosition { beatProgress: number }

export function documentarySeconds(beats: TimelineBeat[], position: TimelinePosition): number;
export function seekTimeline(
  beats: TimelineBeat[],
  position: TimelinePosition,
  deltaSeconds: number,
): TimelineSeekResult;
```

Convert the current position to absolute documentary seconds, add the delta, clamp to `0..sum(estimatedSeconds)`, then walk the beats to recover the target. Handle zero-duration beats with `Math.max(0.001, estimatedSeconds)` and return the final beat at progress `1` for the exact documentary end.

- [ ] **Step 4: Add guarded narrator timing methods**

Add public methods to `Narrator`:

```ts
currentSeconds(): number | null;
durationSeconds(): number | null;
seekToSeconds(seconds: number): boolean;
```

`seekToSeconds()` returns `false` unless audio exists, has finite positive duration, and the narrator is currently `speaking`; otherwise it clamps the requested time to `0..duration` and assigns `audio.currentTime` without changing play state.

- [ ] **Step 5: Run focused and existing narrative tests**

Run: `bun scripts/explanatory-choreography-tests.ts && bun scripts/narrative-tests.ts`

Expected: both PASS.

- [ ] **Step 6: Add the package command and commit**

Add `"test:choreography": "bun scripts/explanatory-choreography-tests.ts"` to `package.json`.

```bash
git add package.json scripts/explanatory-choreography-tests.ts src/lib/narrative/timeline.ts src/lib/audio/narration.ts
git commit -m "feat: add seekable documentary timeline"
```

---

### Task 2: One Seekable Clock In The Tour Director

**Files:**
- Modify: `src/lib/ui/tourDirector.ts`
- Modify: `src/lib/ui/useSyncedCaption.ts`
- Modify: `src/components/learn/CinemaBar.tsx`
- Modify: `scripts/explanatory-choreography-tests.ts`
- Modify: `scripts/narrative-tests.ts`

**Interfaces:**
- Consumes: `seekTimeline()`, narrator timing methods, `NarrativeBeat.estimatedSeconds`, current `idx`, `pace`, and `playing`.
- Produces on `TourDirector`: `beatProgress`, `cueProgress`, `seekBy(seconds: number): void`, and `activeCue` resolved from the same clock.
- Produces: `useSyncedCaption(stop, beatProgress)` with no independent playback timer.

- [ ] **Step 1: Add failing director-contract tests**

Extend the focused gate with source and pure-contract assertions:

```ts
check('director exposes a single seek command', /seekBy/.test(directorSource));
check('director seeks live audio in seconds', /narrator\.seekToSeconds/.test(directorSource));
check('director retains pending seeks while audio loads', /pendingAudioSeekRef/.test(directorSource));
check('cue progress comes from the beat clock', /cueProgress/.test(directorSource));
check('old independent choreography interval stays absent', !/setInterval/.test(directorSource));
check('captions consume director progress', /useSyncedCaption\(\s*stop,\s*director\.beatProgress/.test(cinemaSource));
check('caption hook has no private animation clock', !/requestAnimationFrame/.test(captionSource));
```

- [ ] **Step 2: Run the focused gate and verify it fails**

Run: `bun scripts/explanatory-choreography-tests.ts`

Expected: FAIL on missing `seekBy`, pending seek, and cue progress.

- [ ] **Step 3: Add cue-relative progress to the pure resolver**

In `src/lib/narrative/choreography.ts`, export:

```ts
export interface ActiveCueState {
  cue: NarrativeCueWindow;
  cueProgress: number;
}

export function resolveActiveCue(beat: NarrativeBeat, beatProgress: number): ActiveCueState | null;
```

Calculate cue progress as `(beatProgress - cue.start) / (cue.end - cue.start)`, clamped to `0..1`. Make `activeNarrativeCue()` delegate to this resolver so camera, music, spotlights, and explanations cannot diverge.

- [ ] **Step 4: Implement `seekBy()` and pending audio seeks**

In `useTourDirector`, keep:

```ts
const pendingAudioSeekRef = useRef<{ beatIndex: number; seconds: number } | null>(null);
const resumeProgressRef = useRef<number | null>(null);
const completionArmedRef = useRef<string | null>(null);
```

`seekBy(deltaSeconds)` must:

1. Ignore calls without a documentary `NarrativeBeat` tour.
2. Build an effective beat-duration array where the current beat uses the live narrator duration when available and every unloaded beat uses `estimatedSeconds`; derive the current local seconds from narrator time when available, otherwise from `beatProgress * effectiveDuration`.
3. Call `seekTimeline()` with all narrative beats.
4. Clear auto-advance and camera phase timers.
5. Store the target seconds in `pendingAudioSeekRef`.
6. If the target stays in the current beat, set `beatProgress` immediately and call `narrator.seekToSeconds(target.secondsIntoBeat)`.
7. If the target crosses a beat, update `idx`, clear roam/question state, set guided framing, and let the existing audio hook request the new cached script.
8. Preserve the existing `playing` state.

When narrator state becomes `speaking`, apply and clear a pending seek whose `beatIndex` matches `idx`. Preserve the target's local seconds exactly and clamp them to the newly loaded media duration; do not remap the target as a percentage, because ten seconds must remain ten seconds when authored and live durations differ.

- [ ] **Step 5: Preserve position through pause and resume**

Before `pause()` changes pace, store `beatProgress` in `resumeProgressRef`. On `resume()`, create a pending seek using that progress and the authored beat duration. A paused `seekBy()` updates both `beatProgress` and `resumeProgressRef` but never starts audio or music.

- [ ] **Step 6: Derive all cue systems from the resolved state**

Replace separate active-cue calculations with:

```ts
const cueState = useMemo(
  () => currentBeat ? resolveActiveCue(currentBeat, beatProgress) : null,
  [currentBeat, beatProgress],
);
const activeCue = cueState?.cue ?? null;
const cueProgress = cueState?.cueProgress ?? 0;
```

Return `cueProgress` and `seekBy` from the director. Camera effects key on `activeCue.id`, while spotlights and music use this same `activeCue`.

- [ ] **Step 7: Make captions a pure view of the master clock**

Refactor `useSyncedCaption` to accept only the active stop and `beatProgress`:

```ts
export function useSyncedCaption(
  stop: { title: string; text: string } | null,
  beatProgress: number,
): SyncedCaption;
```

Move the spoken-weight calculation into a pure `captionWordCountAtProgress(title, text, progress)` helper. Preserve the title's spoken offset and `toSpoken()` weighting, but remove the hook's requestAnimationFrame loop, timed fallback mode, and direct narrator polling. The director clock now freezes, seeks, fails over, and resumes captions along with every other system. Keep the reduced-motion behavior that reveals the active cue immediately.

Update `CinemaBar` to call `useSyncedCaption(stop, director.beatProgress)`.

- [ ] **Step 8: Make clock completion own silent advancement**

Remove the separate voice-off `setTimeout(fallbackDwell)` effect. When the fallback clock reaches `1`, schedule the existing 900 ms landing breath once, then call `advance`. Voice playback may still use the narrator-ended signal for the same landing breath, but both paths must observe the same `beatProgress === 1` terminal state. Guard both signals with `completionArmedRef`, keyed by script ID and beat index, so only one advance can be scheduled. Reset that guard and clear the landing timer on seek, chapter jump, pause, stop, or beat change.

- [ ] **Step 9: Run tests and commit**

Run: `bun scripts/explanatory-choreography-tests.ts && bun scripts/narrative-tests.ts && bun scripts/cinema-polish-tests.ts`

Expected: all PASS.

```bash
git add src/lib/narrative/choreography.ts src/lib/ui/tourDirector.ts src/lib/ui/useSyncedCaption.ts src/components/learn/CinemaBar.tsx scripts/explanatory-choreography-tests.ts scripts/narrative-tests.ts
git commit -m "feat: synchronize documentary seeking"
```

---

### Task 3: Persistent Ten-Second Story-Rail Controls

**Files:**
- Modify: `src/components/learn/CinemaBar.tsx`
- Modify: `scripts/cinema-polish-tests.ts`
- Modify: `scripts/explanatory-choreography-tests.ts`

**Interfaces:**
- Consumes: `director.seekBy(-10)`, `director.seekBy(10)`, `director.pause`, `director.resume`, and `director.end`.
- Produces: four persistent controls in order: rewind ten, pause/resume, forward ten, stop.

- [ ] **Step 1: Add failing story-rail tests**

Assert that rewind and forward controls occur before `data-aux-controls`, invoke ten-second seeking, and use accessible labels:

```ts
check('rewind ten is persistent', cinema.indexOf('Rewind 10 seconds') < cinema.indexOf('data-aux-controls'));
check('forward ten is persistent', cinema.indexOf('Forward 10 seconds') < cinema.indexOf('data-aux-controls'));
check('transport uses exact ten-second deltas',
  /director\.seekBy\(-10\)/.test(cinema) && /director\.seekBy\(10\)/.test(cinema));
check('J and L are documentary seek keys', /e\.key\.toLowerCase\(\) === 'j'/.test(directorSource) && /=== 'l'/.test(directorSource));
```

- [ ] **Step 2: Run cinema tests and verify failure**

Run: `bun scripts/cinema-polish-tests.ts && bun scripts/explanatory-choreography-tests.ts`

Expected: FAIL because the controls and keys are absent.

- [ ] **Step 3: Add persistent icon controls**

Import Lucide `RotateCcw` and `RotateCw` only once and render compact icon buttons with a small `10` overlay or use the closest available Lucide ten-second icons if present in the installed version. The visible rail order is rewind, pause/resume, forward, stop. Do not add a long progress bar or another count label.

Labels and tooltips must be exactly `Rewind 10 seconds` and `Forward 10 seconds`.

- [ ] **Step 4: Add keyboard seeking**

In the director keyboard capture handler, map lowercase `j` to `seekBy(-10)` and lowercase `l` to `seekBy(10)`. Preserve ArrowLeft/ArrowRight for whole-beat navigation and ignore keys while an input, textarea, or contenteditable element owns focus.

- [ ] **Step 5: Verify responsive fit and commit**

Run: `bun scripts/cinema-polish-tests.ts && bun scripts/explanatory-choreography-tests.ts`

Use browser screenshots at `1280x720`, `1280x520`, and `390x844`. Confirm four persistent controls fit without overlapping the caption or chapter dots.

```bash
git add src/components/learn/CinemaBar.tsx src/lib/ui/tourDirector.ts scripts/cinema-polish-tests.ts scripts/explanatory-choreography-tests.ts
git commit -m "feat: add ten-second documentary controls"
```

---

### Task 4: Plant-Agnostic Visual Blueprint And Validation

**Files:**
- Create: `src/lib/narrative/visuals/types.ts`
- Create: `src/lib/narrative/visuals/presets.ts`
- Modify: `src/lib/narrative/types.ts`
- Modify: `src/lib/narrative/validate.ts`
- Modify: `scripts/explanatory-choreography-tests.ts`

**Interfaces:**
- Produces: `ExplanationInstruction`, `DomainPreset`, `VisualPrimitive`, `ExplanationScene`, `expandExplanation()`, and `SUPPORTED_PRESETS`.
- Consumes: graph `Focus` references and metric IDs already declared in `NarrativeBeat.metrics`.

- [ ] **Step 1: Add failing schema and generalization tests**

Use a non-ammonia flash fixture to prove the shared blueprint:

```ts
const flashInstruction: ExplanationInstruction = {
  preset: 'phase-separation',
  anchor: { type: 'unit', id: 'DRUM' },
  refs: [
    { type: 'stream', id: 'S03' },
    { type: 'stream', id: 'S04' },
  ],
  species: ['LIGHT', 'HEAVY'],
};
const flashScene = expandExplanation(flashInstruction);
check('flash fixture uses the shared registry',
  flashScene.primitives.some((primitive) => primitive.kind === 'phase-change'));
check('generic visual files contain no ammonia IDs',
  !genericSources.some((source) => /\b(M1|R6|S23|S24|ammonia|NH3)\b/i.test(source)));
```

Add validation cases for an unknown preset, an unknown graph ref, and a missing metric ID.

- [ ] **Step 2: Run the focused gate and verify failure**

Run: `bun scripts/explanatory-choreography-tests.ts`

Expected: FAIL because the visual schema and registry do not exist.

- [ ] **Step 3: Define the generic authoring contract**

Implement these exact types:

```ts
export type DomainPreset =
  | 'process-overview'
  | 'mixing-ratio'
  | 'heated-reaction'
  | 'selective-removal'
  | 'compression'
  | 'catalyst-beds'
  | 'phase-separation'
  | 'recycle-purge'
  | 'metric-payoff';

export interface ExplanationInstruction {
  preset: DomainPreset;
  anchor: Focus;
  refs?: Focus[];
  species?: string[];
  metricIds?: string[];
  direction?: 'forward' | 'reverse';
  intensity?: number;
  label?: string;
}

export type VisualPrimitive =
  | { kind: 'particle-flow'; refs: Focus[]; direction: 'forward' | 'reverse'; species: string[] }
  | { kind: 'reaction'; anchor: Focus; species: string[]; intensity: number }
  | { kind: 'heat'; anchor: Focus; direction: 'in' | 'out'; intensity: number }
  | { kind: 'pressure'; anchor: Focus; intensity: number }
  | { kind: 'capture'; anchor: Focus; refs: Focus[]; species: string[] }
  | { kind: 'phase-change'; anchor: Focus; refs: Focus[]; species: string[] }
  | { kind: 'loop'; refs: Focus[]; purgeRef?: Focus }
  | { kind: 'metric'; anchor: Focus; metricId: string };

export interface ExplanationScene {
  anchor: Focus;
  label?: string;
  primitives: VisualPrimitive[];
}
```

Add `explanation?: ExplanationInstruction` to `NarrativeCue`.

- [ ] **Step 4: Implement exhaustive preset expansion**

Export `SUPPORTED_PRESETS` and `expandExplanation(instruction)`. Use a `switch` with a `never` exhaustiveness guard. Each preset expands as follows:

| Preset | Required primitive combination |
| --- | --- |
| `process-overview` | `particle-flow` plus zero or more `metric` |
| `mixing-ratio` | `particle-flow` plus `metric` when supplied |
| `heated-reaction` | `heat`, `reaction`, and `particle-flow` |
| `selective-removal` | `particle-flow` and `capture` |
| `compression` | `pressure` and optional `metric` |
| `catalyst-beds` | `reaction`, `heat`, and optional `metric` |
| `phase-separation` | `phase-change` and `particle-flow` |
| `recycle-purge` | `loop`, `particle-flow`, and optional `metric` |
| `metric-payoff` | one `metric` per supplied metric ID |

Clamp intensity to `0..1`, default direction to `forward`, and default species to an empty list.

- [ ] **Step 5: Extend narrative validation**

For every cue explanation:

1. Confirm preset is in `SUPPORTED_PRESETS`.
2. Validate `anchor` and each ref against the supplied `PlantLayout`.
3. Confirm every `metricId` matches `String(metric.key)` in that beat's `metrics`.
4. Confirm intensity is finite and inside `0..1` when present.
5. Expand the scene once to exercise exhaustive registry handling.

Add issue codes `unknown-visual-preset`, `unknown-visual-reference`, and `unknown-visual-metric`.

- [ ] **Step 6: Run tests and commit**

Run: `bun scripts/explanatory-choreography-tests.ts && bun scripts/narrative-tests.ts`

Expected: PASS, including the flash fixture and no-ammonia-ID boundary.

```bash
git add src/lib/narrative/visuals src/lib/narrative/types.ts src/lib/narrative/validate.ts scripts/explanatory-choreography-tests.ts
git commit -m "feat: define reusable explanation blueprint"
```

---

### Task 5: Shared Geometry Adapter And Deterministic Renderers

**Files:**
- Create: `src/lib/flowsheet/explanationGeometry.ts`
- Create: `src/components/learn/explanations/ExplanationLayer.tsx`
- Create: `src/components/learn/explanations/ExplanationBoundary.tsx`
- Create: `src/components/learn/explanations/ProcessParticles.tsx`
- Create: `src/components/learn/explanations/UnitCutaway.tsx`
- Create: `src/components/learn/explanations/MetricCallout.tsx`
- Modify: `scripts/explanatory-choreography-tests.ts`

**Interfaces:**
- Consumes: `PlantLayout`, `ExplanationScene`, `NarrativeMetric[]`, and cue progress `0..1`.
- Produces: `resolveAnchorBox()`, `resolveStreamPath()`, `ExplanationLayer`, and deterministic SVG output.

- [ ] **Step 1: Add failing geometry and deterministic-rendering tests**

Test pure geometry:

```ts
check('unit anchor resolves from any layout',
  deepEqual(resolveAnchorBox(FLASH_LAYOUT, { type: 'unit', id: 'DRUM' }),
    { x: 664, y: 200, w: 84, h: 132 }));
check('stream path resolves from any layout',
  resolveStreamPath(FLASH_LAYOUT, { type: 'stream', id: 'S04' })?.length === 3);
check('unknown anchors resolve to null',
  resolveAnchorBox(FLASH_LAYOUT, { type: 'unit', id: 'MISSING' }) === null);
```

Add source checks that every visual position derives from the passed `progress` and no component uses `setInterval`, `Date.now`, or an independent animation timer.

- [ ] **Step 2: Run the focused gate and verify failure**

Run: `bun scripts/explanatory-choreography-tests.ts`

Expected: FAIL because geometry and components are absent.

- [ ] **Step 3: Implement the geometry adapter**

Export:

```ts
export interface AnchorBox { x: number; y: number; w: number; h: number }
export function resolveAnchorBox(layout: PlantLayout, focus: Focus): AnchorBox | null;
export function resolveStreamPath(layout: PlantLayout, focus: Focus): Array<[number, number]> | null;
export function openSide(layout: PlantLayout, box: AnchorBox): 'left' | 'right' | 'above';
```

Unit anchors return the authored unit box. Stream anchors return a 32-by-32 box centered at the polyline midpoint. `openSide()` chooses the side with more canvas space, but returns `above` when neither horizontal side has at least 240 world units.

- [ ] **Step 4: Implement generic primitive components**

All components receive `progress: number` and `reducedMotion: boolean`.

`ProcessParticles` renders path dots and directional markers using the supplied refs and geometry. Dot positions are a pure function of `(progress + index / count) % 1`; reduced motion renders three static arrows.

`UnitCutaway` renders a borderless group anchored by `openSide()`. It supports reaction symbols, heat bands, molecular density, capture arrows, and phase-state markers from primitives. It does not inspect preset names or graph IDs.

`MetricCallout` resolves a primitive's `metricId` from the active beat metrics. Add a pure `formatMetricAtProgress(display, progress)` helper that extracts the final displayed number, interpolates that displayed number from zero with `easeOutCubic(progress)`, and preserves its prefix, suffix, sign, and decimal precision. For example, `17%` counts to `17%`, not `0.17%`, and `~150 bar` keeps both `~` and `bar`. Non-numeric display strings appear only at the cue's reveal threshold. Reduced motion displays the final formatted value immediately.

- [ ] **Step 5: Implement the explanation layer**

Use this prop contract:

```ts
interface ExplanationLayerProps {
  view: { x: number; y: number; w: number; h: number };
  viewportPx: { width: number; height: number };
  layout: PlantLayout;
  scene: ExplanationScene | null;
  metrics: NarrativeMetric[];
  progress: number;
  reducedMotion: boolean;
}
```

Render one pointer-events-none absolute SVG with the same `viewBox` as `Diagram` and `FlowLayer`. Render path primitives first, one optional cutaway second, and metric callouts last. Return `null` for a missing scene or anchor.

Wrap only the overlay subtree with `ExplanationBoundary`. It is a small React class error boundary with `getDerivedStateFromError`; it renders `null` after an explanation-rendering exception and resets when a `sceneKey` prop changes. It must not wrap `Diagram`, `FlowLayer`, selection, or canvas controls.

- [ ] **Step 6: Run tests and commit**

Run: `bun scripts/explanatory-choreography-tests.ts`

Expected: PASS with no independent animation clock in explanation components.

```bash
git add src/lib/flowsheet/explanationGeometry.ts src/components/learn/explanations scripts/explanatory-choreography-tests.ts
git commit -m "feat: render deterministic process explanations"
```

---

### Task 6: Author The Reference Ammonia Visual Story

**Files:**
- Create: `src/lib/narrative/referenceVisuals.ts`
- Modify: `src/lib/narrative/reference.ts`
- Modify: `src/lib/narrative/validate.ts`
- Modify: `scripts/explanatory-choreography-tests.ts`
- Modify: `scripts/narrative-tests.ts`

**Interfaces:**
- Consumes: `ExplanationInstruction`, reference cue IDs, reference graph IDs, and metric IDs.
- Produces: `REFERENCE_EXPLANATIONS: Record<string, ExplanationInstruction>` keyed by generated cue ID.

- [ ] **Step 1: Add failing coverage tests**

Assert:

```ts
check('every ammonia beat has a meaningful explanation',
  narrative.steps.every((beat) => beat.cues.some((cue) => cue.explanation)));
check('every reference explanation validates', validateNarrative(narrative, result, REFERENCE_LAYOUT).ok);
check('reference IDs live only in the reference authoring module',
  genericSources.every((source) => !/\b(M1|R1|R6|S23|S24)\b/.test(source)));
```

- [ ] **Step 2: Run narrative gates and verify failure**

Run: `bun scripts/explanatory-choreography-tests.ts && bun scripts/narrative-tests.ts`

Expected: FAIL because cues have no explanation instructions.

- [ ] **Step 3: Author the cue blueprint**

Create `REFERENCE_EXPLANATIONS` with this required coverage:

| Beat | Presets and graph anchors |
| --- | --- |
| `promise` | `process-overview` anchored at `M1`, refs `S01`, `S02`, `S24`, `S23`, metric `productionTpd` |
| `feed-contract` | `mixing-ratio` anchored at `M1`, refs `S01`, `S02`, `S03`; later cue adds process-air path `S05` |
| `make-hydrogen` | `heated-reaction` at `R1` with species `CH4`, `H2O`, `H2`; second instruction at `R2` adds `N2`; metric `reformerDutyMW` |
| `protect-the-catalyst` | `selective-removal` sequences through `R3`, `R4`, `V1`, `A1`, `R5` with species `CO`, `H2O`, `CO2` |
| `buy-pressure` | `compression` at `C1`, refs `S18`, metric `syngasComprPowerMW`, label `~150 bar` |
| `equilibrium-bargain` | `catalyst-beds` at `R6`, refs `S20`, `S21`, metric `perPassConv`, species `H2`, `N2`, `NH3` |
| `patience-made-visible` | `phase-separation` at `V3` followed by `recycle-purge` with refs `S22`, `S24`, `S25`, `S23`, metrics `recycleMultiple`, `overallConv` |
| `payoff` | `metric-payoff` at `S24` with metrics `productionTpd`, `productPurityWt`, `specificEnergyGJt`, plus `process-overview` refs across heat, cleaning, pressure, product, and recycle paths |

Assign instructions to cue IDs after `makeCues()` generates them. Keep all IDs and chemical species labels in `referenceVisuals.ts`.

- [ ] **Step 4: Require explanation coverage for the reference documentary**

In validation, only when `script.id === 'reference-documentary'`, require at least one explanation-bearing cue per beat. Do not impose that requirement on legacy tours or future narratives during migration.

- [ ] **Step 5: Run tests and commit**

Run: `bun scripts/explanatory-choreography-tests.ts && bun scripts/narrative-tests.ts`

Expected: PASS with all eight beats covered and all metrics grounded.

```bash
git add src/lib/narrative/referenceVisuals.ts src/lib/narrative/reference.ts src/lib/narrative/validate.ts scripts/explanatory-choreography-tests.ts scripts/narrative-tests.ts
git commit -m "feat: author ammonia explanation cues"
```

---

### Task 7: Wire Explanations Into The Shared Canvas

**Files:**
- Modify: `src/components/flowsheet/Canvas.tsx`
- Modify: `src/components/workspace/Workspace.tsx`
- Modify: `src/components/flash/FlashWorkspace.tsx`
- Modify: `src/components/distillation/DistillationWorkspace.tsx`
- Modify: `src/lib/ui/tourDirector.ts`
- Modify: `scripts/cinema-polish-tests.ts`
- Modify: `scripts/explanatory-choreography-tests.ts`

**Interfaces:**
- Consumes: director `activeCue`, `cueProgress`; `expandExplanation()`; current beat metrics; canvas `layout`, `view`, and `result`.
- Produces: optional `explanation` prop on `FlowsheetCanvas` and one synchronized `ExplanationLayer`.

- [ ] **Step 1: Add failing integration tests**

Assert that the director returns active explanation data, the canvas mounts `ExplanationLayer` after `FlowLayer`, and all three flowsheet workspaces compile with the optional prop.

```ts
check('director exposes active explanation', /activeExplanation/.test(directorSource));
check('explanation layer shares canvas view', /<ExplanationLayer[\s\S]*view=\{view\}/.test(canvasSource));
check('canvas passes measured viewport size', /viewportPx=\{viewportPx\}/.test(canvasSource));
check('reference passes synchronized explanation state',
  /explanation=\{director\.activeExplanation\}/.test(workspaceSource));
```

- [ ] **Step 2: Run integration gates and verify failure**

Run: `bun scripts/explanatory-choreography-tests.ts && bun scripts/cinema-polish-tests.ts`

Expected: FAIL on missing wiring.

- [ ] **Step 3: Resolve active explanation in the director**

Add returned state:

```ts
activeExplanation: activeCue?.explanation ? expandExplanation(activeCue.explanation) : null,
explanationProgress: cueProgress,
activeMetrics: currentBeat?.metrics ?? [],
```

No renderer or workspace may inspect beat IDs.

- [ ] **Step 4: Add optional canvas props and mount the layer**

Extend `CanvasProps`:

```ts
explanation?: ExplanationScene | null;
explanationProgress?: number;
explanationMetrics?: NarrativeMetric[];
```

In `FlowsheetCanvas`, add reactive local state for both environmental inputs:

```ts
const [viewportPx, setViewportPx] = useState({ width: 1, height: 1 });
const [reducedMotion, setReducedMotion] = useState(false);
```

Use a `ResizeObserver` on `wrapRef` to update `viewportPx` from `contentRect`. In a separate effect, subscribe to `window.matchMedia('(prefers-reduced-motion: reduce)')`, initialize `reducedMotion` from `matches`, update it on `change`, and remove the listener on cleanup. Keep the existing `flowOn` user preference independent from this accessibility signal.

Mount `ExplanationBoundary` and `ExplanationLayer` immediately after `FlowLayer`, passing `view`, `viewportPx`, the resolved layout, metrics, progress, and `reducedMotion`. The layer is pointer-events-none and cannot mutate selection or graph data.

- [ ] **Step 5: Wire only the reference production walkthrough**

Pass the director explanation props from `Workspace.tsx`. In flash and distillation, leave the optional props absent; their existing tours continue unchanged. Compile-time compatibility proves the shared canvas API is not reference-only, while the Task 4 fixture proves the registry works for another layout.

- [ ] **Step 6: Run tests and commit**

Run: `bun scripts/explanatory-choreography-tests.ts && bun scripts/narrative-tests.ts && bun scripts/cinema-polish-tests.ts`

Expected: all PASS.

```bash
git add src/components/flowsheet/Canvas.tsx src/components/workspace/Workspace.tsx src/components/flash/FlashWorkspace.tsx src/components/distillation/DistillationWorkspace.tsx src/lib/ui/tourDirector.ts scripts/cinema-polish-tests.ts scripts/explanatory-choreography-tests.ts
git commit -m "feat: mount synchronized explanation layer"
```

---

### Task 8: Responsive, Reduced-Motion, And Failure Verification

**Files:**
- Modify: `src/components/learn/explanations/ExplanationLayer.tsx`
- Modify: `src/components/learn/explanations/ExplanationBoundary.tsx`
- Modify: `src/components/learn/explanations/ProcessParticles.tsx`
- Modify: `src/components/learn/explanations/UnitCutaway.tsx`
- Modify: `src/components/learn/explanations/MetricCallout.tsx`
- Modify: `scripts/explanatory-choreography-tests.ts`
- Modify: `scripts/cinema-polish-tests.ts`

**Interfaces:**
- Consumes: completed seek and explanation systems.
- Produces: verified no-overlap placement, reduced-motion equivalents, and isolated renderer failure behavior.

- [ ] **Step 1: Add failure and reduced-motion tests**

Add checks that:

- reduced motion yields static arrows and final metric values;
- missing anchors render nothing without throwing;
- a thrown explanation primitive is caught by `ExplanationBoundary`, while the diagram remains mounted;
- invalid scenes are rejected before playback;
- renderer components contain no graph mutation callbacks;
- TTS error keeps the fallback clock and explanation progress moving;
- pending seeks do not call `/api/tts` more than the normal per-beat request.

- [ ] **Step 2: Run the gates and verify the new checks fail**

Run: `bun scripts/explanatory-choreography-tests.ts && bun scripts/cinema-polish-tests.ts`

Expected: FAIL on any missing reduced-motion or failure behavior.

- [ ] **Step 3: Finish placement and failure isolation**

Keep cutaway world bounds inside the visible `view` with a 24-world-unit margin. Convert the 76-pixel caption-and-rail reserve with `safeBottomWorld = view.y + view.h - (76 / Math.max(1, viewportPx.height)) * view.h`; clamp placements above that line. If no side placement fits, place the cutaway above the anchor; if that still intersects the safe zone, render only path and metric primitives for that cue. Recompute naturally whenever the canvas `ResizeObserver` updates `viewportPx`.

Wrap primitive selection in a local safe resolver that returns an empty scene on malformed runtime data. Keep `ExplanationBoundary` scoped to the overlay so a renderer exception hides only that cue's explanatory layer; the diagram, flow animation, controls, narration, and clock continue. Reset the boundary on the next scene key so one failed cue cannot suppress later cues.

- [ ] **Step 4: Run the complete automated verification**

Run:

```bash
bun scripts/explanatory-choreography-tests.ts
bun scripts/narrative-tests.ts
bun scripts/cinema-polish-tests.ts
bun run lint
bunx next build
git diff --check
```

Expected: all focused gates, ESLint, direct Next production build, and whitespace check PASS. Record the known unrelated standalone `tsc` failures separately if they remain.

- [ ] **Step 5: Perform browser synchronization checks**

At `http://localhost:3001/plant/reference`, verify:

1. Start the documentary with voice enabled and seek backward/forward during speech once; use voice disabled for the remaining screenshot matrix to avoid unnecessary TTS quota use.
2. Confirm caption, camera, chapter ring, visual scene, and music resolve to the same cue.
3. Pause, seek, wait three seconds, and confirm no audio or timeline movement occurs.
4. Resume and confirm playback starts from the selected position.
5. Disable narration and repeat seeking with the silent clock.
6. Force or observe a TTS failure and confirm visuals continue.
7. Check `1280x720`, `1280x520`, `768x1024`, and `390x844` screenshots.
8. Enable reduced motion and confirm static explanatory equivalents.

Measure that caption bottom is above story-rail top and that every cutaway box avoids both rectangles at each viewport.

- [ ] **Step 6: Final regression check and commit**

Exercise Ask Orion pause/resume, chapter-dot jumps, unit clicking in roam mode, and ending the tour. Confirm no graph values or project data change.

```bash
git add src/components/learn/explanations scripts/explanatory-choreography-tests.ts scripts/cinema-polish-tests.ts
git commit -m "test: verify explanatory documentary experience"
```

---

## Completion Evidence

The implementation is complete only when the final report includes:

- focused test totals for timeline, blueprint, narrative, and cinema gates;
- ESLint and direct Next build results;
- the known status of unrelated TypeScript baseline errors;
- desktop, short-desktop, tablet, and mobile visual checks;
- confirmation that generic renderer files contain no reference-ammonia IDs;
- confirmation that the flash fixture expands through the same preset registry;
- the local URL with the verified walkthrough ready to run.
