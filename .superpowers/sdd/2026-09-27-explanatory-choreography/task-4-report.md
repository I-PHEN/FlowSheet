# Task 4: Plant-Agnostic Visual Blueprint And Validation

## RED evidence

After adding the flash fixture and failing schema/generalization tests, I ran:

```text
bun scripts/explanatory-choreography-tests.ts
exit 1
error: Cannot find module '../src/lib/narrative/visuals/presets' from 'C:\Users\Michael\flowsheet\scripts\explanatory-choreography-tests.ts'
Bun v1.4.2 (Windows x64)
```

The missing registry module was the expected failure before implementation.

## GREEN evidence

```text
bun scripts/explanatory-choreography-tests.ts
Choreography gate: 64 passed, 0 failed
exit 0

bun scripts/narrative-tests.ts
Narrative gate: 54 passed, 0 failed
exit 0

bunx eslint src/lib/narrative/visuals/types.ts src/lib/narrative/visuals/presets.ts src/lib/narrative/types.ts src/lib/narrative/validate.ts scripts/explanatory-choreography-tests.ts
exit 0
```

The focused tests cover all nine preset primitive combinations, defaults and clamping, the non-ammonia flash instruction, a supplied-layout anchor, unknown preset/ref/metric issues, invalid intensity, and the generic source boundary. The existing narrative gate covers the reference documentary without adding another production walkthrough.

## Changed files

- `src/lib/narrative/visuals/types.ts`: exact visual authoring contract.
- `src/lib/narrative/visuals/presets.ts`: exhaustive preset expansion into generic primitives.
- `src/lib/narrative/types.ts`: optional cue explanation instruction.
- `src/lib/narrative/validate.ts`: supplied-layout, beat-metric, preset, and intensity validation.
- `scripts/explanatory-choreography-tests.ts`: flash fixture and generalization/validation cases.
- `.superpowers/sdd/2026-09-27-explanatory-choreography/task-4-report.md`: this report.

## Self-review and concerns

- The two generic visual files contain no plant IDs, beat IDs, species-specific conditionals, or reference-layout imports. All nine presets expand through one exhaustive switch with a `never` guard.
- The validator checks every explanation anchor and ref against the supplied layout, and every visual metric ID against metrics declared on its own beat. Unknown presets become validation issues and are not expanded.
- The test file had three pre-existing dirty assertion edits. They remain in the working tree and are excluded from this task's staged diff.
- Repository-wide `bunx tsc --noEmit` exits 1 on four pre-existing errors outside this change: missing `socket.io-client` and `socket.io` modules in `examples/websocket`, a missing `starved` property in `scripts/distill-probe.ts`, and a missing `PrismaClient` export in `src/lib/db.ts`. No error was reported in task files.
