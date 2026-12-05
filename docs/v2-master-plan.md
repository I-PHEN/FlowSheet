# ProcessX V2 Master Architecture & Implementation Plan

> **Document Purpose:** Self-contained blueprint and handoff specification for **ProcessX V2**. Start a fresh conversation by reading this file alongside [`docs/arena-blueprint.md`](./arena-blueprint.md) and executing Phase 1 onward.
>
> **Non-Negotiable Rule:** Every V2 addition **must preserve or improve** the current locked 60 FPS WebGL/UI smoothness achieved in commits `c9138bd` and `e6c15ac` across laptops, desktops, and mobile Eco mode.

---

## 1. Executive Summary & Why V2 Exists

ProcessX V1 established a real Peng–Robinson EOS + McCabe–Thiele distillation solver, a persistent WebGL stage (`PersistentStageProvider`), a 5-zone equipment arena (`EquipmentArenaShell`), and voice-first AI Q&A (`GibbsVoiceBar`). User testing, lecturer feedback, and code inspection revealed **five specific V1 gaps** that V2 solves systematically:

1. **Spatial AI Grounding Gap ("Show me the inlet valve — I don't know what I'm looking at"):**
   - `src/data/distillation/components.json` and `src/lib/distillation/gibbs.ts` only register **6 coarse vessels + `tray_01..19`**, even though `DistillationColumn.tsx` renders **20+ distinct physical instruments and valves** (feed valve `FV-101`, feed pump `P-101`, reflux valve `LV-101`, steam valve `SV-101`, gauges `PI-101/102`, `TI-101`, sight glasses, etc.).
   - `src/lib/distillation/presets.ts` only has **5 fixed wide presets**. Asking for `"the inlet valve"` falls back to the `"feed"` preset (~5.5 m away) with an orange torus around the nozzle and **no 3D leader callout, no close-up bounding-box framing, and no contextual ghosting**.
2. **Missing Tray Hydrodynamics (Lecturer Feedback):**
   - `src/lib/distillation/solver.ts` hardcodes `COLUMN_DP_BAR = 0.15` and `src/data/distillation/provenance.json` marks `no_hydraulics` as out of scope. Students cannot see **jet flooding, downcomer backup flooding, weeping, dumping, or real tray-by-tray $\Delta P_t$**.
3. **Multiphase Visual Clarity & Feed Quality ($q$) Discharge:**
   - Rising vapor bubbles (`bubbleRef`) and falling downcomer droplets (`cascadeRef`) look visually similar, and `feedDrops` in `DistillationColumn.tsx` always drip downward regardless of thermal quality $q$. Nothing visually differentiates gaseous vapor plumes vs. glossy liquid sheets, or flashes upward when $q < 1$.
4. **Passive Guide Mode vs. Active Plant-Operating AI:**
   - `GuidePanel.tsx` renders 5 static JSON text cards. In V2, **Gibbs becomes an active plant operator**: clicking **"Play Guided Lab"** drives multi-beat choreographed demonstrations (camera framing + 3D callout + animated sliders + live solver/hydraulic readback + voice narration) with voice barge-in Q&A at any beat.
5. **Second Live Unit Operation (`E-100` Shell & Tube Heat Exchanger):**
   - `src/components/three/models/_v2/ShellAndTube.tsx` already implements a 1:1 metric TEMA-AES 3D rig, and `src/lib/arena/equipmentRegistry.ts` lists `E-100` as `UP NEXT · V2`. Plugging it into the upgraded V2 arena platform gives ProcessX two live, interactive 3D engineering units.

---

## 2. Locked-In Design Decisions

| Decision Area | Locked-In V2 Choice |
| :--- | :--- |
| **Build Sequence** | **T-101 V2 platform upgrades first (Phases 1–4)**, then **E-100 Heat Exchanger (Phase 5)** built directly on those reusable V2 engines so E-100 inherits spatial grounding, 3D callouts, ghosting, and Gibbs Director automatically. |
| **Spatial Grounding UX** | **Full P&ID sub-component registry** (every valve, pump, gauge, sight glass, sparger, weir, downcomer) + **dynamic `Box3` close-up camera framing** + **on-demand 3D elbow leader-line callout** + **soft contextual ghosting** + **optional `TAGS` toggle** + **always-visible `ISOLATE`** (hinted when unselected) + **compact grouped `PARTS` quick-jump popover**. |
| **Active AI Operator** | **Hybrid Director Engine:** Guide chapters execute deterministic, zero-latency multi-beat labs (camera + 3D callout + animated slider + live solver/hydraulic readback + Web Speech narration) with voice barge-in Q&A, **plus** live Gibbs LLM gains `focusSubComponent` and `runChoreographedDemo` tools for custom multi-step demos in Lab/Autopsy. |
| **Guide Audio & API Quotas** | **Click `"Play Guided Lab"` to start** (respects classrooms & browser autoplay). Guide beats run **free of daily Gemini/TTS quota** using on-device Web Speech with live solver/hydraulic numbers injected + synced subtitles + Play/Pause/Step/Replay. Only custom Q&A and custom LLM demos consume daily Gemini quota. |
| **Tray Hydrodynamics** | **Full textbook sieve-tray hydraulics** (Fair / Souders–Brown jet flood %, Francis weir + downcomer backup %, weeping velocity limit, real stage $\Delta P_t$ replacing `0.15 bar`) + **2D Hydraulic Operating Window chart** (`HYDRAULICS` tab) + **collapsible Tray Hardware geometry sliders** ($D_c$, $T_s$, $h_w$, fractional hole area) + **2 new Autopsy cases** (*Flooded Column* & *Weeping at Low Turndown*). |
| **Hydraulic–Separation Coupling** | **Physically coupled efficiency degradation:** Inside the safe hydraulic envelope, trays remain ideal ($E_{MV} = 1.0$) for clean McCabe–Thiele stepping. Heavy entrainment/flooding (Colburn entrainment correction) or weeping/dumping smoothly degrades actual stage efficiency so $x_D$ drops and $x_B$ worsens while preserving exact mass conservation ($< 10^{-12}$). |
| **Multiphase Visuals** | **Photorealistic GPU phase separation + `FLOW` schematic mode:** Soft billowing GLSL translucent vapor plumes vs. glossy Fresnel-sheen liquid pools & downcomer waterfalls + **live $q$-split discharge straight out of feed sparger `F-101`** + flooding froth/downcomer-backup & weeping rain animations + directional phase-coded streamlines & mini phase legend when `FLOW` is toggled + **1-draw-call Eco fallback**. |
| **E-100 Heat Exchanger** | **Single-phase TEMA-AES process cooler** (Hot hydrocarbon/toluene shell-side vs. Cooling Water tube-side): $\varepsilon$-NTU + LMTD ($F_t$) rating solver, **Bell–Delaware** shell-side baffle cross-flow & leakage/bypass $\Delta P$, tube-side Gnielinski/Dittus–Boelter + Darcy–Weisbach $\Delta P$, counter vs. co-current & 1/2-pass toggle, **live 3D fouling scale ($R_f$)** + zig-zag baffle flow animation + **Axial $T(z)$ & Resistance Breakdown** 2D chart + **4 Autopsy cases**. |

---

## 3. Non-Negotiable 60 FPS Smoothness & Stability Invariants

These architectural rules **must be enforced in every PR/commit across Phases 1–5** so the app never regresses into lag, shader stalls, or client-side exceptions:

1. **Persistent WebGL Canvas (`PersistentStageProvider.tsx`):**
   - Never unmount/recreate `<Canvas>` on route transitions. Reparent the persistent canvas host between `/` and `/lab/[equipment]`.
2. **Zero Runtime Shader Recompiles:**
   - Allocate every `ShaderMaterial`, `MeshStandardMaterial`, and `BufferGeometry` pool once in `useMemo` (with `useSafeDispose`).
   - Drive live changes (time, vapor velocity, liquid rate, flood %, weep ratio, $q$, ghost opacity, fouling thickness) **exclusively via shader uniforms (`uTime`, `uDrive`, ...)** or **`InstancedMesh` matrix/color buffers** inside `useFrame` — never recreate materials or toggle shader `defines` during slider drags.
3. **Zero React Re-Renders Inside `useFrame`:**
   - Keep all 60 Hz animation (camera tweens, shader uniforms, particle/plume matrices, ghost dimming lerps, leader-line projection) strictly inside refs and Three.js objects. Never call `setState` inside `useFrame`.
4. **Strict Draw-Call & Overdraw Budget:**
   - Batch repetitive visuals with `InstancedMesh` or merged static geometries (`mergeStaticParts`). Keep total added draw calls across Phases 1–3 under **+6 draw calls** relative to V1.
   - Set `depthWrite: false` on translucent vapor plumes and keep transparent overlap localized inside the column interior to avoid GPU fill-rate drops on laptops.
   - Preserve capped pixel ratio (`dpr` = `1` in Eco, `[1, 1.2]` in preview, `[1, 1.35]` in desktop lab).
5. **DOM Overlay Restraint:**
   - Render **at most 1** detailed `<Html>` elbow leader callout at a time (for the focused/hovered sub-part).
   - When the optional `TAGS` toggle is enabled, limit world-space pills to 5–6 top-level equipment tags using lightweight CSS transforms (avoid expensive `backdrop-filter: blur()` on many simultaneous moving `<Html>` nodes).
6. **Sub-2 ms Deterministic Solver Budget:**
   - Keep `solveDistillation` + `solveColumnHydraulics` (and `solveHeatExchanger`) under **2 ms** per call with an LRU cache, paired with `useDeferredValue` in the Arena and rAF-throttled `OperateSlider` emission.
7. **`ECO` / `lowPower` Automatic Parity:**
   - Every V2 visual upgrade (vapor plumes, liquid shimmer, $q$ sparger jet, flooding/weeping, E-100 cross-flow & fouling) must check `lowPower` (`lowPower ?? isConstrained` from `useDeviceGraphicsProfile()`) and fall back to simplified 1-draw-call instanced ribbons/streaks with reduced fragment math and shadows off.
8. **React 19 `useSyncExternalStore` & Storage Safety:**
   - Any new external store hook (e.g., director playback or preferences) must return referentially stable cached objects when unchanged (`Object.is(a, b) === true`) and wrap `localStorage` / `sessionStorage` in `try/catch`.
9. **Interactive Raycast Safety:**
   - Never attach `raycast={NO_RAYCAST}` conditionally via spread props that turn `undefined` on route/mode changes (R3F's `applyProps` skips `undefined` values). Only put `raycast={NO_RAYCAST}` on permanently non-interactive decorative meshes.
10. **Mandatory Per-Phase Verification Gate:**
    - Before marking any phase complete, verify: `npm run typecheck`, `npm run lint`, `npm run build`, automated solver validation (`validate:column` / `test:poison`), and live desktop + mobile/Eco browser inspection with zero console errors.

---

## 4. Phase-by-Phase Technical Specification

### Phase 1 — Universal Spatial Grounding Engine & UX Discoverability (T-101 First)

**Goal:** Eliminate spatial confusion so clicking or asking Gibbs for *any* valve, pump, gauge, sight glass, nozzle, or tray zooms cleanly onto that exact hardware, attaches a crisp 3D CAD elbow callout, optionally ghosts surrounding steel for visual clarity, and keeps `ISOLATE` + `PARTS` easy to discover.

#### 1.1 Exact P&ID Sub-Component Coordinates (Derived from `src/components/three/models/DistillationColumn.tsx`)
Constants in `DistillationColumn.tsx`: `SHELL_R = 0.48`, `SKIRT_H = 0.85`, `TOWER_TOP_Y = 5.12`, `DISH_H = 0.34`, `FEED_SKID_X = -1.48`, `RACK_X = 1.78`, `COND_Y = 4.46`, `DRUM_Y = 3.24`, `REB_Y = 0.66`.
Note: Dynamic teardown shifts apply (`u1` catwalks, `u2` auxiliaries/feed skid, `u3` tray fan-out), and `feedY` / `trayY(i)` depend on `stages` and `feedStage`. Register live anchors dynamically rather than static hardcoded guesses!

| ID | P&ID Tag | Label | Base World Position `[x, y, z]` (explode = 0) | Teardown Group |
| :--- | :--- | :--- | :--- | :--- |
| `tower_shell` | `T-101` | Distillation Column Vessel & Skirt | `[0, 2.98, 0]` (box `[1.1, 4.9, 1.1]`) | Static |
| `feed_pump` | `P-101` | Centrifugal Feed Pump & Motor | `[-1.82, 0.22, 0.06]` | `u2` (`-0.68 * u2` X) |
| `pi_102` | `PI-102` | Pump Discharge Pressure Gauge | `[-1.82, 0.54, 0.06]` | `u2` (`-0.68 * u2` X) |
| `feed_preheater` | `E-101` | Inline Feed Preheater | `[-1.28, 0.34, 0.06]` | `u2` (`-0.68 * u2` X) |
| `ti_101` | `TI-101` | Feed Preheat Temp Indicator | `[-1.16, 0.59, 0.10]` | `u2` (`-0.68 * u2` X) |
| `feed_valve` | `FV-101` | Feed Inlet Handwheel Valve | `[-0.82, feedY - 0.32, 0.06]` | `u2` (`-0.68 * u2` X) |
| `feed_nozzle` | `F-101` | Feed Nozzle & Internal Sparger | `[-0.48, feedY, 0]` | `u2` (`-0.68 * u2` X) |
| `pi_101` | `PI-101` | Overhead Vapor Pressure Gauge | `[0.92, 5.90, 0.03]` | `u2` (condenser group) |
| `condenser` | `E-102` | Total Overhead Condenser | `[1.78, 4.46, 0]` | `u2` (`+0.72*u2, +0.34*u2, 0`) |
| `cw_valve_in` | `CWV-101` | Cooling Water Supply Valve | `[1.78, 4.125, 0.69]` | `u2` (condenser group) |
| `cw_valve_out` | `CWV-102` | Cooling Water Return Valve | `[1.78, 4.825, 0.69]` | `u2` (condenser group) |
| `reflux_drum` | `V-101` | Reflux Accumulator Drum | `[1.78, 3.24, 0]` | `u2` (`+0.92*u2, +0.05*u2, 0`) |
| `lg_101` | `LG-101` | Reflux Drum Level Sight Glass | `[2.05, 3.24, 0.15]` | `u2` (drum group) |
| `reflux_pump` | `P-102` | Centrifugal Reflux Pump | `[1.18, 3.04, 0]` | `u2` (drum group) |
| `reflux_valve` | `LV-101` | Reflux Return Handwheel Valve | `[1.10, 3.88, 0]` | `u2` (drum group) |
| `distillate_valve` | `DV-101` | Distillate Product Valve | `[2.48, 2.86, 0.18]` | `u2` (drum group) |
| `fi_101` | `FI-101` | Distillate Product Rotameter | `[2.48, 0.78, 0.24]` | Static takeoff skid |
| `reboiler` | `E-103` | TEMA-K Partial Kettle Reboiler | `[1.74, 0.66, 0]` | `u2` (`+0.78*u2, -0.06*u2, 0`) |
| `steam_valve` | `SV-101` | Reboiler Heating Steam Valve | `[2.46, 1.04, 0]` | `u2` (reboiler group) |
| `lg_102` | `LG-102` | Reboiler Kettle Level Sight Glass | `[1.18, 0.76, 0.415]` | `u2` (reboiler group) |
| `bottoms_valve` | `BV-101` | Bottoms Product Control Valve | `[1.76, 0.22, 0.52]` | `u2` (reboiler group) |
| `fi_102` | `FI-102` | Bottoms Product Rotameter | `[2.56, 0.42, 0.52]` | Static takeoff skid |
| `tray_01..19` | `TRAY N` | Perforated Sieve Tray + Weir + Downcomer | `[0, trayY(i), z]` | `u3` + extract `0.62` |

#### 1.2 Files to Create & Update
- **Create `src/lib/three/spatialRegistry.ts`:**
  - Define `SpatialTarget` (`id`, `tag`, `title`, `category: 'vessel' | 'valve_instrument' | 'internal'`, `anchor: [number, number, number]`, `boundsSize: [number, number, number]`, `viewNormal: [number, number, number]`, `focusPadding: number`, `aliases: string[]`).
  - Helper `computeCameraPoseFromTarget(target: SpatialTarget, fovDeg: number)` using bounding-box sphere projection (`distance = (maxDim / 2 / tan(fovRad / 2)) * focusPadding`) oriented along `viewNormal` so even small valves (`FV-101`, `LV-101`, `PI-102`) frame tightly at ~0.8–1.2 m instead of 5.5 m!
  - Alias resolver `resolveSpatialAlias(queryOrId, registry)` so natural-language phrases (`"inlet valve"`, `"feed valve"`, `"steam valve"`, `"pressure gauge"`, `"reflux pump"`, `"sieve tray 7"`) deterministically map to exact IDs.
- **Create `src/components/three/SpatialCallout.tsx`:**
  - Renders **at most 1** active CAD elbow leader-line (`@react-three/drei` `<Line>` + anchor dot + `<Html>`) pointing directly at the selected/AI-focused `SpatialTarget`.
  - Runs a lightweight raycast check in `useFrame` (throttled or only when camera moves) updating CSS opacity via a DOM ref (zero React re-renders!) when solid steel sits between camera and anchor.
  - Card shows `TAG · Title`, 1 live telemetry pill (e.g., `500 kmol/h · 103 °C`), and 1-click buttons: **Ghost Others** (`focusMode === 'ghost'`), **Isolate Solo** (`focusMode === 'isolate'`), and **Ask Gibbs**.
  - Also supports an optional lightweight **`TAGS`** overlay rendering 6 top-level unit pills (`T-101`, `P-101/E-101`, `F-101`, `E-102`, `V-101`, `E-103`) when toggled on.
- **Create `src/components/arena/PartsQuickJump.tsx`:**
  - Compact popover triggered from a `PARTS` pill in `ArenaPrincipleAidsBar`, grouped cleanly into **Vessels**, **Valves & Instruments**, and **Tray Internals** (with search/filter and immediate camera zoom + callout on click).
- **Update `src/components/three/ModelStage.tsx`:**
  - Upgrade `CameraRig` to accept `focusTarget?: SpatialTarget | null` alongside `cameraPresets` / `activePresetId`. When `focusTarget` is active, compute exact close-up `toPos` and `toTarget` dynamically from `focusTarget` and smooth-step tween there (respecting `prefers-reduced-motion`).
  - Add `ghostInactive?: boolean` and `showPidTags?: boolean` props.
- **Update `src/components/three/models/DistillationColumn.tsx`:**
  - Expose clickable hit-proxies + hover identification for all new valves, pumps, gauges, and sight glasses using `partBind(...)` (keeping static decorative hardware `raycast={NO_RAYCAST}`).
  - Add **Soft Contextual Ghosting** (`ghostInactive && activeHighlight`): create a dedicated static/shared ghost material set or modulate non-focused group opacity smoothly without recompiling shaders (`transparent` ghost proxy materials pre-allocated in `useMemo`, zero runtime shader compile!). *Note:* Pre-allocating a `ghostCladding` / `ghostSteel` material pair in `createIndustrialMaterialSet` keeps `needsUpdate` churn at zero!
- **Update `src/data/distillation/components.json` & `src/lib/distillation/knowledge.ts`:**
  - Add entries and telemetry/provenance bindings for all valves, pumps, and gauges (`feed_pump`, `feed_valve`, `reflux_pump`, `reflux_valve`, `distillate_valve`, `steam_valve`, `bottoms_valve`, `cw_valve_in`, `cw_valve_out`, `pi_101`, `pi_102`, `ti_101`, `lg_101`, `lg_102`, `fi_101`, `fi_102`).
- **Update `src/components/arena/ArenaPrincipleAidsBar.tsx`:**
  - Make `ISOLATE` **always visible** (dimmed with tooltip `"Select any part first to isolate"` when `!hasSelectedPart`, active when selected).
  - Add **`GHOST`** pill (or combine cleanly with `ISOLATE` / callout), **`TAGS`** pill, and **`PARTS`** quick-jump popover trigger — keeping mobile cleanly inside the `"3D VIEW"` drawer so mobile stays uncluttered.

#### 1.3 Phase 1 Acceptance Criteria
- Asking Gibbs `"show me the inlet valve"` or clicking `FV-101` in `PARTS` zooms the camera tightly to `[-0.82, feedY - 0.32, 0.06]`, attaches a crisp elbow leader callout `"FV-101 · Feed Inlet Handwheel Valve"`, opens `ComponentInspector`, and allows 1-click **Ghost Others** or **Isolate Solo**.
- `ISOLATE` is always discoverable in the Principle Aids bar.
- Zero runtime shader recompilations and steady 60 FPS on orbit/zoom.

---

### Phase 2 — Rigorous Sieve-Tray Hydrodynamics & Coupled Separation Efficiency

**Goal:** Implement textbook sieve-tray hydraulics (Fair/Souders–Brown jet flooding, Francis weir + downcomer backup flooding, weeping/dumping limits, real tray-by-tray $\Delta P_t$) driven by Peng–Robinson fluid densities and coupled realistically to tray separation efficiency.

#### 2.1 Governing Equations (`src/lib/distillation/hydraulics.ts`)
1. **Fluid Physical Properties (Stage/Section):**
   - Vapor density $\rho_V$ from Peng–Robinson compressibility $Z_V$:
     $$\rho_V = \frac{P \cdot M_V}{Z_V R T}$$
   - Liquid density $\rho_L$ via modified Rackett equation using existing critical properties (`SP[sp].tc`, `pc`, `omega`, `mw` from `src/lib/engine/species.ts`):
     $$V_{L,i} = \frac{R T_{c,i}}{P_{c,i}} Z_{RA,i}^{[1 + (1 - T_r)^{2/7}]}, \quad Z_{RA,i} \approx 0.29056 - 0.08775\,\omega_i$$
   - Liquid surface tension $\sigma$ ($\text{N/m}$) via Brock–Bird corresponding-states correlation (using $T_c$, $P_c$, normal boiling point $T_b$).
2. **Column & Tray Geometry Defaults (`TrayDesignInput`):**
   - Sized so baseline (`F = 500 kmol/h`, `R = 2.5`) sits cleanly inside the hydraulic window (~60–65% of flood, zero weeping):
     - `columnDiameterM`: default `0.78` m (pilot/semi-commercial rig matching ~`0.96` m OD insulated shell; slider `0.45–1.50` m)
     - `traySpacingM`: default `0.30` m (matches column geometry; slider `0.20–0.60` m)
     - `weirHeightM`: default `0.050` m (50 mm; slider `0.025–0.100` m)
     - `holeAreaFrac`: default `0.085` (8.5% of active bubbling area; slider `0.05–0.14`)
     - `holeDiameterM`: `0.005` m (5 mm sieve holes)
     - `downcomerAreaFrac`: `0.12` (12% of total cross-sectional area $A_t$; net area $A_n = A_t - A_{dc}$, active area $A_a = A_t - 2 A_{dc}$)
3. **Jet (Entrainment) Flooding — Fair / Souders–Brown:**
   - Flow parameter:
     $$F_{lv} = \frac{W_L}{W_V}\sqrt{\frac{\rho_V}{\rho_L}}$$
   - Algebraic Fair $C_{sb,20}$ curve fit (for surface tension $\sigma_0 = 0.020\ \text{N/m}$, parameterized cleanly over $T_s$ and $F_{lv}$) with surface-tension and hole-area corrections:
     $$C_{sb} = C_{sb,\text{base}}(F_{lv}, T_s) \cdot \left(\frac{\sigma}{0.020}\right)^{0.2} \cdot F_{ha}$$
   - Flooding velocity on net area:
     $$u_f = C_{sb}\sqrt{\frac{\rho_L - \rho_V}{\rho_V}}, \quad \text{Jet Flood Fraction} = \frac{u_n}{u_f}$$
4. **Tray Pressure Drop ($\Delta P_t$) & Francis Weir:**
   - Weir crest height (Francis weir formula):
     $$h_{ow} = 0.750 \left(\frac{Q_L}{\rho_L l_w}\right)^{2/3} \quad (\text{SI liquid volumetric } Q_{L,\text{vol}} / l_w)$$
   - Clear liquid height $h_{cl} = \beta(h_w + h_{ow})$ ($\beta \approx 0.55$).
   - Dry tray pressure drop $h_d = K_0 \frac{\rho_V}{\rho_L} \frac{u_h^2}{2g}$ (orifice discharge coefficient $C_v$ from Liebson/Fair plate-thickness-to-hole ratio).
   - Total liquid-head drop per tray: $h_t = h_d + h_{cl}$, converted to bar: $\Delta P_t = \rho_L g h_t / 10^5$.
   - Replaces hardcoded `COLUMN_DP_BAR = 0.15` in `solver.ts` (computed iteratively or in 2 quick outer passes so stage pressures $P_s$ reflect actual hydraulic $\Delta P_t$!).
5. **Downcomer Backup Flooding:**
   - Head loss under downcomer apron $h_{dc} = 0.165 \left(\frac{Q_{L,\text{vol}}}{A_{da}}\right)^2$ (where $A_{da} = l_w \cdot h_{cl,apron}$).
   - Downcomer backup height:
     $$h_{db} = h_{cl} + h_t + h_{dc}$$
   - Froth backup check against aerated limit $(T_s + h_w)$: `downcomerBackupFrac` $= h_{db} / (0.5\,(T_s + h_w))$ (with $\phi_{dc} \approx 0.5$ froth density factor, or explicit aerated height $h_{db} / \phi_{dc}$ vs. $T_s + h_w$).
6. **Weeping / Dumping Limit:**
   - Minimum hole vapor velocity $u_{h,\min}$ (Kister / Sinnott–Towler / Eduljee threshold balance against static liquid head $h_w + h_{ow}$ and surface tension term):
     - `weepRatio` $= u_{h,\min} / \max(10^{-6}, u_h)$ (if `> 1.0`, active weeping occurs; if `> 1.35`, severe dumping).
7. **Coupled Separation Efficiency ($E_a$):**
   - Inside safe zone (`floodFrac <= 0.80` and `weepRatio <= 1.0`): $E_a = 1.0$ (exact textbook McCabe–Thiele equilibrium stepping).
   - **Entrainment / Flooding penalty:** Fair fractional entrainment $\psi(F_{lv}, \text{\% Flood})$ increases smoothly past ~75% flood → Colburn equation:
     $$E_a = \frac{E_{MV}}{1 + E_{MV}\left(\frac{\psi}{1 - \psi}\right)}$$
     and above 100% flood, efficiency collapses toward heavy liquid bypassing ($E_a \to 0.15$).
   - **Weeping penalty:** When `weepRatio > 1.0`, bypass fraction grows smoothly so $E_a$ drops proportionally.
   - Apply Murphree vapor efficiency $y_{\text{actual}, s} = y_{s+1} + E_a(y_{\text{eq}}(x_s) - y_{s+1})$ inside `evaluateBidirectional` (or equivalent forward/backward stage stepping) so **overall and component mass balances still close to $< 10^{-12}$** while purity visibly degrades when flooding or weeping!

#### 2.2 Files to Create & Update
- **Create `src/lib/distillation/hydraulics.ts`:** Pure deterministic module implementing the equations above + operating-window boundary curve generator ($V$ vs. $L$ envelope for jet flood, downcomer backup, and weeping).
- **Create `src/components/lab/HydraulicWindowChart.tsx`:** Crisp SVG operating-window chart showing the safe operating polygon, **Jet Flood (100% / 85%)**, **Downcomer Backup**, and **Weep Limit** boundary curves, plus separate dots for **Rectifying** vs. **Stripping** section traffic and a breakdown table ($\%\text{ Flood}$, $\text{Weep Ratio}$, $h_{db}/T_s$, $\Delta P_{\text{col}}$, $E_a$).
- **Update `src/lib/distillation/schema.ts` & `src/lib/distillation/solver.ts`:** Add `TrayDesignSchema` (with defaults preserving backward compatibility for all existing inputs & API callers), `HydraulicsSummary` on `DistillationResult`, new warning codes (`JET_FLOODING`, `NEAR_FLOOD`, `DOWNCOMER_FLOOD`, `TRAY_WEEPING`, `TRAY_DUMPING`), and coupled efficiency stepping.
- **Update `src/components/lab/WorkbenchDrawer.tsx`:** Add `HYDRAULICS` tab (alongside `OPERATE`, `MCCABE–THIELE`, `PROVENANCE`) with `HydraulicWindowChart` + collapsible **Tray Hardware** sliders (`D_c`, `T_s`, `h_w`, `A_h/A_a`).
- **Update `src/components/lab/McCabeThieleChart.tsx` & `LabHeader.tsx`:** Show dashed ideal vs. solid actual efficiency stepping when $E_a < 1$, and show live hydraulic regime pill (`62% FLOOD · OK` / `FLOODING` / `WEEPING`) in `DistillationTelemetryStrip`.
- **Update `src/data/distillation/provenance.json` & `autopsy-cases.json`:** Replace `no_hydraulics` limitation with literature provenance entries (Fair 1961, Souders–Brown, Francis Weir, Colburn Entrainment, Sinnott & Towler / Kister) and add **Case 05: Column Flooding at High Throughput & Reflux** and **Case 06: Tray Weeping at Low Turndown**.
- **Update `scripts/validate-column.ts` & `scripts/poison-test.ts`:** Validate hydraulic invariants, physical monotonicity (raising $D_c$ reduces % flood; raising $F$ or $R$ raises % flood), and exact mass conservation under severe flooding and weeping.

---

### Phase 3 — Multiphase 3D Visuals (Distinct Vapor vs. Liquid, $q$-Driven Feed Sparger, Flooding/Weeping)

**Goal:** Eliminate the "just colored dots" problem so any student immediately sees gaseous vapor vs. liquid cascades, watches feed flash or pour out of `F-101` according to thermal quality $q$, and visually witnesses flooding and weeping inside the cutaway trays — locked at 60 FPS.

#### 3.1 Files to Create & Update
- **Create `src/lib/three/flowShaders.ts`:**
  - Pre-compiled, uniform-driven custom `ShaderMaterial` builders:
    1. `createVaporPlumeMaterial()`: Soft billowing domain-warped fBm/sinusoidal vapor wisps (`transparent: true, depthWrite: false`, additive-tinted soft alpha with vertical & radial edge fade), driven by `uTime`, `uVaporSpeed`, `uPlumeColor`, `uDensity`.
    2. `createLiquidCascadeMaterial()`: Coherent glossy liquid surface / downcomer waterfall sheet with scrolling normal-ripple highlights and Fresnel rim sheen (`uTime`, `uLiquidSpeed`, `uColor`, `uWeepLeak`).
    3. `createPhaseStreamlineMaterial()`: For `FLOW` schematic mode — crisp upward-moving vapor chevron bands vs. downward-moving solid liquid ribbons.
- **Update `src/lib/three/types.ts` & `src/lib/distillation/knowledge.ts`:**
  - Extend `Distill3dState` with `q`, `floodFrac`, `downcomerBackupFrac`, `weepRatio`, `hydraulicRegime` (`'normal' | 'near_flood' | 'flooding' | 'weeping' | 'dumping'`).
- **Update `src/components/three/models/DistillationColumn.tsx`:**
  - **Vapor vs. Liquid Separation:**
    - Replace plain uniform vapor bubbles on desktop with instanced translucent billowing **vapor plume quads/ribbons** (`vaporPlumeMat`) rising across each sieve deck + fine micro-bubbles, while tray liquid pools and downcomer waterfalls use the glossy specular **liquid cascade shader** (`liquidCascadeMat`).
  - **Live $q$-Driven Feed Sparger (`F-101`) Visuals:**
    - Read live `q` from `distillState`:
      - $q > 1$ (subcooled liquid): dense downward liquid cascade pouring out of the sparger onto tray $N_f$.
      - $0 < q < 1$ (two-phase flash): **simultaneous phase split at the sparger** — fraction $(1 - q)$ plumes **upward** as billowing translucent vapor toward tray $N_f - 1$ while fraction $q$ streams **downward** onto tray $N_f$.
      - $q \le 0$ (saturated/superheated vapor): pure rising vapor plume sweeping upward from `F-101`, zero liquid drop.
  - **Hydrodynamic 3D Tray Response:**
    - **Flooding (`floodFrac > 0.85` / `downcomerBackupFrac > 0.85`):** Froth layer swells smoothly up to fill the inter-tray spacing, downcomer liquid level rises visibly inside each downcomer apron, and entrained mist jets upward.
    - **Weeping (`weepRatio > 1.0`):** Instanced liquid droplets rain straight downward from beneath the sieve deck holes across the active area while the downcomer waterfall thins out.
  - **`FLOW` Mode + Eco Fallback:**
    - When `FLOW` is toggled on, show phase-distinct directional streamlines (upward amber/cyan vapor chevrons vs. downward blue/emerald liquid ribbons) + a compact DOM legend pill (`VAPOR ↑` · `LIQUID ↓` · `FEED q`).
    - When `lowPower` (`ECO ON`) is active, skip custom fBm fragment shaders and drive the exact same phase/q/flood/weep behavior through lightweight 1-draw-call `InstancedMesh` strips.

---

### Phase 4 — Gibbs v2 Hybrid Director Engine (Active Plant-Operating AI & Narrated Guide Mode)

**Goal:** Transform Gibbs from a reactive Q&A helper into an interactive plant operator that narrates aloud while focusing hardware, animating operating sliders smoothly, reading fresh solver + hydraulic results, and allowing instant voice barge-in.

#### 4.1 Files to Create & Update
- **Create `src/lib/arena/directorTypes.ts`:**
  - Reusable data contract (`DirectorChapterScript`, `DirectorBeat`) where each beat specifies:
    - `targetPartId` (any P&ID registry ID) + `viewMode` (`'callout' | 'ghost' | 'isolate'`)
    - `shellMode`, `colorMode`, `overlays` (`flowPath`, `heatPath`, `explode`)
    - Optional `inputPatch` (sliders animate smoothly during the beat)
    - `narrationTemplate: (ctx: { result, prevResult }) => string` so every spoken sentence reads **exact live deterministic thermodynamic & hydraulic telemetry** (`xD`, `xB`, `q`, `% Flood`, `ΔP`, `Qr`).
- **Create `src/lib/arena/useDirectorEngine.ts`:**
  - Portable React hook powering Play / Pause / Next Beat / Previous Beat / Replay, `onBeatChange`, synced live caption text, smooth slider animation, Web Speech playback (`gibbsVoice`) **outside daily Gemini/TTS quotas**, and clean pause/resume on user voice barge-in!
- **Create `src/data/distillation/director-scripts.ts`:**
  - Upgrade all 5 chapters in `guide-chapters.json` + add **Chapter 06: Tray Hydraulics — Flooding & Weeping Live** into rich 3–5 beat choreographed interactive plant tours (e.g., demonstrating feed preheating `E-101` → `FV-101` → `F-101` $q$ flash, or ramping reflux until `% Flood > 100%` and watching efficiency collapse).
- **Update `src/lib/distillation/gibbs.ts`:**
  - Inject the complete P&ID sub-component inventory (`FV-101`, `P-101`, `PI-102`, `SV-101`, etc.) and full hydrodynamic telemetry (`% Flood`, downcomer backup, weeping ratio, real $\Delta P$, `Ea`, regime).
  - Add/upgrade tools:
    - `focusSubComponent`: resolves any P&ID tag or alias (`"inlet valve"` → `feed_valve`), triggers dynamic close-up framing + 3D elbow callout + optional `ghost` or `isolate`.
    - `runChoreographedDemo`: accepts an ordered list of 2–4 beats (`targetPartId`, `shellMode`, `colorMode`, `inputPatch`, `beatNarration`) so live voice/chat requests like *"Walk me from the feed pump to the overhead distillate"* or *"Flood the column and explain what breaks"* execute as sequential narrated plant operations!
- **Update `src/components/lab/GuidePanel.tsx`, `src/components/lab/GibbsVoiceBar.tsx`, and `src/components/lab/DistillationLabArena.tsx`:**
  - Add **"Play Guided Lab"** transport bar (Play/Pause/Next/Replay + Beat progress indicator + Subtitle strip) in `GuidePanel.tsx`.
  - Clicking `TALK TO GIBBS` during a Guided Lab automatically pauses the Director, handles the user's live voice/text question with full context of the active beat, and shows a `"Resume Guided Lab"` chip afterward.

---

### Phase 5 — `E-100` Shell & Tube Heat Exchanger (Built on V2 Platform)

**Goal:** Promote `E-100` from roadmap preview to a full 5-zone live interactive lab reusing `EquipmentArenaShell`, `SpatialRegistry`, `SpatialCallout`, `Ghost/Isolate`, `flowShaders`, and `useDirectorEngine`.

#### 5.1 Files to Create & Update
- **Create `src/lib/heatExchanger/` (`schema.ts`, `solver.ts`, `hydraulics.ts`, `compare.ts`, `knowledge.ts`, `gibbs.ts`):**
  - Process pair: Hot Toluene/Hydrocarbon (shell-side, $T_{h,\text{in}} \approx 130\ ^\circ\text{C}$) cooled by Cooling Water (tube-side, $T_{c,\text{in}} \approx 25\ ^\circ\text{C}$).
  - Thermal engine: $\varepsilon$-NTU + LMTD ($F_t$ multi-pass correction), Gnielinski / Dittus–Boelter inside tubes, **Bell–Delaware** shell-side heat-transfer & $\Delta P$ with explicit baffle cross-flow and leakage/bypass factors ($J_c, J_l, J_b, J_r$), fouling resistance $R_f$, counter-current vs. co-current & 1-pass vs. 2-pass toggles, plus `scripts/validate-exchanger.ts` invariant & energy-balance tests.
- **Create `src/data/heat-exchanger/` (`components.json`, `provenance.json`, `guide-chapters.json`, `director-scripts.ts`, `autopsy-cases.json`, `quiz-items.json`):**
  - 4 Autopsy cases: *Severe Tube Fouling ($R_f$)*, *Baffle Spacing / Bypass Error*, *Plugged Tube Pass*, and *Reversed Co-Current Piping*.
- **Upgrade `src/components/three/models/_v2/ShellAndTube.tsx`:**
  - Register full P&ID spatial targets (`nozzles`, `bundle`, `baffles`, `bonnet`, `tubesheet_front`, `bolts`, `saddles`, inlet/outlet tags).
  - Drive axial thermal colormap along copper tubes & shell, zig-zag cross-flow animation around the 6 segmental baffles + bypass leakage streams, visible crusty fouling scale thickness on tubes scaled by $R_f$, 3-stage CAD teardown, and soft ghosting.
- **Create `src/components/heatExchanger/` (`HeatExchangerLabArena.tsx`, `AxialTempChart.tsx`, `HeatExchangerWorkbench.tsx`):**
  - Render inside `<EquipmentArenaShell>` with `Axial $T(z)$ + Thermal Resistance Breakdown` ($1/h_i$, $R_{\text{wall}}$, $R_f$, $1/h_o$) SVG chart.
- **Wire Routes & Registry:**
  - Register `'shell-and-tube'` in `src/components/three/ModelStage.tsx`, update `src/lib/arena/equipmentRegistry.ts` (`status: 'live'`, `availableInLab: true`), update `src/app/lab/[equipment]/page.tsx`, and wire equipment routing in `/api/tutor`.

---

## 5. How to Start in a New Conversation

Open a fresh conversation and paste:

> *"Read `docs/v2-master-plan.md` and `docs/arena-blueprint.md`, verify `git status`, and let's begin implementing **Phase 1 (Universal Spatial Grounding Engine & UX Discoverability)** while keeping every 60 FPS performance invariant intact."*
