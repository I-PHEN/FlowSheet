'use client';

/**
 * OrionPortraitStage — dedicated lightweight WebGL pedestal stage rendering the
 * animated 3D Orion Tour Guide inside the landing page showcase card.
 */

import { memo, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, OrbitControls } from '@react-three/drei';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { OrionGuideAvatar } from '@/components/three/models/OrionGuideAvatar';
import { StageLoader } from '@/components/three/StageLoader';

const subscribeDark = (cb: () => void) => {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  return () => mo.disconnect();
};

const getDarkSnapshot = () => document.documentElement.classList.contains('dark');
const getDarkServerSnapshot = () => false;

function PortraitEnvironment({ dark }: { dark: boolean }) {
  const get = useThree((s) => s.get);

  useEffect(() => {
    const { gl, scene } = get();
    const pmrem = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const rt = pmrem.fromScene(room, 0.04);
    scene.environment = rt.texture;

    return () => {
      scene.environment = null;
      rt.dispose();
      room.dispose();
      pmrem.dispose();
    };
  }, [get]);

  useEffect(() => {
    const { scene } = get();
    scene.environmentIntensity = dark ? 1.0 : 1.35;
  }, [get, dark]);

  const bgHex = dark ? '#111113' : '#DCE7E1';
  return <color attach="background" args={[bgHex]} />;
}

function ContextGuard() {
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);

  useEffect(() => {
    const canvas = gl.domElement;
    const onLost = (e: Event) => {
      e.preventDefault();
    };
    const onRestored = () => {
      invalidate();
    };
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);
    return () => {
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
    };
  }, [gl, invalidate]);

  return null;
}

function ReadyFrames({ onReady }: { onReady: () => void }) {
  const countRef = useRef(0);
  const doneRef = useRef(false);

  useFrame(() => {
    if (doneRef.current) return;
    countRef.current += 1;
    if (countRef.current >= 2) {
      doneRef.current = true;
      onReady();
    }
  });

  return null;
}

export interface OrionPortraitStageProps {
  speaking: boolean;
  inView?: boolean;
  amplitudeRef: React.RefObject<number>;
}

const OrionPortraitStage = memo(function OrionPortraitStage({
  speaking,
  inView = true,
  amplitudeRef,
}: OrionPortraitStageProps) {
  const dark = useSyncExternalStore(subscribeDark, getDarkSnapshot, getDarkServerSnapshot);
  const [ready, setReady] = useState(false);
  const handleReady = useCallback(() => setReady(true), []);

  return (
    <div className="relative h-full min-h-[300px] w-full overflow-hidden sm:min-h-[340px]">
      <div
        className={`h-full w-full transition-opacity duration-300 ${ready ? 'opacity-100' : 'opacity-0'}`}
      >
        <Canvas
          frameloop={!ready || inView || speaking ? 'always' : 'demand'}
          shadows="soft"
          dpr={[1, 1.5]}
          camera={{ fov: 35, position: [0.32, 0.88, 2.3], near: 0.05, far: 30 }}
          gl={{
            antialias: true,
            preserveDrawingBuffer: false,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 0.98,
            outputColorSpace: THREE.SRGBColorSpace,
          }}
        >
          <ContextGuard />
          <PortraitEnvironment dark={dark} />
          <hemisphereLight args={dark ? ['#ffffff', '#8a95a3', 0.9] : ['#f8fafc', '#5e7468', 1.1]} />
          <directionalLight
            position={[2.8, 4.4, 3.2]}
            intensity={dark ? 1.6 : 2.3}
            castShadow
            shadow-mapSize={[256, 256]}
            shadow-bias={-0.0004}
          />
          <directionalLight
            position={[-3.0, 2.2, -2.5]}
            intensity={dark ? 0.85 : 1.5}
            color={dark ? '#34d399' : '#10b981'}
          />

          {/* Subtle studio pedestal disc under Orion */}
          <mesh position={[0, -0.018, 0]} receiveShadow>
            <cylinderGeometry args={[1.05, 1.12, 0.032, 48]} />
            <meshStandardMaterial
              color={dark ? '#171B22' : '#C8D8CF'}
              roughness={0.78}
              metalness={0.08}
            />
          </mesh>
          <mesh position={[0, 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.72, 0.745, 48]} />
            <meshBasicMaterial
              color={dark ? '#10b981' : '#059669'}
              transparent
              opacity={dark ? 0.35 : 0.85}
            />
          </mesh>
          {!dark && (
            <mesh position={[0, 0.0025, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[0.91, 0.94, 48]} />
              <meshBasicMaterial color="#059669" transparent opacity={0.45} />
            </mesh>
          )}

          <ContactShadows
            key={dark ? 'orion-cs-dark' : 'orion-cs-light'}
            position={[0, 0.003, 0]}
            opacity={dark ? 0.5 : 0.64}
            scale={3.4}
            blur={dark ? 2.2 : 1.75}
            far={2.5}
            frames={1}
            resolution={256}
            color={dark ? '#0B0E14' : '#0F291E'}
          />

          <OrionGuideAvatar
            modelId="distillation-column"
            visible
            portrait
            mode={speaking ? 'speaking' : 'idle'}
            focusPart={null}
            dark={dark}
            externalAmplitudeRef={amplitudeRef}
          />

          <OrbitControls
            makeDefault
            target={[0, 0.66, 0]}
            enableZoom={false}
            enablePan={false}
            autoRotate={!speaking}
            autoRotateSpeed={0.9}
            minPolarAngle={Math.PI * 0.28}
            maxPolarAngle={Math.PI * 0.56}
          />

          <ReadyFrames onReady={handleReady} />
        </Canvas>
      </div>

      {!ready && <StageLoader visible label="Loading Orion..." />}
    </div>
  );
});

export default OrionPortraitStage;
