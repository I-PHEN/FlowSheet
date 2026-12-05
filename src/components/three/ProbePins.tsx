'use client';

import { Html } from '@react-three/drei';
import { formatReading, type ProbePin } from '@/lib/three/probe';

const NO_RAYCAST = () => null;
export const PROBE_PIN_COLORS = ['#38BDF8', '#C084FC'] as const;

interface ProbePinsProps {
  pins: ProbePin[];
  dark: boolean;
}

/** Numbered probe markers in the scene, each with its headline reading. Full readings live in the HUD. */
export function ProbePins({ pins, dark }: ProbePinsProps) {
  const chipBg = dark ? 'rgba(14, 19, 27, 0.92)' : 'rgba(255, 255, 255, 0.95)';
  const ink = dark ? '#F1F5F9' : '#0F172A';

  return (
    <>
      {pins.map((pin) => {
        const color = PROBE_PIN_COLORS[(pin.index - 1) % PROBE_PIN_COLORS.length];
        const headline = pin.readings[0];
        return (
          <group key={pin.id} position={pin.position}>
            <mesh raycast={NO_RAYCAST} renderOrder={14}>
              <sphereGeometry args={[0.028, 14, 10]} />
              <meshBasicMaterial color={color} depthTest={false} />
            </mesh>
            <Html center zIndexRange={[20, 15]} eps={0.01}>
              <div
                data-testid="probe-pin"
                className="pointer-events-none flex -translate-y-[18px] items-center gap-1 whitespace-nowrap rounded-full border py-0.5 pl-0.5 pr-2 text-[11.5px] font-medium tabular-nums shadow-md"
                style={{ backgroundColor: chipBg, borderColor: color, color: ink }}
              >
                <span
                  className="flex h-4 w-4 items-center justify-center rounded-full text-[10.5px] font-semibold text-slate-950"
                  style={{ backgroundColor: color }}
                >
                  {pin.index}
                </span>
                {headline ? formatReading(headline) : pin.title}
              </div>
            </Html>
          </group>
        );
      })}
    </>
  );
}
