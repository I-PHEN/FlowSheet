import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface MergePart {
  geometry: THREE.BufferGeometry;
  position?: [number, number, number];
  rotation?: [number, number, number];
  quaternion?: THREE.Quaternion;
  scale?: [number, number, number];
}

const ZERO_VEC = new THREE.Vector3(0, 0, 0);
const ONE_VEC = new THREE.Vector3(1, 1, 1);
const ID_QUAT = new THREE.Quaternion();

/**
 * Merges static BufferGeometry parts into one single BufferGeometry draw call.
 * Converts each part to non-indexed form, applies transforms, and normalizes
 * attributes (`position`, `normal`, optional `uv`) so mergeGeometries never fails.
 */
export function mergeStaticParts(
  parts: MergePart[],
  keepUv = false,
  disposeInputs = true,
): THREE.BufferGeometry {
  if (parts.length === 0) return new THREE.BufferGeometry();

  const normalized: THREE.BufferGeometry[] = [];
  const mat4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const euler = new THREE.Euler();

  for (const part of parts) {
    const g = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();

    if (part.position) pos.set(part.position[0], part.position[1], part.position[2]);
    else pos.copy(ZERO_VEC);

    if (part.quaternion) quat.copy(part.quaternion);
    else if (part.rotation) {
      euler.set(part.rotation[0], part.rotation[1], part.rotation[2]);
      quat.setFromEuler(euler);
    } else quat.copy(ID_QUAT);

    if (part.scale) scale.set(part.scale[0], part.scale[1], part.scale[2]);
    else scale.copy(ONE_VEC);

    mat4.compose(pos, quat, scale);
    g.applyMatrix4(mat4);

    if (!g.getAttribute('normal')) {
      g.computeVertexNormals();
    }

    for (const attrName of Object.keys(g.attributes)) {
      if (attrName !== 'position' && attrName !== 'normal' && !(keepUv && attrName === 'uv')) {
        g.deleteAttribute(attrName);
      }
    }

    if (keepUv && !g.getAttribute('uv')) {
      const vertCount = g.getAttribute('position')?.count ?? 0;
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(vertCount * 2), 2));
    }

    normalized.push(g);
  }

  const merged = mergeGeometries(normalized, false);
  for (const g of normalized) g.dispose();

  if (disposeInputs) {
    const seen = new Set<THREE.BufferGeometry>();
    for (const part of parts) {
      if (!seen.has(part.geometry)) {
        seen.add(part.geometry);
        part.geometry.dispose();
      }
    }
  }

  return merged ?? new THREE.BufferGeometry();
}
