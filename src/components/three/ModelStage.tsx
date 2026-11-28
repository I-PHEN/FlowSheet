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
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, OrbitControls } from '@react-three/drei';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createSoftShadowTexture, createStudioFloorMaps } from '@/lib/three/pbr';
import {
  DEFAULT_OVERLAYS_3D,
  type CameraPreset,
  type ColorMode3D,
  type Distill3dState,
  type ModelEntry,
  type ShellMode,
  type StageOverlays3D,
} from '@/lib/three/types';
import { DistillationColumnModel } from './models/DistillationColumn';
import { StageLoader } from './StageLoader';

const LazyGltfStageModel = lazy(() => import('./GltfStageModel'));

type OrbitHandle = ComponentRef<typeof OrbitControls>;

function useStageTheme() {
  const read = () => {
    if (typeof window === 'undefined') {
      return { canvas: '#DCE3EC', inkSoft: '#334155', bandLine: '#BFC9D6', ink: '#0F172A', dark: false };
    }
    const cs = getComputedStyle(document.documentElement);
    const v = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
    return {
      canvas: v('--fs-canvas', '#DCE3EC'),
      ink: v('--fs-ink', '#0F172A'),
      inkSoft: v('--fs-ink-soft', '#334155'),
      bandLine: v('--fs-band-line', '#BFC9D6'),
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

/** RoomEnvironment PMREM + explicit studio background & fog. */
const _pmremCache = new WeakMap<THREE.WebGLRenderer, THREE.Texture>();
const NO_RAYCAST = () => null;

function StudioEnvironment({ dark }: { dark: boolean }) {
  const get = useThree((s) => s.get);

  useEffect(() => {
    const { gl, scene } = get();
    let envTex = _pmremCache.get(gl);
    if (!envTex) {
      const pmrem = new THREE.PMREMGenerator(gl);
      const room = new RoomEnvironment();
      const rt = pmrem.fromScene(room, 0.04);
      envTex = rt.texture;
      _pmremCache.set(gl, envTex);
      room.dispose();
      pmrem.dispose();
    }
    scene.environment = envTex;
    scene.environmentIntensity = dark ? 0.92 : 0.56;

    return () => {
      scene.environment = null;
    };
  }, [get, dark]);

  const bgHex = dark ? '#131A24' : '#B7C4D4';
  return (
    <>
      <color attach="background" args={[bgHex]} />
      <fog attach="fog" args={[bgHex, 16, 38]} />
    </>
  );
}

/** Unit-Ops High-Bay floor, raised containment skid pad, safety perimeter, and architectural backdrop. */
function PilotBayEnvironment({
  dark,
  ink,
  showContactShadows = false,
  preview = false,
}: {
  dark: boolean;
  ink: string;
  showContactShadows?: boolean;
  preview?: boolean;
}) {
  const floorTex = useMemo(() => createStudioFloorMaps(dark), [dark]);
  const softShadowTex = useMemo(() => (preview ? createSoftShadowTexture() : null), [preview]);
  const padColor = dark ? '#202834' : '#A9B8CB';
  const wallColor = dark ? '#18202A' : '#C8D4E2';
  const dadoColor = dark ? '#242F3D' : '#93A3B8';
  const pilasterColor = dark ? '#1E2733' : '#B5C3D4';
  const safetyYellow = '#eab308';

  return (
    <group>
      {/* Main unit-ops bay concrete floor below skid */}
      <mesh position={[0, -0.052, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow raycast={NO_RAYCAST}>
        <planeGeometry args={[30, 26]} />
        <meshStandardMaterial
          map={floorTex.map}
          roughness={dark ? 0.88 : 0.9}
          metalness={0.04}
        />
      </mesh>

      {/* Unified concrete containment skid pad (top surface flush at y = 0.000) */}
      <mesh position={[0.35, -0.025, 0]} receiveShadow raycast={NO_RAYCAST}>
        <boxGeometry args={[5.6, 0.05, 2.5]} />
        <meshStandardMaterial color={padColor} roughness={0.78} metalness={0.08} />
      </mesh>

      {/* Lightweight grounded soft shadow quad for preview renders (zero GPU shadow pass) */}
      {preview && softShadowTex && (
        <mesh position={[0.35, 0.0025, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={NO_RAYCAST}>
          <planeGeometry args={[6.2, 3.2]} />
          <meshBasicMaterial
            map={softShadowTex}
            transparent
            opacity={dark ? 0.52 : 0.36}
            depthWrite={false}
          />
        </mesh>
      )}

      {/* OSHA yellow safety perimeter border flush on containment pad edge */}
      <mesh position={[0.35, 0.002, 1.225]} raycast={NO_RAYCAST}>
        <boxGeometry args={[5.6, 0.004, 0.05]} />
        <meshStandardMaterial color={safetyYellow} roughness={0.55} metalness={0.05} />
      </mesh>
      <mesh position={[0.35, 0.002, -1.225]} raycast={NO_RAYCAST}>
        <boxGeometry args={[5.6, 0.004, 0.05]} />
        <meshStandardMaterial color={safetyYellow} roughness={0.55} metalness={0.05} />
      </mesh>
      <mesh position={[-2.425, 0.002, 0]} raycast={NO_RAYCAST}>
        <boxGeometry args={[0.05, 0.004, 2.4]} />
        <meshStandardMaterial color={safetyYellow} roughness={0.55} metalness={0.05} />
      </mesh>
      <mesh position={[3.125, 0.002, 0]} raycast={NO_RAYCAST}>
        <boxGeometry args={[0.05, 0.004, 2.4]} />
        <meshStandardMaterial color={safetyYellow} roughness={0.55} metalness={0.05} />
      </mesh>

      {/* Subtle high-bay rear wall + pilasters (front-facing only so rear orbit stays clear) */}
      <group position={[0.35, 0, -8.5]}>
        <mesh position={[0, 4.4, 0]} raycast={NO_RAYCAST}>
          <planeGeometry args={[28, 9.2]} />
          <meshStandardMaterial color={wallColor} roughness={0.94} metalness={0.02} side={THREE.FrontSide} />
        </mesh>
        <mesh position={[0, 1.25, 0.02]} raycast={NO_RAYCAST}>
          <planeGeometry args={[28, 0.14]} />
          <meshStandardMaterial color={dadoColor} roughness={0.85} metalness={0.05} side={THREE.FrontSide} />
        </mesh>
        {[-6, -2, 2, 6].map((px) => (
          <mesh key={px} position={[px, 4.4, 0.04]} raycast={NO_RAYCAST}>
            <planeGeometry args={[0.34, 9.2]} />
            <meshStandardMaterial color={pilasterColor} roughness={0.88} metalness={0.05} side={THREE.FrontSide} />
          </mesh>
        ))}
      </group>

      {showContactShadows && (
        <ContactShadows
          key={dark ? 'cs-dark' : 'cs-light'}
          position={[0.35, 0.003, 0]}
          opacity={dark ? 0.44 : 0.48}
          scale={11}
          blur={2.4}
          far={4}
          frames={1}
          resolution={256}
          color={ink}
        />
      )}
    </group>
  );
}

/** Key + Rim studio lights with dynamic shadow frustum fitted to OrbitControls target. */
function StudioLights({
  controlsRef,
  preview = false,
  dark = false,
  castShadows = true,
}: {
  controlsRef: React.RefObject<OrbitHandle | null>;
  preview?: boolean;
  dark?: boolean;
  castShadows?: boolean;
}) {
  const sunRef = useRef<THREE.DirectionalLight>(null);
  const { camera } = useThree();
  const dirVec = useMemo(() => new THREE.Vector3(0.48, 0.85, 0.56).normalize(), []);

  useFrame(() => {
    if (preview) return;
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
      <hemisphereLight args={[dark ? 0xffffff : 0xf4f8fc, dark ? 0x9aa4b0 : 0x4f5d70, dark ? 0.82 : 0.48]} />
      <directionalLight
        ref={sunRef}
        position={[5.5, 9.5, 6.2]}
        intensity={dark ? 1.58 : 1.28}
        color={dark ? '#ffffff' : '#fffaf0'}
        castShadow={castShadows}
        shadow-mapSize={preview ? [512, 512] : [1024, 1024]}
        shadow-camera-left={-5.5}
        shadow-camera-right={5.5}
        shadow-camera-top={6.5}
        shadow-camera-bottom={-3.5}
        shadow-camera-near={1}
        shadow-camera-far={28}
        shadow-bias={-0.0004}
        shadow-normalBias={0.025}
        shadow-radius={3}
      />
      <directionalLight position={[-6, 4.5, -5.5]} intensity={dark ? 0.65 : 0.38} color="#dcecff" />
    </>
  );
}

/** Smooth 1100 ms cubic-smoothstep camera preset tween that yields on user input. */
function CameraRig({
  presets,
  activePresetId,
  focusNonce = 0,
  snapKey = 'default',
  controlsRef,
  onUserInteract,
}: {
  presets?: CameraPreset[];
  activePresetId?: string;
  focusNonce?: number;
  snapKey?: string;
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
  const lastSnapKeyRef = useRef<string | null>(null);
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
    const modeSwitched = lastSnapKeyRef.current !== snapKey;
    lastSnapKeyRef.current = snapKey;

    // First mount or route mode switch snaps directly without disorienting swoop
    if (appliedInitialRef.current === null || modeSwitched || reduced) {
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
  }, [activePresetId, focusNonce, snapKey, get, controlsRef]);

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

function SceneReadyNotifier({
  readyToSignal = true,
  onReady,
}: {
  readyToSignal?: boolean;
  onReady: () => void;
}) {
  const framesRef = useRef(0);
  const firedRef = useRef(false);

  useFrame(() => {
    if (firedRef.current || !readyToSignal) return;
    framesRef.current += 1;
    if (framesRef.current >= 1) {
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
  overlays?: StageOverlays3D;
  trayExtractEnabled?: boolean;
  lowPower?: boolean;
  preview?: boolean;
  paused?: boolean;
  hideDefaultLoader?: boolean;
  onReady?: () => void;
  cameraPresets?: CameraPreset[];
  activePresetId?: string;
  focusNonce?: number;
  selectedPartId?: string | null;
  highlightedPartId?: string | null;
  onPartSelect?: (partId: string | null) => void;
  /** initial turntable — defaults false when presets are active */
  spin?: boolean;
}

export default function ModelStage({
  model,
  cutaway = false,
  shellMode,
  colorMode = 'realistic',
  distillState,
  overlays = DEFAULT_OVERLAYS_3D,
  trayExtractEnabled = true,
  lowPower = false,
  preview = false,
  paused = false,
  hideDefaultLoader = false,
  onReady,
  cameraPresets,
  activePresetId,
  focusNonce = 0,
  selectedPartId = null,
  highlightedPartId = null,
  onPartSelect,
  spin = false,
}: ModelStageProps) {
  const theme = useStageTheme();
  const effectiveShell: ShellMode = shellMode ?? (cutaway ? 'cutaway' : 'assembled');
  const [stoppedInPreview, setStoppedInPreview] = useState(false);
  const effectiveSpin = spin && !(preview && stoppedInPreview);
  const [hoveredPart, setHoveredPart] = useState<{ id: string; label: string } | null>(null);
  const [readyModelId, setReadyModelId] = useState<string | null>(null);
  const [assembliesReadyModelId, setAssembliesReadyModelId] = useState<string | null>(null);
  const [shadowsReady, setShadowsReady] = useState(false);
  const isReady = readyModelId === model.id;
  const needsDeferredAssemblies = model.component === 'distillation-column';
  const assembliesReady = !needsDeferredAssemblies || assembliesReadyModelId === model.id;
  const controlsRef = useRef<OrbitHandle | null>(null);
  const stageContainerRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isReady || lowPower || preview) return;
    const timer = window.setTimeout(() => setShadowsReady(true), 120);
    return () => {
      window.clearTimeout(timer);
    };
  }, [isReady, lowPower, preview]);

  // Notify new host route immediately when persistent WebGL stage is already live
  useEffect(() => {
    if (!isReady || !onReady) return;
    const raf = window.requestAnimationFrame(() => onReady());
    return () => window.cancelAnimationFrame(raf);
  }, [isReady, onReady]);

  // Override OrbitControls.connect() setting canvas.style.touchAction = 'none' on preview cards
  useEffect(() => {
    const syncTouchAction = () => {
      const canvas = stageContainerRef.current?.querySelector('canvas');
      if (canvas) {
        canvas.style.touchAction = preview ? 'pan-y' : 'none';
      }
    };
    syncTouchAction();
    const raf = window.requestAnimationFrame(syncTouchAction);
    return () => window.cancelAnimationFrame(raf);
  }, [preview, isReady]);

  const showContactShadows = !lowPower && !preview && isReady && shadowsReady;

  const stopPreviewSpin = useCallback(() => {
    if (preview) setStoppedInPreview(true);
  }, [preview]);

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const container = stageContainerRef.current;
    const tip = tooltipRef.current;
    if (!container || !tip) return;
    const rect = container.getBoundingClientRect();
    const x = Math.min(Math.max(12, e.clientX - rect.left + 16), Math.max(12, rect.width - 230));
    const y = Math.min(Math.max(12, e.clientY - rect.top - 36), Math.max(12, rect.height - 44));
    tip.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  }, []);

  const handlePartSelect = useCallback(
    (id: string | null) => {
      onPartSelect?.(id);
    },
    [onPartSelect],
  );

  const handleAssembliesReady = useCallback(() => {
    setAssembliesReadyModelId(model.id);
  }, [model.id]);

  const handleSceneReady = useCallback(() => {
    setReadyModelId(model.id);
    onReady?.();
  }, [model.id, onReady]);

  const initialPreset = cameraPresets?.[0];
  const initialCamPos = initialPreset?.position ?? [3.6, 2.3, 4.5];
  const initialFov = initialPreset?.fov ?? 36;
  const hasPresets = Boolean(cameraPresets && cameraPresets.length > 0);

  const renderEquipment = () => {
    if (model.component === 'distillation-column') {
      return (
        <DistillationColumnModel
          shellMode={effectiveShell}
          colorMode={colorMode}
          distillState={distillState}
          overlays={overlays}
          trayExtractEnabled={trayExtractEnabled}
          preview={preview}
          dark={theme.dark}
          selectedPartId={selectedPartId}
          highlightedPartId={highlightedPartId}
          onPartSelect={handlePartSelect}
          onPartHover={setHoveredPart}
          onAssembliesReady={handleAssembliesReady}
        />
      );
    }
    if (model.src) {
      return (
        <Suspense fallback={null}>
          <LazyGltfStageModel src={model.src} fit={!hasPresets} />
        </Suspense>
      );
    }
    return null;
  };

  return (
    <div
      ref={stageContainerRef}
      onPointerMove={handlePointerMove}
      className="relative h-full w-full overflow-hidden"
      style={{
        cursor: hoveredPart ? 'pointer' : 'grab',
        touchAction: preview ? 'pan-y' : 'none',
      }}
    >
      <div
        className={`h-full w-full transition-opacity duration-300 ${isReady ? 'opacity-100' : 'opacity-0'}`}
      >
        <Canvas
          shadows="soft"
          frameloop={paused && isReady ? 'never' : 'always'}
          dpr={lowPower ? 1 : preview ? [1, 1.25] : [1, 1.4]}
          camera={{ fov: initialFov, position: initialCamPos, near: 0.05, far: 80 }}
          gl={{
            antialias: !lowPower,
            preserveDrawingBuffer: false,
            powerPreference: lowPower ? 'low-power' : 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 0.94,
            outputColorSpace: THREE.SRGBColorSpace,
          }}
          style={{ touchAction: preview ? 'pan-y' : 'none' }}
          onPointerDown={stopPreviewSpin}
          onWheel={preview ? undefined : stopPreviewSpin}
          onPointerMissed={() => handlePartSelect(null)}
        >
          <StudioEnvironment dark={theme.dark} />
          <StudioLights
            controlsRef={controlsRef}
            preview={preview}
            dark={theme.dark}
            castShadows={!lowPower && !preview}
          />

          {renderEquipment()}

          <PilotBayEnvironment
            dark={theme.dark}
            ink={theme.ink}
            showContactShadows={showContactShadows}
            preview={preview}
          />

          <OrbitControls
            ref={controlsRef}
            makeDefault
            enableDamping
            dampingFactor={0.08}
            enableZoom={!preview}
            enablePan={!preview}
            autoRotate={effectiveSpin}
            autoRotateSpeed={0.65}
            minDistance={0.6}
            maxDistance={16}
            maxPolarAngle={Math.PI / 2 - 0.02}
          />

          <CameraRig
            presets={cameraPresets}
            activePresetId={activePresetId}
            focusNonce={focusNonce}
            snapKey={preview ? 'preview' : 'lab'}
            controlsRef={controlsRef}
            onUserInteract={stopPreviewSpin}
          />

          <SceneReadyNotifier
            key={model.id}
            readyToSignal={assembliesReady}
            onReady={handleSceneReady}
          />
        </Canvas>
      </div>

      {!hideDefaultLoader && <StageLoader visible={!isReady} label="Loading 3D model..." />}

      {/* Cursor-following hover identification tooltip (z-50 clears all UI cards) */}
      <div
        ref={tooltipRef}
        className={`pointer-events-none absolute left-0 top-0 z-50 whitespace-nowrap rounded-full border px-3 py-1 font-mono text-[10px] font-bold tracking-[0.12em] shadow-md transition-opacity duration-75 ${
          isReady && hoveredPart ? 'opacity-100' : 'opacity-0'
        }`}
        style={{
          background: theme.dark ? 'rgba(18, 24, 33, 0.96)' : 'rgba(255, 255, 255, 0.97)',
          borderColor: theme.bandLine,
          color: theme.ink,
          transform: 'translate3d(16px, 16px, 0)',
        }}
      >
        {hoveredPart ? `CLICK TO INSPECT · ${hoveredPart.label}` : ''}
      </div>
    </div>
  );
}
