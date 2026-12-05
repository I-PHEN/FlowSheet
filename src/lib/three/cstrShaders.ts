import * as THREE from 'three';

/**
 * Custom allocation-free GLSL shaders for R-100 Jacketed Exothermic CSTR:
 * 1) Rankine compound free-surface vortex + boiling chop + multi-colormap blending
 * 2) Cutaway bulk liquid body with radial thermal gradient & dip-tube hotspot glow
 * 3) Helical spiral-baffle annular coolant stream with axial temperature ramp
 * 4) Volumetric PSV-100 emergency relief vapor plume
 */

export function createCstrVortexSurfaceMaterial(dark: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOmega: { value: 1.8 },
      uSwirlPhase: { value: 0 },
      uVortexDepth: { value: 0.06 },
      uBoilIntensity: { value: 0 },
      uTempNorm: { value: 0.5 },
      uConv: { value: 0.87 },
      uHotspot: { value: 0 },
      uColorMode: { value: 0 }, // 0=REAL, 1=TEMP, 2=CONV, 3=FOULING
      uGlassMode: { value: 0 },
      uDark: { value: dark ? 1 : 0 },
      uLowPower: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uOmega;
      uniform float uSwirlPhase;
      uniform float uVortexDepth;
      uniform float uBoilIntensity;
      uniform float uLowPower;

      varying vec3 vLocalPos;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vRadialNorm;
      varying float vCrest;

      void main() {
        vec3 p = position;
        float r = length(p.xz);
        float rn = clamp(r / 0.696, 0.04, 1.0);
        float theta = atan(p.z, p.x);

        // Rankine compound vortex profile (forced inner core, free outer skirt)
        float rc = 0.28;
        float prof = rn < rc
          ? (0.5 * (rn * rn) / (rc * rc) - 1.0)
          : (-0.5 * (rc * rc) / (rn * rn));
        // Shift mean (~ -0.14) to conserve bulk volume so perimeter rises while center plunges
        float disp = (prof + 0.14) * (uVortexDepth * 0.42);

        // Swirling shear waves + boiling surface chop
        float swirl = sin(theta * 4.0 - uSwirlPhase * 1.2 + rn * 9.0) * 0.008 * clamp(abs(uOmega) * 0.45, 0.0, 1.3);
        float boilWave = 0.0;
        if (uLowPower < 0.5 && uBoilIntensity > 0.01) {
          boilWave = (
            sin(p.x * 24.0 + uTime * 9.0) * cos(p.z * 26.0 - uTime * 8.0) +
            0.5 * sin(rn * 35.0 - uTime * 11.0)
          ) * 0.018 * uBoilIntensity;
        }

        p.y += disp + swirl + boilWave;
        vLocalPos = p;
        vRadialNorm = rn;
        vCrest = clamp((swirl + boilWave) * 45.0 + 0.5, 0.0, 1.0);

        // Approximate analytic vortex slope normal for crisp specular highlight
        float dHdr = (rn < rc ? (rn / (rc * rc)) : ((rc * rc) / (rn * rn * rn))) * (uVortexDepth * 0.42 / 0.696);
        vec2 radialDir = r > 0.001 ? normalize(p.xz) : vec2(1.0, 0.0);
        vec3 localN = normalize(vec3(-radialDir.x * dHdr, 1.0, -radialDir.y * dHdr));

        vec4 worldPos = modelMatrix * vec4(p, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * localN);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOmega;
      uniform float uVortexDepth;
      uniform float uBoilIntensity;
      uniform float uTempNorm;
      uniform float uConv;
      uniform float uHotspot;
      uniform float uColorMode;
      uniform float uGlassMode;
      uniform float uDark;

      varying vec3 vLocalPos;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vRadialNorm;
      varying float vCrest;

      vec3 rampTemp(float f) {
        vec3 c0 = vec3(0.14, 0.56, 0.90);
        vec3 c1 = vec3(0.95, 0.64, 0.14);
        vec3 c2 = vec3(0.94, 0.22, 0.16);
        return f < 0.5 ? mix(c0, c1, f * 2.0) : mix(c1, c2, (f - 0.5) * 2.0);
      }

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(vec3(0.55, 0.88, 0.42));
        vec3 H = normalize(L + V);

        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.5);
        float spec = pow(max(dot(N, H), 0.0), 42.0);

        // Base realistic color transitions mildly from clear PO/H2O toward pale golden PG
        vec3 realBase = mix(vec3(0.28, 0.62, 0.78), vec3(0.84, 0.64, 0.28), clamp(uConv, 0.0, 1.0) * 0.78);
        vec3 tempBase = rampTemp(clamp(uTempNorm, 0.0, 1.0));
        vec3 convBase = mix(vec3(0.22, 0.55, 0.88), vec3(0.14, 0.76, 0.45), clamp(uConv, 0.0, 1.0));

        vec3 baseCol = realBase;
        if (uColorMode > 0.5 && uColorMode < 1.5) baseCol = tempBase;
        else if (uColorMode >= 1.5 && uColorMode < 2.5) baseCol = convBase;
        else if (uColorMode >= 2.5) baseCol = mix(realBase, vec3(0.62, 0.56, 0.46), 0.35);

        // Radial cooling boundary effect near wall
        float wallCool = smoothstep(0.75, 1.0, vRadialNorm);
        baseCol = mix(baseCol, mix(baseCol, vec3(0.22, 0.62, 0.88), 0.35), wallCool * (1.0 - step(1.5, uColorMode)));

        // Swirling foam & boil froth highlights
        float vortexFoam = smoothstep(0.32, 0.14, vRadialNorm) * clamp(uVortexDepth * 1.4, 0.0, 0.85);
        float froth = clamp(vortexFoam + uBoilIntensity * (0.35 + 0.45 * vCrest), 0.0, 0.92);

        vec3 col = baseCol * mix(0.68, 1.08, max(dot(N, L), 0.0));
        col += mix(vec3(0.86, 0.95, 1.0), vec3(0.65, 0.85, 1.0), uDark) * (fresnel * 0.38 + spec * 0.52);
        col = mix(col, vec3(0.95, 0.98, 1.0), froth * 0.58);

        if (uHotspot > 0.05) {
          float dFeed = length(vLocalPos.xz - vec2(-0.46, 0.02));
          float hs = exp(-dFeed * dFeed * 11.0) * uHotspot;
          col = mix(col, vec3(1.0, 0.36, 0.14), clamp(hs * 0.72, 0.0, 0.75));
        }

        float baseAlpha = mix(0.68, 0.46, clamp(uGlassMode, 0.0, 1.0));
        float alpha = clamp(baseAlpha + fresnel * 0.22 + froth * 0.22, 0.38, 0.90);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

export function createCstrLiquidBodyMaterial(dark: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOmega: { value: 1.8 },
      uSwirlPhase: { value: 0 },
      uVortexDepth: { value: 0.06 },
      uTempNorm: { value: 0.5 },
      uConv: { value: 0.87 },
      uHotspot: { value: 0 },
      uBoilIntensity: { value: 0 },
      uColorMode: { value: 0 },
      uGlassMode: { value: 0 },
      uDark: { value: dark ? 1 : 0 },
      uLowPower: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uOmega;
      uniform float uSwirlPhase;
      uniform float uVortexDepth;
      uniform float uBoilIntensity;
      uniform float uLowPower;

      varying vec3 vLocalPos;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        vec3 p = position;
        float topFactor = clamp(p.y / 1.391, 0.0, 1.0);
        if (topFactor > 0.001) {
          float r = length(p.xz);
          float rn = clamp(r / 0.696, 0.04, 1.0);
          float theta = atan(p.z, p.x);
          float rc = 0.28;
          float prof = rn < rc
            ? (0.5 * (rn * rn) / (rc * rc) - 1.0)
            : (-0.5 * (rc * rc) / (rn * rn));
          float disp = (prof + 0.14) * (uVortexDepth * 0.42);
          float swirl = sin(theta * 4.0 - uSwirlPhase * 1.2 + rn * 9.0) * 0.008 * clamp(abs(uOmega) * 0.45, 0.0, 1.3);
          float boilWave = 0.0;
          if (uLowPower < 0.5 && uBoilIntensity > 0.01) {
            boilWave = (
              sin(p.x * 24.0 + uTime * 9.0) * cos(p.z * 26.0 - uTime * 8.0) +
              0.5 * sin(rn * 35.0 - uTime * 11.0)
            ) * 0.018 * uBoilIntensity;
          }
          p.y += (disp + swirl + boilWave) * topFactor;
        }

        vLocalPos = p;
        vec4 worldPos = modelMatrix * vec4(p, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOmega;
      uniform float uSwirlPhase;
      uniform float uTempNorm;
      uniform float uConv;
      uniform float uHotspot;
      uniform float uBoilIntensity;
      uniform float uColorMode;
      uniform float uGlassMode;
      uniform float uDark;

      varying vec3 vLocalPos;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      vec3 rampTemp(float f) {
        vec3 c0 = vec3(0.14, 0.56, 0.90);
        vec3 c1 = vec3(0.95, 0.64, 0.14);
        vec3 c2 = vec3(0.94, 0.22, 0.16);
        return f < 0.5 ? mix(c0, c1, f * 2.0) : mix(c1, c2, (f - 0.5) * 2.0);
      }

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(vec3(0.55, 0.82, 0.45));
        float ndotl = max(abs(dot(N, L)), 0.18);
        float fresnel = pow(1.0 - max(abs(dot(N, V)), 0.0), 2.2);

        vec3 realBase = mix(vec3(0.24, 0.58, 0.76), vec3(0.80, 0.58, 0.24), clamp(uConv, 0.0, 1.0) * 0.78);
        vec3 tempBase = rampTemp(clamp(uTempNorm, 0.0, 1.0));
        vec3 convBase = mix(vec3(0.20, 0.52, 0.85), vec3(0.13, 0.74, 0.44), clamp(uConv, 0.0, 1.0));

        vec3 baseCol = realBase;
        if (uColorMode > 0.5 && uColorMode < 1.5) baseCol = tempBase;
        else if (uColorMode >= 1.5 && uColorMode < 2.5) baseCol = convBase;
        else if (uColorMode >= 2.5) baseCol = mix(realBase, vec3(0.58, 0.52, 0.44), 0.35);

        float r = length(vLocalPos.xz);
        float wallProximity = smoothstep(0.45, 0.696, r);
        float theta = atan(vLocalPos.z, vLocalPos.x);
        float band = 0.5 + 0.5 * sin(vLocalPos.y * 16.0 - theta * 2.0 - uSwirlPhase * 0.9);

        // Cooler boundary film near the jacketed wall
        vec3 col = mix(baseCol, mix(baseCol, vec3(0.18, 0.55, 0.84), 0.28), wallProximity * (1.0 - step(1.5, uColorMode)));
        col *= mix(0.65, 1.04, ndotl);
        col += vec3(0.78, 0.92, 1.0) * (fresnel * 0.24 + band * 0.045);

        // Local hot dead-zone cloud around N-1 dip-tube tip [-0.46, 1.38, 0.02] when agitator stalls
        if (uHotspot > 0.04) {
          float d3 = length(vLocalPos - vec3(-0.46, 0.31, 0.02));
          float hs = exp(-d3 * d3 * 8.5) * uHotspot;
          col = mix(col, vec3(1.0, 0.32, 0.12), clamp(hs * 0.85, 0.0, 0.82));
        }

        // Effervescent bubble shimmer during boiling
        if (uBoilIntensity > 0.03) {
          float eff = smoothstep(0.55, 0.98, sin(vLocalPos.y * 28.0 - uTime * 9.0 + theta * 5.0));
          col = mix(col, vec3(0.95, 0.98, 1.0), eff * uBoilIntensity * 0.26);
        }

        float viewRim = pow(1.0 - max(abs(dot(N, V)), 0.0), 2.1);
        float glassA = clamp(0.14 + viewRim * 0.30 + uBoilIntensity * 0.16, 0.12, 0.56);
        float cutA = clamp(0.28 + viewRim * 0.24 + uBoilIntensity * 0.16, 0.24, 0.62);
        float alpha = mix(cutA, glassA, clamp(uGlassMode, 0.0, 1.0));
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

export function createCstrJacketCoolantMaterial(dark: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSpeed: { value: 0.45 },
      uFlowPhase: { value: 0 },
      uColdColor: { value: new THREE.Color('#22a7e5') },
      uWarmColor: { value: new THREE.Color('#f59e0b') },
      uOpacity: { value: 0.68 },
      uDark: { value: dark ? 1 : 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uSpeed;
      uniform float uFlowPhase;
      uniform vec3 uColdColor;
      uniform vec3 uWarmColor;
      uniform float uOpacity;

      varying vec2 vUv;

      void main() {
        // vUv.x runs monotonically upward along the helical spiral path (0 = J-1 bottom inlet -> 1 = J-2 top outlet)
        float flow = vUv.x * 26.0 - uFlowPhase;
        float streak = 0.5 + 0.5 * sin(flow + sin(vUv.y * 12.0) * 0.5);
        float edge = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.86, vUv.y);
        vec3 base = mix(uColdColor, uWarmColor, clamp(vUv.x, 0.0, 1.0));
        vec3 col = mix(base * 0.82, mix(base, vec3(1.0), 0.45), streak * 0.48);
        float alpha = uOpacity * (0.42 + 0.58 * edge) * (0.68 + 0.32 * streak);
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

export function createCstrReliefPlumeMaterial(dark: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uDark: { value: dark ? 1 : 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      void main() {
        vUv = uv;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      uniform float uDark;

      varying vec2 vUv;
      varying vec3 vNormalView;

      void main() {
        if (uIntensity < 0.01) discard;
        float rim = abs(vNormalView.z);
        float rise = vUv.y * 8.0 - uTime * 6.5;
        float w1 = 0.5 + 0.5 * sin(rise + sin(vUv.x * 18.0 + uTime * 2.1) * 1.4);
        float w2 = 0.5 + 0.5 * cos(rise * 1.7 - vUv.x * 12.0 + uTime * 3.4);
        float wisp = w1 * 0.6 + w2 * 0.4;

        float vertFade = smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.18, vUv.y);
        float edgeSoft = pow(clamp(rim, 0.0, 1.0), 0.65);
        float alpha = vertFade * edgeSoft * (0.38 + 0.62 * wisp) * clamp(uIntensity, 0.0, 1.0) * 0.72;
        if (alpha < 0.02) discard;

        vec3 steamCol = mix(vec3(0.92, 0.95, 0.99), vec3(1.0, 0.86, 0.68), wisp * 0.32 + uDark * 0.12);
        gl_FragColor = vec4(steamCol, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

export function createCstrGlassShellMaterial(dark: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uDark: { value: dark ? 1 : 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uDark;

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L1 = normalize(vec3(0.58, 0.86, 0.44));
        vec3 L2 = normalize(vec3(-0.62, 0.45, -0.52));
        vec3 H1 = normalize(L1 + V);
        vec3 H2 = normalize(L2 + V);

        float ndotv = max(dot(N, V), 0.0);
        float rim = pow(1.0 - ndotv, 2.8);
        float spec = pow(max(dot(N, H1), 0.0), 72.0) * 0.65 + pow(max(dot(N, H2), 0.0), 48.0) * 0.25;

        vec3 glassTint = mix(vec3(0.80, 0.90, 1.0), vec3(0.62, 0.82, 0.97), uDark);
        vec3 col = glassTint * (0.72 + rim * 0.48) + vec3(1.0) * spec;
        float alpha = clamp(0.055 + rim * 0.365 + spec * 0.28, 0.05, 0.56);

        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

export function createCstrFeedJetMaterial(dark: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uFlowNorm: { value: 0.5 },
      uJetPhase: { value: 0 },
      uMixDisperse: { value: 1.0 },
      uOmega: { value: 1.8 },
      uTempNorm: { value: 0.5 },
      uConv: { value: 0.87 },
      uColorMode: { value: 0 },
      uDark: { value: dark ? 1 : 0 },
      uLowPower: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uFlowNorm;
      uniform float uJetPhase;
      uniform float uMixDisperse;
      uniform float uOmega;
      uniform float uLowPower;

      varying float vAlong;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vRadial;

      void main() {
        vec3 p = position;
        float t = clamp(p.x / 0.52, 0.0, 1.0);
        vAlong = t;
        vRadial = length(p.yz);

        // Expand slightly when agitator trips (unmixed pooling), tighten into shear plume when running
        float plumeSpread = mix(1.45, 0.88, uMixDisperse);
        p.yz *= mix(1.0, plumeSpread, t);

        // Curve tangentially into the impeller wake (+Z) and descend toward Rushton eye / bottom when stalled
        float swirlSign = uOmega >= 0.0 ? 1.0 : -1.0;
        float bendZ = sin(t * 2.15) * 0.24 * uMixDisperse * swirlSign;
        float dropY = -0.055 * t - (1.0 - uMixDisperse) * 0.16 * t * t;

        // Subtle high-frequency hydrodynamic shear ripple
        float ripple = 0.0;
        if (uLowPower < 0.5) {
          ripple = sin(t * 18.0 - uJetPhase * 4.0 + atan(p.z, p.y) * 2.0) * 0.008 * t;
        }

        p.z += bendZ + ripple;
        p.y += dropY + ripple * 0.6;

        vec4 worldPos = modelMatrix * vec4(p, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uFlowNorm;
      uniform float uJetPhase;
      uniform float uMixDisperse;
      uniform float uTempNorm;
      uniform float uConv;
      uniform float uColorMode;
      uniform float uDark;

      varying float vAlong;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vRadial;

      vec3 rampTemp(float f) {
        vec3 c0 = vec3(0.14, 0.56, 0.90);
        vec3 c1 = vec3(0.95, 0.64, 0.14);
        vec3 c2 = vec3(0.94, 0.22, 0.16);
        return f < 0.5 ? mix(c0, c1, f * 2.0) : mix(c1, c2, (f - 0.5) * 2.0);
      }

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float viewSoft = pow(clamp(abs(dot(N, V)), 0.04, 1.0), 0.58);

        float t = vAlong;
        float streak = 0.5 + 0.5 * sin(t * 22.0 - uJetPhase * 4.5 + vRadial * 26.0);
        float streak2 = 0.5 + 0.5 * cos(t * 14.0 - uJetPhase * 3.2);
        float filaments = 0.62 + 0.38 * (streak * 0.65 + streak2 * 0.35);

        // Smooth nozzle entry fade and impeller wake dispersion fade-out
        float entryFade = smoothstep(0.0, 0.07, t);
        float exitFade = 1.0 - smoothstep(mix(0.45, 0.28, uMixDisperse), 1.0, t);

        // Color-mode aware feed mixing gradient
        vec3 realCol = mix(vec3(0.30, 0.78, 0.90), vec3(0.84, 0.64, 0.28), smoothstep(0.15, 0.92, t) * clamp(uConv, 0.0, 1.0));
        vec3 tempBulk = rampTemp(clamp(uTempNorm, 0.0, 1.0));
        vec3 tempTripped = mix(tempBulk, vec3(1.0, 0.34, 0.12), (1.0 - uMixDisperse) * 0.78);
        vec3 tempCol = mix(vec3(0.16, 0.64, 0.94), tempTripped, smoothstep(0.12, 0.85, t));
        vec3 convCol = mix(vec3(0.18, 0.64, 0.94), vec3(0.14, 0.76, 0.45), smoothstep(0.25, 0.95, t) * clamp(uConv, 0.0, 1.0));
        vec3 foulCol = mix(vec3(0.30, 0.72, 0.84), vec3(0.62, 0.56, 0.46), smoothstep(0.20, 0.90, t));

        vec3 baseCol = realCol;
        if (uColorMode > 0.5 && uColorMode < 1.5) baseCol = tempCol;
        else if (uColorMode >= 1.5 && uColorMode < 2.5) baseCol = convCol;
        else if (uColorMode >= 2.5) baseCol = foulCol;

        vec3 col = baseCol * mix(0.85, 1.15, filaments) + vec3(0.80, 0.95, 1.0) * (0.14 * (1.0 - t));
        float baseAlpha = mix(0.68, 0.50, uMixDisperse) + uFlowNorm * 0.16;
        float alpha = clamp(entryFade * exitFade * viewSoft * filaments * baseAlpha, 0.0, 0.78);
        if (alpha < 0.01) discard;

        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}
