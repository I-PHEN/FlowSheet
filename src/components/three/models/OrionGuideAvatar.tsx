'use client';

/**
 * OrionGuideAvatar — animated 3D industrial-holographic AI tour guide inside
 * the WebGL equipment stage.
 *
 * - Materializes smoothly when Live Mode or active narration begins
 * - Flies autonomously beside whatever unit or assembly is being discussed
 * - Smoothly turns his visor toward the learner & points a soft guide beam at
 *   the focused hardware
 * - Drives 5 chest/visor voice EQ bars at 60 FPS directly from liveSpeech /
 *   narrator amplitude with zero React re-renders
 */

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { liveSpeech } from '@/lib/audio/liveSpeech';
import { narrator } from '@/lib/audio/narration';
import type { Orion3dModelId } from '@/lib/three/orion3d';
import { useSafeDispose } from '@/lib/three/useDispose';

export type OrionGuideMode = 'idle' | 'listening' | 'thinking' | 'speaking';

export interface OrionGuideAvatarProps {
  modelId: Orion3dModelId;
  visible: boolean;
  mode: OrionGuideMode;
  focusPart: string | null;
  feedStage?: number;
  stages?: number;
  dark?: boolean;
  portrait?: boolean;
  externalAmplitudeRef?: React.RefObject<number>;
  onAvatarClick?: () => void;
}

const DISTILL_FLIGHT: Record<string, { pos: [number, number, number]; target: [number, number, number] }> = {
  overview: { pos: [-1.12, 2.75, 1.05], target: [0.0, 2.75, 0.0] },
  tower: { pos: [-1.12, 2.55, 1.05], target: [0.0, 2.35, 0.0] },
  trays: { pos: [-0.92, 3.15, 0.92], target: [0.0, 3.05, 0.0] },
  condenser: { pos: [0.85, 4.46, 1.08], target: [1.78, 4.46, 0.0] },
  drum: { pos: [0.85, 3.32, 1.08], target: [1.78, 3.24, 0.0] },
  reboiler: { pos: [0.78, 1.25, 1.12], target: [1.65, 0.72, 0.0] },
};

const HX_FLIGHT: Record<string, { pos: [number, number, number]; target: [number, number, number] }> = {
  overview: { pos: [0.92, 1.18, 0.95], target: [0.0, 0.56, 0.0] },
  nozzles: { pos: [0.88, 1.22, 0.92], target: [0.0, 0.96, 0.75] },
  bundle: { pos: [0.86, 1.12, 0.32], target: [0.0, 0.56, 0.0] },
  baffles: { pos: [-0.88, 1.16, 0.38], target: [0.0, 0.56, -0.25] },
  bonnet: { pos: [0.82, 1.12, 1.58], target: [0.0, 0.56, 1.3] },
};

export function OrionGuideAvatar({
  modelId,
  visible,
  mode,
  focusPart,
  feedStage = 7,
  stages = 14,
  dark = false,
  portrait = false,
  externalAmplitudeRef,
  onAvatarClick,
}: OrionGuideAvatarProps) {
  const { camera } = useThree();

  const rootRef = useRef<THREE.Group>(null);
  const bodyTiltRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const ringOuterRef = useRef<THREE.Mesh>(null);
  const ringInnerRef = useRef<THREE.Mesh>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const beamRef = useRef<THREE.Mesh>(null);
  const reticleRef = useRef<THREE.Mesh>(null);
  const eqBarsRef = useRef<Array<THREE.Mesh | null>>([]);

  // Allocate materials keyed by dark/light preset; cleanup disposes prior batch on switch or unmount
  const assets = useMemo(() => {
    const shellMat = new THREE.MeshStandardMaterial({
      color: dark ? '#dce3ec' : '#dfe7ef',
      metalness: 0.72,
      roughness: dark ? 0.24 : 0.22,
    });
    const darkCoreMat = new THREE.MeshStandardMaterial({
      color: dark ? '#1b222c' : '#1e293b',
      metalness: dark ? 0.65 : 0.78,
      roughness: dark ? 0.36 : 0.18,
      envMapIntensity: dark ? 1.0 : 1.45,
    });
    const visorGlassMat = new THREE.MeshStandardMaterial({
      color: dark ? '#0b1017' : '#0f172a',
      metalness: dark ? 0.85 : 0.92,
      roughness: dark ? 0.14 : 0.08,
      envMapIntensity: dark ? 1.0 : 1.8,
    });
    const accentGlowMat = new THREE.MeshStandardMaterial({
      color: '#10b981',
      emissive: '#10b981',
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });
    const ringGlowMat = new THREE.MeshStandardMaterial({
      color: '#34d399',
      emissive: '#10b981',
      emissiveIntensity: 1.1,
      roughness: 0.22,
      transparent: true,
      opacity: dark ? 0.86 : 0.96,
    });
    const beamMat = new THREE.MeshBasicMaterial({
      color: '#34d399',
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    return {
      shellMat,
      darkCoreMat,
      visorGlassMat,
      accentGlowMat,
      ringGlowMat,
      beamMat,
    };
  }, [dark]);

  useSafeDispose(assets, (a) => {
    a.shellMat.dispose();
    a.darkCoreMat.dispose();
    a.visorGlassMat.dispose();
    a.accentGlowMat.dispose();
    a.ringGlowMat.dispose();
    a.beamMat.dispose();
  });

  // Compute target flight position & world point being explained
  const anchor = useMemo(() => {
    const part = focusPart ?? 'overview';
    if (modelId === 'shell-and-tube') {
      return HX_FLIGHT[part] ?? HX_FLIGHT.overview;
    }
    if (part === 'feed') {
      const n = Math.max(6, Math.min(20, Math.round(stages)));
      const nf = Math.max(2, Math.min(n - 1, Math.round(feedStage)));
      const feedY = 4.72 - ((nf - 1) / Math.max(1, n - 1)) * (4.72 - 1.32);
      return {
        pos: [-1.24, Math.max(1.35, feedY + 0.16), 0.92] as [number, number, number],
        target: [-0.48, feedY, 0.0] as [number, number, number],
      };
    }
    return DISTILL_FLIGHT[part] ?? DISTILL_FLIGHT.overview;
  }, [modelId, focusPart, feedStage, stages]);

  const liveRef = useRef({ visible, mode, focusPart, anchor, portrait, externalAmplitudeRef });
  useEffect(() => {
    liveRef.current = { visible, mode, focusPart, anchor, portrait, externalAmplitudeRef };
  }, [visible, mode, focusPart, anchor, portrait, externalAmplitudeRef]);

  const scaleRef = useRef(portrait && visible ? 1.65 : 0.001);
  const posVec = useMemo(() => new THREE.Vector3(...anchor.pos), [anchor.pos]);
  const currentPosRef = useRef(
    new THREE.Vector3(...(portrait ? [0, 0.22, 0] : [-1.12, 2.75, 1.05])),
  );
  const targetVec = useMemo(() => new THREE.Vector3(), []);
  const lookLocal = useMemo(() => new THREE.Vector3(), []);
  const rightShoulderWorld = useMemo(() => new THREE.Vector3(), []);
  const beamDir = useMemo(() => new THREE.Vector3(), []);
  const upVec = useMemo(() => new THREE.Vector3(0, 1, 0), []);

  useFrame((state, delta) => {
    const root = rootRef.current;
    if (!root) return;

    const dt = Math.min(0.05, delta);
    const t = state.clock.getElapsedTime();
    const cur = liveRef.current;

    // Smooth materialize / dematerialize spring scale (instant hero scale in portrait mode)
    if (cur.portrait) {
      scaleRef.current = cur.visible ? 1.65 : 0.001;
    } else {
      const targetScale = cur.visible ? 1 : 0.001;
      scaleRef.current += (targetScale - scaleRef.current) * (1 - Math.exp(-8.5 * dt));
    }
    if (scaleRef.current < 0.015 && !cur.visible) {
      root.visible = false;
      return;
    }
    root.visible = true;
    root.scale.setScalar(scaleRef.current);

    // Smooth flight between plant sections + gentle hover bob
    if (cur.portrait) {
      currentPosRef.current.set(0, 0.22, 0);
    } else {
      posVec.set(cur.anchor.pos[0], cur.anchor.pos[1], cur.anchor.pos[2]);
      currentPosRef.current.lerp(posVec, 1 - Math.exp(-3.6 * dt));
    }
    const hoverOffset = (cur.portrait ? 0.032 : 0.042) * Math.sin(t * 2.2);
    root.position.set(
      currentPosRef.current.x,
      currentPosRef.current.y + hoverOffset,
      currentPosRef.current.z,
    );

    // Body faces camera in portrait mode, or splits between target hardware & camera in scene
    if (cur.portrait) {
      const desiredYaw = Math.atan2(
        camera.position.x - currentPosRef.current.x,
        camera.position.z - currentPosRef.current.z,
      );
      const curYaw = root.rotation.y;
      const diffYaw = Math.atan2(Math.sin(desiredYaw - curYaw), Math.cos(desiredYaw - curYaw));
      root.rotation.y = curYaw + diffYaw * (1 - Math.exp(-6.0 * dt));
    } else {
      targetVec.set(cur.anchor.target[0], cur.anchor.target[1], cur.anchor.target[2]);
      const midX = (camera.position.x + targetVec.x) * 0.5;
      const midZ = (camera.position.z + targetVec.z) * 0.5;
      const desiredYaw = Math.atan2(
        midX - currentPosRef.current.x,
        midZ - currentPosRef.current.z,
      );
      const curYaw = root.rotation.y;
      const diffYaw = Math.atan2(Math.sin(desiredYaw - curYaw), Math.cos(desiredYaw - curYaw));
      root.rotation.y = curYaw + diffYaw * (1 - Math.exp(-5.0 * dt));
    }

    // Mode color cue (emerald idle/speaking, cyan listening, amber thinking)
    if (cur.mode === 'listening') {
      assets.accentGlowMat.color.set('#38bdf8');
      assets.accentGlowMat.emissive.set('#0284c7');
      assets.ringGlowMat.color.set('#7dd3fc');
      assets.ringGlowMat.emissive.set('#0284c7');
    } else if (cur.mode === 'thinking') {
      assets.accentGlowMat.color.set('#fbbf24');
      assets.accentGlowMat.emissive.set('#d97706');
      assets.ringGlowMat.color.set('#fcd34d');
      assets.ringGlowMat.emissive.set('#d97706');
    } else {
      assets.accentGlowMat.color.set('#34d399');
      assets.accentGlowMat.emissive.set('#10b981');
      assets.ringGlowMat.color.set('#34d399');
      assets.ringGlowMat.emissive.set('#10b981');
    }

    // Hover rings counter-rotation
    if (ringOuterRef.current) ringOuterRef.current.rotation.z = t * 0.9;
    if (ringInnerRef.current) ringInnerRef.current.rotation.z = -t * 1.45;

    // Head tracks learner camera gently
    if (headRef.current) {
      lookLocal.copy(camera.position).sub(root.position);
      const camYawWorld = Math.atan2(lookLocal.x, lookLocal.z);
      const headRelYaw = Math.max(
        -0.55,
        Math.min(0.55, Math.atan2(Math.sin(camYawWorld - root.rotation.y), Math.cos(camYawWorld - root.rotation.y))),
      );
      const horizDist = Math.max(0.4, Math.hypot(lookLocal.x, lookLocal.z));
      const headPitch = Math.max(-0.28, Math.min(0.32, -Math.atan2(lookLocal.y, horizDist)));
      const tiltRoll = cur.mode === 'listening' ? 0.09 : cur.mode === 'thinking' ? -0.07 : 0;
      headRef.current.rotation.y += (headRelYaw - headRef.current.rotation.y) * 0.14;
      headRef.current.rotation.x += (headPitch - headRef.current.rotation.x) * 0.14;
      headRef.current.rotation.z += (tiltRoll - headRef.current.rotation.z) * 0.1;
    }

    // Subtle torso lean
    if (bodyTiltRef.current) {
      const targetLean = cur.mode === 'speaking' ? 0.04 * Math.sin(t * 3.1) : 0;
      bodyTiltRef.current.rotation.x += (targetLean - bodyTiltRef.current.rotation.x) * 0.1;
    }

    // Visor voice EQ bars (5 columns) driven directly by live voice amplitude
    const amp =
      cur.mode === 'speaking'
        ? cur.externalAmplitudeRef
          ? Math.max(cur.externalAmplitudeRef.current ?? 0, 0.22)
          : Math.max(liveSpeech.amplitude(), narrator.amplitude() ?? 0, 0.25)
        : cur.mode === 'listening'
          ? 0.28 + 0.16 * Math.sin(t * 6.5)
          : cur.mode === 'thinking'
            ? 0.35
            : 0.14;
    for (let i = 0; i < 5; i++) {
      const bar = eqBarsRef.current[i];
      if (!bar) continue;
      let level = 0.22;
      if (cur.mode === 'speaking') {
        const wave = 0.55 + 0.45 * Math.sin(t * (14 + i * 2.1) + i * 1.3);
        const centerWeight = 1 - Math.abs(i - 2) * 0.15;
        level = Math.max(0.24, Math.min(1.6, amp * wave * centerWeight * 1.45));
      } else if (cur.mode === 'listening') {
        level = 0.32 + 0.28 * Math.sin(t * 7 - i * 0.55);
      } else if (cur.mode === 'thinking') {
        const active = Math.floor((t * 8) % 5) === i;
        level = active ? 1.15 : 0.25;
      }
      bar.scale.y = level;
    }

    // Left arm natural gesture while explaining
    if (leftArmRef.current) {
      const talkSwing = cur.mode === 'speaking' ? 0.18 + 0.16 * Math.sin(t * 4.4) : 0.04 * Math.sin(t * 1.8);
      leftArmRef.current.rotation.x = -talkSwing;
      leftArmRef.current.rotation.z = 0.12 + (cur.mode === 'speaking' ? 0.06 * Math.cos(t * 3.2) : 0);
    }

    // Right arm + delicate laser pointer ray aimed at focused part
    const hasPartFocus = Boolean(!cur.portrait && cur.focusPart && cur.visible);
    if (rightArmRef.current) {
      if (hasPartFocus) {
        rightArmRef.current.rotation.x = -0.82 + 0.04 * Math.sin(t * 3.0);
        rightArmRef.current.rotation.z = -0.22;
      } else {
        rightArmRef.current.rotation.x = -0.1 + 0.04 * Math.sin(t * 2.1);
        rightArmRef.current.rotation.z = -0.14;
      }
    }

    if (beamRef.current && reticleRef.current) {
      if (hasPartFocus) {
        rightShoulderWorld.set(
          root.position.x + Math.cos(root.rotation.y) * 0.16,
          root.position.y + 0.24,
          root.position.z - Math.sin(root.rotation.y) * 0.16,
        );
        beamDir.subVectors(targetVec, rightShoulderWorld);
        const dist = beamDir.length();
        if (dist > 0.15) {
          beamRef.current.visible = true;
          reticleRef.current.visible = true;
          beamRef.current.position.copy(rightShoulderWorld).addScaledVector(beamDir, 0.5);
          beamRef.current.quaternion.setFromUnitVectors(upVec, beamDir.normalize());
          beamRef.current.scale.set(1, dist, 1);

          reticleRef.current.position.copy(targetVec);
          reticleRef.current.lookAt(camera.position);
          const pulse = 1 + 0.14 * Math.sin(t * 5);
          reticleRef.current.scale.setScalar(pulse);
        } else {
          beamRef.current.visible = false;
          reticleRef.current.visible = false;
        }
      } else {
        beamRef.current.visible = false;
        reticleRef.current.visible = false;
      }
    }
  });

  return (
    <>
      <group
        ref={rootRef}
        visible={portrait && visible}
        onClick={(e) => {
          e.stopPropagation();
          onAvatarClick?.();
        }}
      >
        {/* Dual counter-rotating antigrav emitter rings */}
        <mesh
          ref={ringOuterRef}
          position={[0, -0.02, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          material={assets.ringGlowMat}
        >
          <torusGeometry args={[0.17, 0.011, 10, 36]} />
        </mesh>
        <mesh
          ref={ringInnerRef}
          position={[0, -0.06, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          material={assets.accentGlowMat}
        >
          <torusGeometry args={[0.11, 0.008, 8, 28]} />
        </mesh>

        {/* Tapered thruster tail */}
        <mesh position={[0, 0.06, 0]} material={assets.darkCoreMat}>
          <cylinderGeometry args={[0.11, 0.055, 0.14, 24]} />
        </mesh>

        <group ref={bodyTiltRef}>
          {/* Machined Titanium Torso */}
          <mesh position={[0, 0.23, 0]} material={assets.shellMat} castShadow>
            <cylinderGeometry args={[0.135, 0.105, 0.24, 24]} />
          </mesh>
          {/* Chest Core Plate */}
          <mesh position={[0, 0.23, 0.068]} material={assets.darkCoreMat}>
            <boxGeometry args={[0.16, 0.14, 0.09]} />
          </mesh>
          {/* Orion's Belt — 3 signature diagonal emerald stars on chest */}
          {[
            [-0.036, 0.205, 0.116, 0.013],
            [0.0, 0.232, 0.116, 0.016],
            [0.036, 0.258, 0.116, 0.013],
          ].map(([sx, sy, sz, sr], idx) => (
            <mesh key={idx} position={[sx, sy, sz]} rotation={[0, 0, Math.PI / 4]} material={assets.accentGlowMat}>
              <octahedronGeometry args={[sr, 0]} />
            </mesh>
          ))}

          {/* Shoulder Pauldrons */}
          <mesh position={[-0.165, 0.30, 0]} material={assets.shellMat} castShadow>
            <sphereGeometry args={[0.052, 16, 12]} />
          </mesh>
          <mesh position={[0.165, 0.30, 0]} material={assets.shellMat} castShadow>
            <sphereGeometry args={[0.052, 16, 12]} />
          </mesh>

          {/* Left Gesture Arm */}
          <group ref={leftArmRef} position={[-0.17, 0.29, 0]}>
            <mesh position={[0, -0.10, 0]} material={assets.darkCoreMat} castShadow>
              <cylinderGeometry args={[0.024, 0.02, 0.17, 12]} />
            </mesh>
            <mesh position={[0, -0.20, 0]} material={assets.shellMat}>
              <sphereGeometry args={[0.026, 12, 10]} />
            </mesh>
          </group>

          {/* Right Guide Arm */}
          <group ref={rightArmRef} position={[0.17, 0.29, 0]}>
            <mesh position={[0, -0.10, 0]} material={assets.darkCoreMat} castShadow>
              <cylinderGeometry args={[0.024, 0.02, 0.17, 12]} />
            </mesh>
            <mesh position={[0, -0.20, 0]} material={assets.accentGlowMat}>
              <sphereGeometry args={[0.025, 12, 10]} />
            </mesh>
          </group>

          {/* Neck Collar */}
          <mesh position={[0, 0.37, 0]} material={assets.darkCoreMat}>
            <cylinderGeometry args={[0.05, 0.062, 0.05, 18]} />
          </mesh>

          {/* Head + Smoked Visor + 5 Voice EQ Bars */}
          <group ref={headRef} position={[0, 0.48, 0]}>
            <mesh material={assets.shellMat} castShadow>
              <sphereGeometry args={[0.118, 28, 20]} />
            </mesh>
            {/* Dark visor shield */}
            <mesh position={[0, 0.005, 0.058]} material={assets.visorGlassMat}>
              <boxGeometry args={[0.165, 0.088, 0.11]} />
            </mesh>
            {/* 5 Voice EQ Bars */}
            {[-0.044, -0.022, 0, 0.022, 0.044].map((bx, i) => (
              <mesh
                key={i}
                ref={(el) => {
                  eqBarsRef.current[i] = el;
                }}
                position={[bx, 0.005, 0.116]}
                material={assets.accentGlowMat}
              >
                <boxGeometry args={[0.012, 0.032, 0.008]} />
              </mesh>
            ))}
            {/* Twin Comms Antennas */}
            {[-0.105, 0.105].map((ax, idx) => (
              <group key={idx} position={[ax, 0.055, -0.01]}>
                <mesh material={assets.darkCoreMat}>
                  <cylinderGeometry args={[0.006, 0.009, 0.11, 8]} />
                </mesh>
                <mesh position={[0, 0.06, 0]} material={assets.accentGlowMat}>
                  <sphereGeometry args={[0.012, 10, 8]} />
                </mesh>
              </group>
            ))}
          </group>
        </group>
      </group>

      {/* World-space guide ray + reticle linking Orion's pointer to focused hardware */}
      <mesh ref={beamRef} visible={false} material={assets.beamMat}>
        <cylinderGeometry args={[0.005, 0.009, 1, 8]} />
      </mesh>
      <mesh ref={reticleRef} visible={false} material={assets.ringGlowMat}>
        <ringGeometry args={[0.048, 0.068, 24]} />
      </mesh>
    </>
  );
}
