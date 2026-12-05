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
  Component,
  type ComponentRef,
  type ReactNode,
  type RefObject,
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { useDeviceGraphicsProfile } from '@/lib/three/deviceProfile';
import {
  createSoftShadowTexture,
  createStudioEnvEquirectTexture,
  createStudioFloorMaps,
} from '@/lib/three/pbr';
import {
  computeCameraPoseFromTarget,
  getDistillationPrimaryTags,
  type SpatialTarget,
} from '@/lib/three/spatialRegistry';
import {
  DEFAULT_OVERLAYS_3D,
  type CameraPreset,
  type ColorMode3D,
  type Cstr3dState,
  type Distill3dState,
  type HeatExchanger3dState,
  type ModelEntry,
  type PlantBay3dState,
  type ShellMode,
  type StageOverlays3D,
} from '@/lib/three/types';
import { CstrReactorModel } from './models/CstrReactor';
import { DistillationColumnModel } from './models/DistillationColumn';
import { PlantBayModel } from './models/PlantBay';
import { ShellAndTubeModel } from './models/ShellAndTube';
import { PidTagsOverlay, SpatialCallout } from './SpatialCallout';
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

/** Synchronous equirectangular studio PMREM + explicit background & fog before Frame 1. */
const _pmremCache = new WeakMap<THREE.WebGLRenderer, THREE.Texture>();
const NO_RAYCAST = () => null;
const noopSubscribe = () => () => {};
const readPerfParam = () =>
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('perf') === '1';

/**
 * Opt-in zero-allocation ?perf=1 diagnostic sampler: writes live FPS, p95 delta ms,
 * draw calls, and shader program count to an opaque DOM node every 350ms.
 * Skips external screenshot/tab-resume gaps (>150ms) so continuous rendering stays accurate.
 */
function StagePerfSampler({ hudRef }: { hudRef: RefObject<HTMLDivElement | null> }) {
  const gl = useThree((s) => s.gl);
  const bufRef = useRef(new Float32Array(20));
  const sortedRef = useRef(new Float32Array(20));
  const idxRef = useRef(0);
  const filledRef = useRef(0);
  const lastEmitRef = useRef(0);

  useFrame((_, delta) => {
    if (delta > 0.15) return;
    const dtMs = Math.max(0.1, delta * 1000);
    const buf = bufRef.current;
    buf[idxRef.current] = dtMs;
    idxRef.current = (idxRef.current + 1) % 20;
    if (filledRef.current < 20) filledRef.current += 1;

    const now = performance.now();
    if (now - lastEmitRef.current < 350 || filledRef.current < 6) return;
    lastEmitRef.current = now;

    const n = filledRef.current;
    const sorted = sortedRef.current;
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const v = buf[i];
      sorted[i] = v;
      sum += v;
    }
    // Insertion sort on <= 20 floats (zero heap allocations)
    for (let i = 1; i < n; i++) {
      const key = sorted[i];
      let j = i - 1;
      while (j >= 0 && sorted[j] > key) {
        sorted[j + 1] = sorted[j];
        j -= 1;
      }
      sorted[j + 1] = key;
    }

    const meanMs = sum / n;
    const p95Ms = sorted[Math.min(n - 1, Math.floor(n * 0.95))];
    const fps = Math.round(1000 / Math.max(1, meanMs));
    const calls = gl.info.render.calls;
    const programs = gl.info.programs?.length ?? 0;

    const el = hudRef.current;
    if (el) {
      el.textContent = `PERF ${fps} FPS · p95 ${p95Ms.toFixed(1)}ms · DC ${calls} · PROG ${programs}`;
    }
  });

  return null;
}

function StudioEnvironment({ dark, plantMode = false }: { dark: boolean; plantMode?: boolean }) {
  const get = useThree((s) => s.get);

  useLayoutEffect(() => {
    const { gl, scene } = get();
    let envTex = _pmremCache.get(gl);
    if (!envTex) {
      const pmrem = new THREE.PMREMGenerator(gl);
      const equirect = createStudioEnvEquirectTexture();
      const rt = pmrem.fromEquirectangular(equirect);
      envTex = rt.texture;
      _pmremCache.set(gl, envTex);
      pmrem.dispose();
    }
    scene.environment = envTex;
    scene.environmentIntensity = dark ? 0.95 : 0.62;
  }, [get, dark]);

  const bgHex = dark ? '#131A24' : '#B7C4D4';
  return (
    <>
      <color attach="background" args={[bgHex]} />
      <fog attach="fog" args={[bgHex, plantMode ? 24 : 16, plantMode ? 62 : 38]} />
    </>
  );
}

/** Unit-Ops High-Bay floor, raised containment skid pad, safety perimeter, and architectural backdrop. */
function PilotBayEnvironment({
  dark,
  preview = false,
  plantMode = false,
}: {
  dark: boolean;
  preview?: boolean;
  plantMode?: boolean;
}) {
  const floorTex = useMemo(() => createStudioFloorMaps(dark), [dark]);
  const softShadowTex = useMemo(() => createSoftShadowTexture(), []);
  const padColor = dark ? '#202834' : '#A9B8CB';
  const wallColor = dark ? '#18202A' : '#C8D4E2';
  const dadoColor = dark ? '#242F3D' : '#93A3B8';
  const pilasterColor = dark ? '#1E2733' : '#B5C3D4';
  const safetyYellow = '#eab308';

  const padCenterX = plantMode ? 0 : 0.35;
  const padW = plantMode ? 17.6 : 5.6;
  const padD = plantMode ? 4.4 : 2.5;
  const halfW = padW / 2;
  const halfD = padD / 2;

  return (
    <group>
      {/* Main unit-ops bay concrete floor below skid */}
      <mesh position={[0, -0.052, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow raycast={NO_RAYCAST}>
        <planeGeometry args={[plantMode ? 48 : 30, plantMode ? 36 : 26]} />
        <meshStandardMaterial
          map={floorTex.map}
          roughness={dark ? 0.88 : 0.9}
          metalness={0.04}
        />
      </mesh>

      {/* Unified concrete containment skid pad (top surface flush at y = 0.000) */}
      <mesh position={[padCenterX, -0.025, 0]} receiveShadow raycast={NO_RAYCAST}>
        <boxGeometry args={[padW, 0.05, padD]} />
        <meshStandardMaterial color={padColor} roughness={0.78} metalness={0.08} />
      </mesh>

      {/* Zero-pass grounded soft shadow quad across preview & lab (replaces expensive ContactShadows FBO) */}
      <mesh position={[padCenterX, 0.0025, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={NO_RAYCAST}>
        <planeGeometry args={[plantMode ? 18.6 : 6.2, plantMode ? 5.4 : 3.2]} />
        <meshBasicMaterial
          map={softShadowTex}
          transparent
          opacity={dark ? (preview ? 0.5 : 0.42) : preview ? 0.34 : 0.28}
          depthWrite={false}
        />
      </mesh>

      {/* OSHA yellow safety perimeter border flush on containment pad edge */}
      <mesh position={[padCenterX, 0.002, halfD - 0.025]} raycast={NO_RAYCAST}>
        <boxGeometry args={[padW, 0.004, 0.05]} />
        <meshStandardMaterial color={safetyYellow} roughness={0.55} metalness={0.05} />
      </mesh>
      <mesh position={[padCenterX, 0.002, -halfD + 0.025]} raycast={NO_RAYCAST}>
        <boxGeometry args={[padW, 0.004, 0.05]} />
        <meshStandardMaterial color={safetyYellow} roughness={0.55} metalness={0.05} />
      </mesh>
      <mesh position={[padCenterX - halfW + 0.025, 0.002, 0]} raycast={NO_RAYCAST}>
        <boxGeometry args={[0.05, 0.004, padD - 0.1]} />
        <meshStandardMaterial color={safetyYellow} roughness={0.55} metalness={0.05} />
      </mesh>
      <mesh position={[padCenterX + halfW - 0.025, 0.002, 0]} raycast={NO_RAYCAST}>
        <boxGeometry args={[0.05, 0.004, padD - 0.1]} />
        <meshStandardMaterial color={safetyYellow} roughness={0.55} metalness={0.05} />
      </mesh>

      {/* Subtle high-bay rear wall + pilasters (front-facing only so rear orbit stays clear) */}
      <group position={[padCenterX, 0, plantMode ? -12.0 : -8.5]}>
        <mesh position={[0, plantMode ? 5.5 : 4.4, 0]} raycast={NO_RAYCAST}>
          <planeGeometry args={[plantMode ? 48 : 28, plantMode ? 12 : 9.2]} />
          <meshStandardMaterial color={wallColor} roughness={0.94} metalness={0.02} side={THREE.FrontSide} />
        </mesh>
        <mesh position={[0, 1.25, 0.02]} raycast={NO_RAYCAST}>
          <planeGeometry args={[plantMode ? 48 : 28, 0.14]} />
          <meshStandardMaterial color={dadoColor} roughness={0.85} metalness={0.05} side={THREE.FrontSide} />
        </mesh>
        {(plantMode ? [-12, -6, 0, 6, 12] : [-6, -2, 2, 6]).map((px) => (
          <mesh key={px} position={[px, plantMode ? 5.5 : 4.4, 0.04]} raycast={NO_RAYCAST}>
            <planeGeometry args={[0.34, plantMode ? 12 : 9.2]} />
            <meshStandardMaterial color={pilasterColor} roughness={0.88} metalness={0.05} side={THREE.FrontSide} />
          </mesh>
        ))}
      </group>

    </group>
  );
}

/** Static Key + Rim studio lights with fitted fixed shadow frustum (zero per-frame projection matrix churn). */
function StudioLights({
  dark = false,
  castShadows = true,
  plantMode = false,
}: {
  dark?: boolean;
  castShadows?: boolean;
  plantMode?: boolean;
}) {
  return (
    <>
      <hemisphereLight args={[dark ? 0xffffff : 0xf4f8fc, dark ? 0x9aa4b0 : 0x4f5d70, dark ? 0.82 : 0.48]} />
      <directionalLight
        position={[5.5, 9.5, 6.2]}
        intensity={dark ? 1.58 : 1.28}
        color={dark ? '#ffffff' : '#fffaf0'}
        castShadow={castShadows}
        shadow-mapSize={plantMode && castShadows ? [1024, 1024] : [512, 512]}
        shadow-camera-left={plantMode ? -10 : -3.4}
        shadow-camera-right={plantMode ? 10 : 3.8}
        shadow-camera-top={plantMode ? 8 : 6.4}
        shadow-camera-bottom={plantMode ? -1 : -0.4}
        shadow-camera-near={1}
        shadow-camera-far={plantMode ? 36 : 24}
        shadow-bias={-0.0004}
        shadow-normalBias={0.025}
        shadow-radius={2}
      />
      <directionalLight position={[-6, 4.5, -5.5]} intensity={dark ? 0.65 : 0.38} color="#dcecff" />
    </>
  );
}

/** Offsets camera optical center when a desktop side drawer occupies the right viewport. */
function CameraViewportOffset({
  preview,
  drawerOffsetPx,
}: {
  preview: boolean;
  drawerOffsetPx: number;
}) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);

  useLayoutEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    if (!preview && drawerOffsetPx > 0 && size.width >= 768 && size.height > 0) {
      camera.setViewOffset(
        size.width,
        size.height,
        Math.round(drawerOffsetPx * 0.44),
        0,
        size.width,
        size.height,
      );
    } else {
      camera.clearViewOffset();
    }
    camera.updateProjectionMatrix();
  }, [camera, size.width, size.height, preview, drawerOffsetPx]);

  return null;
}

/** Smooth cubic-smoothstep camera preset & spatial target tween that yields on user input. */
function CameraRig({
  presets,
  activePresetId,
  focusTarget,
  useTargetCamera = false,
  focusNonce = 0,
  cinemaMode = false,
  snapKey = 'default',
  controlsRef,
  onUserInteract,
}: {
  presets?: CameraPreset[];
  activePresetId?: string;
  focusTarget?: SpatialTarget | null;
  useTargetCamera?: boolean;
  focusNonce?: number;
  cinemaMode?: boolean;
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
  const focusTargetRef = useRef(focusTarget);
  const useTargetCameraRef = useRef(useTargetCamera);
  useEffect(() => {
    presetsRef.current = presets;
  }, [presets]);
  useEffect(() => {
    focusTargetRef.current = focusTarget;
  }, [focusTarget]);
  useEffect(() => {
    useTargetCameraRef.current = useTargetCamera;
  }, [useTargetCamera]);

  useEffect(() => {
    const activeTarget = useTargetCameraRef.current ? focusTargetRef.current : null;
    let toPos: THREE.Vector3;
    let toTarget: THREE.Vector3;
    let toFov: number;
    let durMs = 1100;
    let appliedKey = '';

    if (activeTarget) {
      const pose = computeCameraPoseFromTarget(activeTarget);
      toPos = new THREE.Vector3(...pose.position);
      toTarget = new THREE.Vector3(...pose.target);
      toFov = pose.fov * (cinemaMode ? 0.86 : 1.0);
      durMs = 900;
      appliedKey = `target:${activeTarget.id}`;
    } else {
      const list = presetsRef.current;
      if (!list || list.length === 0) return;
      const targetPreset = list.find((p) => p.id === activePresetId) ?? list[0];
      if (!targetPreset) return;
      toPos = new THREE.Vector3(...targetPreset.position);
      toTarget = new THREE.Vector3(...targetPreset.target);
      toFov = (targetPreset.fov ?? 36) * (cinemaMode ? 0.86 : 1.0);
      appliedKey = targetPreset.id;
    }

    const { camera } = get();
    const ctrl = controlsRef.current;
    const reduced =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    const modeSwitched = lastSnapKeyRef.current !== snapKey;
    lastSnapKeyRef.current = snapKey;

    // First mount or route mode switch snaps directly without disorienting swoop
    if (appliedInitialRef.current === null || modeSwitched || reduced) {
      appliedInitialRef.current = appliedKey;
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

    appliedInitialRef.current = appliedKey;
    tweenRef.current = {
      startMs: performance.now(),
      durMs,
      fromPos: camera.position.clone(),
      toPos,
      fromTarget: ctrl ? ctrl.target.clone() : new THREE.Vector3(),
      toTarget,
      fromFov: camera instanceof THREE.PerspectiveCamera ? camera.fov : 36,
      toFov,
    };
  }, [activePresetId, focusNonce, cinemaMode, snapKey, get, controlsRef]);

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
  hxState?: HeatExchanger3dState;
  cstrState?: Cstr3dState;
  plantState?: PlantBay3dState;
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
  onPlantFocusUnit?: (unit: 'overview' | 'r100' | 'e100' | 't101') => void;
  focusTarget?: SpatialTarget | null;
  useTargetCamera?: boolean;
  spatialTargets?: SpatialTarget[];
  calloutTelemetry?: string | null;
  onToggleGhost?: () => void;
  onToggleIsolate?: () => void;
  onAskGibbs?: (prompt: string) => void;
  /** initial turntable — defaults false when presets are active */
  spin?: boolean;
  /** Desktop side drawer width in px to optically center camera in free viewport */
  drawerOffsetPx?: number;
  /** Full-stage unobstructed Cinema view (tightens FOV without changing 1:1 mesh scale) */
  cinemaMode?: boolean;
}

interface StageCanvasErrorBoundaryProps {
  dark: boolean;
  onError?: () => void;
  onRetry: () => void;
  children: ReactNode;
}

interface StageCanvasErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class StageCanvasErrorBoundary extends Component<
  StageCanvasErrorBoundaryProps,
  StageCanvasErrorBoundaryState
> {
  state: StageCanvasErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): StageCanvasErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'WebGL 3D context could not be initialized.',
    };
  }

  componentDidCatch() {
    this.props.onError?.();
  }

  private handleRetry = () => {
    this.setState({ hasError: false, message: '' });
    this.props.onRetry();
  };

  render() {
    if (this.state.hasError) {
      const { dark } = this.props;
      return (
        <div
          className="flex h-full w-full flex-col items-center justify-center gap-3 p-6 text-center"
          style={{
            background: dark ? '#131A24' : '#DCE3EC',
            color: dark ? '#F1F5F9' : '#0F172A',
          }}
          role="alert"
        >
          <p className="font-mono text-xs font-bold tracking-[0.12em] uppercase">
            3D WebGL Stage Unavailable
          </p>
          <p
            className="max-w-sm text-xs leading-relaxed"
            style={{ color: dark ? '#94A3B8' : '#334155' }}
          >
            WebGL failed to initialize on this browser or graphics context ({this.state.message}).
          </p>
          <button
            type="button"
            onClick={this.handleRetry}
            className="focus-ring rounded-full border px-4 py-1.5 font-mono text-[11px] font-bold tracking-wider transition-colors"
            style={{
              borderColor: dark ? 'rgba(148, 163, 184, 0.35)' : 'rgba(15, 23, 42, 0.25)',
              backgroundColor: dark ? 'rgba(30, 41, 59, 0.8)' : 'rgba(255, 255, 255, 0.85)',
              color: dark ? '#F8FAFC' : '#0F172A',
            }}
          >
            Retry 3D Stage
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function ModelStage({
  model,
  cutaway = false,
  shellMode,
  colorMode = 'realistic',
  distillState,
  hxState,
  cstrState,
  plantState,
  overlays = DEFAULT_OVERLAYS_3D,
  trayExtractEnabled = true,
  lowPower,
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
  onPlantFocusUnit,
  focusTarget = null,
  useTargetCamera = false,
  spatialTargets,
  calloutTelemetry = null,
  onToggleGhost,
  onToggleIsolate,
  onAskGibbs,
  spin = false,
  drawerOffsetPx = 0,
  cinemaMode = false,
}: ModelStageProps) {
  const theme = useStageTheme();
  const { isConstrained } = useDeviceGraphicsProfile();
  const effectiveLowPower = lowPower ?? isConstrained;
  const effectiveShell: ShellMode = shellMode ?? (cutaway ? 'cutaway' : 'assembled');
  const [stoppedInPreview, setStoppedInPreview] = useState(false);
  const effectiveSpin = spin && !(preview && stoppedInPreview);
  const [hoveredPart, setHoveredPart] = useState<{ id: string; label: string } | null>(null);
  const [readyModelId, setReadyModelId] = useState<string | null>(null);
  const [contextKey, setContextKey] = useState(0);
  const [canvasEl, setCanvasEl] = useState<HTMLCanvasElement | null>(null);
  const isReady = readyModelId === model.id;
  const controlsRef = useRef<OrbitHandle | null>(null);
  const stageContainerRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const perfHudRef = useRef<HTMLDivElement>(null);
  const perfEnabled = useSyncExternalStore(noopSubscribe, readPerfParam, () => false);

  useEffect(() => {
    if (!canvasEl) return;
    const onLost = (e: Event) => {
      e.preventDefault();
    };
    const onRestored = () => {
      setReadyModelId(null);
      setContextKey((k) => k + 1);
    };
    canvasEl.addEventListener('webglcontextlost', onLost, false);
    canvasEl.addEventListener('webglcontextrestored', onRestored, false);
    return () => {
      canvasEl.removeEventListener('webglcontextlost', onLost, false);
      canvasEl.removeEventListener('webglcontextrestored', onRestored, false);
    };
  }, [canvasEl]);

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
  }, [preview, isReady, contextKey]);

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

  const handleSceneReady = useCallback(() => {
    setReadyModelId(model.id);
    onReady?.();
  }, [model.id, onReady]);

  const handleCanvasError = useCallback(() => {
    setReadyModelId(model.id);
    onReady?.();
  }, [model.id, onReady]);

  const handleCanvasRetry = useCallback(() => {
    setReadyModelId(null);
    setContextKey((k) => k + 1);
  }, []);

  const initialPreset = cameraPresets?.[0];
  const initialCamPos = initialPreset?.position ?? [3.6, 2.3, 4.5];
  const initialFov = initialPreset?.fov ?? 36;
  const isPlantBay = model.component === 'plant-bay';
  const hasPresets = Boolean(cameraPresets && cameraPresets.length > 0);
  const primaryTags = useMemo(
    () => (spatialTargets ? getDistillationPrimaryTags(spatialTargets) : []),
    [spatialTargets],
  );

  const renderEquipment = () => {
    if (model.component === 'plant-bay') {
      return (
        <PlantBayModel
          plantState={plantState}
          shellMode={effectiveShell}
          colorMode={colorMode}
          overlays={overlays}
          preview={preview}
          lowPower={effectiveLowPower}
          dark={theme.dark}
          selectedPartId={selectedPartId}
          highlightedPartId={highlightedPartId}
          onPartSelect={preview ? undefined : handlePartSelect}
          onPartHover={preview ? undefined : setHoveredPart}
          onFocusUnit={preview ? undefined : onPlantFocusUnit}
        />
      );
    }
    if (model.component === 'distillation-column') {
      return (
        <DistillationColumnModel
          shellMode={effectiveShell}
          colorMode={colorMode}
          distillState={distillState}
          overlays={overlays}
          trayExtractEnabled={trayExtractEnabled}
          preview={preview}
          lowPower={effectiveLowPower}
          dark={theme.dark}
          selectedPartId={selectedPartId}
          highlightedPartId={highlightedPartId}
          onPartSelect={preview ? undefined : handlePartSelect}
          onPartHover={preview ? undefined : setHoveredPart}
        />
      );
    }
    if (model.component === 'shell-and-tube') {
      return (
        <ShellAndTubeModel
          shellMode={effectiveShell}
          colorMode={colorMode}
          hxState={hxState}
          overlays={overlays}
          preview={preview}
          lowPower={effectiveLowPower}
          dark={theme.dark}
          selectedPartId={selectedPartId}
          highlightedPartId={highlightedPartId}
          onPartSelect={preview ? undefined : handlePartSelect}
          onPartHover={preview ? undefined : setHoveredPart}
        />
      );
    }
    if (model.component === 'cstr-reactor') {
      return (
        <CstrReactorModel
          shellMode={effectiveShell}
          colorMode={colorMode}
          cstrState={cstrState}
          overlays={overlays}
          preview={preview}
          lowPower={effectiveLowPower}
          dark={theme.dark}
          selectedPartId={selectedPartId}
          highlightedPartId={highlightedPartId}
          onPartSelect={preview ? undefined : handlePartSelect}
          onPartHover={preview ? undefined : setHoveredPart}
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
      onPointerMove={preview ? undefined : handlePointerMove}
      className="relative h-full w-full overflow-hidden"
      style={{
        cursor: hoveredPart && !preview ? 'pointer' : 'grab',
        touchAction: preview ? 'pan-y' : 'none',
      }}
    >
      <StageCanvasErrorBoundary
        dark={theme.dark}
        onError={handleCanvasError}
        onRetry={handleCanvasRetry}
      >
        <div
          className={`h-full w-full transition-opacity duration-300 ${isReady ? 'opacity-100' : 'opacity-0'}`}
        >
          <Canvas
            key={contextKey}
            shadows={!effectiveLowPower && !preview ? 'percentage' : false}
            frameloop={paused && isReady ? 'never' : 'always'}
            dpr={effectiveLowPower ? 1 : preview ? [1, 1.2] : [1, 1.35]}
            camera={{ fov: initialFov, position: initialCamPos, near: 0.05, far: 120 }}
            gl={{
              antialias: !effectiveLowPower,
              preserveDrawingBuffer: false,
              powerPreference: effectiveLowPower ? 'default' : 'high-performance',
              toneMapping: THREE.ACESFilmicToneMapping,
              toneMappingExposure: 0.94,
              outputColorSpace: THREE.SRGBColorSpace,
            }}
            style={{ touchAction: preview ? 'pan-y' : 'none' }}
            onCreated={({ gl }) => setCanvasEl(gl.domElement)}
            onPointerDown={stopPreviewSpin}
            onWheel={preview ? undefined : stopPreviewSpin}
            onPointerMissed={() => handlePartSelect(null)}
          >
            <StudioEnvironment dark={theme.dark} plantMode={isPlantBay} />
            <StudioLights
              dark={theme.dark}
              castShadows={!effectiveLowPower && !preview}
              plantMode={isPlantBay}
            />

            {renderEquipment()}

            {!preview && focusTarget && (
              <SpatialCallout
                target={focusTarget}
                telemetryText={calloutTelemetry}
                dark={theme.dark}
                lowPower={effectiveLowPower}
                ghostActive={Boolean(overlays.ghost)}
                isolateActive={Boolean(overlays.isolate)}
                shellMode={effectiveShell}
                onToggleGhost={onToggleGhost}
                onToggleIsolate={onToggleIsolate}
                onAskGibbs={onAskGibbs}
                onClose={() => handlePartSelect(null)}
              />
            )}

            {!preview && overlays.pidTags && primaryTags.length > 0 && (
              <PidTagsOverlay
                targets={primaryTags}
                activeTargetId={focusTarget?.id ?? null}
                dark={theme.dark}
                onSelectPart={(id) => handlePartSelect(id)}
              />
            )}

            <PilotBayEnvironment
              dark={theme.dark}
              preview={preview}
              plantMode={isPlantBay}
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
              maxDistance={isPlantBay ? 28 : 16}
              maxPolarAngle={Math.PI / 2 - 0.02}
            />

            <CameraRig
              presets={cameraPresets}
              activePresetId={activePresetId}
              focusTarget={focusTarget}
              useTargetCamera={useTargetCamera}
              focusNonce={focusNonce}
              cinemaMode={cinemaMode}
              snapKey={`${preview ? 'preview' : 'lab'}:${model.id}`}
              controlsRef={controlsRef}
              onUserInteract={stopPreviewSpin}
            />

            <CameraViewportOffset preview={preview} drawerOffsetPx={drawerOffsetPx} />

            <SceneReadyNotifier
              key={model.id}
              readyToSignal
              onReady={handleSceneReady}
            />
            {perfEnabled && !preview && <StagePerfSampler hudRef={perfHudRef} />}
          </Canvas>
        </div>
      </StageCanvasErrorBoundary>

      {!hideDefaultLoader && <StageLoader visible={!isReady} label="Loading 3D model..." />}

      {perfEnabled && !preview && (
        <div
          ref={perfHudRef}
          data-testid="perf-hud"
          className="pointer-events-none absolute right-3 top-[56px] z-40 whitespace-nowrap rounded-full border px-2.5 py-0.5 font-mono text-[9.5px] font-bold tracking-[0.06em] md:bottom-auto md:left-3 md:right-auto md:top-[146px]"
          style={{
            background: theme.dark ? '#18202A' : '#FFFFFF',
            borderColor: theme.bandLine,
            color: theme.ink,
          }}
        >
          PERF sampling…
        </div>
      )}

      {/* Cursor-following hover identification tooltip (z-50 clears all UI cards) */}
      <div
        ref={tooltipRef}
        className={`pointer-events-none absolute left-0 top-0 z-50 whitespace-nowrap rounded-full border px-3 py-1 font-mono text-[10px] font-bold tracking-[0.12em] shadow-md transition-opacity duration-75 ${
          isReady && !preview && hoveredPart ? 'opacity-100' : 'opacity-0'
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
