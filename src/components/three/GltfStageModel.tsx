'use client';

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Bounds, useGLTF } from '@react-three/drei';

function GltfModelInner({ src }: { src: string }) {
  const { scene } = useGLTF(src, true, true);
  const clone = useMemo(() => scene.clone(true), [scene]);
  const group = useRef<THREE.Group>(null);

  useEffect(() => {
    const g = group.current;
    if (!g) return;
    g.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(g);
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3());
    g.position.set(-c.x, -box.min.y, -c.z);
  }, [clone]);

  return (
    <group ref={group}>
      <primitive object={clone} />
    </group>
  );
}

export default function GltfStageModel({ src, fit }: { src: string; fit: boolean }) {
  const inner = <GltfModelInner src={src} />;
  if (!fit) return inner;
  return (
    <Bounds fit clip observe margin={1.2}>
      {inner}
    </Bounds>
  );
}

export function preloadGltfModel(src: string) {
  if (typeof window !== 'undefined') useGLTF.preload(src, true, true);
}
