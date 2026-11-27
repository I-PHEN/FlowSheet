'use client';

/**
 * ShellAndTube — industrial TEMA-AES procedural shell-and-tube heat exchanger.
 *
 * Upgraded with:
 * - Procedural brushed stainless steel normal/roughness maps & cast-iron saddles
 * - Instanced copper tube bundle + machined tubesheets + 6 segmental baffles
 * - Bolted channel bonnet with spiral-wound gasket & instanced hex bolts
 * - Welded nozzle reinforcement pads & raised-face flanges (green = shell, red = tube)
 * - Three shell modes: Assembled, Cutaway (solid machined rims), and Borosilicate Glass
 * - 4 camera presets + 5 educational hotspot pins
 */

import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { type ThreeEvent, useFrame } from '@react-three/fiber';
import { createIndustrialMaterialSet } from '@/lib/three/pbr';
import { useSafeDispose } from '@/lib/three/useDispose';
import type { CameraPreset, EquipmentPart3D, ShellMode } from '@/lib/three/types';

// ---- design constants (metres) --------------------------------------------
const SHELL_R = 0.30;
const SHELL_HALF = 1.30;
const AXIS_Y = 0.56;
const CHANNEL_R = 0.31;
const FLANGE_R = 0.40;
const TUBE_R = 0.012;
const TUBE_FIELD_R = 0.258;
const TUBE_PITCH = 0.037;
const BAFFLE_R = 0.285;
const BAFFLE_N = 6;
const SHEET_HALF = SHELL_HALF - 0.075;
const SEG_HALF = 0.42;
const CUT_A = 0.42;

export const SHELL_AND_TUBE_DIMS: [number, number, number] = [0.82, 1.08, 3.24];

export const SHELL_AND_TUBE_PRESETS: CameraPreset[] = [
  {
    id: 'overview',
    label: 'Overview',
    position: [2.85, 1.75, 2.95],
    target: [0, 0.54, 0],
    fov: 35,
  },
  {
    id: 'bundle',
    label: 'Tube Bundle',
    position: [1.85, 1.35, 0.35],
    target: [0, 0.55, 0],
    fov: 32,
  },
  {
    id: 'channel',
    label: 'Channel & Bolts',
    position: [1.35, 1.15, 2.25],
    target: [0, 0.56, 1.25],
    fov: 32,
  },
  {
    id: 'baffles',
    label: 'Segmental Baffles',
    position: [-1.55, 1.45, 0.95],
    target: [0, 0.56, -0.1],
    fov: 32,
  },
];

export const SHELL_AND_TUBE_PARTS: EquipmentPart3D[] = [
  {
    id: 'bundle',
    tag: 'E-100 · TUBE BUNDLE',
    title: 'Copper Tube Bundle & Tubesheets',
    summary: 'Parallel tubes maximize heat-transfer area inside the shell without mixing streams.',
    detail:
      'Triangular tube pitch packs ~15% more surface area into the same shell diameter than square pitch. Both ends roll into drilled tubesheets that isolate shell and tube fluids.',
    equation: 'Q = U · A · ΔT_lm',
    presetId: 'bundle',
  },
  {
    id: 'baffles',
    tag: 'E-100 · BAFFLES',
    title: 'Segmental Baffles',
    summary: 'Alternating baffle cuts drive vigorous cross-flow over the copper tubes.',
    detail:
      'By routing shell fluid up and down perpendicular to the bundle, baffles prevent stagnant bypass and sharply raise the convective heat-transfer coefficient h.',
    equation: 'ΔT_lm = (ΔT_1 − ΔT_2) / ln(ΔT_1 / ΔT_2)',
    presetId: 'baffles',
  },
  {
    id: 'bonnet',
    tag: 'E-100 · CHANNEL',
    title: 'Bolted Channel Head & Gasket',
    summary: 'Removable bolted bonnet distributes tube-side fluid and permits mechanical cleaning.',
    detail:
      'Unbolting the 18 perimeter studs exposes the front tubesheet face so operators can hydro-jet or brush fouled tubes during plant turnarounds.',
    equation: 'N_tubes · u_tube = 4·V̇ / (π·D_i²)',
    presetId: 'channel',
  },
  {
    id: 'nozzles',
    tag: 'E-100 · SHELL & NOZZLES',
    title: 'Shell (Green) & Tube (Red) Nozzles',
    summary: 'Counter-current raised-face flanged nozzles connect shell and tube process headers.',
    detail:
      'Counter-current arrangement maximizes driving force ΔT across the entire exchanger length compared with co-current flow.',
    equation: 'Q = ṁ · C_p · (T_out − T_in)',
    presetId: 'overview',
  },
];

function zCylinder(
  rTop: number,
  rBottom: number,
  length: number,
  seg = 48,
  open = false,
  thetaStart?: number,
  thetaLength?: number,
) {
  const g = new THREE.CylinderGeometry(rTop, rBottom, length, seg, 1, open, thetaStart, thetaLength);
  g.rotateX(Math.PI / 2);
  return g;
}

function dishGeo(r: number, depth: number, barrel: number, dir: 1 | -1) {
  const pts: THREE.Vector2[] = [new THREE.Vector2(r, 0)];
  const steps = 22;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    pts.push(
      new THREE.Vector2(
        r * Math.cos((t * Math.PI) / 2),
        dir * (barrel + depth * Math.sin((t * Math.PI) / 2)),
      ),
    );
  }
  const g = new THREE.LatheGeometry(pts, 48);
  g.rotateX(Math.PI / 2);
  return g;
}

function Nozzle({
  mats,
  z,
  baseY,
  up,
  body = 0.17,
  color,
}: {
  mats: ReturnType<typeof createIndustrialMaterialSet>;
  z: number;
  baseY: number;
  up: boolean;
  body?: number;
  color: 'green' | 'red';
}) {
  const mat = color === 'green' ? mats.feedGreen : mats.valveRed;
  const dir = up ? 1 : -1;
  const bodyR = 0.054;
  const flangeR = 0.098;
  const cy = baseY + (dir * body) / 2;
  const fy = baseY + dir * body;
  return (
    <group position={[0, 0, z]}>
      {/* welded reinforcement pad */}
      <mesh position={[0, baseY + dir * 0.006, 0]} material={mats.flangeSteel} castShadow>
        <cylinderGeometry args={[bodyR * 1.65, bodyR * 1.75, 0.02, 24]} />
      </mesh>
      <mesh position={[0, cy, 0]} material={mat} castShadow>
        <cylinderGeometry args={[bodyR, bodyR, body, 28]} />
      </mesh>
      <mesh position={[0, fy + dir * 0.016, 0]} material={mats.flangeSteel} castShadow>
        <cylinderGeometry args={[flangeR, flangeR, 0.032, 32]} />
      </mesh>
      <mesh position={[0, fy + dir * 0.036, 0]} material={mats.flangeSteel}>
        <cylinderGeometry args={[0.072, 0.072, 0.012, 32]} />
      </mesh>
    </group>
  );
}

function TubeBundle({ mats }: { mats: ReturnType<typeof createIndustrialMaterialSet> }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const len = SHEET_HALF * 2 - 0.04;
  const geo = useMemo(() => zCylinder(TUBE_R, TUBE_R, len, 12), [len]);
  useSafeDispose(geo, (g) => g.dispose());

  const spots = useMemo(() => {
    const out: Array<[number, number]> = [];
    const rows = Math.ceil(TUBE_FIELD_R / (TUBE_PITCH * 0.866));
    for (let r = -rows; r <= rows; r++) {
      const y = r * TUBE_PITCH * 0.866;
      const off = r % 2 === 0 ? 0 : TUBE_PITCH / 2;
      const cols = Math.ceil((TUBE_FIELD_R + 0.02) / TUBE_PITCH);
      for (let c = -cols; c <= cols; c++) {
        const x = c * TUBE_PITCH + off;
        if (x * x + y * y <= TUBE_FIELD_R * TUBE_FIELD_R) out.push([x, y]);
      }
    }
    return out;
  }, []);

  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const mat4 = new THREE.Matrix4();
    spots.forEach(([x, y], i) => {
      mat4.makeTranslation(x, AXIS_Y + y, 0);
      m.setMatrixAt(i, mat4);
    });
    m.instanceMatrix.needsUpdate = true;
  }, [spots]);

  return <instancedMesh ref={ref} args={[geo, mats.copperTube, spots.length]} castShadow receiveShadow />;
}

function Baffle({
  mats,
  z,
  flip,
}: {
  mats: ReturnType<typeof createIndustrialMaterialSet>;
  z: number;
  flip: boolean;
}) {
  const geo = useMemo(() => {
    const chord = 0.135;
    const a = Math.asin(chord / BAFFLE_R);
    const s = new THREE.Shape();
    s.absarc(0, 0, BAFFLE_R, a, -(Math.PI + a), true);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: false });
    g.translate(0, 0, -0.006);
    return g;
  }, []);
  useSafeDispose(geo, (g) => g.dispose());

  return (
    <mesh
      geometry={geo}
      material={mats.flangeSteel}
      position={[0, AXIS_Y, z]}
      rotation={flip ? [0, 0, Math.PI] : [0, 0, 0]}
      castShadow
    />
  );
}

function Saddle({
  mats,
  z,
}: {
  mats: ReturnType<typeof createIndustrialMaterialSet>;
  z: number;
}) {
  const geo = useMemo(() => {
    const cradleR = SHELL_R + 0.018;
    const halfW = 0.26;
    const yTop = AXIS_Y - Math.sqrt(cradleR * cradleR - halfW * halfW);
    const aStart = Math.atan2(yTop - AXIS_Y, -halfW);
    const aEnd = Math.atan2(yTop - AXIS_Y, halfW);
    const s = new THREE.Shape();
    s.moveTo(-halfW, 0);
    s.lineTo(-halfW, yTop);
    s.absarc(0, AXIS_Y, cradleR, aStart, aEnd, false);
    s.lineTo(halfW, 0);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.105, bevelEnabled: false });
    g.translate(0, 0, -0.0525);
    g.rotateY(Math.PI / 2);
    return g;
  }, []);
  useSafeDispose(geo, (g) => g.dispose());

  return (
    <group position={[0, 0, z]}>
      <mesh geometry={geo} material={mats.castIron} castShadow receiveShadow />
      <mesh position={[0, 0.014, 0]} material={mats.castIron} receiveShadow>
        <boxGeometry args={[0.58, 0.028, 0.19]} />
      </mesh>
    </group>
  );
}

function HxHighlightRing({ activeId }: { activeId: string | null | undefined }) {
  const ringRef = useRef<THREE.Mesh>(null);
  const ringMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#f59e0b',
        emissive: '#f59e0b',
        emissiveIntensity: 0.9,
        roughness: 0.25,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      }),
    [],
  );
  useSafeDispose(ringMat, (m) => m.dispose());

  useFrame((state) => {
    const m = ringRef.current;
    if (!m || !activeId) return;
    const s = 1 + 0.035 * Math.sin(state.clock.getElapsedTime() * 4.2);
    m.scale.set(s, s, 1);
  });

  if (!activeId) return null;

  let pos: [number, number, number] = [0, AXIS_Y, 0];
  let rot: [number, number, number] = [0, 0, 0];
  let r = SHELL_R + 0.1;

  if (activeId === 'bundle') {
    pos = [0, AXIS_Y, 0];
    rot = [0, 0, 0];
    r = SHELL_R + 0.08;
  } else if (activeId === 'baffles') {
    pos = [0, AXIS_Y, -0.25];
    rot = [0, 0, 0];
    r = SHELL_R + 0.06;
  } else if (activeId === 'bonnet') {
    pos = [0, AXIS_Y, SHELL_HALF + 0.02];
    rot = [0, 0, 0];
    r = FLANGE_R + 0.08;
  } else if (activeId === 'nozzles') {
    pos = [0, AXIS_Y + SHELL_R + 0.16, SHELL_HALF - 0.55];
    rot = [Math.PI / 2, 0, 0];
    r = 0.16;
  }

  return (
    <mesh ref={ringRef} position={pos} rotation={rot} material={ringMat}>
      <torusGeometry args={[r, 0.014, 10, 44]} />
    </mesh>
  );
}

export function ShellAndTubeModel({
  shellMode,
  cutaway = false,
  dark = false,
  selectedPartId = null,
  highlightedPartId = null,
  onPartSelect,
  onPartHover,
}: {
  shellMode?: ShellMode;
  cutaway?: boolean;
  dark?: boolean;
  selectedPartId?: string | null;
  highlightedPartId?: string | null;
  onPartSelect?: (partId: string | null) => void;
  onPartHover?: (part: { id: string; label: string } | null) => void;
}) {
  const mode: ShellMode = shellMode ?? (cutaway ? 'cutaway' : 'assembled');
  const mats = useMemo(() => createIndustrialMaterialSet(dark), [dark]);
  useSafeDispose(mats, (m) => m.dispose());

  const shellGeo = useMemo(() => zCylinder(SHELL_R, SHELL_R, SHELL_HALF * 2, 64, true), []);
  const fullSegGeo = useMemo(() => zCylinder(SHELL_R, SHELL_R, SEG_HALF * 2, 48, true), []);
  const sectionGeo = useMemo(
    () =>
      zCylinder(
        SHELL_R,
        SHELL_R,
        (SHELL_HALF - SEG_HALF) * 2,
        64,
        true,
        -Math.PI / 2 - CUT_A,
        Math.PI + 2 * CUT_A,
      ),
    [],
  );
  const glassMidGeo = useMemo(() => zCylinder(SHELL_R, SHELL_R, (SHELL_HALF - SEG_HALF) * 2, 64, true), []);
  const sheetGeo = useMemo(() => zCylinder(SHELL_R + 0.008, SHELL_R + 0.008, 0.055, 48), []);
  const flangeGeo = useMemo(() => zCylinder(FLANGE_R, FLANGE_R, 0.09, 56), []);
  const gasketGeo = useMemo(() => zCylinder(FLANGE_R * 0.88, FLANGE_R * 0.88, 0.008, 48), []);
  const boltGeo = useMemo(() => zCylinder(0.013, 0.013, 0.155, 6), []);
  const frontDish = useMemo(() => dishGeo(CHANNEL_R, 0.24, 0.15, 1), []);
  const rearDish = useMemo(() => dishGeo(SHELL_R, 0.24, 0, -1), []);

  useSafeDispose(shellGeo, (g) => g.dispose());
  useSafeDispose(fullSegGeo, (g) => g.dispose());
  useSafeDispose(sectionGeo, (g) => g.dispose());
  useSafeDispose(glassMidGeo, (g) => g.dispose());
  useSafeDispose(sheetGeo, (g) => g.dispose());
  useSafeDispose(flangeGeo, (g) => g.dispose());
  useSafeDispose(gasketGeo, (g) => g.dispose());
  useSafeDispose(boltGeo, (g) => g.dispose());
  useSafeDispose(frontDish, (g) => g.dispose());
  useSafeDispose(rearDish, (g) => g.dispose());

  const boltRef = useRef<THREE.InstancedMesh>(null);
  const BOLT_N = 18;
  useLayoutEffect(() => {
    const m = boltRef.current;
    if (!m) return;
    const mat4 = new THREE.Matrix4();
    for (let i = 0; i < BOLT_N; i++) {
      const a = (i / BOLT_N) * Math.PI * 2;
      mat4.makeTranslation(Math.cos(a) * 0.352, Math.sin(a) * 0.352, -0.045);
      m.setMatrixAt(i, mat4);
    }
    m.instanceMatrix.needsUpdate = true;
  }, []);

  const rimX = SHELL_R * Math.cos(CUT_A);
  const rimY = AXIS_Y + SHELL_R * Math.sin(CUT_A);
  const bandLen = (SHELL_HALF - SEG_HALF) * 2;

  const partBind = (id: string, label: string) => ({
    onClick: (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      onPartSelect?.(selectedPartId === id ? null : id);
    },
    onPointerOver: (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      onPartHover?.({ id, label });
    },
    onPointerOut: (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      onPartHover?.(null);
    },
  });

  const activeHighlight = highlightedPartId ?? selectedPartId;

  return (
    <group>
      {/* shell & nozzles (Clickable: nozzles) */}
      <group {...partBind('nozzles', 'Shell & Flanged Nozzles')}>
        {mode === 'cutaway' && (
          <>
            <mesh geometry={fullSegGeo} material={mats.stainlessShell} position={[0, AXIS_Y, SHELL_HALF - SEG_HALF]} castShadow receiveShadow />
            <mesh geometry={fullSegGeo} material={mats.stainlessShell} position={[0, AXIS_Y, -(SHELL_HALF - SEG_HALF)]} castShadow receiveShadow />
            <mesh geometry={sectionGeo} material={mats.stainlessCutInner} position={[0, AXIS_Y, 0]} castShadow receiveShadow />
            {[-1, 1].map((s) => (
              <mesh key={s} material={mats.stainlessMachinedRim} position={[s * rimX, rimY, 0]} castShadow>
                <boxGeometry args={[0.03, 0.068, bandLen]} />
              </mesh>
            ))}
          </>
        )}
        {mode === 'glass' && (
          <>
            <mesh geometry={fullSegGeo} material={mats.stainlessShell} position={[0, AXIS_Y, SHELL_HALF - SEG_HALF]} castShadow />
            <mesh geometry={fullSegGeo} material={mats.stainlessShell} position={[0, AXIS_Y, -(SHELL_HALF - SEG_HALF)]} castShadow />
            <mesh geometry={glassMidGeo} material={mats.glassShell} position={[0, AXIS_Y, 0]} renderOrder={5} />
          </>
        )}
        {mode === 'assembled' && (
          <mesh geometry={shellGeo} material={mats.stainlessShell} position={[0, AXIS_Y, 0]} castShadow receiveShadow />
        )}

        {/* girth weld seam rings */}
        {[-0.46, 0.46].map((z, idx) => (
          <mesh key={idx} position={[0, AXIS_Y, z]} material={mats.flangeSteel} castShadow>
            <torusGeometry args={[SHELL_R + 0.008, 0.011, 10, 48]} />
          </mesh>
        ))}

        {/* color-coded flanged nozzles */}
        <Nozzle mats={mats} z={SHELL_HALF - 0.55} baseY={AXIS_Y + SHELL_R} up color="green" />
        <Nozzle mats={mats} z={-(SHELL_HALF - 0.55)} baseY={AXIS_Y + SHELL_R} up color="green" />
        <Nozzle mats={mats} z={SHELL_HALF + 0.10} baseY={AXIS_Y - CHANNEL_R} up={false} body={0.09} color="red" />
        <Nozzle mats={mats} z={-(SHELL_HALF + 0.09)} baseY={AXIS_Y + SHELL_R - 0.06} up color="red" />

        {/* saddles resting at y = 0 */}
        <Saddle mats={mats} z={0.78} />
        <Saddle mats={mats} z={-0.78} />

        {/* lifting lug (assembled & glass) */}
        {mode !== 'cutaway' && (
          <group position={[0, AXIS_Y + SHELL_R + 0.055, 0.42]}>
            <mesh material={mats.carbonSteelDark} castShadow>
              <boxGeometry args={[0.014, 0.13, 0.09]} />
            </mesh>
            <mesh material={mats.carbonSteelDark} position={[0, 0.03, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.02, 0.02, 0.05, 16]} />
            </mesh>
          </group>
        )}

        {/* brass ASME nameplate */}
        <mesh material={mats.brass} position={[SHELL_R + 0.006, AXIS_Y - 0.04, -0.15]}>
          <boxGeometry args={[0.008, 0.10, 0.16]} />
        </mesh>
      </group>

      {/* tubesheets + copper tube bundle (Clickable: bundle) */}
      <group {...partBind('bundle', 'Copper Tube Bundle & Tubesheets')}>
        <mesh geometry={sheetGeo} material={mats.flangeSteel} position={[0, AXIS_Y, SHEET_HALF]} castShadow />
        <mesh geometry={sheetGeo} material={mats.flangeSteel} position={[0, AXIS_Y, -SHEET_HALF]} castShadow />
        <TubeBundle mats={mats} />
      </group>

      {/* segmental baffles (Clickable: baffles) */}
      <group {...partBind('baffles', 'Segmental Baffles')}>
        {Array.from({ length: BAFFLE_N }, (_, i) => {
          const z = -SHEET_HALF + 0.32 + (i * (SHEET_HALF * 2 - 0.64)) / (BAFFLE_N - 1);
          return <Baffle key={i} mats={mats} z={z} flip={i % 2 === 1} />;
        })}
      </group>

      {/* front bolted channel bonnet + rear dished head (Clickable: bonnet) */}
      <group {...partBind('bonnet', 'Bolted Channel Bonnet')}>
        <group position={[0, AXIS_Y, SHELL_HALF]}>
          <mesh geometry={frontDish} material={mats.stainlessShell} castShadow />
          <mesh geometry={flangeGeo} material={mats.flangeSteel} position={[0, 0, -0.045]} castShadow />
          <mesh geometry={gasketGeo} material={mats.gasketDark} position={[0, 0, -0.092]} />
          <instancedMesh ref={boltRef} args={[boltGeo, mats.boltSteel, BOLT_N]} castShadow />
        </group>
        <mesh geometry={rearDish} material={mats.stainlessShell} position={[0, AXIS_Y, -SHELL_HALF]} castShadow />
      </group>

      <HxHighlightRing activeId={activeHighlight} />
    </group>
  );
}
