'use client';

/**
 * ModelStage — locked 60 FPS procedural 3D equipment stage.
 *
 * Features:
 * - RoomEnvironment PMREM studio reflections + ACES Filmic tone mapping
 * - Dynamic PCFSoftShadowMap (1024px) tracking the camera orbit target + baked ContactShadows
 * - Smooth cubic-smoothstep CameraRig for engineering camera presets
 * - Direct click-to-inspect & hover identification on 3D hardware assemblies (zero pin clutter)
 */

import {
  type ComponentRef,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Bounds, ContactShadows, Grid, OrbitControls, useGLTF } from '@react-three/drei';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { ModelEntry } from '@/lib/three/registry';
import { createStudioFloorMaps } from '@/lib/three/pbr';
import { useSafeDispose } from '@/lib/three/useDispose';
import type {
  CameraPreset,
  ColorMode3D,
  Distill3dState,
  ShellMode,
} from '@/lib/three/types';
import { ShellAndTubeModel } from './models/ShellAndTube';
import { DistillationColumnModel } from './models/DistillationColumn';
import { OrionGuideAvatar, type OrionGuideMode } from './models/OrionGuideAvatar';
import { StageLoader } from './StageLoader';

type OrbitHandle = ComponentRef<typeof OrbitControls>;

function useStageTheme() {
  const read = () => {
    if (typeof window === 'undefined') {
      return { canvas: '#EDF1F5', inkSoft: '#414D59', bandLine: '#CBD4DC', ink: '#1D242C', dark: false };
    }
    const cs = getComputedStyle(document.documentElement);
    const v = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
    return {
      canvas: v('--fs-canvas', '#EDF1F5'),
      ink: v('--fs-ink', '#1D242C'),
      inkSoft: v('--fs-ink-soft', '#414D59'),
      bandLine: v('--fs-band-line', '#CBD4DC'),
      dark: document.documentElement.classList.contains('dark'),
    };
  };
  const [theme, setTheme] = useState(read);
  useEffect(() => {
    const obs = new MutationObserver(() => setTheme(read()));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);
  return theme;
}

function GltfModel({ src }: { src: string }) {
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

/** RoomEnvironment PMREM + explicit studio background & fog. */
function StudioEnvironment({ dark }: { dark: boolean }) {
  const get = useThree((s) => s.get);

  useEffect(() => {
    const { gl, scene } = get();
    const pmrem = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const rt = pmrem.fromScene(room, 0.04);
    scene.environment = rt.texture;
    scene.environmentIntensity = dark ? 0.95 : 1.15;

    return () => {
      scene.environment = null;
      rt.dispose();
      room.dispose();
      pmrem.dispose();
    };
  }, [get, dark]);

  const bgHex = dark ? '#0B0B0D' : '#EEF1F5';
  return (
    <>
      <color attach="background" args={[bgHex]} />
      <fog attach="fog" args={[bgHex, 18, 48]} />
    </>
  );
}

/** Architectural studio pad resting flush under y = 0 (single-frame baked contact shadow). */
function StudioFloor({
  dark,
  bandLine,
  inkSoft,
  ink,
}: {
  dark: boolean;
  bandLine: string;
  inkSoft: string;
  ink: string;
}) {
  const floorTex = useMemo(() => createStudioFloorMaps(dark), [dark]);
  useSafeDispose(floorTex, (t) => t.map.dispose());

  return (
    <group>
      <mesh position={[0, -0.021, 0]} receiveShadow>
        <cylinderGeometry args={[10.5, 10.5, 0.04, 64]} />
        <meshStandardMaterial
          map={floorTex.map}
          roughness={dark ? 0.85 : 0.78}
          metalness={0.05}
        />
      </mesh>
      <ContactShadows
        key={dark ? 'cs-dark' : 'cs-light'}
        position={[0, 0.002, 0]}
        opacity={dark ? 0.44 : 0.36}
        scale={10}
        blur={2.4}
        far={4}
        frames={1}
        resolution={512}
        color={ink}
      />
      <Grid
        position={[0, 0.004, 0]}
        args={[18, 18]}
        cellSize={0.5}
        cellThickness={0.5}
        cellColor={dark ? bandLine : '#D0D8E2'}
        sectionSize={2}
        sectionThickness={1.0}
        sectionColor={dark ? inkSoft : '#A5B2C0'}
        fadeDistance={13}
        fadeStrength={1.5}
        infiniteGrid
      />
    </group>
  );
}

/** Key + Rim studio lights with dynamic shadow frustum fitted to OrbitControls target. */
function StudioLights({
  controlsRef,
}: {
  controlsRef: React.RefObject<OrbitHandle | null>;
}) {
  const sunRef = useRef<THREE.DirectionalLight>(null);
  const { camera } = useThree();
  const dirVec = useMemo(() => new THREE.Vector3(0.48, 0.85, 0.56).normalize(), []);

  useFrame(() => {
    const light = sunRef.current;
    const ctrl = controlsRef.current;
    if (!light || !ctrl) return;
    const target = ctrl.target;
    const dist = camera.position.distanceTo(target);
    const ext = Math.max(2.4, Math.min(8.5, dist * 0.72));

    light.position.copy(target).addScaledVector(dirVec, 11);
    light.target.position.copy(target);
    light.target.updateMatrixWorld();

    const cam = light.shadow.camera;
    if (Math.abs(cam.right - ext) > 0.2) {
      cam.left = -ext;
      cam.right = ext;
      cam.top = ext;
      cam.bottom = -ext;
      cam.near = 1;
      cam.far = 28;
      cam.updateProjectionMatrix();
    }
  });

  return (
    <>
      <hemisphereLight args={[0xffffff, 0x9aa4b0, 0.88]} />
      <directionalLight
        ref={sunRef}
        position={[5.5, 9.5, 6.2]}
        intensity={1.58}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.025}
        shadow-radius={3}
      />
      <directionalLight position={[-6, 4.5, -5.5]} intensity={0.65} color="#dcecff" />
    </>
  );
}

/** Smooth 1100 ms cubic-smoothstep camera preset tween that yields on user input. */
function CameraRig({
  presets,
  activePresetId,
  controlsRef,
  onUserInteract,
}: {
  presets?: CameraPreset[];
  activePresetId?: string;
  controlsRef: React.RefObject<OrbitHandle | null>;
  onUserInteract: () => void;
}) {
  const get = useThree((s) => s.get);
  const tweenRef = useRef<{
    startMs: number;
    durMs: number;
    fromPos: THREE.Vector3;
    toPos: THREE.Vector3;
    fromTarget: THREE.Vector3;
    toTarget: THREE.Vector3;
    fromFov: number;
    toFov: number;
  } | null>(null);

  useEffect(() => {
    const ctrl = controlsRef.current;
    if (!ctrl) return;
    const onStart = () => {
      tweenRef.current = null;
      onUserInteract();
    };
    ctrl.addEventListener('start', onStart);
    return () => ctrl.removeEventListener('start', onStart);
  }, [controlsRef, onUserInteract]);

  const appliedInitialRef = useRef<string | null>(null);
  const presetsRef = useRef(presets);
  useEffect(() => {
    presetsRef.current = presets;
  }, [presets]);

  useEffect(() => {
    const list = presetsRef.current;
    if (!list || list.length === 0) return;
    const targetPreset = list.find((p) => p.id === activePresetId) ?? list[0];
    if (!targetPreset) return;

    const { camera } = get();
    const ctrl = controlsRef.current;
    const reduced =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    const toPos = new THREE.Vector3(...targetPreset.position);
    const toTarget = new THREE.Vector3(...targetPreset.target);
    const toFov = targetPreset.fov ?? 36;

    // First mount snaps directly to the initial preset without disorienting swoop
    if (appliedInitialRef.current === null || reduced) {
      appliedInitialRef.current = targetPreset.id;
      camera.position.copy(toPos);
      if (camera instanceof THREE.PerspectiveCamera) {
        camera.fov = toFov;
        camera.updateProjectionMatrix();
      }
      if (ctrl) {
        ctrl.target.copy(toTarget);
        ctrl.update();
      }
      tweenRef.current = null;
      return;
    }

    appliedInitialRef.current = targetPreset.id;
    tweenRef.current = {
      startMs: performance.now(),
      durMs: 1100,
      fromPos: camera.position.clone(),
      toPos,
      fromTarget: ctrl ? ctrl.target.clone() : new THREE.Vector3(),
      toTarget,
      fromFov: camera instanceof THREE.PerspectiveCamera ? camera.fov : 36,
      toFov,
    };
  }, [activePresetId, get, controlsRef]);

  useFrame(() => {
    const tw = tweenRef.current;
    if (!tw) return;
    const { camera } = get();
    const ctrl = controlsRef.current;
    const u = Math.min(1, (performance.now() - tw.startMs) / tw.durMs);
    const e = u * u * (3 - 2 * u);

    camera.position.lerpVectors(tw.fromPos, tw.toPos, e);
    if (ctrl) {
      ctrl.target.lerpVectors(tw.fromTarget, tw.toTarget, e);
      ctrl.update();
    }
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = tw.fromFov + (tw.toFov - tw.fromFov) * e;
      camera.updateProjectionMatrix();
    }

    if (u >= 1) tweenRef.current = null;
  });

  return null;
}

function SceneReadyNotifier({ onReady }: { onReady: () => void }) {
  const framesRef = useRef(0);
  const firedRef = useRef(false);

  useFrame(() => {
    if (firedRef.current) return;
    framesRef.current += 1;
    if (framesRef.current >= 2) {
      firedRef.current = true;
      onReady();
    }
  });

  return null;
}

export interface ModelStageProps {
  model: ModelEntry;
  /** legacy boolean cutaway fallback (used if shellMode is omitted) */
  cutaway?: boolean;
  shellMode?: ShellMode;
  colorMode?: ColorMode3D;
  distillState?: Distill3dState;
  cameraPresets?: CameraPreset[];
  activePresetId?: string;
  selectedPartId?: string | null;
  highlightedPartId?: string | null;
  onPartSelect?: (partId: string | null) => void;
  orionGuide?: {
    visible: boolean;
    mode: OrionGuideMode;
    focusPart: string | null;
    onAvatarClick?: () => void;
  };
  /** initial turntable — defaults false when presets are active */
  spin?: boolean;
}

export default function ModelStage({
  model,
  cutaway = false,
  shellMode,
  colorMode = 'realistic',
  distillState,
  cameraPresets,
  activePresetId,
  selectedPartId = null,
  highlightedPartId = null,
  onPartSelect,
  orionGuide,
  spin = false,
}: ModelStageProps) {
  const theme = useStageTheme();
  const effectiveShell: ShellMode = shellMode ?? (cutaway ? 'cutaway' : 'assembled');
  const [spinning, setSpinning] = useState(spin);
  const [hoveredPart, setHoveredPart] = useState<{ id: string; label: string } | null>(null);
  const [readyModelId, setReadyModelId] = useState<string | null>(null);
  const isReady = readyModelId === model.id;
  const controlsRef = useRef<OrbitHandle | null>(null);

  const initialPreset = cameraPresets?.[0];
  const initialCamPos = initialPreset?.position ?? [3.6, 2.3, 4.5];
  const initialFov = initialPreset?.fov ?? 36;
  const hasPresets = Boolean(cameraPresets && cameraPresets.length > 0);

  const renderEquipment = () => {
    if (model.component === 'shell-and-tube') {
      return (
        <ShellAndTubeModel
          shellMode={effectiveShell}
          dark={theme.dark}
          selectedPartId={selectedPartId}
          highlightedPartId={highlightedPartId}
          onPartSelect={(id) => onPartSelect?.(id)}
          onPartHover={setHoveredPart}
        />
      );
    }
    if (model.component === 'distillation-column') {
      return (
        <DistillationColumnModel
          shellMode={effectiveShell}
          colorMode={colorMode}
          distillState={distillState}
          dark={theme.dark}
          selectedPartId={selectedPartId}
          highlightedPartId={highlightedPartId}
          onPartSelect={(id) => onPartSelect?.(id)}
          onPartHover={setHoveredPart}
        />
      );
    }
    if (model.src) return <GltfModel src={model.src} />;
    return null;
  };

  return (
    <div
      className="relative h-full w-full overflow-hidden"
      style={{ cursor: hoveredPart ? 'pointer' : 'grab' }}
    >
      <div
        className={`h-full w-full transition-opacity duration-300 ${isReady ? 'opacity-100' : 'opacity-0'}`}
      >
        <Canvas
          shadows="soft"
          dpr={[1, 1.5]}
          camera={{ fov: initialFov, position: initialCamPos, near: 0.05, far: 80 }}
          gl={{
            antialias: true,
            preserveDrawingBuffer: false,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 0.96,
            outputColorSpace: THREE.SRGBColorSpace,
          }}
          onPointerDown={() => setSpinning(false)}
          onWheel={() => setSpinning(false)}
          onPointerMissed={() => onPartSelect?.(null)}
        >
          <StudioEnvironment dark={theme.dark} />
          <StudioLights controlsRef={controlsRef} />

          {hasPresets ? (
            renderEquipment()
          ) : (
            <Bounds fit clip observe margin={1.2}>
              {renderEquipment()}
            </Bounds>
          )}

          {orionGuide &&
            (model.component === 'distillation-column' || model.component === 'shell-and-tube') && (
              <OrionGuideAvatar
                modelId={model.component}
                visible={orionGuide.visible}
                mode={orionGuide.mode}
                focusPart={orionGuide.focusPart}
                feedStage={distillState?.feedStage}
                stages={distillState?.stages}
                dark={theme.dark}
                onAvatarClick={orionGuide.onAvatarClick}
              />
            )}

          <StudioFloor
            dark={theme.dark}
            bandLine={theme.bandLine}
            inkSoft={theme.inkSoft}
            ink={theme.ink}
          />

          <OrbitControls
            ref={controlsRef}
            makeDefault
            enableDamping
            dampingFactor={0.08}
            autoRotate={spinning}
            autoRotateSpeed={0.65}
            minDistance={0.6}
            maxDistance={16}
            maxPolarAngle={Math.PI / 2 - 0.02}
          />

          <CameraRig
            presets={cameraPresets}
            activePresetId={activePresetId}
            controlsRef={controlsRef}
            onUserInteract={() => setSpinning(false)}
          />

          <SceneReadyNotifier key={model.id} onReady={() => setReadyModelId(model.id)} />
        </Canvas>
      </div>

      <StageLoader visible={!isReady} label="Loading 3D model..." />

      {/* Clean direct-hover identification pill (replaces floating numbered pins) */}
      {isReady && hoveredPart && (
        <div
          className="pointer-events-none absolute left-1/2 top-14 z-20 -translate-x-1/2 whitespace-nowrap rounded-full border px-3 py-1 font-mono text-[10px] font-bold tracking-[0.12em] shadow-sm"
          style={{
            background: theme.dark ? 'rgba(20, 23, 28, 0.92)' : 'rgba(255, 255, 255, 0.94)',
            borderColor: theme.bandLine,
            color: theme.ink,
          }}
        >
          CLICK TO INSPECT · {hoveredPart.label}
        </div>
      )}
    </div>
  );
}

export function preloadModel(src: string) {
  if (typeof window !== 'undefined') useGLTF.preload(src, true, true);
}
