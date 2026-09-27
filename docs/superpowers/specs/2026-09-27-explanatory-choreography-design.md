# FlowSheet Explanatory Choreography Design

## Objective

Turn the reference ammonia walkthrough from a well-framed narrated diagram into a visual documentary. Orion's words, the camera, captions, process highlights, music, and explanatory animation must all resolve from one seekable narration clock.

This slice adds two capabilities:

1. Ten-second rewind and forward during a walkthrough.
2. Lightweight, synchronized 2D explanations for invisible process behavior in the reference ammonia plant.

It does not add new plant types, full scientific simulation, new 3D models, learner memory, or voice questions.

## Experience Principles

- The flowsheet remains the primary spatial map.
- Visuals explain what the existing diagram cannot show: reaction, heat, pressure, separation, phase change, recycle, and purge.
- Every visual action must be triggered by a semantic narration cue. Decorative motion that does not explain the spoken idea is excluded.
- Cutaways are borderless, temporary, and anchored near the relevant unit. They must not become a second permanent panel.
- The animation is explanatory rather than physically exact. It must preserve direction, cause and effect, and relative meaning without claiming CFD-level fidelity.
- Seeking behaves like video: the complete experience moves to the requested time, not audio alone.

## Master Timeline

### Clock

The director owns a normalized documentary position derived from the active beat and its real audio duration. When playable narration exists, the audio element is authoritative. With voice disabled, delayed, or unavailable, the authored beat duration drives the same clock.

The timeline exposes:

- active beat index
- beat progress from 0 to 1
- active semantic cue
- progress within that cue
- total documentary position
- whether the clock is playing, paused, seeking, or waiting for audio

All consumers read this state. Camera, captions, spotlights, flow animation, music intensity, metric count-ups, and cutaways do not maintain independent timers.

### Seeking

The story rail adds persistent rewind-ten-seconds and forward-ten-seconds controls beside pause and stop. The buttons use familiar rewind/forward iconography and accessible labels.

Seeking follows these rules:

- A seek inside the current beat updates audio time and immediately recomputes every visual consumer.
- A backward seek before the beginning enters the previous beat at the correct remaining offset.
- A forward seek past the end enters the next beat at the remaining offset.
- Seeking beyond the documentary boundaries clamps to the beginning or end.
- Seeking while paused changes position but remains paused.
- Seeking while playing resumes from the new position.
- Voice-disabled playback updates the fallback clock using the same operation.
- Chapter dots continue to jump to the beginning of a full beat.

Audio that has not loaded cannot be assigned a media time immediately. In that case, the director records a pending normalized seek and applies it when audio becomes playable. The fallback clock moves immediately so the interface never appears unresponsive.

## Visual System

### Cue Visual Contract

Each `NarrativeCue` gains an optional explanatory visual instruction. The instruction is data, not JSX, and contains:

- visual kind
- anchor unit or stream
- participating units and streams
- start and end behavior
- labels or solved values to display
- intensity or direction parameters
- reduced-motion representation

The renderer supports a deliberately small visual vocabulary:

- `particle-flow`: material entering, leaving, or circulating
- `reaction`: reactant symbols reorganizing into products
- `heat`: heat entering, leaving, or transferring between regions
- `pressure`: molecular density and pressure indication increasing
- `capture`: an unwanted species leaving the main process path
- `phase-change`: gas becoming liquid while other species remain gaseous
- `loop`: repeated circulation plus a controlled purge branch
- `metric`: a solved value counting to its final value
- `cutaway`: a temporary simplified internal equipment view composed from the preceding primitives

The visual contract references only real graph entities and solved values. Narrative validation rejects unknown anchors, unsupported visual kinds, invalid time ranges, and metric claims that do not match the solver.

### Rendering Layers

The existing diagram remains layer zero. Explanations use three coordinated layers:

1. **Flowsheet layer:** stream particles, path emphasis, purge/recycle direction, and unit spotlighting.
2. **Unit cutaway layer:** a temporary unframed close-up anchored to the focused unit for internal behavior.
3. **Annotation layer:** concise labels, gauges, and count-ups that appear only while their claim is narrated.

The cutaway renderer is a reusable SVG/HTML overlay, not a collection of videos. It receives cue progress and renders deterministically at any position, which makes seeking reliable.

## Ammonia Documentary Visuals

### 1. Plant Promise

Open on the full sheet. Three feed traces enter from the left and top, the recycle path completes the loop, and the product path receives the final emphasis. The production value counts to the solved tonnes-per-day result near the product stream.

### 2. Feed Contract

Natural gas and steam particles converge at the mixer. A compact ratio indicator resolves near three as Orion explains steam-to-carbon balance. The process-air branch remains quiet until it is mentioned.

### 3. Breaking Methane Open

A reformer cutaway reveals catalyst tubes, an external heat band, and simplified methane-plus-steam symbols becoming hydrogen-rich gas. Heat intensity rises when duty is mentioned. The secondary reformer then introduces air and visually distinguishes the controlled burn from the nitrogen that continues downstream.

### 4. Protecting the Catalyst

Contaminant markers move through the shift and purification train. Water drops out at the knockout drum, carbon dioxide leaves toward storage, and trace carbon oxides are neutralized at the methanator. Only the contaminant currently named is emphasized.

### 5. Buying Pressure

The compressor cutaway reduces particle spacing while a pressure gauge rises toward the stated operating pressure. The shaft-power metric counts to the solved value. Strength or cost is communicated by restrained vessel-wall and power indicators, not alarm styling.

### 6. The Converter Bargain

Three catalyst beds appear in a vertical cutaway. Reactants convert in each bed, temperature rises after reaction, and an inter-bed cooling cue settles it before the next bed. A per-pass indicator stops at the solved conversion rather than filling to 100 percent.

### 7. Recycle and Purge

The condensation train changes ammonia markers from gas to liquid while hydrogen and nitrogen remain gaseous. Liquid exits through the product path. Remaining gas travels around the full recycle loop, while a small fraction leaves through purge. Repeated laps build the overall-conversion value from per-pass conversion to the solved overall result.

### 8. Payoff

The full plant returns. Previously explained interventions illuminate in sequence: heat, cleaning, pressure, cooling, and recycle. Production, purity, and energy metrics count to solved values beside their real process locations, then settle without covering the title block.

## Controls And Layout

The compact story rail remains the only persistent bottom surface.

- Rewind ten seconds, pause/resume, forward ten seconds, and stop remain visible.
- Previous/next beat controls stay in the auxiliary group and chapter dots remain directly clickable.
- Tooltips and accessible names distinguish ten-second seeking from chapter navigation.
- A seek briefly reveals the active stop title and refreshed caption, but does not add a long progress bar.
- The active chapter ring continues showing progress within the current beat.
- At narrow widths, Orion's plate and auxiliary controls yield before the four persistent transport controls.

Cutaways must respect the story rail safe zone, captions, plant title block, and focused unit. The placement algorithm prefers open space beside or above the anchor and falls back to a centered overlay above the caption safe zone. Only one cutaway may be visible at a time.

## Reduced Motion And Accessibility

- Reduced-motion mode replaces travel and particle movement with stepped state changes and static directional markers.
- Count-ups show their final value immediately.
- Cutaways fade rather than scale or fly.
- All transport controls have labels and keyboard focus states.
- `J` and `L` seek backward and forward ten seconds; arrow keys retain chapter navigation; Space retains pause/resume.
- Captions and visual labels maintain theme-independent contrast.
- Explanatory color is never the only signal; shape, direction, or labels carry the same meaning.

## Failure Behavior

- TTS failure switches to the fallback clock without changing the visual edit.
- A missing optional cue visual leaves the synchronized camera, spotlight, and caption behavior intact.
- Invalid visual instructions fail narrative validation before playback.
- A renderer error is isolated to the cutaway layer and must not stop audio, captions, navigation, or graph interaction.
- Seeking during audio loading records a pending position and never issues duplicate TTS requests.

## Architecture Boundaries

### Timeline Controller

Owns play state, beat transitions, seeking, pending audio seeks, and normalized progress. It depends on the narrator and authored durations but has no rendering knowledge.

### Cue Resolver

Pure functions map documentary position to beat, cue, cue progress, camera intent, spotlight state, music intensity, and visual instruction.

### Explanation Renderer

Renders the supported visual vocabulary from cue data and cue progress. It reads plant geometry and solved values but cannot mutate the graph.

### Story Rail

Issues transport commands and displays chapter progress. It does not manipulate audio or visual state directly.

### Narrative Validator

Checks visual references, supported kinds, solved metrics, cue coverage, and reduced-motion fallbacks before the documentary can begin.

### Blueprint Registry

Owns primitive renderer registration and domain-preset expansion. It is shared by all plant types, contains no reference-layout IDs, and provides exhaustive TypeScript handling for every supported visual kind.

## Generalization Blueprint

The ammonia documentary is the reference implementation of a plant-agnostic blueprint. No renderer may contain checks for ammonia beat IDs, ammonia equipment IDs, or ammonia chemistry. Plant-specific meaning belongs in declarative cue data and small data adapters.

The blueprint has four stable extension points:

1. **Narrative authoring:** any solved plant can attach generic visual instructions to semantic cues using graph references and metric bindings.
2. **Primitive registry:** each supported visual kind maps to one reusable renderer that understands generic parameters such as direction, species labels, intensity, progress, and display values.
3. **Geometry adapter:** each flowsheet surface exposes anchor boxes and paths for its units and streams without the explanation renderer knowing the plant layout.
4. **Domain presets:** reusable parameter bundles describe common chemical-engineering ideas such as compression, catalytic reaction, heat exchange, knockout, absorption, condensation, recycle, and purge. Presets expand into generic primitives and do not render directly.

Adding a future flash or distillation documentary should therefore require:

- authored semantic cues
- references to that plant's real units and streams
- solved metric bindings
- selection of existing domain presets

A new renderer is justified only when the required explanatory behavior cannot be expressed by the existing visual vocabulary. The first delivery must include a small blueprint example that maps one non-ammonia conceptual cue to the shared schema in a test fixture, proving that the architecture is not coupled to the reference plant without adding another production walkthrough.

## Testing And Acceptance

The slice is complete when:

- Rewind and forward move exactly ten seconds on playable audio within normal media timing tolerance.
- Seeking across beat boundaries preserves the remaining offset.
- Paused seeking stays paused and playing seeking stays playing.
- Voice-disabled and failed-TTS modes support the same seeking behavior.
- Captions, camera, spotlights, music, count-ups, and explanatory visuals resolve to the same cue after every seek.
- Every ammonia beat includes at least one meaningful explanatory visual.
- Generic renderer modules contain no ammonia beat IDs, unit IDs, or stream IDs.
- A non-ammonia test fixture resolves through the same cue schema, preset registry, and renderer selection path.
- Every visual references real units, streams, or solved metrics.
- Reformer, purification, compression, converter, condensation, recycle, and purge behavior can be understood without narration alone.
- No cutaway overlaps captions, the story rail, or persistent viewport controls at supported desktop and mobile sizes.
- Reduced-motion mode communicates every explanation without continuous movement.
- Existing tour interruption, project saving, plant operation, and voice-disabled behavior do not regress.

Visual verification will cover wide desktop, short desktop, tablet, and mobile viewports. Runtime tests will exercise seeking before audio loads, during playback, while paused, across beat boundaries, and after TTS failure.

## Delivery Order

1. Introduce the seekable timeline controller and narrator seek API.
2. Add persistent ten-second controls and keyboard commands.
3. Extend cue data and validation with explanatory visual instructions.
4. Build the reusable explanation renderer and safe placement system.
5. Author and tune visuals for the eight ammonia beats.
6. Verify synchronization, reduced motion, responsive clarity, and existing workflows.

This slice completes the 2D documentary language for the reference ammonia plant. Lightweight 3D operating animations remain a later extension built on the same cue contract.
