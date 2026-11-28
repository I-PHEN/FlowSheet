'use client';

/**
 * DistillationColumn — museum-grade procedural 3D Distillation Assembly.
 *
 * Features:
 * - Deep Industrial Slate-Petrol outer cladding + machined silver cutaway rims + brushed steel liner
 * - Complete grounded Pilot Skid: Left Feed Pump P-101 + Preheater E-101 -> Movable Feed Nozzle F-101 ->
 *   Tower T-101 -> Overhead Condenser E-102 + Reflux Drum V-101 + Reboiler E-103 -> D & B Takeoff Headers
 * - Zero-lag imperative 3-stage CAD Teardown (explode 0..1) + slide-out selected tray extraction
 * - Always-on internal cascading downcomer liquid + rising bubbles
 * - Pipe X-Ray mode (FLOW pill) revealing tangential sight-flow capsules inside translucent pipes
 */

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
import {
  DEFAULT_OVERLAYS_3D,
  type CameraPreset,
  type ColorMode3D,
  type Distill3dState,
  type ShellMode,
  type StageOverlays3D,
} from '@/lib/three/types';

// ---- design geometry constants (metres) ------------------------------------
const SHELL_R = 0.48;
const SKIRT_H = 0.85;
const TRAY_START_Y = 1.32;
const TRAY_TOP_Y = 4.72;
const TOWER_TOP_Y = 5.12;
const DISH_H = 0.34;

const FEED_SKID_X = -1.48;
const RACK_X = 1.78;
const COND_Y = 4.46;
const DRUM_Y = 3.24;
const REB_Y = 0.66;
const FLANGE_YS = [1.12, 2.38, 3.65, 4.92] as const;

const MAX_TRAYS = 20;

export const DISTILLATION_COLUMN_DIMS: [number, number, number] = [5.1, 5.85, 2.1];

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function trayElevation(idxZeroBased: number, trayCount: number): number {
  const spacing = (TRAY_TOP_Y - TRAY_START_Y) / Math.max(1, trayCount - 1);
  return TRAY_TOP_Y - idxZeroBased * spacing;
}

export function getDistillationPresets(
  feedStage = 7,
  stages = 14,
  selectedPartId?: string | null,
): CameraPreset[] {
  const totalStages = Math.max(6, Math.min(20, Math.round(stages)));
  const trayCount = totalStages - 1;
  const nf = Math.max(2, Math.min(trayCount, Math.round(feedStage)));
  const feedY = trayElevation(nf - 1, trayCount);

  const trayMatch = /^tray_(\d{2})$/.exec(selectedPartId ?? '');
  const focusTrayIdx = trayMatch
    ? Math.max(1, Math.min(trayCount, Number.parseInt(trayMatch[1], 10)))
    : Math.max(1, Math.min(trayCount, Math.round(trayCount / 2)));
  const focusTrayY = trayElevation(focusTrayIdx - 1, trayCount);

  const feedFocusMidY = (0.35 + feedY) / 2;
  const feedFocusDist = Math.max(4.8, (feedY + 0.7) * 1.45);

  return [
    {
      id: 'overview',
      label: 'Overview',
      position: [1.55, 3.05, 9.4],
      target: [0.55, 2.75, 0],
      fov: 35,
    },
    {
      id: 'trays',
      label: trayMatch ? `Tray ${focusTrayIdx}` : 'Tray Stack',
      position: [0.42, focusTrayY + 0.12, 2.35],
      target: [0, focusTrayY, 0.12],
      fov: 32,
    },
    {
      id: 'feed',
      label: 'Feed Stage',
      position: [-1.65, feedFocusMidY + 0.4, feedFocusDist],
      target: [-0.95, feedFocusMidY, 0],
      fov: 36,
    },
    {
      id: 'condenser',
      label: 'Condenser & Reflux',
      position: [2.25, 4.15, 3.55],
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
  const rOut = SHELL_R + 0.5;
  const railH = 0.62;
  const thetaStart = Math.PI * 0.28;
  const thetaLen = Math.PI * 1.44;
  const postCount = 9;

  return (
    <group position={[0, y, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} material={mats.gratingMat} castShadow receiveShadow>
        <ringGeometry args={[rIn, rOut, 40, 1, thetaStart, thetaLen]} />
      </mesh>
      <mesh position={[0, 0.04, 0]} rotation={[Math.PI / 2, 0, -thetaStart]} material={mats.carbonSteelDark}>
        <torusGeometry args={[rOut, 0.018, 8, 40, thetaLen]} />
      </mesh>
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
        material={mats.vesselCladding}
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

/** Horizontal TEMA-AES overhead condenser with Slate-Petrol cladding & copper tube bundle. */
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
    const g = new THREE.CylinderGeometry(0.01, 0.01, len - 0.14, 10);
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

      {shellMode === 'assembled' && (
        <mesh rotation={[Math.PI / 2, 0, 0]} material={mats.vesselCladding} castShadow receiveShadow>
          <cylinderGeometry args={[shellR + 0.004, shellR + 0.004, len, 36]} />
        </mesh>
      )}
      {shellMode === 'cutaway' && (
        <group>
          <mesh rotation={[Math.PI / 2, 0, Math.PI * 0.35]} material={mats.vesselCladding} castShadow>
            <cylinderGeometry
              args={[shellR + 0.004, shellR + 0.004, len, 36, 1, true, cutAngle / 2, Math.PI * 2 - cutAngle]}
            />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, Math.PI * 0.35]} material={mats.stainlessCutInner}>
            <cylinderGeometry
              args={[shellR - 0.002, shellR - 0.002, len, 36, 1, true, cutAngle / 2, Math.PI * 2 - cutAngle]}
            />
          </mesh>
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
        <mesh
          rotation={[Math.PI / 2, 0, 0]}
          material={mats.glassShell}
          renderOrder={5}
          raycast={() => null}
        >
          <cylinderGeometry args={[shellR, shellR, len, 36, 1, true]} />
        </mesh>
      )}

      {[-len / 2 + 0.05, len / 2 - 0.05].map((z, idx) => (
        <mesh key={idx} position={[0, 0, z]} rotation={[Math.PI / 2, 0, 0]} material={mats.flangeSteel}>
          <cylinderGeometry args={[shellR - 0.004, shellR - 0.004, 0.032, 28]} />
        </mesh>
      ))}
      <instancedMesh ref={tubeRef} args={[undefined, undefined, tubeCoords.length]} geometry={tubeGeo} material={mats.copperTube} castShadow />
      {[-0.38, -0.19, 0, 0.19, 0.38].map((z, idx) => (
        <mesh
          key={idx}
          position={[0, idx % 2 === 0 ? -0.028 : 0.028, z]}
          rotation={[Math.PI / 2, 0, 0]}
          material={mats.flangeSteel}
        >
          <cylinderGeometry args={[shellR - 0.025, shellR - 0.025, 0.01, 24]} />
        </mesh>
      ))}

      <mesh position={[0, 0, len / 2]} geometry={dishFront} material={mats.vesselCladding} castShadow />
      <BoltedFlangeRing
        position={[0, 0, len / 2 - 0.01]}
        direction={[0, 0, 1]}
        pipeRadius={shellR * 0.72}
        boltCount={14}
        mats={mats}
      />
      <mesh position={[0, 0, -len / 2]} geometry={dishRear} material={mats.vesselCladding} castShadow />

      <FlangedPipe
        points={[
          [0, -shellR - 0.24, len / 2 + 0.07],
          [0, -shellR * 0.6, len / 2 + 0.07],
        ]}
        radius={0.026}
        material={mats.cwBlue}
        mats={mats}
        flangeEnd={false}
      />
      <FlangedPipe
        points={[
          [0, shellR * 0.6, len / 2 + 0.07],
          [0, shellR + 0.28, len / 2 + 0.07],
        ]}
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

/** TEMA-K Kettle Reboiler E-103 broadside along X at x = 1.08..2.38. */
const KettleReboiler = memo(function KettleReboiler({
  shellMode,
  poolMat,
  liquidHex,
  xrayPipes = false,
  mats,
}: {
  shellMode: ShellMode;
  poolMat: THREE.MeshStandardMaterial;
  liquidHex: string;
  xrayPipes?: boolean;
  mats: ReturnType<typeof createIndustrialMaterialSet>;
}) {
  const neckR = 0.22;
  const domeR = 0.34;
  const xHead = 2.38;
  const xConeStart = 1.88;
  const xConeEnd = 1.66;
  const xRear = 1.08;
  const domeCy = REB_Y + 0.1;

  const tubeGeo1 = useMemo(
    () =>
      buildFilletedPipeGeo(
        [
          [xHead - 0.04, REB_Y + 0.06, -0.06],
          [1.42, REB_Y + 0.06, -0.06],
          [1.42, REB_Y - 0.06, -0.06],
          [xHead - 0.04, REB_Y - 0.06, -0.06],
        ],
        0.013,
        0.05,
        32,
      ),
    [],
  );
  const tubeGeo2 = useMemo(
    () =>
      buildFilletedPipeGeo(
        [
          [xHead - 0.04, REB_Y + 0.07, 0.05],
          [1.38, REB_Y + 0.07, 0.05],
          [1.38, REB_Y - 0.07, 0.05],
          [xHead - 0.04, REB_Y - 0.07, 0.05],
        ],
        0.013,
        0.05,
        32,
      ),
    [],
  );
  const tubeGeo3 = useMemo(
    () =>
      buildFilletedPipeGeo(
        [
          [xHead - 0.04, REB_Y + 0.02, 0.0],
          [1.34, REB_Y + 0.02, 0.0],
          [1.34, REB_Y - 0.04, 0.0],
          [xHead - 0.04, REB_Y - 0.04, 0.0],
        ],
        0.013,
        0.04,
        32,
      ),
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

  const openCut = shellMode === 'cutaway';
  const thetaLen = openCut ? Math.PI * 1.28 : Math.PI * 2;
  const thetaStart = openCut ? Math.PI * 0.42 : 0;

  return (
    <group>
      {[1.3, 2.08].map((sx, idx) => (
        <group key={idx} position={[sx, 0, 0]}>
          <mesh position={[0, 0.02, 0]} material={mats.castIron} castShadow receiveShadow>
            <boxGeometry args={[0.16, 0.04, 0.56]} />
          </mesh>
          <mesh
            position={[0, (idx === 0 ? domeCy - domeR : REB_Y - neckR) / 2 + 0.04, 0]}
            material={mats.castIron}
            castShadow
          >
            <boxGeometry args={[0.1, (idx === 0 ? domeCy - domeR : REB_Y - neckR) + 0.06, 0.42]} />
          </mesh>
        </group>
      ))}

      {/* Outer cladding (assembled or cutaway) + inner liner (cutaway) + glass */}
      {shellMode === 'glass' ? (
        <>
          <mesh
            position={[(xConeStart + xHead) / 2, REB_Y, 0]}
            rotation={[0, 0, Math.PI / 2]}
            material={mats.glassShell}
            renderOrder={5}
            raycast={() => null}
          >
            <cylinderGeometry args={[neckR, neckR, xHead - xConeStart, 36, 1, true]} />
          </mesh>
          <mesh
            position={[(xConeEnd + xConeStart) / 2, (REB_Y + domeCy) / 2, 0]}
            rotation={[0, 0, Math.PI / 2]}
            material={mats.glassShell}
            renderOrder={5}
            raycast={() => null}
          >
            <cylinderGeometry args={[neckR, domeR, xConeStart - xConeEnd, 36, 1, true]} />
          </mesh>
          <mesh
            position={[(xRear + xConeEnd) / 2, domeCy, 0]}
            rotation={[0, 0, Math.PI / 2]}
            material={mats.glassShell}
            renderOrder={5}
            raycast={() => null}
          >
            <cylinderGeometry args={[domeR, domeR, xConeEnd - xRear, 40, 1, true]} />
          </mesh>
        </>
      ) : (
        <>
          <mesh
            position={[(xConeStart + xHead) / 2, REB_Y, 0]}
            rotation={[0, 0, Math.PI / 2]}
            material={mats.vesselCladding}
            castShadow={!openCut}
          >
            <cylinderGeometry
              args={[
                neckR + 0.004,
                neckR + 0.004,
                xHead - xConeStart,
                36,
                1,
                openCut,
                thetaStart,
                thetaLen,
              ]}
            />
          </mesh>
          <mesh
            position={[(xConeEnd + xConeStart) / 2, (REB_Y + domeCy) / 2, 0]}
            rotation={[0, 0, Math.PI / 2]}
            material={mats.vesselCladding}
          >
            <cylinderGeometry
              args={[
                neckR + 0.004,
                domeR + 0.004,
                xConeStart - xConeEnd,
                36,
                1,
                openCut,
                thetaStart,
                thetaLen,
              ]}
            />
          </mesh>
          <mesh
            position={[(xRear + xConeEnd) / 2, domeCy, 0]}
            rotation={[0, 0, Math.PI / 2]}
            material={mats.vesselCladding}
            castShadow={!openCut}
          >
            <cylinderGeometry
              args={[
                domeR + 0.004,
                domeR + 0.004,
                xConeEnd - xRear,
                40,
                1,
                openCut,
                thetaStart,
                thetaLen,
              ]}
            />
          </mesh>
          {openCut && (
            <>
              <mesh
                position={[(xConeStart + xHead) / 2, REB_Y, 0]}
                rotation={[0, 0, Math.PI / 2]}
                material={mats.stainlessCutInner}
              >
                <cylinderGeometry
                  args={[neckR - 0.002, neckR - 0.002, xHead - xConeStart, 36, 1, true, thetaStart, thetaLen]}
                />
              </mesh>
              <mesh
                position={[(xConeEnd + xConeStart) / 2, (REB_Y + domeCy) / 2, 0]}
                rotation={[0, 0, Math.PI / 2]}
                material={mats.stainlessCutInner}
              >
                <cylinderGeometry
                  args={[neckR - 0.002, domeR - 0.002, xConeStart - xConeEnd, 36, 1, true, thetaStart, thetaLen]}
                />
              </mesh>
              <mesh
                position={[(xRear + xConeEnd) / 2, domeCy, 0]}
                rotation={[0, 0, Math.PI / 2]}
                material={mats.stainlessCutInner}
              >
                <cylinderGeometry
                  args={[domeR - 0.002, domeR - 0.002, xConeEnd - xRear, 40, 1, true, thetaStart, thetaLen]}
                />
              </mesh>
            </>
          )}
        </>
      )}

      <mesh position={[xRear, domeCy, 0]} geometry={rearDish} material={mats.vesselCladding} castShadow />
      <mesh position={[xHead, REB_Y, 0]} geometry={frontDish} material={mats.vesselCladding} castShadow />
      <BoltedFlangeRing
        position={[xHead - 0.01, REB_Y, 0]}
        direction={[1, 0, 0]}
        pipeRadius={neckR * 0.72}
        boltCount={14}
        mats={mats}
      />
      <mesh position={[xHead - 0.04, REB_Y, 0]} rotation={[0, 0, Math.PI / 2]} material={mats.flangeSteel}>
        <cylinderGeometry args={[neckR - 0.004, neckR - 0.004, 0.032, 28]} />
      </mesh>

      <mesh geometry={tubeGeo1} material={mats.copperTube} castShadow />
      <mesh geometry={tubeGeo2} material={mats.copperTube} castShadow />
      <mesh geometry={tubeGeo3} material={mats.copperTube} castShadow />
      {[1.55, 1.85, 2.12].map((bx, idx) => (
        <mesh key={idx} position={[bx, REB_Y, 0]} rotation={[0, 0, Math.PI / 2]} material={mats.flangeSteel}>
          <cylinderGeometry args={[neckR * 0.82, neckR * 0.82, 0.012, 20]} />
        </mesh>
      ))}
      <mesh position={[1.28, domeCy - domeR * 0.35, 0]} material={mats.flangeSteel}>
        <boxGeometry args={[0.016, domeR * 1.05, domeR * 1.4]} />
      </mesh>
      <mesh position={[1.76, REB_Y - 0.04, 0]} rotation={[0, 0, Math.PI / 2]} material={poolMat}>
        <cylinderGeometry args={[neckR * 0.88, neckR * 0.88, 0.94, 24, 1, false, 0, Math.PI]} />
      </mesh>

      <FlangedPipe
        points={[
          [xHead + 0.08, REB_Y + neckR + 0.28, 0],
          [xHead + 0.08, REB_Y + neckR * 0.55, 0],
        ]}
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
        points={[
          [xHead + 0.08, REB_Y - neckR * 0.55, 0],
          [xHead + 0.08, 0.02, 0],
        ]}
        radius={0.024}
        material={mats.steamAmber}
        mats={mats}
        flangeStart={false}
        flangeEnd={false}
      />
      <mesh position={[xHead + 0.08, 0.014, 0]} material={mats.castIron} receiveShadow>
        <boxGeometry args={[0.14, 0.028, 0.14]} />
      </mesh>

      <SightGlass
        position={[1.18, domeCy, domeR + 0.075]}
        height={0.34}
        level={0.62}
        liquidColor={liquidHex}
        mats={mats}
      />

      <FlangedPipe
        points={[
          [1.46, domeCy + domeR - 0.02, 0],
          [1.46, 1.32, 0],
          [SHELL_R, 1.32, 0],
        ]}
        radius={0.056}
        mats={mats}
        xray={xrayPipes}
        bendRadius={0.18}
      />
      <FlangedPipe
        points={[
          [0.22, 0.62, 0.28],
          [0.22, 0.42, 0.28],
          [1.45, 0.42, 0.28],
          [1.45, REB_Y - 0.14, 0.16],
        ]}
        radius={0.034}
        mats={mats}
        xray={xrayPipes}
        bendRadius={0.11}
      />
      <FlangedPipe
        points={[
          [1.18, domeCy - domeR + 0.02, 0],
          [1.18, 0.22, 0],
          [1.18, 0.22, 0.52],
          [2.56, 0.22, 0.52],
        ]}
        radius={0.028}
        material={mats.productEmerald}
        mats={mats}
        xray={xrayPipes}
        flangeEnd={false}
        bendRadius={0.09}
      />
      <HandwheelValve
        position={[1.76, 0.22, 0.52]}
        flowDir={[1, 0, 0]}
        stemDir={[0, 1, 0]}
        pipeRadius={0.028}
        mats={mats}
      />
    </group>
  );
});

/** Left Feed Skid Assembly: Centrifugal Feed Pump P-101 + Inline Feed Preheater E-101. */
const FeedSkidAssembly = memo(function FeedSkidAssembly({
  heaterTC,
  heaterCollarMat,
  xrayPipes,
  mats,
}: {
  heaterTC: number;
  heaterCollarMat: THREE.MeshStandardMaterial;
  xrayPipes: boolean;
  mats: ReturnType<typeof createIndustrialMaterialSet>;
}) {
  return (
    <group>
      {/* Concrete-anchored skid baseplate (sits flush at y = 0) */}
      <mesh position={[FEED_SKID_X - 0.08, 0.018, 0.06]} material={mats.castIron} receiveShadow>
        <boxGeometry args={[1.08, 0.036, 0.56]} />
      </mesh>

      {/* Anchored battery-limit feed suction pedestal & line into P-101 */}
      <mesh position={[-2.18, 0.015, 0.06]} material={mats.castIron} receiveShadow>
        <boxGeometry args={[0.16, 0.03, 0.16]} />
      </mesh>
      <FlangedPipe
        points={[
          [-2.18, 0.03, 0.06],
          [-2.18, 0.22, 0.06],
          [-1.92, 0.22, 0.06],
        ]}
        radius={0.028}
        material={mats.feedGreen}
        mats={mats}
        xray={xrayPipes}
        flangeStart={false}
        bendRadius={0.07}
      />

      {/* Centrifugal Feed Pump P-101 + Drive Motor */}
      <group position={[-1.82, 0.22, 0.06]}>
        <mesh position={[0, -0.14, 0]} material={mats.castIron} castShadow>
          <boxGeometry args={[0.24, 0.1, 0.24]} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]} material={mats.cwBlue} castShadow>
          <cylinderGeometry args={[0.105, 0.105, 0.14, 20]} />
        </mesh>
        <mesh position={[0, 0.02, -0.22]} rotation={[Math.PI / 2, 0, 0]} material={mats.carbonSteelDark} castShadow>
          <cylinderGeometry args={[0.072, 0.072, 0.22, 16]} />
        </mesh>
      </group>

      {/* Pump discharge pipe -> Preheater E-101 */}
      <FlangedPipe
        points={[
          [-1.82, 0.31, 0.06],
          [-1.82, 0.38, 0.06],
          [-1.56, 0.38, 0.06],
          [-1.56, 0.34, 0.06],
        ]}
        radius={0.026}
        material={mats.feedGreen}
        mats={mats}
        xray={xrayPipes}
        flangeStart={false}
        bendRadius={0.05}
      />
      <PressureGauge
        position={[-1.82, 0.54, 0.06]}
        label="PI-102"
        valueText="1.45"
        unit="bar"
        fraction={0.56}
        radius={0.056}
        mats={mats}
      />

      {/* Inline Horizontal Feed Preheater E-101 */}
      <group position={[-1.28, 0.34, 0.06]}>
        {[-0.18, 0.18].map((sx, idx) => (
          <mesh key={idx} position={[sx, -0.17, 0]} material={mats.castIron} castShadow>
            <boxGeometry args={[0.08, 0.26, 0.26]} />
          </mesh>
        ))}
        <mesh rotation={[0, 0, Math.PI / 2]} material={mats.vesselCladding} castShadow receiveShadow>
          <cylinderGeometry args={[0.135, 0.135, 0.52, 24]} />
        </mesh>
        {/* Thermal state indicator collar reacting to feedTempC */}
        <mesh rotation={[0, Math.PI / 2, 0]} material={heaterCollarMat}>
          <torusGeometry args={[0.142, 0.017, 10, 24]} />
        </mesh>
        <BoltedFlangeRing position={[-0.26, 0, 0]} direction={[1, 0, 0]} pipeRadius={0.08} boltCount={8} mats={mats} />
        <BoltedFlangeRing position={[0.26, 0, 0]} direction={[1, 0, 0]} pipeRadius={0.08} boltCount={8} mats={mats} />
        {/* Utility steam heating feed stub to skid base */}
        <FlangedPipe
          points={[
            [0.06, -0.13, 0.12],
            [0.06, -0.31, 0.12],
          ]}
          radius={0.018}
          material={mats.steamAmber}
          mats={mats}
          flangeStart={false}
          flangeEnd={false}
        />
        <PressureGauge
          position={[0.12, 0.25, 0.04]}
          label="TI-101"
          valueText={`${Math.round(heaterTC)}`}
          unit="°C"
          fraction={clamp01((heaterTC - 25) / 120)}
          radius={0.056}
          mats={mats}
        />
      </group>

      {/* Static bridge pipe meeting movable F-101 vertical riser at x=-0.82, y=0.65 */}
      <FlangedPipe
        points={[
          [-1.02, 0.34, 0.06],
          [-0.82, 0.34, 0.06],
          [-0.82, 0.65, 0.06],
        ]}
        radius={0.032}
        material={mats.feedGreen}
        mats={mats}
        xray={xrayPipes}
        flangeEnd={false}
        bendRadius={0.08}
      />
    </group>
  );
});

/** Grounded Distillate (D) & Bottoms (B) product takeoff rotameter headers anchored to pad at y = 0. */
const ProductTakeoffStation = memo(function ProductTakeoffStation({
  topHex,
  botHex,
  xrayPipes,
  mats,
}: {
  topHex: string;
  botHex: string;
  xrayPipes: boolean;
  mats: ReturnType<typeof createIndustrialMaterialSet>;
}) {
  return (
    <group>
      {/* Distillate (D) lower vertical manifold + bolted floor pedestal */}
      <FlangedPipe
        points={[
          [2.48, 1.15, 0.18],
          [2.48, 0.38, 0.18],
          [2.74, 0.38, 0.18],
        ]}
        radius={0.026}
        material={mats.productEmerald}
        mats={mats}
        xray={xrayPipes}
        bendRadius={0.09}
      />
      <mesh position={[2.74, 0.015, 0.18]} material={mats.castIron} receiveShadow>
        <boxGeometry args={[0.18, 0.03, 0.18]} />
      </mesh>
      <mesh position={[2.74, 0.2, 0.18]} material={mats.carbonSteelDark}>
        <cylinderGeometry args={[0.03, 0.035, 0.36, 12]} />
      </mesh>
      <SightGlass
        position={[2.48, 0.78, 0.24]}
        height={0.34}
        level={0.68}
        liquidColor={topHex}
        mats={mats}
      />

      {/* Bottoms (B) bolted floor pedestal + vertical rotameter */}
      <mesh position={[2.56, 0.015, 0.52]} material={mats.castIron} receiveShadow>
        <boxGeometry args={[0.18, 0.03, 0.18]} />
      </mesh>
      <mesh position={[2.56, 0.12, 0.52]} material={mats.carbonSteelDark}>
        <cylinderGeometry args={[0.03, 0.035, 0.2, 12]} />
      </mesh>
      <SightGlass
        position={[2.56, 0.42, 0.52]}
        height={0.32}
        level={0.58}
        liquidColor={botHex}
        mats={mats}
      />
    </group>
  );
});

/** Single-draw-call X-Ray pipe sight-flow overlay (60 tangential fluid capsules inside real pipes). */
function SightFlowOverlay({
  visible,
  feedY,
  vaporRate,
  liquidRate,
  pinched,
}: {
  visible: boolean;
  feedY: number;
  vaporRate: number;
  liquidRate: number;
  pinched: boolean;
}) {
  const STREAM_COUNTS = [16, 14, 10, 10, 10] as const;
  const TOTAL = 60;
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const capsuleGeo = useMemo(() => new THREE.CapsuleGeometry(0.014, 0.054, 4, 8), []);
  const capsuleMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        emissive: '#38bdf8',
        emissiveIntensity: 0.3,
        roughness: 0.16,
        metalness: 0.05,
      }),
    [],
  );
  useSafeDispose(capsuleGeo, (g) => g.dispose());
  useSafeDispose(capsuleMat, (m) => m.dispose());

  const paramsRef = useRef({ visible, vaporRate, liquidRate, pinched });
  useEffect(() => {
    paramsRef.current = { visible, vaporRate, liquidRate, pinched };
  }, [visible, vaporRate, liquidRate, pinched]);

  const staticCurves = useMemo(
    () => [
      // 0: Boilup + Overhead Vapor (amber)
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(1.46, 1.0, 0),
        new THREE.Vector3(1.46, 1.32, 0),
        new THREE.Vector3(0.48, 1.32, 0),
        new THREE.Vector3(0, 5.46, 0),
        new THREE.Vector3(0, 5.76, 0),
        new THREE.Vector3(RACK_X, 5.76, 0),
        new THREE.Vector3(RACK_X, COND_Y + 0.185, 0),
      ]),
      // 1: Condensate Drain + Reflux Return (cyan)
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(RACK_X, COND_Y - 0.185, -0.18),
        new THREE.Vector3(RACK_X, DRUM_Y + 0.21, -0.18),
        new THREE.Vector3(RACK_X, DRUM_Y - 0.21, -0.08),
        new THREE.Vector3(RACK_X, 2.98, -0.08),
        new THREE.Vector3(1.1, 2.98, 0),
        new THREE.Vector3(1.1, TRAY_TOP_Y, 0),
        new THREE.Vector3(SHELL_R, TRAY_TOP_Y, 0),
      ]),
      // 2: Distillate Product D (emerald)
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(RACK_X + 0.21, DRUM_Y, 0.18),
        new THREE.Vector3(2.48, DRUM_Y, 0.18),
        new THREE.Vector3(2.48, 1.15, 0.18),
        new THREE.Vector3(2.48, 0.38, 0.18),
        new THREE.Vector3(2.74, 0.38, 0.18),
      ]),
      // 4: Column Sump -> Reboiler -> Bottoms B (cobalt blue)
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.22, 0.62, 0.28),
        new THREE.Vector3(0.22, 0.42, 0.28),
        new THREE.Vector3(1.45, 0.42, 0.28),
        new THREE.Vector3(1.45, REB_Y - 0.14, 0.16),
        new THREE.Vector3(1.18, REB_Y - 0.24, 0),
        new THREE.Vector3(1.18, 0.22, 0),
        new THREE.Vector3(1.18, 0.22, 0.52),
        new THREE.Vector3(2.56, 0.22, 0.52),
      ]),
    ],
    [],
  );

  const feedCurve = useMemo(
    () =>
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-2.18, 0.22, 0.06),
        new THREE.Vector3(-1.82, 0.34, 0.06),
        new THREE.Vector3(-1.02, 0.34, 0.06),
        new THREE.Vector3(-0.82, 0.34, 0.06),
        new THREE.Vector3(-0.82, Math.max(0.85, feedY), 0.06),
        new THREE.Vector3(-SHELL_R, feedY, 0),
      ]),
    [feedY],
  );

  const feedCurveRef = useRef(feedCurve);
  useEffect(() => {
    feedCurveRef.current = feedCurve;
  }, [feedCurve]);

  useLayoutEffect(() => {
    const m = meshRef.current;
    if (!m) return;
    const palette = ['#fbbf24', '#38bdf8', '#34d399', '#2dd4bf', '#60a5fa'];
    const c = new THREE.Color();
    let idx = 0;
    STREAM_COUNTS.forEach((count, sIdx) => {
      c.set(palette[sIdx]);
      for (let k = 0; k < count; k++) {
        m.setColorAt(idx++, c);
      }
    });
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, []);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const ptTmp = useMemo(() => new THREE.Vector3(), []);
  const tanTmp = useMemo(() => new THREE.Vector3(), []);
  const upVec = useMemo(() => new THREE.Vector3(0, 1, 0), []);

  useFrame((state) => {
    const m = meshRef.current;
    if (!m) return;
    const p = paramsRef.current;
    m.visible = p.visible;
    if (!p.visible) return;

    const t = state.clock.getElapsedTime();
    const vSpeed = p.pinched ? 0.08 : Math.max(0.14, Math.min(0.45, p.vaporRate / 2800));
    const lSpeed = Math.max(0.12, Math.min(0.42, p.liquidRate / 2600));
    const curves = [staticCurves[0], staticCurves[1], staticCurves[2], feedCurveRef.current, staticCurves[3]];
    const speeds = [vSpeed, lSpeed, lSpeed, lSpeed, lSpeed];

    let idx = 0;
    for (let s = 0; s < curves.length; s++) {
      const count = STREAM_COUNTS[s];
      const curve = curves[s];
      const sp = speeds[s];
      for (let k = 0; k < count; k++) {
        const u = (k / count + t * sp) % 1;
        curve.getPointAt(u, ptTmp);
        curve.getTangentAt(u, tanTmp);
        dummy.position.copy(ptTmp);
        dummy.quaternion.setFromUnitVectors(upVec, tanTmp.normalize());
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        m.setMatrixAt(idx++, dummy.matrix);
      }
    }
    m.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[capsuleGeo, capsuleMat, TOTAL]}
      frustumCulled={false}
      renderOrder={7}
    />
  );
}

/** Single-draw-call thermal duty trace (Qr steam supply + Qc condenser rejection). */
function HeatPathOverlay({
  visible,
  qrMW,
  qcMW,
}: {
  visible: boolean;
  qrMW: number;
  qcMW: number;
}) {
  const HOT_COUNT = 12;
  const COLD_COUNT = 12;
  const hotRef = useRef<THREE.InstancedMesh>(null);
  const coldRef = useRef<THREE.InstancedMesh>(null);
  const beadGeo = useMemo(() => new THREE.SphereGeometry(0.032, 10, 8), []);
  const hotMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#fb923c',
        emissive: '#ea580c',
        emissiveIntensity: 0.9,
        roughness: 0.2,
      }),
    [],
  );
  const coldMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#38bdf8',
        emissive: '#0284c7',
        emissiveIntensity: 0.85,
        roughness: 0.2,
      }),
    [],
  );
  useSafeDispose(beadGeo, (g) => g.dispose());
  useSafeDispose(hotMat, (m) => m.dispose());
  useSafeDispose(coldMat, (m) => m.dispose());

  const paramsRef = useRef({ visible, qrMW, qcMW });
  useEffect(() => {
    paramsRef.current = { visible, qrMW, qcMW };
  }, [visible, qrMW, qcMW]);

  const hotCurve = useMemo(
    () =>
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(2.46, 1.15, 0.08),
        new THREE.Vector3(2.46, REB_Y + 0.04, 0.08),
        new THREE.Vector3(1.5, REB_Y + 0.04, 0.08),
        new THREE.Vector3(1.46, 1.32, 0.08),
        new THREE.Vector3(SHELL_R + 0.05, 1.32, 0.08),
      ]),
    [],
  );
  const coldCurve = useMemo(
    () =>
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(RACK_X, COND_Y - 0.42, 0.69),
        new THREE.Vector3(RACK_X, COND_Y, 0.62),
        new THREE.Vector3(RACK_X, COND_Y, -0.45),
        new THREE.Vector3(RACK_X, COND_Y + 0.14, 0.62),
        new THREE.Vector3(RACK_X, COND_Y + 0.46, 0.69),
      ]),
    [],
  );

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const ptTmp = useMemo(() => new THREE.Vector3(), []);

  useFrame((state) => {
    const hm = hotRef.current;
    const cm = coldRef.current;
    if (!hm || !cm) return;
    const p = paramsRef.current;
    hm.visible = p.visible;
    cm.visible = p.visible;
    if (!p.visible) return;

    const t = state.clock.getElapsedTime();
    const hSpeed = Math.max(0.14, Math.min(0.45, p.qrMW / 18));
    const cSpeed = Math.max(0.14, Math.min(0.45, p.qcMW / 18));
    const hScale = Math.max(0.7, Math.min(1.45, 0.65 + p.qrMW / 12));
    const cScale = Math.max(0.7, Math.min(1.45, 0.65 + p.qcMW / 12));

    for (let i = 0; i < HOT_COUNT; i++) {
      const u = (i / HOT_COUNT + t * hSpeed) % 1;
      hotCurve.getPointAt(u, ptTmp);
      dummy.position.copy(ptTmp);
      dummy.scale.setScalar(hScale * (0.85 + 0.2 * Math.sin(t * 5 + i)));
      dummy.updateMatrix();
      hm.setMatrixAt(i, dummy.matrix);
    }
    hm.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < COLD_COUNT; i++) {
      const u = (i / COLD_COUNT + t * cSpeed) % 1;
      coldCurve.getPointAt(u, ptTmp);
      dummy.position.copy(ptTmp);
      dummy.scale.setScalar(cScale * (0.85 + 0.2 * Math.sin(t * 5 + i)));
      dummy.updateMatrix();
      cm.setMatrixAt(i, dummy.matrix);
    }
    cm.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      <instancedMesh ref={hotRef} args={[beadGeo, hotMat, HOT_COUNT]} frustumCulled={false} />
      <instancedMesh ref={coldRef} args={[beadGeo, coldMat, COLD_COUNT]} frustumCulled={false} />
    </group>
  );
}

/** Faint CAD alignment leader lines visible during teardown. */
function ExplodeLeaderLines({ visible }: { visible: boolean }) {
  const geo = useMemo(() => {
    const pts = [
      // Condenser
      new THREE.Vector3(RACK_X, COND_Y, 0),
      new THREE.Vector3(RACK_X + 0.72, COND_Y + 0.34, 0),
      // Reflux drum
      new THREE.Vector3(RACK_X, DRUM_Y, 0),
      new THREE.Vector3(RACK_X + 0.92, DRUM_Y + 0.05, 0),
      // Reboiler
      new THREE.Vector3(1.65, REB_Y, 0),
      new THREE.Vector3(1.65 + 0.78, REB_Y - 0.06, 0),
      // Feed nozzle & feed skid
      new THREE.Vector3(-SHELL_R, 2.95, 0),
      new THREE.Vector3(-SHELL_R - 0.68, 2.95, 0),
      new THREE.Vector3(FEED_SKID_X, 0.34, 0.06),
      new THREE.Vector3(FEED_SKID_X - 0.68, 0.34, 0.06),
    ];
    return new THREE.BufferGeometry().setFromPoints(pts);
  }, []);
  const mat = useMemo(
    () =>
      new THREE.LineBasicMaterial({
        color: '#94a3b8',
        transparent: true,
        opacity: 0.45,
      }),
    [],
  );
  useSafeDispose(geo, (g) => g.dispose());
  useSafeDispose(mat, (m) => m.dispose());

  if (!visible) return null;
  return <lineSegments geometry={geo} material={mat} />;
}

export const DistillationColumnModel = memo(function DistillationColumnModel({
  shellMode = 'cutaway',
  colorMode = 'composition',
  distillState,
  overlays = DEFAULT_OVERLAYS_3D,
  trayExtractEnabled = true,
  preview = false,
  dark = false,
  selectedPartId = null,
  highlightedPartId = null,
  onPartSelect,
  onPartHover,
  onAssembliesReady,
}: {
  shellMode?: ShellMode;
  colorMode?: ColorMode3D;
  distillState?: Distill3dState;
  overlays?: StageOverlays3D;
  trayExtractEnabled?: boolean;
  preview?: boolean;
  dark?: boolean;
  selectedPartId?: string | null;
  highlightedPartId?: string | null;
  onPartSelect?: (partId: string | null) => void;
  onPartHover?: (part: { id: string; label: string } | null) => void;
  onAssembliesReady?: () => void;
}) {
  const [mountPhase, setMountPhase] = useState(0);
  const readySentRef = useRef(false);
  const onAssembliesReadyRef = useRef(onAssembliesReady);
  useEffect(() => {
    onAssembliesReadyRef.current = onAssembliesReady;
  }, [onAssembliesReady]);

  useEffect(() => {
    if (mountPhase >= 3) {
      if (!readySentRef.current) {
        const raf = window.requestAnimationFrame(() => {
          readySentRef.current = true;
          onAssembliesReadyRef.current?.();
        });
        return () => window.cancelAnimationFrame(raf);
      }
      return;
    }
    const raf = window.requestAnimationFrame(() => {
      setMountPhase((p) => (p < 3 ? p + 1 : p));
    });
    return () => window.cancelAnimationFrame(raf);
  }, [mountPhase]);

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
          roughness: 0.14,
          metalness: 0.05,
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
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
    const heaterCollarMat = new THREE.MeshStandardMaterial({
      color: '#f97316',
      emissive: '#ea580c',
      emissiveIntensity: 0.6,
      roughness: 0.24,
      metalness: 0.2,
    });
    const cascadeMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: '#38bdf8',
      emissiveIntensity: 0.22,
      roughness: 0.12,
      metalness: 0.05,
      transparent: true,
      opacity: 0.88,
    });
    const highlightRingMat = new THREE.MeshStandardMaterial({
      color: '#f59e0b',
      emissive: '#f59e0b',
      emissiveIntensity: 0.95,
      roughness: 0.25,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    });
    return {
      trayLiquidMats,
      trayFrothMats,
      trayCurtainMats,
      sumpMat,
      drumLiquidMat,
      kettlePoolMat,
      bubbleMat,
      heaterCollarMat,
      cascadeMat,
      highlightRingMat,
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
    p.heaterCollarMat.dispose();
    p.cascadeMat.dispose();
    p.highlightRingMat.dispose();
  });

  useEffect(() => {
    pools.trayCurtainMats.forEach((m) => {
      if (m.map !== mats.flowStreakTex) {
        m.map = mats.flowStreakTex;
        m.needsUpdate = true;
      }
    });
  }, [mats, pools]);

  // Shared tray geometries allocated once for all trays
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

  const totalStages = Math.max(6, Math.min(MAX_TRAYS, Math.round(distillState?.stages ?? 14)));
  const trayCount = totalStages - 1;
  const nf = Math.max(2, Math.min(trayCount, Math.round(distillState?.feedStage ?? 7)));
  const pinched = Boolean(distillState?.pinched);
  const vbar = distillState?.Vbar ?? 510;
  const vaporV = distillState?.V ?? 796;
  const liquidL = distillState?.L ?? 569;
  const refluxR = distillState?.reflux ?? 2.5;

  const traySpacing = (TRAY_TOP_Y - TRAY_START_Y) / Math.max(1, trayCount - 1);
  const trayY = (idx: number) => TRAY_TOP_Y - idx * traySpacing;
  const feedY = trayY(nf - 1);

  // Stage colors from shared physics colormap (1..totalStages, stageTempC already in °C)
  const stageColors = useMemo(() => {
    const sx = distillState?.stageX;
    const st = distillState?.stageTempC;
    const tValsC = st && st.length > 0 ? st : [];
    const tMin = tValsC.length ? Math.min(...tValsC) : 86;
    const tMax = tValsC.length ? Math.max(...tValsC) : 122;

    return Array.from({ length: totalStages }, (_, i) => {
      if (colorMode === 'realistic') {
        const frac = 1 - i / Math.max(1, totalStages - 1);
        const c = new THREE.Color('#3b82b6').lerp(new THREE.Color('#8ec5e8'), frac);
        return `#${c.getHexString()}`;
      }
      if (colorMode === 'temperature') {
        const tc =
          tValsC.length > 0
            ? tValsC[Math.min(tValsC.length - 1, Math.round((i / Math.max(1, totalStages - 1)) * (tValsC.length - 1)))]
            : 88 + (i / Math.max(1, totalStages - 1)) * 33;
        return colorTemperature(tc, tMin, tMax);
      }
      const x =
        sx && sx.length > 0
          ? sx[Math.min(sx.length - 1, Math.round((i / Math.max(1, totalStages - 1)) * (sx.length - 1)))]
          : 0.95 - (i / Math.max(1, totalStages - 1)) * 0.92;
      return colorComposition(x);
    });
  }, [totalStages, colorMode, distillState]);

  const topHex = stageColors[0] ?? '#E8A628';
  const botHex = stageColors[stageColors.length - 1] ?? '#2D6CDF';
  const heaterTC = distillState?.heaterTC ?? 103;

  useEffect(() => {
    for (let i = 0; i < trayCount; i++) {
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

    const tNorm = clamp01((heaterTC - 25) / 120);
    const collarCol = new THREE.Color('#38bdf8').lerp(
      tNorm < 0.5 ? new THREE.Color('#fbbf24') : new THREE.Color('#f97316'),
      tNorm < 0.5 ? tNorm * 2 : 0.5 + (tNorm - 0.5),
    );
    if (tNorm >= 0.5) {
      collarCol.copy(new THREE.Color('#fbbf24')).lerp(new THREE.Color('#f97316'), (tNorm - 0.5) * 2);
    }
    pools.heaterCollarMat.color.copy(collarCol);
    pools.heaterCollarMat.emissive.copy(collarCol);
  }, [trayCount, stageColors, pinched, topHex, botHex, heaterTC, pools]);

  const dishTop = useMemo(() => buildDishGeo(SHELL_R + 0.004, DISH_H, 1), []);
  const dishBot = useMemo(() => buildDishGeo(SHELL_R + 0.004, DISH_H, -1), []);
  useSafeDispose(dishTop, (g) => g.dispose());
  useSafeDispose(dishBot, (g) => g.dispose());

  const sectionBoltGeo = useMemo(() => new THREE.CylinderGeometry(0.011, 0.011, 0.072, 6), []);
  const bubbleGeo = useMemo(() => new THREE.SphereGeometry(0.012, 8, 6), []);
  const cascadeGeo = useMemo(() => new THREE.CapsuleGeometry(0.0085, 0.024, 4, 6), []);
  useSafeDispose(sectionBoltGeo, (g) => g.dispose());
  useSafeDispose(bubbleGeo, (g) => g.dispose());
  useSafeDispose(cascadeGeo, (g) => g.dispose());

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

  // Fixed-capacity rising vapor bubbles (lighter density in cover preview)
  const bubblesPerTray = preview ? 6 : 18;
  const maxBubbleCount = MAX_TRAYS * bubblesPerTray;
  const activeBubbleCount = trayCount * bubblesPerTray;
  const bubbleRef = useRef<THREE.InstancedMesh>(null);
  const bubbleSeeds = useMemo(() => {
    const out: Array<{ tray: number; r: number; angle: number; speed: number; phase: number }> = [];
    for (let t = 0; t < MAX_TRAYS; t++) {
      for (let k = 0; k < bubblesPerTray; k++) {
        const s = ((t * 37 + k * 73 + 13) % 997) / 997;
        const s2 = ((t * 53 + k * 29 + 7) % 991) / 991;
        out.push({
          tray: t,
          r: (0.12 + s * 0.65) * (SHELL_R - 0.08),
          angle: s2 * Math.PI * 2,
          speed: 0.75 + s * 0.7,
          phase: (k / bubblesPerTray + s * 0.3) % 1,
        });
      }
    }
    return out;
  }, [bubblesPerTray]);

  // Fixed-capacity cascading liquid droplets (reflux + feed placed first so active trays stay contiguous)
  const dropsPerTray = preview ? 4 : 10;
  const refluxDrops = preview ? 6 : 14;
  const feedDrops = preview ? 6 : 14;
  const maxCascadeCount = refluxDrops + feedDrops + MAX_TRAYS * dropsPerTray;
  const activeCascadeCount = refluxDrops + feedDrops + trayCount * dropsPerTray;
  const cascadeRef = useRef<THREE.InstancedMesh>(null);
  const cascadeSeeds = useMemo(() => {
    const out: Array<{ kind: 'tray' | 'reflux' | 'feed'; tray: number; k: number; zFrac: number; speed: number; phase: number }> = [];
    for (let k = 0; k < refluxDrops; k++) {
      const s = ((k * 71 + 11) % 941) / 941;
      out.push({
        kind: 'reflux',
        tray: 0,
        k,
        zFrac: (k / Math.max(1, refluxDrops - 1) - 0.5) * 2,
        speed: 0.95 + s * 0.4,
        phase: (k / refluxDrops + s * 0.3) % 1,
      });
    }
    for (let k = 0; k < feedDrops; k++) {
      const s = ((k * 83 + 23) % 947) / 947;
      out.push({
        kind: 'feed',
        tray: 0,
        k,
        zFrac: Math.sin(k * 1.7),
        speed: 1.0 + s * 0.45,
        phase: (k / feedDrops + s * 0.25) % 1,
      });
    }
    for (let t = 0; t < MAX_TRAYS; t++) {
      for (let k = 0; k < dropsPerTray; k++) {
        const s = ((t * 41 + k * 67 + 19) % 977) / 977;
        out.push({
          kind: 'tray',
          tray: t,
          k,
          zFrac: (k / Math.max(1, dropsPerTray - 1) - 0.5) * 2,
          speed: 0.85 + s * 0.45,
          phase: (k / dropsPerTray + s * 0.25) % 1,
        });
      }
    }
    return out;
  }, [dropsPerTray, refluxDrops, feedDrops]);

  useLayoutEffect(() => {
    if (bubbleRef.current) bubbleRef.current.count = activeBubbleCount;
    if (cascadeRef.current) cascadeRef.current.count = activeCascadeCount;
  }, [activeBubbleCount, activeCascadeCount]);

  useEffect(() => {
    const cm = cascadeRef.current;
    if (!cm) return;
    const c = new THREE.Color();
    for (let i = 0; i < cascadeSeeds.length; i++) {
      const seed = cascadeSeeds[i];
      if (seed.kind === 'tray') {
        c.set(stageColors[seed.tray] ?? '#3b82b6');
      } else if (seed.kind === 'reflux') {
        c.set(topHex);
      } else {
        c.set(stageColors[Math.max(0, Math.min(stageColors.length - 1, nf - 1))] ?? '#2dd4bf');
      }
      cm.setColorAt(i, c);
    }
    if (cm.instanceColor) cm.instanceColor.needsUpdate = true;
  }, [cascadeSeeds, stageColors, topHex, nf]);

  // Imperative refs for zero-lag teardown, tray slide-out, and bubbles
  const catwalkGroupRef = useRef<THREE.Group>(null);
  const feedSkidGroupRef = useRef<THREE.Group>(null);
  const feedGroupRef = useRef<THREE.Group>(null);
  const condenserGroupRef = useRef<THREE.Group>(null);
  const drumGroupRef = useRef<THREE.Group>(null);
  const reboilerGroupRef = useRef<THREE.Group>(null);
  const trayGroupRefs = useRef<Array<THREE.Group | null>>(new Array(MAX_TRAYS).fill(null));
  const highlightRingRef = useRef<THREE.Mesh>(null);

  const curExplodeRef = useRef(overlays.explode);
  const trayExtractZRef = useRef<Float32Array>(new Float32Array(MAX_TRAYS));
  const previewFrameRef = useRef(1);

  const activeHighlight = highlightedPartId ?? selectedPartId;

  const liveParamsRef = useRef({
    trayCount,
    traySpacing,
    shellMode,
    pinched,
    vbar,
    liquidL,
    nf,
    feedY,
    explode: overlays.explode,
    activeHighlight,
    trayExtractEnabled,
    isolate: overlays.isolate,
    preview,
    activeBubbleCount,
    activeCascadeCount,
    feedDrops,
    flowStreakTex: mats.flowStreakTex,
  });
  useEffect(() => {
    liveParamsRef.current = {
      trayCount,
      traySpacing,
      shellMode,
      pinched,
      vbar,
      liquidL,
      nf,
      feedY,
      explode: overlays.explode,
      activeHighlight,
      trayExtractEnabled,
      isolate: overlays.isolate,
      preview,
      activeBubbleCount,
      activeCascadeCount,
      feedDrops,
      flowStreakTex: mats.flowStreakTex,
    };
  }, [
    trayCount,
    traySpacing,
    shellMode,
    pinched,
    vbar,
    liquidL,
    nf,
    feedY,
    overlays.explode,
    activeHighlight,
    trayExtractEnabled,
    overlays.isolate,
    preview,
    activeBubbleCount,
    activeCascadeCount,
    feedDrops,
    mats.flowStreakTex,
  ]);

  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame((state, delta) => {
    const p = liveParamsRef.current;
    const t = state.clock.getElapsedTime();
    const dt = Math.min(0.05, delta);

    // 1. Zero-lag 3-stage CAD Teardown damping
    curExplodeRef.current = THREE.MathUtils.damp(curExplodeRef.current, p.explode, 9, dt);
    const e = curExplodeRef.current;
    const u1 = clamp01(e / 0.35);
    const u2 = clamp01((e - 0.3) / 0.4);
    const u3 = clamp01((e - 0.65) / 0.35);

    if (catwalkGroupRef.current) {
      catwalkGroupRef.current.position.set(-0.55 * u1, 0, -0.35 * u1);
    }
    if (condenserGroupRef.current) {
      condenserGroupRef.current.position.set(0.72 * u2, 0.34 * u2, 0);
    }
    if (drumGroupRef.current) {
      drumGroupRef.current.position.set(0.92 * u2, 0.05 * u2, 0);
    }
    if (reboilerGroupRef.current) {
      reboilerGroupRef.current.position.set(0.78 * u2, -0.06 * u2, 0);
    }
    if (feedGroupRef.current) {
      feedGroupRef.current.position.set(-0.68 * u2, 0, 0);
    }
    if (feedSkidGroupRef.current) {
      feedSkidGroupRef.current.position.set(-0.68 * u2, 0, 0);
    }

    // 2. Per-tray vertical fan-out + slide-out specimen inspection
    const midIdx = (p.trayCount - 1) / 2;
    const match = /^tray_(\d{2})$/.exec(p.activeHighlight ?? '');
    const activeTrayZeroIdx = match ? Number.parseInt(match[1], 10) - 1 : -1;

    for (let i = 0; i < p.trayCount; i++) {
      const targetExtract =
        p.trayExtractEnabled && i === activeTrayZeroIdx && p.shellMode !== 'assembled' ? 0.62 : 0;
      trayExtractZRef.current[i] = THREE.MathUtils.damp(
        trayExtractZRef.current[i],
        targetExtract,
        10,
        dt,
      );
      const grp = trayGroupRefs.current[i];
      if (grp) {
        const baseY = TRAY_TOP_Y - i * p.traySpacing;
        const fanY = baseY + (midIdx - i) * 0.13 * u3;
        const zPos = 0.22 * u3 + trayExtractZRef.current[i];
        grp.position.set(0, fanY, zPos);
      }
    }

    // 3. Track active highlight ring smoothly
    const ring = highlightRingRef.current;
    if (ring) {
      if (!p.activeHighlight) {
        ring.visible = false;
      } else {
        ring.visible = true;
        const pulse = 1 + 0.035 * Math.sin(t * 4.2);
        ring.scale.set(pulse, pulse, 1);

        if (activeTrayZeroIdx >= 0 && activeTrayZeroIdx < p.trayCount) {
          const baseY = TRAY_TOP_Y - activeTrayZeroIdx * p.traySpacing;
          const fanY = baseY + (midIdx - activeTrayZeroIdx) * 0.13 * u3;
          const zPos = 0.22 * u3 + trayExtractZRef.current[activeTrayZeroIdx];
          ring.position.set(0, fanY + 0.015, zPos);
          ring.rotation.set(Math.PI / 2, 0, 0);
        } else if (p.activeHighlight === 'feed_preheater') {
          ring.position.set(-1.38 - 0.68 * u2, 0.36, 0.06);
          ring.rotation.set(0, Math.PI / 2, 0);
        } else if (p.activeHighlight === 'feed_nozzle') {
          ring.position.set(-SHELL_R - 0.14 - 0.68 * u2, p.feedY, 0);
          ring.rotation.set(0, Math.PI / 2, 0);
        } else if (p.activeHighlight === 'condenser') {
          ring.position.set(RACK_X + 0.72 * u2, COND_Y + 0.34 * u2, 0);
          ring.rotation.set(0, 0, 0);
        } else if (p.activeHighlight === 'reflux_drum') {
          ring.position.set(RACK_X + 0.92 * u2, DRUM_Y + 0.05 * u2, 0);
          ring.rotation.set(0, 0, 0);
        } else if (p.activeHighlight === 'reboiler') {
          ring.position.set(1.72 + 0.78 * u2, REB_Y + 0.08 - 0.06 * u2, 0);
          ring.rotation.set(0, Math.PI / 2, 0);
        } else {
          ring.position.set(0, 1.12, 0);
          ring.rotation.set(Math.PI / 2, 0, 0);
        }
      }
    }

    const showInternals = p.shellMode !== 'assembled' && !p.isolate;
    const liqDrive = p.pinched ? 0.25 : Math.max(0.35, Math.min(2.4, p.liquidL / 550));
    if (showInternals) {
      p.flowStreakTex.offset.y = (p.flowStreakTex.offset.y + dt * 0.72 * liqDrive) % 1;
    }

    const runParticles =
      showInternals &&
      (!p.preview || ((previewFrameRef.current = (previewFrameRef.current + 1) & 1) === 0));

    // 4. Rising vapor bubbles (instanced, culled to active trays)
    const m = bubbleRef.current;
    if (m) {
      m.visible = showInternals;
      if (runParticles) {
        const vaporDrive = p.pinched ? 0.12 : Math.max(0.25, Math.min(2.2, p.vbar / 550));
        const riseSpan = Math.min(0.16, p.traySpacing * 0.56);

        for (let i = 0; i < p.activeBubbleCount; i++) {
          const b = bubbleSeeds[i];
          const baseTrayY = TRAY_TOP_Y - b.tray * p.traySpacing;
          const fanY = baseTrayY + (midIdx - b.tray) * 0.13 * u3;
          const u = (t * b.speed * vaporDrive + b.phase) % 1;
          const y = fanY + 0.015 + u * riseSpan;
          const wobble = Math.sin(t * 5 + i) * 0.014;
          const x = Math.cos(b.angle) * b.r + wobble;
          const z = Math.sin(b.angle) * b.r + Math.cos(t * 4 + i) * 0.012 + 0.22 * u3 + trayExtractZRef.current[b.tray];
          const sc = Math.sin(u * Math.PI) * (p.pinched ? 0.65 : 1.0);
          dummy.position.set(x, y, z);
          dummy.scale.setScalar(sc);
          dummy.updateMatrix();
          m.setMatrixAt(i, dummy.matrix);
        }
        m.instanceMatrix.needsUpdate = true;
      }
    }

    // 5. Always-on cascading downcomer liquid (instanced, culled to active trays)
    const cm = cascadeRef.current;
    if (cm) {
      cm.visible = showInternals;
      if (runParticles) {
        const feedIdxZero = Math.max(0, Math.min(p.trayCount - 1, p.nf - 1));
        const feedDiv = Math.max(1, p.feedDrops - 1);
        for (let i = 0; i < p.activeCascadeCount; i++) {
          const seed = cascadeSeeds[i];
          const u = (t * seed.speed * liqDrive + seed.phase) % 1;
          const sc = Math.sin(u * Math.PI) * (p.pinched ? 0.68 : 1.05);
          dummy.rotation.set(0, 0, 0);

          if (seed.kind === 'tray') {
            const tr = seed.tray;
            const flip = tr % 2 === 0 ? 1 : -1;
            const baseTrayY = TRAY_TOP_Y - tr * p.traySpacing;
            const fanY = baseTrayY + (midIdx - tr) * 0.13 * u3;
            const dropH = tr === p.trayCount - 1 ? p.traySpacing * 0.58 : p.traySpacing * 0.84;
            const x = flip * 0.25 + flip * 0.055 * u;
            const y = fanY + 0.025 - Math.pow(u, 1.32) * dropH;
            const z = seed.zFrac * (SHELL_R * 0.52) + 0.22 * u3 + trayExtractZRef.current[tr];
            dummy.position.set(x, y, z);
            dummy.rotation.set(0, 0, -flip * 0.16);
          } else if (seed.kind === 'reflux') {
            const topFanY = TRAY_TOP_Y + (midIdx - 0) * 0.13 * u3;
            const x = SHELL_R - 0.06 - u * 0.24;
            const y = topFanY + 0.085 - Math.pow(u, 1.3) * 0.13;
            const z = seed.zFrac * 0.12 + 0.22 * u3 + trayExtractZRef.current[0];
            dummy.position.set(x, y, z);
            dummy.rotation.set(0, 0, 0.42);
          } else {
            const feedFanY = TRAY_TOP_Y - feedIdxZero * p.traySpacing + (midIdx - feedIdxZero) * 0.13 * u3;
            const x = -0.34 + (seed.k / feedDiv) * 0.56;
            const y = feedFanY + 0.065 - Math.pow(u, 1.35) * 0.11;
            const z = seed.zFrac * 0.14 + 0.22 * u3 + trayExtractZRef.current[feedIdxZero];
            dummy.position.set(x, y, z);
          }
          dummy.scale.setScalar(sc);
          dummy.updateMatrix();
          cm.setMatrixAt(i, dummy.matrix);
        }
        cm.instanceMatrix.needsUpdate = true;
      }
    }
  });

  // Cutaway opening centered facing front (+Z, skewed slightly toward +X)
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

  // Isolate visibility flags
  const isolating = Boolean(overlays.isolate && activeHighlight);
  const isolatedTrayMatch = /^tray_(\d{2})$/.exec(activeHighlight ?? '');
  const isolatedTrayNum = isolatedTrayMatch ? Number.parseInt(isolatedTrayMatch[1], 10) : -1;
  const xrayPipes = Boolean(overlays.flowPath && !isolating);
  const feedRiserH = Math.max(0.15, feedY - 0.65);

  const showTowerShell = !isolating || activeHighlight === 'tower_shell';
  const showCatwalksAndRack = !isolating || activeHighlight === 'tower_shell';
  const showFeedSkid = !isolating || activeHighlight === 'feed_preheater';
  const showFeed = !isolating || activeHighlight === 'feed_nozzle';
  const showCondenser = !isolating || activeHighlight === 'condenser';
  const showDrum = !isolating || activeHighlight === 'reflux_drum';
  const showReboiler = !isolating || activeHighlight === 'reboiler';
  const showTakeoffStation =
    !isolating || activeHighlight === 'reflux_drum' || activeHighlight === 'reboiler';

  let ringRadius = SHELL_R + 0.16;
  if (activeHighlight === 'feed_preheater') ringRadius = 0.34;
  else if (activeHighlight === 'feed_nozzle') ringRadius = 0.22;
  else if (activeHighlight === 'condenser' || activeHighlight === 'reflux_drum') ringRadius = 0.34;
  else if (activeHighlight === 'reboiler') ringRadius = 0.45;
  else if (activeHighlight === 'tower_shell') ringRadius = SHELL_R + 0.22;
  else if (isolatedTrayMatch) ringRadius = SHELL_R + 0.08;

  return (
    <group>
      {/* 1. VESSEL SHELL, SKIRT, FLANGES & MANWAYS (Clickable: tower_shell) */}
      <group visible={showTowerShell} {...partBind('tower_shell', 'Column Vessel T-101')}>
        <mesh position={[0, 0.02, 0]} material={mats.castIron} receiveShadow>
          <cylinderGeometry args={[SHELL_R + 0.24, SHELL_R + 0.26, 0.04, 48]} />
        </mesh>
        <mesh position={[0, 0.062, 0]} material={mats.carbonSteelDark} castShadow receiveShadow>
          <cylinderGeometry args={[SHELL_R + 0.18, SHELL_R + 0.19, 0.045, 48]} />
        </mesh>
        {Array.from({ length: 12 }).map((_, i) => {
          const a = (i / 12) * Math.PI * 2;
          const r = SHELL_R + 0.095;
          return (
            <group key={i} position={[Math.cos(a) * r, 0.13, Math.sin(a) * r]} rotation={[0, -a, 0]}>
              <mesh material={mats.carbonSteelDark} castShadow>
                <boxGeometry args={[0.1, 0.11, 0.075]} />
              </mesh>
              <mesh position={[0.02, 0.075, 0]} material={mats.boltSteel}>
                <cylinderGeometry args={[0.015, 0.015, 0.05, 6]} />
              </mesh>
            </group>
          );
        })}
        <mesh position={[0, SKIRT_H / 2, 0]} material={mats.carbonSteelDark} castShadow receiveShadow>
          <cylinderGeometry args={[SHELL_R, SHELL_R, SKIRT_H, 48]} />
        </mesh>
        <mesh position={[0, SKIRT_H * 0.45, SHELL_R - 0.02]} rotation={[Math.PI / 2, 0, 0]} material={mats.castIron}>
          <cylinderGeometry args={[0.16, 0.16, 0.08, 24]} />
        </mesh>
        <mesh position={[0, SKIRT_H, 0]} geometry={dishBot} material={mats.vesselCladding} castShadow />

        {/* MAIN VESSEL SHELL: Deep Slate-Petrol outer cladding + bright machined silver rims */}
        {shellMode === 'assembled' && (
          <mesh position={[0, shellMidY, 0]} material={mats.vesselCladding} castShadow receiveShadow>
            <cylinderGeometry args={[SHELL_R + 0.005, SHELL_R + 0.005, shellHeight, 48]} />
          </mesh>
        )}
        {shellMode === 'cutaway' && (
          <group>
            {/* Outer Slate-Petrol cladding */}
            <mesh position={[0, shellMidY, 0]} material={mats.vesselCladding} castShadow receiveShadow>
              <cylinderGeometry
                args={[SHELL_R + 0.006, SHELL_R + 0.006, shellHeight, 48, 1, true, cylThetaStart, cylThetaLen]}
              />
            </mesh>
            {/* Inner brushed stainless wall */}
            <mesh position={[0, shellMidY, 0]} material={mats.stainlessCutInner} receiveShadow>
              <cylinderGeometry
                args={[SHELL_R - 0.002, SHELL_R - 0.002, shellHeight, 48, 1, true, cylThetaStart, cylThetaLen]}
              />
            </mesh>
            {/* Bright machined cut edge trims */}
            {[rimA1, rimA2].map((a, idx) => (
              <mesh
                key={idx}
                position={[Math.sin(a) * (SHELL_R - 0.006), shellMidY, Math.cos(a) * (SHELL_R - 0.006)]}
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
                <torusGeometry args={[SHELL_R - 0.006, 0.016, 10, 40, cylThetaLen]} />
              </mesh>
            ))}
          </group>
        )}
        {shellMode === 'glass' && (
          <mesh
            position={[0, shellMidY, 0]}
            material={mats.glassShell}
            renderOrder={5}
            raycast={() => null}
          >
            <cylinderGeometry args={[SHELL_R, SHELL_R, shellHeight, 48, 1, true]} />
          </mesh>
        )}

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
        <instancedMesh ref={sectionBoltsRef} args={[undefined, undefined, FLANGE_YS.length * 20]} geometry={sectionBoltGeo} material={mats.boltSteel} castShadow />

        <mesh position={[0, TOWER_TOP_Y, 0]} geometry={dishTop} material={mats.vesselCladding} castShadow />

        <mesh position={[-SHELL_R - 0.008, 1.52, 0.08]} rotation={[0, -Math.PI / 2, 0]} material={mats.brass}>
          <boxGeometry args={[0.18, 0.11, 0.01]} />
        </mesh>
        <Manway y={1.72} angle={Math.PI * 0.78} mats={mats} />
        <Manway y={3.18} angle={Math.PI * 0.78} mats={mats} />
        <Manway y={4.42} angle={Math.PI * 0.78} mats={mats} />

        <mesh position={[0, SKIRT_H + 0.08, 0]} material={pools.sumpMat}>
          <cylinderGeometry args={[SHELL_R - 0.04, SHELL_R - 0.14, 0.24, 32]} />
        </mesh>
      </group>

      {/* 2. INDIVIDUAL CLICKABLE & EXTRACTABLE SIEVE TRAYS (tray_01..tray_{N-1}) */}
      <group>
        {Array.from({ length: trayCount }).map((_, i) => {
          const stageNum = i + 1;
          const trayId = `tray_${String(stageNum).padStart(2, '0')}`;
          const y = trayY(i);
          const flip = i % 2 === 0 ? 1 : -1;
          const weirX = flip * 0.24;
          const dcX = flip * 0.29;
          const isLast = i === trayCount - 1;
          const xVal = distillState?.stageX[i] ?? 0.9 - (i / Math.max(1, totalStages - 1)) * 0.85;
          const tVal = distillState?.stageTempC[i] ?? 89 + (i / Math.max(1, totalStages - 1)) * 32;
          const hoverLabel = `TRAY ${stageNum}${stageNum === nf ? ' (FEED)' : ''} · x ${(xVal * 100).toFixed(1)}% · ${tVal.toFixed(1)} °C`;
          const trayVisible =
            !isolating || activeHighlight === 'tower_shell' || (isolatedTrayNum > 0 && isolatedTrayNum === stageNum);

          return (
            <group
              key={trayId}
              ref={(el) => {
                trayGroupRefs.current[i] = el;
              }}
              position={[0, y, 0]}
              visible={trayVisible}
              {...partBind(trayId, hoverLabel)}
            >
              <mesh rotation={[Math.PI / 2, 0, 0]} geometry={trayGeos.trayRingGeo} material={mats.carbonSteelDark} />
              <mesh geometry={trayGeos.sieveDeckGeo} material={mats.sieveMat} receiveShadow />
              <mesh position={[weirX, 0.024, 0]} geometry={trayGeos.weirGeo} material={mats.flangeSteel} />
              <mesh
                position={[dcX, -traySpacing * (isLast ? 0.3 : 0.44), 0]}
                rotation={[0, 0, flip * 0.07]}
                scale={[1, traySpacing * (isLast ? 0.56 : 0.76), 1]}
                geometry={trayGeos.apronUnitGeo}
                material={mats.flangeSteel}
              />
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
              <mesh
                position={[dcX + flip * 0.03, -traySpacing * (isLast ? 0.3 : 0.44), 0]}
                scale={[1, traySpacing * (isLast ? 0.54 : 0.74), 1]}
                geometry={trayGeos.curtainUnitGeo}
                material={pools.trayCurtainMats[i]}
              />
            </group>
          );
        })}

        <instancedMesh
          key={preview ? 'b-prev' : 'b-full'}
          ref={bubbleRef}
          args={[undefined, undefined, maxBubbleCount]}
          geometry={bubbleGeo}
          material={pools.bubbleMat}
          frustumCulled={false}
        />
        <instancedMesh
          key={preview ? 'c-prev' : 'c-full'}
          ref={cascadeRef}
          args={[undefined, undefined, maxCascadeCount]}
          geometry={cascadeGeo}
          material={pools.cascadeMat}
          frustumCulled={false}
        />
      </group>

      {/* 3A & 3B & 8: Left Feed Skid, Movable Feed Nozzle & Kettle Reboiler (mounted in phase 1) */}
      {mountPhase >= 1 && (
        <>
          {/* 3A. LEFT FEED SKID: PUMP P-101 + INLINE PREHEATER E-101 (Clickable: feed_preheater) */}
          <group
            ref={feedSkidGroupRef}
            visible={showFeedSkid}
            {...partBind('feed_preheater', `Feed Pump P-101 & Preheater E-101 (${Math.round(heaterTC)} °C)`)}
          >
            <FeedSkidAssembly
              heaterTC={heaterTC}
              heaterCollarMat={pools.heaterCollarMat}
              xrayPipes={xrayPipes}
              mats={mats}
            />
          </group>

          {/* 3B. ZERO-RECREATION MOVABLE FEED STAGE PIPE, VALVE & INTERNAL SPARGER (Clickable: feed_nozzle) */}
          <group
            ref={feedGroupRef}
            visible={showFeed}
            {...partBind('feed_nozzle', `Feed Nozzle F-101 · Tray ${nf}`)}
          >
            {/* Dynamic vertical riser driven purely by transform scale/position (zero TubeGeometry rebuilds) */}
            <mesh
              position={[-0.82, 0.65 + feedRiserH / 2, 0.06]}
              scale={[1, feedRiserH, 1]}
              material={xrayPipes ? mats.xrayPipeGlass : mats.feedGreen}
              renderOrder={xrayPipes ? 6 : 0}
            >
              <cylinderGeometry args={[0.032, 0.032, 1, 14]} />
            </mesh>

            {/* Sliding upper feed elbow, handwheel valve, nozzle & internal sparger */}
            <group position={[0, feedY, 0]}>
              <mesh
                position={[-0.82, 0, 0.06]}
                material={xrayPipes ? mats.xrayPipeGlass : mats.feedGreen}
                renderOrder={xrayPipes ? 6 : 0}
              >
                <sphereGeometry args={[0.038, 12, 10]} />
              </mesh>
              <FlangedPipe
                points={[
                  [-0.82, 0, 0.06],
                  [-SHELL_R, 0, 0],
                ]}
                radius={0.032}
                material={mats.feedGreen}
                mats={mats}
                xray={xrayPipes}
                flangeStart={false}
                bendRadius={0.08}
              />
              <HandwheelValve
                position={[-0.82, -0.32, 0.06]}
                flowDir={[0, 1, 0]}
                stemDir={[0, 0, 1]}
                pipeRadius={0.032}
                mats={mats}
              />
              <mesh
                position={[-SHELL_R - 0.015, 0, 0]}
                rotation={[0, 0, Math.PI / 2]}
                material={mats.feedGreen}
              >
                <cylinderGeometry args={[0.078, 0.078, 0.04, 18]} />
              </mesh>
              <mesh
                position={[-0.06, 0, 0]}
                rotation={[0, 0, Math.PI / 2]}
                material={mats.feedGreen}
              >
                <cylinderGeometry args={[0.022, 0.022, SHELL_R * 1.48, 14]} />
              </mesh>
            </group>
          </group>

          {/* 8. KETTLE REBOILER E-103 (Stage N, Clickable: reboiler) */}
          <group
            ref={reboilerGroupRef}
            visible={showReboiler}
            {...partBind('reboiler', `Kettle Reboiler E-103 (Stage ${totalStages})`)}
          >
            <KettleReboiler
              shellMode={shellMode}
              poolMat={pools.kettlePoolMat}
              liquidHex={botHex}
              xrayPipes={xrayPipes}
              mats={mats}
            />
          </group>
        </>
      )}

      {/* 6 & 7 & 8B: Overhead Condenser, Reflux Drum & Takeoff Headers (mounted in phase 2) */}
      {mountPhase >= 2 && (
        <>
          {/* 6. OVERHEAD CONDENSER E-102 (Clickable: condenser) */}
          <group
            ref={condenserGroupRef}
            visible={showCondenser}
            {...partBind('condenser', 'Overhead Condenser E-102')}
          >
            <FlangedPipe
              points={[
                [0, TOWER_TOP_Y + DISH_H, 0],
                [0, 5.76, 0],
                [RACK_X, 5.76, 0],
                [RACK_X, COND_Y + 0.185, 0],
              ]}
              radius={0.056}
              mats={mats}
              xray={xrayPipes}
              bendRadius={0.2}
            />
            <PressureGauge
              position={[0.92, 5.9, 0.03]}
              label="PI-101"
              valueText="1.30"
              unit="bar"
              fraction={0.44}
              mats={mats}
            />
            <OverheadCondenser shellMode={shellMode} mats={mats} />
          </group>

          {/* 7. REFLUX DRUM V-101 + PUMP & REFLUX LINE (Clickable: reflux_drum) */}
          <group
            ref={drumGroupRef}
            visible={showDrum}
            {...partBind('reflux_drum', 'Reflux Drum V-101')}
          >
            <group position={[RACK_X, DRUM_Y, 0]}>
              {[-0.28, 0.28].map((z, idx) => (
                <mesh key={idx} position={[0, -0.22, z]} material={mats.castIron} castShadow>
                  <boxGeometry args={[0.32, 0.17, 0.08]} />
                </mesh>
              ))}
              {shellMode === 'glass' ? (
                <mesh
                  rotation={[Math.PI / 2, 0, 0]}
                  material={mats.glassShell}
                  renderOrder={5}
                  raycast={() => null}
                >
                  <cylinderGeometry args={[0.21, 0.21, 0.92, 36, 1, true]} />
                </mesh>
              ) : (
                <>
                  <mesh
                    rotation={[Math.PI / 2, 0, 0]}
                    material={mats.vesselCladding}
                    castShadow={shellMode === 'assembled'}
                  >
                    <cylinderGeometry
                      args={[
                        0.214,
                        0.214,
                        0.92,
                        36,
                        1,
                        shellMode === 'cutaway',
                        shellMode === 'cutaway' ? Math.PI * 0.72 : 0,
                        shellMode === 'cutaway' ? Math.PI * 1.28 : Math.PI * 2,
                      ]}
                    />
                  </mesh>
                  {shellMode === 'cutaway' && (
                    <mesh rotation={[Math.PI / 2, 0, 0]} material={mats.stainlessCutInner}>
                      <cylinderGeometry
                        args={[0.208, 0.208, 0.92, 36, 1, true, Math.PI * 0.72, Math.PI * 1.28]}
                      />
                    </mesh>
                  )}
                </>
              )}
              {[-0.46, 0.46].map((z, idx) => (
                <mesh key={idx} position={[0, 0, z]} scale={[1, 1, 0.65]} material={mats.vesselCladding} castShadow>
                  <sphereGeometry args={[0.214, 28, 18]} />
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
              xray={xrayPipes}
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
                [1.1, 2.98, 0],
              ]}
              radius={0.03}
              mats={mats}
              xray={xrayPipes}
              bendRadius={0.08}
            />
            <FlangedPipe
              points={[
                [1.1, 3.06, 0],
                [1.1, TRAY_TOP_Y, 0],
                [SHELL_R, TRAY_TOP_Y, 0],
              ]}
              radius={0.03}
              mats={mats}
              xray={xrayPipes}
              bendRadius={0.12}
            />
            <HandwheelValve
              position={[1.1, 3.88, 0]}
              flowDir={[0, 1, 0]}
              stemDir={[0, 0, 1]}
              pipeRadius={0.03}
              mats={mats}
            />
            <FlangedPipe
              points={[
                [RACK_X + 0.21, DRUM_Y, 0.18],
                [2.48, DRUM_Y, 0.18],
                [2.48, 1.15, 0.18],
              ]}
              radius={0.026}
              material={mats.productEmerald}
              mats={mats}
              xray={xrayPipes}
              bendRadius={0.09}
            />
            <HandwheelValve
              position={[2.48, 2.86, 0.18]}
              flowDir={[0, -1, 0]}
              stemDir={[0, 0, 1]}
              pipeRadius={0.026}
              mats={mats}
            />
          </group>

          {/* 8B. GROUNDED DISTILLATE (D) & BOTTOMS (B) TAKEOFF ROTAMETER HEADERS */}
          <group visible={showTakeoffStation}>
            <ProductTakeoffStation
              topHex={topHex}
              botHex={botHex}
              xrayPipes={xrayPipes}
              mats={mats}
            />
          </group>
        </>
      )}

      {/* 4 & 5 & 10: Catwalks, Pipe Rack & Highlight Ring (mounted in phase 3) */}
      {mountPhase >= 3 && (
        <>
          {/* 4. CATWALK PLATFORMS & CAGED SAFETY LADDER (peels outward in Stage 1 teardown) */}
          <group ref={catwalkGroupRef} visible={showCatwalksAndRack}>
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
          </group>

          {/* 5. STRUCTURAL STEEL PIPE RACK */}
          <group visible={showCatwalksAndRack}>
            {[
              [1.36, -0.36],
              [2.2, -0.36],
              [1.36, 0.36],
              [2.2, 0.36],
            ].map(([cx, cz], idx) => (
              <group key={idx} position={[cx, 0, cz]}>
                <mesh position={[0, 0.018, 0]} material={mats.castIron} receiveShadow>
                  <boxGeometry args={[0.16, 0.036, 0.16]} />
                </mesh>
                <mesh position={[0, 2.15, 0]} material={mats.carbonSteelDark} castShadow receiveShadow>
                  <boxGeometry args={[0.075, 4.3, 0.075]} />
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
                position={[2.2, my, 0]}
                rotation={[Math.PI / 4, 0, 0]}
                material={mats.carbonSteelDark}
              >
                <boxGeometry args={[0.035, 1.0, 0.035]} />
              </mesh>
            ))}
          </group>

          {/* 10. IMPERATIVELY TRACKED SELECTION HIGHLIGHT RING */}
          <mesh ref={highlightRingRef} visible={false} material={pools.highlightRingMat}>
            <torusGeometry args={[ringRadius, 0.018, 12, 48]} />
          </mesh>
        </>
      )}

      {/* 9. CONDITIONAL PROCESS OVERLAYS & CAD TEARDOWN LEADER LINES */}
      {xrayPipes && overlays.explode < 0.06 && (
        <SightFlowOverlay
          visible
          feedY={feedY}
          vaporRate={vaporV}
          liquidRate={liquidL}
          pinched={pinched}
        />
      )}
      {overlays.heatPath && !isolating && (
        <HeatPathOverlay
          visible
          qrMW={distillState?.QrMW ?? 6.31}
          qcMW={distillState?.QcMW ?? 6.69}
        />
      )}
      {overlays.explode > 0.08 && !isolating && <ExplodeLeaderLines visible />}
    </group>
  );
});
