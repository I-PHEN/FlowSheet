/**
 * Checks that every mission's correct answer is what the solver actually does from the design
 * point. Run with `bun scripts/validate-missions.ts`.
 */
import { solveCstrSteadyState } from '../src/lib/cstr/solver';
import { BASELINE_CSTR_INPUT } from '../src/lib/cstr/schema';
import { solveDistillation } from '../src/lib/distillation/solver';
import { BASELINE_INPUT } from '../src/lib/distillation/schema';
import { solveHeatExchanger } from '../src/lib/heatExchanger/solver';
import { BASELINE_HX_INPUT } from '../src/lib/heatExchanger/schema';
import { CSTR_MISSIONS, DISTILLATION_MISSIONS, HX_MISSIONS } from '../src/lib/missions/catalog';

let failures = 0;
function check(id: string, ok: boolean) {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${id}`);
  if (!ok) failures += 1;
}

for (const m of DISTILLATION_MISSIONS) {
  check(m.id, m.verify((p) => solveDistillation({ ...BASELINE_INPUT, ...m.setup, ...p })));
}
for (const m of HX_MISSIONS) {
  check(m.id, m.verify((p) => solveHeatExchanger({ ...BASELINE_HX_INPUT, ...m.setup, ...p })));
}
for (const m of CSTR_MISSIONS) {
  check(m.id, m.verify((p) => solveCstrSteadyState({ ...BASELINE_CSTR_INPUT, ...m.setup, ...p })));
}

if (failures > 0) {
  console.log(`\n${failures} mission claim(s) do not match the solver`);
  process.exit(1);
}
console.log('\nall mission claims match the solver');
