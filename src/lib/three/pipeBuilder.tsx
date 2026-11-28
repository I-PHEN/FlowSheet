'use client';

/**
 * Reusable mechanical 3D piping & process instrumentation primitives.
 *
 * - `buildFilletedPipeGeo`: swept TubeGeometry with true tangential quadratic
 *   corner bends (no awkward overlapping sphere joints).
 * - `<BoltedFlangeRing />`: raised-face weld-neck flange + gasket + InstancedMesh hex bolts.
 * - `<FlangedPipe />`: swept pipe run with bolted flanges at endpoints.
 * - `<HandwheelValve />`: flanged cast gate valve with rising stem + spoked handwheel.
 * - `<SightGlass />`: armored industrial level gauge with guard rods & live liquid column.
 * - `<PressureGauge />`: brass siphon stem + chrome bezel + canvas Bourdon dial.
 */

import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { createGaugeDialTexture, type IndustrialMaterialSet } from './pbr';

/** Builds a smooth filleted CurvePath TubeGeometry from 3D waypoints. */
export function buildFilletedPipeGeo(
  points: ReadonlyArray<[number, number, number]>,
  radius: number,
  bendRadius = radius * 2.6,
  tubularSegments = 28,
): THREE.TubeGeometry {
  const vecs = points.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  const path = new THREE.CurvePath<THREE.Vector3>();

  if (vecs.length < 2) {
    path.add(new THREE.LineCurve3(new THREE.Vector3(), new THREE.Vector3(0, 0.01, 0)));
    return new THREE.TubeGeometry(path, 6, radius, 12, false);
  }

  let cursor = vecs[0].clone();
  for (let i = 1; i < vecs.length - 1; i++) {
    const prev = vecs[i - 1];
    const curr = vecs[i];
    const next = vecs[i + 1];

    const vIn = new THREE.Vector3().subVectors(curr, prev);
    const vOut = new THREE.Vector3().subVectors(next, curr);
    const lIn = vIn.length();
    const lOut = vOut.length();

    if (lIn < 1e-4 || lOut < 1e-4) continue;
    vIn.normalize();
    vOut.normalize();

    const d = Math.min(bendRadius, lIn * 0.42, lOut * 0.42);
    const pEnter = curr.clone().addScaledVector(vIn, -d);
    const pExit = curr.clone().addScaledVector(vOut, d);

    if (cursor.distanceTo(pEnter) > 1e-4) {
      path.add(new THREE.LineCurve3(cursor, pEnter));
    }
    path.add(new THREE.QuadraticBezierCurve3(pEnter, curr.clone(), pExit));
    cursor = pExit;
  }

  const end = vecs[vecs.length - 1];
  if (cursor.distanceTo(end) > 1e-4) {
    path.add(new THREE.LineCurve3(cursor, end));
  }

  return new THREE.TubeGeometry(path, tubularSegments, radius, 12, false);
}

/** Quaternion orienting local +Y axis along an arbitrary direction vector. */
export function quatFromY(dir: [number, number, number]): THREE.Quaternion {
  const v = new THREE.Vector3(dir[0], dir[1], dir[2]);
  if (v.lengthSq() < 1e-8) return new THREE.Quaternion();
  v.normalize();
  return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v);
}

/** Raised-face bolted flange ring with instanced hex bolts & spiral gasket. */
export function BoltedFlangeRing({
  position = [0, 0, 0],
  direction = [0, 1, 0],
  pipeRadius,
  boltCount = 8,
  mats,
}: {
  position?: [number, number, number];
  direction?: [number, number, number];
  pipeRadius: number;
  boltCount?: number;
  mats: IndustrialMaterialSet;
}) {
  const boltRef = useRef<THREE.InstancedMesh>(null);
  const [dx, dy, dz] = direction;
  const quat = useMemo(() => quatFromY([dx, dy, dz]), [dx, dy, dz]);

  const outerR = pipeRadius * 1.95;
  const boltCircleR = pipeRadius * 1.56;
  const thick = Math.max(0.018, pipeRadius * 0.55);
  const boltR = Math.max(0.0045, pipeRadius * 0.14);

  const boltGeo = useMemo(
    () => new THREE.CylinderGeometry(boltR, boltR, thick * 2.2, 6),
    [boltR, thick],
  );
  useEffect(() => () => boltGeo.dispose(), [boltGeo]);

  useLayoutEffect(() => {
    const m = boltRef.current;
    if (!m) return;
    const mat4 = new THREE.Matrix4();
    for (let i = 0; i < boltCount; i++) {
      const a = (i / boltCount) * Math.PI * 2;
      mat4.makeTranslation(Math.cos(a) * boltCircleR, 0, Math.sin(a) * boltCircleR);
      m.setMatrixAt(i, mat4);
    }
    m.instanceMatrix.needsUpdate = true;
  }, [boltCount, boltCircleR]);

  return (
    <group position={position} quaternion={quat}>
      {/* primary flange disc */}
      <mesh material={mats.flangeSteel} receiveShadow>
        <cylinderGeometry args={[outerR, outerR, thick, 16]} />
      </mesh>
      {/* tapered weld-neck collar */}
      <mesh position={[0, -thick * 0.72, 0]} material={mats.flangeSteel}>
        <cylinderGeometry args={[pipeRadius * 1.32, pipeRadius * 1.05, thick * 0.7, 14]} />
      </mesh>
      {/* gasket ring */}
      <mesh position={[0, thick * 0.56, 0]} material={mats.gasketDark}>
        <cylinderGeometry args={[pipeRadius * 1.34, pipeRadius * 1.34, 0.005, 14]} />
      </mesh>
      {/* instanced hex bolts */}
      <instancedMesh ref={boltRef} args={[undefined, undefined, boltCount]} geometry={boltGeo} material={mats.boltSteel} />
    </group>
  );
}

/** Continuous filleted process pipe run with bolted flanges at ends. */
export function FlangedPipe({
  points,
  radius,
  material,
  mats,
  bendRadius,
  flangeStart = true,
  flangeEnd = true,
  tubularSegments = 28,
  xray = false,
}: {
  points: ReadonlyArray<[number, number, number]>;
  radius: number;
  material?: THREE.Material;
  mats: IndustrialMaterialSet;
  bendRadius?: number;
  flangeStart?: boolean;
  flangeEnd?: boolean;
  tubularSegments?: number;
  xray?: boolean;
}) {
  const ptsKey = points
    .map((p) => `${p[0].toFixed(4)},${p[1].toFixed(4)},${p[2].toFixed(4)}`)
    .join('|');

  const stablePoints = useMemo<Array<[number, number, number]>>(
    () =>
      ptsKey
        ? ptsKey.split('|').map((seg) => {
            const parts = seg.split(',');
            return [Number(parts[0]), Number(parts[1]), Number(parts[2])];
          })
        : [],
    [ptsKey],
  );

  const geo = useMemo(
    () => buildFilletedPipeGeo(stablePoints, radius, bendRadius, tubularSegments),
    [stablePoints, radius, bendRadius, tubularSegments],
  );
  useEffect(() => () => geo.dispose(), [geo]);

  const startDir = useMemo<[number, number, number]>(() => {
    if (stablePoints.length < 2) return [0, 1, 0];
    return [
      stablePoints[1][0] - stablePoints[0][0],
      stablePoints[1][1] - stablePoints[0][1],
      stablePoints[1][2] - stablePoints[0][2],
    ];
  }, [stablePoints]);

  const endDir = useMemo<[number, number, number]>(() => {
    const n = stablePoints.length;
    if (n < 2) return [0, 1, 0];
    return [
      stablePoints[n - 1][0] - stablePoints[n - 2][0],
      stablePoints[n - 1][1] - stablePoints[n - 2][1],
      stablePoints[n - 1][2] - stablePoints[n - 2][2],
    ];
  }, [stablePoints]);

  const pipeMat = xray ? mats.xrayPipeGlass : (material ?? mats.stainlessShell);

  return (
    <group>
      <mesh
        geometry={geo}
        material={pipeMat}
        castShadow={!xray}
        receiveShadow={!xray}
        renderOrder={xray ? 6 : 0}
      />
      {flangeStart && stablePoints.length >= 2 && (
        <BoltedFlangeRing position={stablePoints[0]} direction={startDir} pipeRadius={radius} mats={mats} />
      )}
      {flangeEnd && stablePoints.length >= 2 && (
        <BoltedFlangeRing
          position={stablePoints[stablePoints.length - 1]}
          direction={endDir}
          pipeRadius={radius}
          mats={mats}
        />
      )}
    </group>
  );
}

/** Cast flanged industrial gate valve with bonnet, rising stem & spoked handwheel. */
export function HandwheelValve({
  position,
  flowDir = [1, 0, 0],
  stemDir = [0, 1, 0],
  pipeRadius = 0.032,
  mats,
}: {
  position: [number, number, number];
  flowDir?: [number, number, number];
  stemDir?: [number, number, number];
  pipeRadius?: number;
  mats: IndustrialMaterialSet;
}) {
  const [fx, fy, fz] = flowDir;
  const [sx, sy, sz] = stemDir;
  const basisQuat = useMemo(() => {
    const x = new THREE.Vector3(fx, fy, fz);
    if (x.lengthSq() < 1e-8) x.set(1, 0, 0);
    else x.normalize();

    const yGuess = new THREE.Vector3(sx, sy, sz);
    if (yGuess.lengthSq() < 1e-8) yGuess.set(0, 1, 0);
    else yGuess.normalize();

    // guard parallel flowDir and stemDir
    const z = new THREE.Vector3().crossVectors(x, yGuess);
    if (z.lengthSq() < 1e-6) {
      const alt = Math.abs(x.z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
      z.crossVectors(x, alt);
    }
    z.normalize();
    const y = new THREE.Vector3().crossVectors(z, x).normalize();
    const m = new THREE.Matrix4().makeBasis(x, y, z);
    return new THREE.Quaternion().setFromRotationMatrix(m);
  }, [fx, fy, fz, sx, sy, sz]);

  const bodyLen = pipeRadius * 4.4;
  const wheelR = Math.max(0.068, pipeRadius * 2.3);
  const stemH = pipeRadius * 3.8;

  return (
    <group position={position} quaternion={basisQuat}>
      {/* inline valve barrel + central gate body */}
      <mesh rotation={[0, 0, Math.PI / 2]} material={mats.castIron} receiveShadow>
        <cylinderGeometry args={[pipeRadius * 1.3, pipeRadius * 1.3, bodyLen, 14]} />
      </mesh>
      <mesh material={mats.castIron}>
        <boxGeometry args={[pipeRadius * 2.4, pipeRadius * 2.7, pipeRadius * 2.3]} />
      </mesh>
      {/* end flanges */}
      <BoltedFlangeRing position={[-bodyLen / 2, 0, 0]} direction={[1, 0, 0]} pipeRadius={pipeRadius} boltCount={6} mats={mats} />
      <BoltedFlangeRing position={[bodyLen / 2, 0, 0]} direction={[1, 0, 0]} pipeRadius={pipeRadius} boltCount={6} mats={mats} />
      {/* bonnet + gland nut */}
      <mesh position={[0, pipeRadius * 1.85, 0]} material={mats.flangeSteel}>
        <cylinderGeometry args={[pipeRadius * 1.1, pipeRadius * 1.25, pipeRadius * 1.1, 14]} />
      </mesh>
      <mesh position={[0, pipeRadius * 2.5, 0]} material={mats.brass}>
        <cylinderGeometry args={[pipeRadius * 0.55, pipeRadius * 0.55, pipeRadius * 0.45, 6]} />
      </mesh>
      {/* rising stem */}
      <mesh position={[0, pipeRadius * 1.8 + stemH * 0.5, 0]} material={mats.stainlessMachinedRim}>
        <cylinderGeometry args={[pipeRadius * 0.22, pipeRadius * 0.22, stemH, 10]} />
      </mesh>
      {/* spoked red handwheel */}
      <group position={[0, pipeRadius * 1.8 + stemH, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} material={mats.valveRed}>
          <torusGeometry args={[wheelR, pipeRadius * 0.22, 10, 20]} />
        </mesh>
        {[0, Math.PI / 2].map((a, idx) => (
          <mesh key={idx} rotation={[0, a, Math.PI / 2]} material={mats.valveRed}>
            <cylinderGeometry args={[pipeRadius * 0.14, pipeRadius * 0.14, wheelR * 1.9, 8]} />
          </mesh>
        ))}
        <mesh material={mats.brass}>
          <cylinderGeometry args={[pipeRadius * 0.42, pipeRadius * 0.42, pipeRadius * 0.4, 12]} />
        </mesh>
      </group>
    </group>
  );
}

/** Armored industrial tubular level sight-glass with guard rods & dynamic fluid level. */
export function SightGlass({
  position,
  height = 0.42,
  level = 0.55,
  liquidColor = '#3282b8',
  mats,
}: {
  position: [number, number, number];
  height?: number;
  level?: number;
  liquidColor?: string;
  mats: IndustrialMaterialSet;
}) {
  const clamped = Math.max(0.08, Math.min(0.94, level));
  const tubeH = height - 0.06;
  const liqH = tubeH * clamped;

  const liqMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#3282b8', roughness: 0.18, metalness: 0.05 }),
    [],
  );
  useEffect(() => () => liqMat.dispose(), [liqMat]);
  useEffect(() => {
    liqMat.color.set(liquidColor);
  }, [liqMat, liquidColor]);

  return (
    <group position={position}>
      {/* top & bottom forged isolation blocks */}
      {[-height / 2, height / 2].map((y, idx) => (
        <group key={idx} position={[0, y, 0]}>
          <mesh material={mats.castIron}>
            <boxGeometry args={[0.044, 0.036, 0.056]} />
          </mesh>
          <mesh position={[-0.042, 0, 0]} rotation={[0, 0, Math.PI / 2]} material={mats.flangeSteel}>
            <cylinderGeometry args={[0.012, 0.012, 0.06, 12]} />
          </mesh>
        </group>
      ))}
      {/* twin vertical stainless guard rods */}
      {[-0.022, 0.022].map((dz, idx) => (
        <mesh key={idx} position={[0.014, 0, dz]} material={mats.stainlessMachinedRim}>
          <cylinderGeometry args={[0.004, 0.004, height, 8]} />
        </mesh>
      ))}
      {/* live inner liquid column (unit-height cylinder scaled smoothly on Y) */}
      <mesh
        position={[0, -tubeH / 2 + liqH / 2, 0]}
        scale={[1, liqH, 1]}
        material={liqMat}
      >
        <cylinderGeometry args={[0.012, 0.012, 1, 14]} />
      </mesh>
      {/* outer borosilicate glass tube */}
      <mesh material={mats.sightGlass} renderOrder={4}>
        <cylinderGeometry args={[0.018, 0.018, tubeH, 16]} />
      </mesh>
    </group>
  );
}

/** Bourdon pressure/temperature dial gauge with brass siphon stem. */
export function PressureGauge({
  position,
  rotation = [0, 0, 0],
  label,
  valueText,
  unit,
  fraction = 0.55,
  radius = 0.065,
  mats,
}: {
  position: [number, number, number];
  rotation?: [number, number, number];
  label: string;
  valueText: string;
  unit: string;
  fraction?: number;
  radius?: number;
  mats: IndustrialMaterialSet;
}) {
  const dialTex = useMemo(
    () => createGaugeDialTexture(label, valueText, unit, fraction),
    [label, valueText, unit, fraction],
  );

  return (
    <group position={position} rotation={rotation}>
      {/* brass stem + hex nut */}
      <mesh position={[0, -radius - 0.03, 0]} material={mats.brass}>
        <cylinderGeometry args={[0.009, 0.009, 0.07, 10]} />
      </mesh>
      <mesh position={[0, -radius - 0.015, 0]} material={mats.brass}>
        <cylinderGeometry args={[0.016, 0.016, 0.018, 6]} />
      </mesh>
      {/* chrome bezel housing */}
      <mesh rotation={[Math.PI / 2, 0, 0]} material={mats.chromeBezel}>
        <cylinderGeometry args={[radius, radius, 0.036, 18]} />
      </mesh>
      {/* glass-covered dial face */}
      <mesh position={[0, 0, 0.019]}>
        <circleGeometry args={[radius * 0.9, 18]} />
        <meshStandardMaterial map={dialTex} roughness={0.22} metalness={0.04} />
      </mesh>
    </group>
  );
}
