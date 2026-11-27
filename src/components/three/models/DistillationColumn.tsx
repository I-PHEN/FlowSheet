'use client';

/**
 * DistillationColumn — museum-grade procedural 3D Distillation Assembly.
 *
 * Includes:
 * - Hero 14-tray fractionating tower T-101 (anchor chairs, skirt, dished heads,
 *   bolted section flanges, 3 manways, C-arc grating platforms & caged ladder,
 *   machined cutaway rims or borosilicate glass sections, live perforated sieve
 *   trays, downcomers, seal pans, animated vapor bubbles, movable feed stage)
 * - Structural steel pipe rack supporting Overhead Condenser E-102 (exposed
 *   copper tube bundle + baffles + CW valves) & Reflux Drum V-101 (sight-glass,
 *   internal condensate level, centrifugal reflux pump + return valve)
 * - TEMA-K Kettle Reboiler E-103 (eccentric conical vapor dome, internal copper
 *   U-tube hairpin bundle, overflow weir, steam channel bolts, sight-glass,
 *   large-bore boilup vapor return pipe)
 */

import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { type ThreeEvent, useFrame } from '@react-three/fiber';
import { colorComposition, colorTemperature } from '@/lib/flowsheet/colormaps';
import { createIndustrialMaterialSet } from '@/lib/three/pbr';
import { useSafeDispose } from '@/lib/three/useDispose';
import {
  BoltedFlangeRing,
  buildFilletedPipeGeo,
  FlangedPipe,
  HandwheelValve,
  PressureGauge,
  SightGlass,
} from '@/lib/three/pipeBuilder';
import type {
  CameraPreset,
  ColorMode3D,
  Distill3dState,
  EquipmentPart3D,
  ShellMode,
} from '@/lib/three/types';

// ---- design geometry constants (metres) ------------------------------------
const SHELL_R = 0.48;
const SKIRT_H = 0.85;
const TRAY_START_Y = 1.32;
const TRAY_TOP_Y = 4.72;
const TOWER_TOP_Y = 5.12;
const DISH_H = 0.34;

const RACK_X = 1.78;
const COND_Y = 4.46;
const DRUM_Y = 3.24;
const REB_Y = 0.66;
const FLANGE_YS = [1.12, 2.38, 3.65, 4.92] as const;

export const DISTILLATION_COLUMN_DIMS: [number, number, number] = [3.15, 5.85, 1.85];

export function getDistillationPresets(feedStage = 7, stages = 14): CameraPreset[] {
  const n = Math.max(4, Math.min(24, Math.round(stages)));
  const nf = Math.max(2, Math.min(n - 1, Math.round(feedStage)));
  const feedFrac = (nf - 1) / Math.max(1, n - 1);
  const feedY = TRAY_TOP_Y - feedFrac * (TRAY_TOP_Y - TRAY_START_Y);

  return [
    {
      id: 'overview',
      label: 'Overview',
      position: [1.35, 3.15, 7.6],
      target: [0.78, 2.75, 0],
      fov: 35,
    },
    {
      id: 'trays',
      label: 'Tray Close-Up',
      position: [0.35, 3.15, 2.35],
      target: [0, 3.05, 0],
      fov: 32,
    },
    {
      id: 'feed',
      label: 'Feed Stage',
      position: [-1.1, feedY + 0.12, 2.05],
      target: [-0.08, feedY, 0],
      fov: 32,
    },
    {
      id: 'condenser',
      label: 'Condenser & Reflux',
      position: [2.2, 4.15, 3.55],
      target: [1.35, 3.85, 0],
      fov: 34,
    },
    {
      id: 'reboiler',
      label: 'Kettle Reboiler',
      position: [1.62, 1.05, 2.95],
      target: [1.38, 0.72, 0],
      fov: 33,
    },
  ];
}

const MAX_TRAYS = 20;

export const DISTILLATION_PARTS: EquipmentPart3D[] = [
  {
    id: 'trays',
    tag: 'T-101 · TRAYS',
    title: 'Perforated Sieve Trays & Downcomers',
    summary: 'Vapor bubbles up through sieve holes across descending liquid held by outlet weirs.',
    detail:
      'Each equilibrium stage repeatedly flashes the mixture: rising vapor strips light benzene from the tray pool while descending liquid condenses heavier toluene down through alternating downcomer aprons.',
    equation: 'y_n = α·x_n / [1 + (α − 1)·x_n]',
    presetId: 'trays',
  },
  {
    id: 'feed',
    tag: 'F-101 · FEED NOZZLE',
    title: 'Feed Nozzle & Thermal Quality (q)',
    summary: 'Preheated benzene–toluene enters via an internal sparger at the selected feed tray.',
    detail:
      'Thermal quality q = (H_V − H_F)/(H_V − H_L) splits feed between rectifying vapor and stripping liquid. Feeding off the optimal tray wastes stages and increases reboiler steam demand.',
    equation: 'q = (H_V − H_F) / (H_V − H_L)',
    presetId: 'feed',
  },
  {
    id: 'condenser',
    tag: 'E-102 · CONDENSER',
    title: 'Total Overhead Condenser',
    summary: 'Cooling water removes latent heat inside the copper tube bundle to liquefy overhead vapor.',
    detail:
      'Overhead vapor flows across segmental baffles outside the cooling-water copper tubes, rejecting heat duty Qc so the entire overhead becomes saturated liquid.',
    equation: 'Q_c = V · λ = (R + 1) · D · λ',
    presetId: 'condenser',
  },
  {
    id: 'drum',
    tag: 'V-101 · REFLUX DRUM',
    title: 'Reflux Drum & Split Ratio R',
    summary: 'Collects condensate and splits distillate product D from liquid reflux L returned to tray 1.',
    detail:
      'Raising reflux ratio R = L/D enriches internal liquid traffic, letting fewer trays reach the target purity at the expense of higher Qc and Qr.',
    equation: 'R = L / D,   y_R = [R/(R+1)]·x + x_D/(R+1)',
    presetId: 'condenser',
  },
  {
    id: 'reboiler',
    tag: 'E-103 · REBOILER',
    title: 'TEMA-K Kettle Reboiler',
    summary: 'Steam inside the hairpin U-tube bundle vaporizes bottoms liquid to supply rising boilup V̄.',
    detail:
      'The oversized conical kettle shell disengages boiling vapor from liquid; purified bottoms toluene overflows an internal weir plate as product B.',
    equation: 'Q_r = D·h_D + B·h_B + Q_c − F·h_F',
    presetId: 'reboiler',
  },
  {
    id: 'tower',
    tag: 'T-101 · VESSEL',
    title: 'Fractionating Column Shell & Skirt',
    summary: 'Dished pressure-vessel heads, bolted girth flanges, and skirt supporting 1.3–1.45 bar operation.',
    detail:
      'Pressure drop across the sieve stack puts the bottoms reboiler hotter (~121 °C) than the top condenser (~89 °C), establishing the axial composition and temperature gradient.',
    equation: 'N_min = ln[(x_D/(1−x_D))·((1−x_B)/x_B)] / ln(α)',
    presetId: 'overview',
  },
];

/** Elliptical dished head (LatheGeometry along Y). */
function buildDishGeo(r: number, depth: number, dir: 1 | -1) {
  const pts: THREE.Vector2[] = [new THREE.Vector2(0, dir * depth)];
  const steps = 24;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    pts.push(
      new THREE.Vector2(
        r * Math.sin((t * Math.PI) / 2),
        dir * depth * Math.cos((t * Math.PI) / 2),
      ),
    );
  }
  return new THREE.LatheGeometry(pts, 48);
}

/** Open-sided circular catwalk platform leaving +X corridor clear for piping. */
function CatwalkPlatform({
  y,
  mats,
}: {
  y: number;
  mats: ReturnType<typeof createIndustrialMaterialSet>;
}) {
  const rIn = SHELL_R + 0.02;
  const rOut = SHELL_R + 0.50;
  const railH = 0.62;
  // Leave -52° to +52° (+X) open for condenser/reflux piping corridor
  const thetaStart = Math.PI * 0.28;
  const thetaLen = Math.PI * 1.44;
  const postCount = 9;

  return (
    <group position={[0, y, 0]}>
      {/* bar grating ring deck */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} material={mats.gratingMat} castShadow receiveShadow>
        <ringGeometry args={[rIn, rOut, 40, 1, thetaStart, thetaLen]} />
      </mesh>
      {/* outer curb / toe board */}
      <mesh position={[0, 0.04, 0]} rotation={[Math.PI / 2, 0, -thetaStart]} material={mats.carbonSteelDark}>
        <torusGeometry args={[rOut, 0.018, 8, 40, thetaLen]} />
      </mesh>
      {/* top & mid safety yellow rails */}
      {[railH, railH * 0.52].map((rh, idx) => (
        <mesh
          key={idx}
          position={[0, rh, 0]}
          rotation={[Math.PI / 2, 0, -thetaStart]}
          material={mats.safetyYellow}
          castShadow
        >
          <torusGeometry args={[rOut, idx === 0 ? 0.014 : 0.011, 10, 40, thetaLen]} />
        </mesh>
      ))}
      {/* stanchion posts */}
      {Array.from({ length: postCount }).map((_, i) => {
        const a = thetaStart + (i / (postCount - 1)) * thetaLen;
        return (
          <mesh
            key={i}
            position={[Math.cos(a) * rOut, railH / 2, -Math.sin(a) * rOut]}
            material={mats.safetyYellow}
            castShadow
          >
            <cylinderGeometry args={[0.012, 0.012, railH, 8]} />
          </mesh>
        );
      })}
      {/* radial support brackets under deck */}
      {[0.12, 0.4, 0.68, 0.92].map((f, i) => {
        const a = thetaStart + f * thetaLen;
        const rMid = (rIn + rOut) / 2;
        return (
          <mesh
            key={i}
            position={[Math.cos(a) * rMid, -0.04, -Math.sin(a) * rMid]}
            rotation={[0, a, 0]}
            material={mats.carbonSteelDark}
          >
            <boxGeometry args={[rOut - rIn, 0.05, 0.035]} />
          </mesh>
        );
      })}
    </group>
  );
}

/** Bolted inspection manway with reinforcement collar & 10 bolts. */
function Manway({
  y,
  angle,
  mats,
}: {
  y: number;
  angle: number;
  mats: ReturnType<typeof createIndustrialMaterialSet>;
}) {
  const dir: [number, number, number] = [Math.cos(angle), 0, Math.sin(angle)];
  const dist = SHELL_R + 0.16;
  return (
    <group position={[0, y, 0]}>
      {/* reinforcement pad */}
      <mesh
        position={[Math.cos(angle) * (SHELL_R + 0.008), 0, Math.sin(angle) * (SHELL_R + 0.008)]}
        rotation={[0, -angle + Math.PI / 2, Math.PI / 2]}
        material={mats.flangeSteel}
      >
        <cylinderGeometry args={[0.21, 0.21, 0.025, 24]} />
      </mesh>
      <mesh
        position={[Math.cos(angle) * (SHELL_R + 0.09), 0, Math.sin(angle) * (SHELL_R + 0.09)]}
        rotation={[0, -angle + Math.PI / 2, Math.PI / 2]}
        material={mats.carbonSteelDark}
        castShadow
      >
        <cylinderGeometry args={[0.155, 0.155, 0.18, 24]} />
      </mesh>
      <BoltedFlangeRing
        position={[Math.cos(angle) * dist, 0, Math.sin(angle) * dist]}
        direction={dir}
        pipeRadius={0.145}
        boltCount={10}
        mats={mats}
      />
      {/* blind cover plate */}
      <mesh
        position={[Math.cos(angle) * (dist + 0.04), 0, Math.sin(angle) * (dist + 0.04)]}
        rotation={[0, -angle + Math.PI / 2, Math.PI / 2]}
        material={mats.flangeSteel}
        castShadow
      >
        <cylinderGeometry args={[0.25, 0.25, 0.028, 28]} />
      </mesh>
    </group>
  );
}

/** Horizontal TEMA-AES overhead condenser on steel rack with internal copper bundle. */
const OverheadCondenser = memo(function OverheadCondenser({
  shellMode,
  mats,
}: {
  shellMode: ShellMode;
  mats: ReturnType<typeof createIndustrialMaterialSet>;
}) {
  const shellR = 0.185;
  const len = 1.24;
  const tubeCount = 31;
  const tubeRef = useRef<THREE.InstancedMesh>(null);
  const tubeGeo = useMemo(() => {
    const g = new THREE.CylinderGeometry(0.010, 0.010, len - 0.14, 10);
    g.rotateX(Math.PI / 2);
    return g;
  }, [len]);
  useSafeDispose(tubeGeo, (g) => g.dispose());

  const tubeCoords = useMemo(() => {
    const pts: Array<[number, number]> = [];
    const pitch = 0.042;
    for (let r = -3; r <= 3; r++) {
      for (let c = -3; c <= 3; c++) {
        const x = c * pitch + (r % 2 ? pitch * 0.5 : 0);
        const y = r * pitch * 0.866;
        if (x * x + y * y <= 0.142 * 0.142 && pts.length < tubeCount) pts.push([x, y]);
      }
    }
    return pts;
  }, []);

  useLayoutEffect(() => {
    const m = tubeRef.current;
    if (!m) return;
    const mat4 = new THREE.Matrix4();
    tubeCoords.forEach(([x, y], i) => {
      mat4.makeTranslation(x, y, 0);
      m.setMatrixAt(i, mat4);
    });
    m.instanceMatrix.needsUpdate = true;
  }, [tubeCoords]);

  const cutAngle = Math.PI * 0.72;
  const dishFront = useMemo(() => {
    const g = buildDishGeo(shellR + 0.008, 0.16, 1);
    g.rotateX(Math.PI / 2);
    return g;
  }, [shellR]);
  const dishRear = useMemo(() => {
    const g = buildDishGeo(shellR, 0.15, -1);
    g.rotateX(Math.PI / 2);
    return g;
  }, [shellR]);
  useSafeDispose(dishFront, (g) => g.dispose());
  useSafeDispose(dishRear, (g) => g.dispose());

  return (
    <group position={[RACK_X, COND_Y, 0]}>
      {/* cradle saddles sitting on rack beam at y = -0.22 */}
      {[-0.36, 0.36].map((z, idx) => (
        <group key={idx} position={[0, -0.155, z]}>
          <mesh material={mats.castIron} castShadow receiveShadow>
            <boxGeometry args={[0.26, 0.11, 0.08]} />
          </mesh>
          <mesh position={[0, -0.058, 0]} material={mats.castIron}>
            <boxGeometry args={[0.32, 0.02, 0.12]} />
          </mesh>
        </group>
      ))}

      {/* shell (assembled / cutaway / glass) */}
      {shellMode === 'assembled' && (
        <mesh rotation={[Math.PI / 2, 0, 0]} material={mats.stainlessShell} castShadow receiveShadow>
          <cylinderGeometry args={[shellR, shellR, len, 36]} />
        </mesh>
      )}
      {shellMode === 'cutaway' && (
        <group>
          <mesh rotation={[Math.PI / 2, 0, Math.PI * 0.35]} material={mats.stainlessCutInner} castShadow>
            <cylinderGeometry args={[shellR, shellR, len, 36, 1, true, cutAngle / 2, Math.PI * 2 - cutAngle]} />
          </mesh>
          {/* solid cut rims */}
          {[0.35 * Math.PI + cutAngle / 2, 0.35 * Math.PI - cutAngle / 2].map((a, idx) => (
            <mesh
              key={idx}
              position={[Math.sin(a) * shellR, Math.cos(a) * shellR, 0]}
              rotation={[0, 0, -a]}
              material={mats.stainlessMachinedRim}
            >
              <boxGeometry args={[0.02, 0.016, len]} />
            </mesh>
          ))}
        </group>
      )}
      {shellMode === 'glass' && (
        <mesh rotation={[Math.PI / 2, 0, 0]} material={mats.glassShell} renderOrder={5}>
          <cylinderGeometry args={[shellR, shellR, len, 36, 1, true]} />
        </mesh>
      )}

      {/* tubesheets + copper tube bundle + 5 segmental baffles */}
      {[-len / 2 + 0.05, len / 2 - 0.05].map((z, idx) => (
        <mesh key={idx} position={[0, 0, z]} rotation={[Math.PI / 2, 0, 0]} material={mats.flangeSteel}>
          <cylinderGeometry args={[shellR - 0.004, shellR - 0.004, 0.032, 28]} />
        </mesh>
      ))}
      <instancedMesh ref={tubeRef} args={[tubeGeo, mats.copperTube, tubeCoords.length]} castShadow />
      {[-0.38, -0.19, 0, 0.19, 0.38].map((z, idx) => (
        <mesh key={idx} position={[0, idx % 2 === 0 ? -0.028 : 0.028, z]} rotation={[Math.PI / 2, 0, 0]} material={mats.flangeSteel}>
          <cylinderGeometry args={[shellR - 0.025, shellR - 0.025, 0.01, 24]} />
        </mesh>
      ))}

      {/* front bolted channel bonnet + rear dished head */}
      <mesh position={[0, 0, len / 2]} geometry={dishFront} material={mats.stainlessShell} castShadow />
      <BoltedFlangeRing position={[0, 0, len / 2 - 0.01]} direction={[0, 0, 1]} pipeRadius={shellR * 0.72} boltCount={14} mats={mats} />
      <mesh position={[0, 0, -len / 2]} geometry={dishRear} material={mats.stainlessShell} castShadow />

      {/* blue Cooling Water nozzles + valves on front channel */}
      <FlangedPipe
        points={[[0, -shellR - 0.24, len / 2 + 0.07], [0, -shellR * 0.6, len / 2 + 0.07]]}
        radius={0.026}
        material={mats.cwBlue}
        mats={mats}
        flangeEnd={false}
      />
      <FlangedPipe
        points={[[0, shellR * 0.6, len / 2 + 0.07], [0, shellR + 0.28, len / 2 + 0.07]]}
        radius={0.026}
        material={mats.cwBlue}
        mats={mats}
        flangeStart={false}
      />
      <HandwheelValve
        position={[0, -shellR - 0.15, len / 2 + 0.07]}
        flowDir={[0, 1, 0]}
        stemDir={[0, 0, 1]}
        pipeRadius={0.026}
        mats={mats}
      />
      <HandwheelValve
        position={[0, shellR + 0.18, len / 2 + 0.07]}
        flowDir={[0, 1, 0]}
        stemDir={[0, 0, 1]}
        pipeRadius={0.026}
        mats={mats}
      />
    </group>
  );
});

/** TEMA-K Kettle Reboiler E-103 broadside along X at x = 1.12..2.42, base at y = 0. */
const KettleReboiler = memo(function KettleReboiler({
  shellMode,
  poolMat,
  liquidHex,
  mats,
}: {
  shellMode: ShellMode;
  poolMat: THREE.MeshStandardMaterial;
  liquidHex: string;
  mats: ReturnType<typeof createIndustrialMaterialSet>;
}) {
  const neckR = 0.22;
  const domeR = 0.34;
  const xHead = 2.38;
  const xConeStart = 1.88;
  const xConeEnd = 1.66;
  const xRear = 1.08;
  const domeCy = REB_Y + 0.10; // eccentric upward expansion

  // Eccentric kettle profile along X (for intact & glass modes we combine cylindrical neck + eccentric cone + dome)
  const tubeGeo1 = useMemo(
    () => buildFilletedPipeGeo([[xHead - 0.04, REB_Y + 0.06, -0.06], [1.42, REB_Y + 0.06, -0.06], [1.42, REB_Y - 0.06, -0.06], [xHead - 0.04, REB_Y - 0.06, -0.06]], 0.013, 0.05, 32),
    [],
  );
  const tubeGeo2 = useMemo(
    () => buildFilletedPipeGeo([[xHead - 0.04, REB_Y + 0.07, 0.05], [1.38, REB_Y + 0.07, 0.05], [1.38, REB_Y - 0.07, 0.05], [xHead - 0.04, REB_Y - 0.07, 0.05]], 0.013, 0.05, 32),
    [],
  );
  const tubeGeo3 = useMemo(
    () => buildFilletedPipeGeo([[xHead - 0.04, REB_Y + 0.02, 0.0], [1.34, REB_Y + 0.02, 0.0], [1.34, REB_Y - 0.04, 0.0], [xHead - 0.04, REB_Y - 0.04, 0.0]], 0.013, 0.04, 32),
    [],
  );
  const rearDish = useMemo(() => {
    const g = buildDishGeo(domeR, 0.18, -1);
    g.rotateZ(-Math.PI / 2);
    return g;
  }, []);
  const frontDish = useMemo(() => {
    const g = buildDishGeo(neckR + 0.01, 0.16, 1);
    g.rotateZ(-Math.PI / 2);
    return g;
  }, []);
  useSafeDispose(tubeGeo1, (g) => g.dispose());
  useSafeDispose(tubeGeo2, (g) => g.dispose());
  useSafeDispose(tubeGeo3, (g) => g.dispose());
  useSafeDispose(rearDish, (g) => g.dispose());
  useSafeDispose(frontDish, (g) => g.dispose());

  const shellMat =
    shellMode === 'glass'
      ? mats.glassShell
      : shellMode === 'cutaway'
        ? mats.stainlessCutInner
        : mats.stainlessShell;

  const openCut = shellMode === 'cutaway';
  const thetaLen = openCut ? Math.PI * 1.28 : Math.PI * 2;
  const thetaStart = openCut ? Math.PI * 0.42 : 0;

  return (
    <group>
      {/* heavy cast iron saddles anchored at y = 0 */}
      {[1.30, 2.08].map((sx, idx) => (
        <group key={idx} position={[sx, 0, 0]}>
          <mesh position={[0, 0.02, 0]} material={mats.castIron} castShadow receiveShadow>
            <boxGeometry args={[0.16, 0.04, 0.56]} />
          </mesh>
          <mesh position={[0, (idx === 0 ? domeCy - domeR : REB_Y - neckR) / 2 + 0.04, 0]} material={mats.castIron} castShadow>
            <boxGeometry args={[0.10, (idx === 0 ? domeCy - domeR : REB_Y - neckR) + 0.06, 0.42]} />
          </mesh>
        </group>
      ))}

      {/* narrow tube-bundle entrance shell (x = 1.88..2.38) */}
      <mesh
        position={[(xConeStart + xHead) / 2, REB_Y, 0]}
        rotation={[0, 0, Math.PI / 2]}
        material={shellMat}
        castShadow={!openCut}
        renderOrder={shellMode === 'glass' ? 5 : 0}
      >
        <cylinderGeometry args={[neckR, neckR, xHead - xConeStart, 36, 1, shellMode !== 'assembled', thetaStart, thetaLen]} />
      </mesh>

      {/* eccentric conical expansion transition (x = 1.66..1.88) */}
      <mesh
        position={[(xConeEnd + xConeStart) / 2, (REB_Y + domeCy) / 2, 0]}
        rotation={[0, 0, Math.PI / 2]}
        material={shellMat}
        renderOrder={shellMode === 'glass' ? 5 : 0}
      >
        <cylinderGeometry args={[neckR, domeR, xConeStart - xConeEnd, 36, 1, shellMode !== 'assembled', thetaStart, thetaLen]} />
      </mesh>

      {/* wide horizontal vapor disengagement drum (x = 1.08..1.66) */}
      <mesh
        position={[(xRear + xConeEnd) / 2, domeCy, 0]}
        rotation={[0, 0, Math.PI / 2]}
        material={shellMat}
        castShadow={!openCut}
        renderOrder={shellMode === 'glass' ? 5 : 0}
      >
        <cylinderGeometry args={[domeR, domeR, xConeEnd - xRear, 40, 1, shellMode !== 'assembled', thetaStart, thetaLen]} />
      </mesh>

      {/* dished heads + front steam channel bolted flange */}
      <mesh position={[xRear, domeCy, 0]} geometry={rearDish} material={mats.stainlessShell} castShadow />
      <mesh position={[xHead, REB_Y, 0]} geometry={frontDish} material={mats.stainlessShell} castShadow />
      <BoltedFlangeRing position={[xHead - 0.01, REB_Y, 0]} direction={[1, 0, 0]} pipeRadius={neckR * 0.72} boltCount={14} mats={mats} />
      <mesh position={[xHead - 0.04, REB_Y, 0]} rotation={[0, 0, Math.PI / 2]} material={mats.flangeSteel}>
        <cylinderGeometry args={[neckR - 0.004, neckR - 0.004, 0.032, 28]} />
      </mesh>

      {/* internal copper U-tube hairpin bundle + tube supports + overflow weir */}
      <mesh geometry={tubeGeo1} material={mats.copperTube} castShadow />
      <mesh geometry={tubeGeo2} material={mats.copperTube} castShadow />
      <mesh geometry={tubeGeo3} material={mats.copperTube} castShadow />
      {[1.55, 1.85, 2.12].map((bx, idx) => (
        <mesh key={idx} position={[bx, REB_Y, 0]} rotation={[0, 0, Math.PI / 2]} material={mats.flangeSteel}>
          <cylinderGeometry args={[neckR * 0.82, neckR * 0.82, 0.012, 20]} />
        </mesh>
      ))}
      {/* internal weir plate */}
      <mesh position={[1.28, domeCy - domeR * 0.35, 0]} material={mats.flangeSteel}>
        <boxGeometry args={[0.016, domeR * 1.05, domeR * 1.4]} />
      </mesh>
      {/* boiling bottoms liquid pool */}
      <mesh position={[1.76, REB_Y - 0.04, 0]} rotation={[0, 0, Math.PI / 2]} material={poolMat}>
        <cylinderGeometry args={[neckR * 0.88, neckR * 0.88, 0.94, 24, 1, false, 0, Math.PI]} />
      </mesh>

      {/* amber steam inlet & condensate outlet + handwheel valve */}
      <FlangedPipe
        points={[[xHead + 0.08, REB_Y + neckR + 0.28, 0], [xHead + 0.08, REB_Y + neckR * 0.55, 0]]}
        radius={0.028}
        material={mats.steamAmber}
        mats={mats}
        flangeEnd={false}
      />
      <HandwheelValve
        position={[xHead + 0.08, REB_Y + neckR + 0.16, 0]}
        flowDir={[0, -1, 0]}
        stemDir={[0, 0, 1]}
        pipeRadius={0.028}
        mats={mats}
      />
      <FlangedPipe
        points={[[xHead + 0.08, REB_Y - neckR * 0.55, 0], [xHead + 0.08, 0.12, 0]]}
        radius={0.024}
        material={mats.steamAmber}
        mats={mats}
        flangeStart={false}
      />

      {/* armored bottoms level sight-glass */}
      <SightGlass
        position={[1.18, domeCy, domeR + 0.075]}
        height={0.34}
        level={0.62}
        liquidColor={liquidHex}
        mats={mats}
      />

      {/* large-bore boilup vapor return from kettle dome → lower tower */}
      <FlangedPipe
        points={[[1.46, domeCy + domeR - 0.02, 0], [1.46, 1.32, 0], [SHELL_R, 1.32, 0]]}
        radius={0.056}
        mats={mats}
        bendRadius={0.18}
      />

      {/* bottoms draw from tower sump → kettle */}
      <FlangedPipe
        points={[[0.22, 0.62, 0.28], [0.22, 0.42, 0.28], [1.45, 0.42, 0.28], [1.45, REB_Y - 0.14, 0.16]]}
        radius={0.034}
        mats={mats}
        bendRadius={0.11}
      />

      {/* bottoms product takeoff from kettle weir compartment */}
      <FlangedPipe
        points={[[1.18, domeCy - domeR + 0.02, 0], [1.18, 0.18, 0], [1.18, 0.18, 0.68]]}
        radius={0.028}
        material={mats.productEmerald}
        mats={mats}
        bendRadius={0.09}
      />
      <HandwheelValve
        position={[1.18, 0.18, 0.44]}
        flowDir={[0, 0, 1]}
        stemDir={[0, 1, 0]}
        pipeRadius={0.028}
        mats={mats}
      />
    </group>
  );
});

/** Subtle animated ring highlighting an inspected or Orion-focused assembly. */
function PartHighlightRing({
  activeId,
  feedY,
}: {
  activeId: string | null | undefined;
  feedY: number;
}) {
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
    const t = state.clock.getElapsedTime();
    const s = 1 + 0.035 * Math.sin(t * 4.2);
    m.scale.set(s, s, 1);
  });

  if (!activeId) return null;

  let pos: [number, number, number] = [0, 1.0, 0];
  let rot: [number, number, number] = [Math.PI / 2, 0, 0];
  let r = SHELL_R + 0.16;

  if (activeId === 'trays') {
    pos = [0, (TRAY_START_Y + TRAY_TOP_Y) / 2, 0];
    rot = [Math.PI / 2, 0, 0];
    r = SHELL_R + 0.16;
  } else if (activeId === 'feed') {
    pos = [-SHELL_R - 0.14, feedY, 0];
    rot = [0, Math.PI / 2, 0];
    r = 0.22;
  } else if (activeId === 'condenser') {
    pos = [RACK_X, COND_Y, 0];
    rot = [0, 0, 0];
    r = 0.34;
  } else if (activeId === 'drum') {
    pos = [RACK_X, DRUM_Y, 0];
    rot = [0, 0, 0];
    r = 0.34;
  } else if (activeId === 'reboiler') {
    pos = [1.72, REB_Y + 0.08, 0];
    rot = [0, Math.PI / 2, 0];
    r = 0.45;
  } else if (activeId === 'tower') {
    pos = [0, 1.12, 0];
    rot = [Math.PI / 2, 0, 0];
    r = SHELL_R + 0.22;
  }

  return (
    <mesh ref={ringRef} position={pos} rotation={rot} material={ringMat}>
      <torusGeometry args={[r, 0.018, 12, 48]} />
    </mesh>
  );
}

export function DistillationColumnModel({
  shellMode = 'cutaway',
  colorMode = 'composition',
  distillState,
  dark = false,
  selectedPartId = null,
  highlightedPartId = null,
  onPartSelect,
  onPartHover,
}: {
  shellMode?: ShellMode;
  colorMode?: ColorMode3D;
  distillState?: Distill3dState;
  dark?: boolean;
  selectedPartId?: string | null;
  highlightedPartId?: string | null;
  onPartSelect?: (partId: string | null) => void;
  onPartHover?: (part: { id: string; label: string } | null) => void;
}) {
  const mats = useMemo(() => createIndustrialMaterialSet(dark), [dark]);
  useSafeDispose(mats, (m) => m.dispose());

  // Pre-allocated pooled materials — ZERO runtime shader recompilations on slider drag!
  const pools = useMemo(() => {
    const trayLiquidMats = Array.from(
      { length: MAX_TRAYS },
      () =>
        new THREE.MeshStandardMaterial({
          color: '#3b82b6',
          roughness: 0.14,
          metalness: 0.04,
          transparent: true,
          opacity: 0.92,
          envMapIntensity: 1.25,
        }),
    );
    const trayFrothMats = Array.from(
      { length: MAX_TRAYS },
      () =>
        new THREE.MeshStandardMaterial({
          color: '#ffffff',
          emissive: '#3b82b6',
          emissiveIntensity: 0.18,
          roughness: 0.6,
          transparent: true,
          opacity: 0.32,
          depthWrite: false,
        }),
    );
    const trayCurtainMats = Array.from(
      { length: MAX_TRAYS },
      () =>
        new THREE.MeshStandardMaterial({
          color: '#3b82b6',
          roughness: 0.15,
          transparent: true,
          opacity: 0.74,
          depthWrite: false,
        }),
    );
    const sumpMat = new THREE.MeshStandardMaterial({
      color: '#2D6CDF',
      roughness: 0.16,
      metalness: 0.04,
      transparent: true,
      opacity: 0.9,
      envMapIntensity: 1.2,
    });
    const drumLiquidMat = new THREE.MeshStandardMaterial({
      color: '#E8A628',
      roughness: 0.14,
      metalness: 0.04,
      transparent: true,
      opacity: 0.86,
      envMapIntensity: 1.2,
    });
    const kettlePoolMat = new THREE.MeshStandardMaterial({
      color: '#2D6CDF',
      roughness: 0.14,
      metalness: 0.04,
      transparent: true,
      opacity: 0.86,
      envMapIntensity: 1.2,
    });
    const bubbleMat = new THREE.MeshStandardMaterial({
      color: '#f8fafc',
      emissive: '#ffffff',
      emissiveIntensity: 0.25,
      roughness: 0.15,
      transparent: true,
      opacity: 0.82,
    });
    return {
      trayLiquidMats,
      trayFrothMats,
      trayCurtainMats,
      sumpMat,
      drumLiquidMat,
      kettlePoolMat,
      bubbleMat,
    };
  }, []);

  useSafeDispose(pools, (p) => {
    p.trayLiquidMats.forEach((m) => m.dispose());
    p.trayFrothMats.forEach((m) => m.dispose());
    p.trayCurtainMats.forEach((m) => m.dispose());
    p.sumpMat.dispose();
    p.drumLiquidMat.dispose();
    p.kettlePoolMat.dispose();
    p.bubbleMat.dispose();
  });

  // Shared tray geometries allocated once for all N trays
  const trayGeos = useMemo(() => {
    const trayRingGeo = new THREE.TorusGeometry(SHELL_R - 0.015, 0.012, 8, 36);
    const sieveDeckGeo = new THREE.CylinderGeometry(SHELL_R - 0.022, SHELL_R - 0.022, 0.012, 36);
    const weirGeo = new THREE.BoxGeometry(0.012, 0.042, SHELL_R * 1.44);
    const apronUnitGeo = new THREE.BoxGeometry(0.012, 1, SHELL_R * 1.44);
    const liquidPoolGeo = new THREE.CylinderGeometry(SHELL_R - 0.04, SHELL_R - 0.04, 0.024, 32);
    const frothUnitGeo = new THREE.CylinderGeometry(SHELL_R - 0.05, SHELL_R - 0.05, 1, 28);
    const curtainUnitGeo = new THREE.BoxGeometry(0.022, 1, SHELL_R * 1.25);
    return {
      trayRingGeo,
      sieveDeckGeo,
      weirGeo,
      apronUnitGeo,
      liquidPoolGeo,
      frothUnitGeo,
      curtainUnitGeo,
    };
  }, []);

  useSafeDispose(trayGeos, (g) => {
    g.trayRingGeo.dispose();
    g.sieveDeckGeo.dispose();
    g.weirGeo.dispose();
    g.apronUnitGeo.dispose();
    g.liquidPoolGeo.dispose();
    g.frothUnitGeo.dispose();
    g.curtainUnitGeo.dispose();
  });

  const N = Math.max(6, Math.min(MAX_TRAYS, Math.round(distillState?.stages ?? 14)));
  const nf = Math.max(2, Math.min(N - 1, Math.round(distillState?.feedStage ?? 7)));
  const pinched = Boolean(distillState?.pinched);
  const vbar = distillState?.Vbar ?? 800;
  const refluxR = distillState?.reflux ?? 2.5;

  const traySpacing = (TRAY_TOP_Y - TRAY_START_Y) / Math.max(1, N - 1);
  const trayY = (idx: number) => TRAY_TOP_Y - idx * traySpacing;
  const feedY = trayY(nf - 1);

  // Stage colors from shared physics colormap
  const stageColors = useMemo(() => {
    const sx = distillState?.stageX;
    const st = distillState?.stageT;
    const tValsC = st && st.length > 0 ? st.map((t) => t - 273.15) : [];
    const tMin = tValsC.length ? Math.min(...tValsC) : 85;
    const tMax = tValsC.length ? Math.max(...tValsC) : 122;

    return Array.from({ length: N }, (_, i) => {
      if (colorMode === 'realistic') {
        const frac = 1 - i / Math.max(1, N - 1);
        const c = new THREE.Color('#3b82b6').lerp(new THREE.Color('#8ec5e8'), frac);
        return `#${c.getHexString()}`;
      }
      if (colorMode === 'temperature') {
        const tc =
          tValsC.length > 0
            ? tValsC[Math.min(tValsC.length - 1, Math.round((i / Math.max(1, N - 1)) * (tValsC.length - 1)))]
            : 88 + (i / Math.max(1, N - 1)) * 33;
        return colorTemperature(tc, tMin, tMax);
      }
      const x =
        sx && sx.length > 0
          ? sx[Math.min(sx.length - 1, Math.round((i / Math.max(1, N - 1)) * (sx.length - 1)))]
          : 0.96 - (i / Math.max(1, N - 1)) * 0.92;
      return colorComposition(x);
    });
  }, [N, colorMode, distillState]);

  const topHex = stageColors[0] ?? '#E8A628';
  const botHex = stageColors[stageColors.length - 1] ?? '#2D6CDF';

  // Imperatively update pooled materials when colors/pinch state change
  useEffect(() => {
    for (let i = 0; i < N; i++) {
      const hex = stageColors[i] ?? '#3b82b6';
      pools.trayLiquidMats[i].color.set(hex);
      pools.trayCurtainMats[i].color.set(hex);

      const frothMat = pools.trayFrothMats[i];
      frothMat.color.set(pinched ? '#f59e0b' : '#ffffff');
      frothMat.emissive.set(pinched ? '#b45309' : hex);
      frothMat.setValues({
        emissiveIntensity: pinched ? 0.35 : 0.18,
        opacity: pinched ? 0.55 : 0.32,
      });
    }
    pools.sumpMat.color.set(botHex);
    pools.drumLiquidMat.color.set(topHex);
    pools.kettlePoolMat.color.set(botHex);
    pools.bubbleMat.color.set(pinched ? '#fbbf24' : '#f8fafc');
    pools.bubbleMat.emissive.set(pinched ? '#d97706' : '#ffffff');
  }, [N, stageColors, pinched, topHex, botHex, pools]);

  const dishTop = useMemo(() => buildDishGeo(SHELL_R, DISH_H, 1), []);
  const dishBot = useMemo(() => buildDishGeo(SHELL_R, DISH_H, -1), []);
  useSafeDispose(dishTop, (g) => g.dispose());
  useSafeDispose(dishBot, (g) => g.dispose());

  const sectionBoltGeo = useMemo(() => new THREE.CylinderGeometry(0.011, 0.011, 0.072, 6), []);
  const bubbleGeo = useMemo(() => new THREE.SphereGeometry(0.012, 8, 6), []);
  useSafeDispose(sectionBoltGeo, (g) => g.dispose());
  useSafeDispose(bubbleGeo, (g) => g.dispose());

  // Shell section bolts (4 bolted flange rings × 20 bolts = 80 instances)
  const sectionBoltsRef = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = sectionBoltsRef.current;
    if (!m) return;
    const mat4 = new THREE.Matrix4();
    let idx = 0;
    const bR = SHELL_R + 0.075;
    for (const fy of FLANGE_YS) {
      for (let b = 0; b < 20; b++) {
        const a = (b / 20) * Math.PI * 2;
        mat4.makeTranslation(Math.cos(a) * bR, fy, Math.sin(a) * bR);
        m.setMatrixAt(idx++, mat4);
      }
    }
    m.instanceMatrix.needsUpdate = true;
  }, []);

  // Fixed-capacity rising vapor bubbles (MAX_TRAYS × 18 = 360 instances — never reallocates on slider N change)
  const BUBBLES_PER_TRAY = 18;
  const maxBubbleCount = MAX_TRAYS * BUBBLES_PER_TRAY;
  const bubbleRef = useRef<THREE.InstancedMesh>(null);
  const bubbleSeeds = useMemo(() => {
    const out: Array<{ tray: number; r: number; angle: number; speed: number; phase: number }> = [];
    for (let t = 0; t < MAX_TRAYS; t++) {
      for (let k = 0; k < BUBBLES_PER_TRAY; k++) {
        const s = ((t * 37 + k * 73 + 13) % 997) / 997;
        const s2 = ((t * 53 + k * 29 + 7) % 991) / 991;
        out.push({
          tray: t,
          r: (0.12 + s * 0.65) * (SHELL_R - 0.08),
          angle: s2 * Math.PI * 2,
          speed: 0.75 + s * 0.7,
          phase: (k / BUBBLES_PER_TRAY + s * 0.3) % 1,
        });
      }
    }
    return out;
  }, []);

  const liveParamsRef = useRef({ N, traySpacing, shellMode, pinched, vbar });
  useEffect(() => {
    liveParamsRef.current = { N, traySpacing, shellMode, pinched, vbar };
  }, [N, traySpacing, shellMode, pinched, vbar]);

  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame((state) => {
    const m = bubbleRef.current;
    if (!m) return;
    const p = liveParamsRef.current;
    const t = state.clock.getElapsedTime();
    const vaporDrive = p.pinched ? 0.12 : Math.max(0.25, Math.min(2.2, p.vbar / 550));
    const riseSpan = Math.min(0.16, p.traySpacing * 0.56);

    for (let i = 0; i < bubbleSeeds.length; i++) {
      const b = bubbleSeeds[i];
      if (b.tray >= p.N || p.shellMode === 'assembled') {
        dummy.scale.setScalar(0);
        dummy.updateMatrix();
        m.setMatrixAt(i, dummy.matrix);
        continue;
      }
      const baseTrayY = TRAY_TOP_Y - b.tray * p.traySpacing;
      const u = (t * b.speed * vaporDrive + b.phase) % 1;
      const y = baseTrayY + 0.015 + u * riseSpan;
      const wobble = Math.sin(t * 5 + i) * 0.014;
      const x = Math.cos(b.angle) * b.r + wobble;
      const z = Math.sin(b.angle) * b.r + Math.cos(t * 4 + i) * 0.012;
      const sc = Math.sin(u * Math.PI) * (p.pinched ? 0.65 : 1.0);
      dummy.position.set(x, y, z);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });

  // Cutaway opening centered facing front (+Z, skewed slightly toward +X): spans theta = -0.18*PI .. +0.52*PI
  const cutOpenAngle = Math.PI * 0.72;
  const cutOpenCenter = Math.PI * 0.14;
  const cylThetaStart = cutOpenCenter + cutOpenAngle / 2;
  const cylThetaLen = Math.PI * 2 - cutOpenAngle;
  const rimA1 = cylThetaStart;
  const rimA2 = cylThetaStart + cylThetaLen;

  const shellHeight = TOWER_TOP_Y - SKIRT_H;
  const shellMidY = (TOWER_TOP_Y + SKIRT_H) / 2;
  const frothH = pinched ? 0.055 : Math.min(0.08, 0.026 + (vbar / 1600) * 0.045);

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
      {/* ===================================================================
          1 & 2. VESSEL SHELL, SKIRT, FLANGES & MANWAYS (Clickable: tower)
      ==================================================================== */}
      <group {...partBind('tower', 'Column Vessel T-101')}>
        <mesh position={[0, 0.02, 0]} material={mats.castIron} receiveShadow>
          <cylinderGeometry args={[SHELL_R + 0.24, SHELL_R + 0.26, 0.04, 48]} />
        </mesh>
        <mesh position={[0, 0.062, 0]} material={mats.carbonSteelDark} castShadow receiveShadow>
          <cylinderGeometry args={[SHELL_R + 0.18, SHELL_R + 0.19, 0.045, 48]} />
        </mesh>
        {/* 12 welded anchor bolt chairs */}
        {Array.from({ length: 12 }).map((_, i) => {
          const a = (i / 12) * Math.PI * 2;
          const r = SHELL_R + 0.095;
          return (
            <group key={i} position={[Math.cos(a) * r, 0.13, Math.sin(a) * r]} rotation={[0, -a, 0]}>
              <mesh material={mats.carbonSteelDark} castShadow>
                <boxGeometry args={[0.10, 0.11, 0.075]} />
              </mesh>
              <mesh position={[0.02, 0.075, 0]} material={mats.boltSteel}>
                <cylinderGeometry args={[0.015, 0.015, 0.05, 6]} />
              </mesh>
            </group>
          );
        })}
        {/* skirt cylinder + access port */}
        <mesh position={[0, SKIRT_H / 2, 0]} material={mats.carbonSteelDark} castShadow receiveShadow>
          <cylinderGeometry args={[SHELL_R, SHELL_R, SKIRT_H, 48]} />
        </mesh>
        <mesh position={[0, SKIRT_H * 0.45, SHELL_R - 0.02]} rotation={[Math.PI / 2, 0, 0]} material={mats.castIron}>
          <cylinderGeometry args={[0.16, 0.16, 0.08, 24]} />
        </mesh>

        {/* bottom dished head */}
        <mesh position={[0, SKIRT_H, 0]} geometry={dishBot} material={mats.stainlessShell} castShadow />

        {/* MAIN VESSEL SHELL (Assembled / Cutaway / Glass) */}
        {shellMode === 'assembled' && (
          <mesh position={[0, shellMidY, 0]} material={mats.stainlessShell} castShadow receiveShadow>
            <cylinderGeometry args={[SHELL_R, SHELL_R, shellHeight, 48]} />
          </mesh>
        )}
        {shellMode === 'cutaway' && (
          <group>
            <mesh position={[0, shellMidY, 0]} material={mats.stainlessCutInner} castShadow receiveShadow>
              <cylinderGeometry
                args={[SHELL_R, SHELL_R, shellHeight, 48, 1, true, cylThetaStart, cylThetaLen]}
              />
            </mesh>
            {[rimA1, rimA2].map((a, idx) => (
              <mesh
                key={idx}
                position={[Math.sin(a) * (SHELL_R - 0.012), shellMidY, Math.cos(a) * (SHELL_R - 0.012)]}
                rotation={[0, a, 0]}
                material={mats.stainlessMachinedRim}
                castShadow
              >
                <boxGeometry args={[0.026, shellHeight, 0.042]} />
              </mesh>
            ))}
            {[SKIRT_H + 0.015, TOWER_TOP_Y - 0.015].map((ry, idx) => (
              <mesh
                key={idx}
                position={[0, ry, 0]}
                rotation={[Math.PI / 2, 0, Math.PI / 2 - cylThetaStart]}
                material={mats.stainlessMachinedRim}
              >
                <torusGeometry args={[SHELL_R - 0.012, 0.016, 10, 40, cylThetaLen]} />
              </mesh>
            ))}
          </group>
        )}
        {shellMode === 'glass' && (
          <mesh position={[0, shellMidY, 0]} material={mats.glassShell} renderOrder={5}>
            <cylinderGeometry args={[SHELL_R, SHELL_R, shellHeight, 48, 1, true]} />
          </mesh>
        )}

        {/* bolted stainless steel shell section flanges + gaskets + 80 hex bolts */}
        {FLANGE_YS.map((fy, idx) => (
          <group key={idx} position={[0, fy, 0]}>
            <mesh material={mats.flangeSteel} castShadow receiveShadow>
              <cylinderGeometry args={[SHELL_R + 0.11, SHELL_R + 0.11, 0.036, 48]} />
            </mesh>
            <mesh position={[0, 0.02, 0]} material={mats.gasketDark}>
              <cylinderGeometry args={[SHELL_R + 0.05, SHELL_R + 0.05, 0.006, 40]} />
            </mesh>
          </group>
        ))}
        <instancedMesh ref={sectionBoltsRef} args={[sectionBoltGeo, mats.boltSteel, FLANGE_YS.length * 20]} castShadow />

        {/* top dished head */}
        <mesh position={[0, TOWER_TOP_Y, 0]} geometry={dishTop} material={mats.stainlessShell} castShadow />

        {/* ASME nameplate & 3 bolted manways */}
        <mesh position={[-SHELL_R - 0.006, 1.52, 0.08]} rotation={[0, -Math.PI / 2, 0]} material={mats.brass}>
          <boxGeometry args={[0.18, 0.11, 0.01]} />
        </mesh>
        <Manway y={1.72} angle={Math.PI * 0.78} mats={mats} />
        <Manway y={3.18} angle={Math.PI * 0.78} mats={mats} />
        <Manway y={4.42} angle={Math.PI * 0.78} mats={mats} />

        {/* bottoms liquid sump pool */}
        <mesh position={[0, SKIRT_H + 0.08, 0]} material={pools.sumpMat}>
          <cylinderGeometry args={[SHELL_R - 0.04, SHELL_R - 0.14, 0.24, 32]} />
        </mesh>
      </group>

      {/* ===================================================================
          3. LIVE INTERNAL SIEVE TRAYS, FROTH, DOWNCOMERS & RISING BUBBLES
      ==================================================================== */}
      <group {...partBind('trays', 'Perforated Sieve Trays')}>
        {Array.from({ length: N }).map((_, i) => {
          const y = trayY(i);
          const flip = i % 2 === 0 ? 1 : -1;
          const weirX = flip * 0.24;
          const dcX = flip * 0.29;
          const isLast = i === N - 1;

          return (
            <group key={i} position={[0, y, 0]}>
              <mesh rotation={[Math.PI / 2, 0, 0]} geometry={trayGeos.trayRingGeo} material={mats.carbonSteelDark} />
              <mesh geometry={trayGeos.sieveDeckGeo} material={mats.sieveMat} receiveShadow />
              <mesh position={[weirX, 0.024, 0]} geometry={trayGeos.weirGeo} material={mats.flangeSteel} />
              {!isLast && (
                <mesh
                  position={[dcX, -traySpacing * 0.44, 0]}
                  rotation={[0, 0, flip * 0.07]}
                  scale={[1, traySpacing * 0.76, 1]}
                  geometry={trayGeos.apronUnitGeo}
                  material={mats.flangeSteel}
                />
              )}
              <mesh
                position={[-flip * 0.07, 0.018, 0]}
                geometry={trayGeos.liquidPoolGeo}
                material={pools.trayLiquidMats[i]}
              />
              <mesh
                position={[-flip * 0.07, 0.03 + frothH / 2, 0]}
                scale={[1, frothH, 1]}
                geometry={trayGeos.frothUnitGeo}
                material={pools.trayFrothMats[i]}
              />
              {!isLast && (
                <mesh
                  position={[dcX + flip * 0.03, -traySpacing * 0.44, 0]}
                  scale={[1, traySpacing * 0.74, 1]}
                  geometry={trayGeos.curtainUnitGeo}
                  material={pools.trayCurtainMats[i]}
                />
              )}
            </group>
          );
        })}

        {/* single-draw-call rising vapor bubbles */}
        <instancedMesh
          ref={bubbleRef}
          args={[bubbleGeo, pools.bubbleMat, maxBubbleCount]}
          frustumCulled={false}
        />
      </group>

      {/* ===================================================================
          4. MOVABLE FEED STAGE PIPE, VALVE & INTERNAL SPARGER (Clickable: feed)
      ==================================================================== */}
      <group {...partBind('feed', 'Feed Stage & Nozzle F-101')}>
        <FlangedPipe
          points={[
            [-1.12, 0.28, 0.12],
            [-0.82, 0.28, 0.12],
            [-0.82, feedY, 0.12],
            [-SHELL_R, feedY, 0.0],
          ]}
          radius={0.032}
          material={mats.feedGreen}
          mats={mats}
          bendRadius={0.10}
        />
        <HandwheelValve
          position={[-0.82, Math.max(0.65, feedY - 0.42), 0.12]}
          flowDir={[0, 1, 0]}
          stemDir={[0, 0, 1]}
          pipeRadius={0.032}
          mats={mats}
        />
        <mesh
          position={[-SHELL_R - 0.015, feedY, 0]}
          rotation={[0, 0, Math.PI / 2]}
          material={mats.feedGreen}
        >
          <cylinderGeometry args={[0.078, 0.078, 0.04, 20]} />
        </mesh>
        <mesh
          position={[-0.06, feedY, 0]}
          rotation={[0, 0, Math.PI / 2]}
          material={mats.feedGreen}
        >
          <cylinderGeometry args={[0.022, 0.022, SHELL_R * 1.48, 16]} />
        </mesh>
      </group>

      {/* ===================================================================
          5. CATWALK PLATFORMS & CAGED SAFETY LADDER (Clear of +X piping)
      ==================================================================== */}
      <CatwalkPlatform y={2.88} mats={mats} />
      <CatwalkPlatform y={4.66} mats={mats} />
      <group position={[-SHELL_R - 0.24, 0, -0.34]} rotation={[0, -0.58, 0]}>
        {[-0.16, 0.16].map((zOff, idx) => (
          <mesh key={idx} position={[0, TOWER_TOP_Y / 2, zOff]} material={mats.safetyYellow} castShadow>
            <cylinderGeometry args={[0.014, 0.014, TOWER_TOP_Y, 8]} />
          </mesh>
        ))}
        {Array.from({ length: 18 }).map((_, i) => (
          <mesh
            key={i}
            position={[0, 0.35 + i * 0.27, 0]}
            rotation={[Math.PI / 2, 0, 0]}
            material={mats.safetyYellow}
          >
            <cylinderGeometry args={[0.009, 0.009, 0.32, 8]} />
          </mesh>
        ))}
        {[2.4, 3.2, 4.0, 4.8].map((hy, idx) => (
          <mesh key={idx} position={[-0.18, hy, 0]} rotation={[Math.PI / 2, 0, 0]} material={mats.safetyYellow}>
            <torusGeometry args={[0.28, 0.011, 8, 20, Math.PI * 1.3]} />
          </mesh>
        ))}
      </group>

      {/* ===================================================================
          6. STRUCTURAL STEEL RACK, CONDENSER E-102, REFLUX DRUM V-101 & PUMP
      ==================================================================== */}
      <group>
        {[
          [1.36, -0.36],
          [2.20, -0.36],
          [1.36, 0.36],
          [2.20, 0.36],
        ].map(([cx, cz], idx) => (
          <group key={idx} position={[cx, 0, cz]}>
            <mesh position={[0, 0.018, 0]} material={mats.castIron} receiveShadow>
              <boxGeometry args={[0.16, 0.036, 0.16]} />
            </mesh>
            <mesh position={[0, 2.15, 0]} material={mats.carbonSteelDark} castShadow receiveShadow>
              <boxGeometry args={[0.075, 4.30, 0.075]} />
            </mesh>
          </group>
        ))}
        {[2.92, 4.22].map((by, idx) => (
          <group key={idx} position={[RACK_X, by, 0]}>
            <mesh position={[0, 0, -0.36]} material={mats.carbonSteelDark} castShadow>
              <boxGeometry args={[0.92, 0.07, 0.07]} />
            </mesh>
            <mesh position={[0, 0, 0.36]} material={mats.carbonSteelDark} castShadow>
              <boxGeometry args={[0.92, 0.07, 0.07]} />
            </mesh>
            <mesh position={[-0.42, 0, 0]} material={mats.carbonSteelDark} castShadow>
              <boxGeometry args={[0.07, 0.07, 0.78]} />
            </mesh>
            <mesh position={[0.42, 0, 0]} material={mats.carbonSteelDark} castShadow>
              <boxGeometry args={[0.07, 0.07, 0.78]} />
            </mesh>
          </group>
        ))}
        {[1.4, 3.4].map((my, idx) => (
          <mesh
            key={idx}
            position={[2.20, my, 0]}
            rotation={[Math.PI / 4, 0, 0]}
            material={mats.carbonSteelDark}
          >
            <boxGeometry args={[0.035, 1.0, 0.035]} />
          </mesh>
        ))}
      </group>

      {/* Overhead Condenser E-102 + Overhead Vapor Line (Clickable: condenser) */}
      <group {...partBind('condenser', 'Overhead Condenser E-102')}>
        <FlangedPipe
          points={[
            [0, TOWER_TOP_Y + DISH_H, 0],
            [0, 5.76, 0],
            [RACK_X, 5.76, 0],
            [RACK_X, COND_Y + 0.185, 0],
          ]}
          radius={0.056}
          mats={mats}
          bendRadius={0.20}
        />
        <PressureGauge
          position={[0.92, 5.90, 0.03]}
          label="PI-101"
          valueText="1.35"
          unit="bar"
          fraction={0.46}
          mats={mats}
        />
        <OverheadCondenser shellMode={shellMode} mats={mats} />
      </group>

      {/* Reflux Drum V-101 + Pump & Reflux Line (Clickable: drum) */}
      <group {...partBind('drum', 'Reflux Drum V-101')}>
        <group position={[RACK_X, DRUM_Y, 0]}>
          {[-0.28, 0.28].map((z, idx) => (
            <mesh key={idx} position={[0, -0.22, z]} material={mats.castIron} castShadow>
              <boxGeometry args={[0.32, 0.17, 0.08]} />
            </mesh>
          ))}
          <mesh
            rotation={[Math.PI / 2, 0, 0]}
            material={
              shellMode === 'glass'
                ? mats.glassShell
                : shellMode === 'cutaway'
                  ? mats.stainlessCutInner
                  : mats.stainlessShell
            }
            castShadow={shellMode === 'assembled'}
            renderOrder={shellMode === 'glass' ? 5 : 0}
          >
            <cylinderGeometry
              args={[
                0.21,
                0.21,
                0.92,
                36,
                1,
                shellMode !== 'assembled',
                shellMode === 'cutaway' ? Math.PI * 0.72 : 0,
                shellMode === 'cutaway' ? Math.PI * 1.28 : Math.PI * 2,
              ]}
            />
          </mesh>
          {[-0.46, 0.46].map((z, idx) => (
            <mesh key={idx} position={[0, 0, z]} scale={[1, 1, 0.65]} material={mats.stainlessShell} castShadow>
              <sphereGeometry args={[0.21, 28, 18]} />
            </mesh>
          ))}
          <mesh position={[0, -0.06, 0]} rotation={[Math.PI / 2, 0, 0]} material={pools.drumLiquidMat}>
            <cylinderGeometry args={[0.185, 0.185, 0.84, 24, 1, false, 0, Math.PI]} />
          </mesh>
          <SightGlass
            position={[0.27, 0, 0.15]}
            height={0.34}
            level={Math.max(0.25, Math.min(0.85, 0.45 + refluxR * 0.06))}
            liquidColor={topHex}
            mats={mats}
          />
        </group>

        <FlangedPipe
          points={[
            [RACK_X, COND_Y - 0.185, -0.18],
            [RACK_X, DRUM_Y + 0.21, -0.18],
          ]}
          radius={0.036}
          mats={mats}
        />

        <group position={[1.18, 2.86, 0]}>
          <mesh position={[0, 0.08, 0]} material={mats.castIron} castShadow>
            <boxGeometry args={[0.34, 0.06, 0.22]} />
          </mesh>
          <mesh position={[-0.08, 0.19, 0]} rotation={[0, 0, Math.PI / 2]} material={mats.cwBlue} castShadow>
            <cylinderGeometry args={[0.095, 0.095, 0.14, 24]} />
          </mesh>
          <mesh position={[0.08, 0.18, 0]} rotation={[0, 0, Math.PI / 2]} material={mats.carbonSteelDark} castShadow>
            <cylinderGeometry args={[0.068, 0.068, 0.18, 16]} />
          </mesh>
        </group>
        <FlangedPipe
          points={[
            [RACK_X, DRUM_Y - 0.21, -0.08],
            [RACK_X, 2.98, -0.08],
            [1.10, 2.98, 0],
          ]}
          radius={0.030}
          mats={mats}
          bendRadius={0.08}
        />
        <FlangedPipe
          points={[
            [1.10, 3.06, 0],
            [1.10, TRAY_TOP_Y, 0],
            [SHELL_R, TRAY_TOP_Y, 0],
          ]}
          radius={0.030}
          mats={mats}
          bendRadius={0.12}
        />
        <HandwheelValve
          position={[1.10, 3.88, 0]}
          flowDir={[0, 1, 0]}
          stemDir={[0, 0, 1]}
          pipeRadius={0.030}
          mats={mats}
        />

        <FlangedPipe
          points={[
            [RACK_X + 0.21, DRUM_Y, 0.18],
            [2.38, DRUM_Y, 0.18],
            [2.38, 2.55, 0.18],
          ]}
          radius={0.026}
          material={mats.productEmerald}
          mats={mats}
          bendRadius={0.09}
        />
        <HandwheelValve
          position={[2.38, 2.86, 0.18]}
          flowDir={[0, -1, 0]}
          stemDir={[0, 0, 1]}
          pipeRadius={0.026}
          mats={mats}
        />
      </group>

      {/* ===================================================================
          7. KETTLE REBOILER E-103 + INTERCONNECTING PIPES (Clickable: reboiler)
      ==================================================================== */}
      <group {...partBind('reboiler', 'Kettle Reboiler E-103')}>
        <KettleReboiler
          shellMode={shellMode}
          poolMat={pools.kettlePoolMat}
          liquidHex={botHex}
          mats={mats}
        />
      </group>

      {/* Active selection / Orion focus ring */}
      <PartHighlightRing activeId={activeHighlight} feedY={feedY} />
    </group>
  );
}
