import * as THREE from 'three';

/**
 * Procedural texture & shader library for Null Cone Quantum Gravity.
 * Zero external image/HDR fetches — 100% deterministic procedural CanvasTextures & GLSL.
 */

export function createBrushedMetalRoughnessTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#555555';
  ctx.fillRect(0, 0, size, size);

  // Fine horizontal anisotropic brush grain
  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let y = 0; y < size; y++) {
    const tone = Math.floor(65 + rand() * 55);
    ctx.fillStyle = `rgb(${tone},${tone},${tone})`;
    ctx.fillRect(0, y, size, 1);
  }
  for (let i = 0; i < 450; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 18 + rand() * 70;
    const alpha = 0.05 + rand() * 0.1;
    ctx.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
    ctx.fillRect(x, y, w, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 2);
  tex.anisotropy = anisotropy;
  // Data map stays linear (NoColorSpace)
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(2, 4, 10, 0.72)');
  grad.addColorStop(0.55, 'rgba(2, 5, 14, 0.34)');
  grad.addColorStop(1, 'rgba(2, 5, 14, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createAstrolabeFloorTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);

  // Subtle concentric null-coordinate rings
  const radii = [64, 118, 174, 224, 246];
  radii.forEach((r, idx) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle =
      idx === radii.length - 1
        ? 'rgba(56, 189, 248, 0.24)'
        : 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = idx === radii.length - 1 ? 1.5 : 1;
    ctx.stroke();
  });

  // 24 radial meridian ticks (null generator azimuths)
  for (let i = 0; i < 24; i++) {
    const angle = (i / 24) * Math.PI * 2;
    const isMajor = i % 6 === 0;
    const r0 = isMajor ? 52 : 174;
    const r1 = 246;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * r0, cy + Math.sin(angle) * r0);
    ctx.lineTo(cx + Math.cos(angle) * r1, cy + Math.sin(angle) * r1);
    ctx.strokeStyle = isMajor ? 'rgba(245, 166, 35, 0.26)' : 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = isMajor ? 1.4 : 0.8;
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

/**
 * Custom GLSL ShaderMaterial for null cone hypersurfaces H_p and H_q.
 * Renders Fresnel glass sheen, flowing affine v-cuts, null generator geodesics,
 * and local gravitational shear energy density glow (sapphire -> gold/amber).
 */
export function createNullConeShaderMaterial(options: {
  baseColor: number;
  accentColor: number;
  shearColor: number;
  isUpper: boolean;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uBaseColor: { value: new THREE.Color(options.baseColor) },
      uAccentColor: { value: new THREE.Color(options.accentColor) },
      uShearColor: { value: new THREE.Color(options.shearColor) },
      uOpacity: { value: 0.72 },
      uFlowDir: { value: options.isUpper ? -1.0 : 1.0 },
      uOutOfBounds: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      attribute float aShear;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vWorldPos;
      varying float vShear;

      void main() {
        vUv = uv;
        vShear = aShear;
        vNormal = normalize(normalMatrix * normal);
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uBaseColor;
      uniform vec3 uAccentColor;
      uniform vec3 uShearColor;
      uniform float uOpacity;
      uniform float uFlowDir;
      uniform float uOutOfBounds;

      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vWorldPos;
      varying float vShear;

      void main() {
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        vec3 n = normalize(gl_FrontFacing ? vNormal : -vNormal);
        float ndotv = clamp(abs(dot(viewDir, n)), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, 2.35);

        // Flowing affine cuts (v-contours) and null generator meridians
        float ringPhase = fract(vUv.y * 10.0 - uTime * 0.32 * uFlowDir);
        float ringLine = smoothstep(0.06, 0.0, ringPhase) + smoothstep(0.94, 1.0, ringPhase);

        float genPhase = fract(vUv.x * 24.0);
        float genLine = smoothstep(0.045, 0.0, genPhase) + smoothstep(0.955, 1.0, genPhase);

        // Local shear energy glow (Raychaudhuri focusing sigma_ab sigma^ab)
        float shearIntensity = clamp(vShear * 0.65, 0.0, 1.0);

        // Corner edge emphasis near v = 1
        float cornerGlow = smoothstep(0.84, 1.0, vUv.y);
        float capGlow = smoothstep(0.14, 0.0, vUv.y);

        vec3 coreColor = mix(uBaseColor, uShearColor, shearIntensity * 0.82);
        vec3 lineColor = mix(uAccentColor, uShearColor, shearIntensity);

        // Subtle warning tint when clock exceeds causal diamond bound l(D)
        vec3 warnColor = vec3(0.95, 0.36, 0.28);
        coreColor = mix(coreColor, warnColor, uOutOfBounds * 0.38);

        vec3 col = coreColor * (0.28 + 0.55 * fresnel);
        col += lineColor * (ringLine * 0.38 + genLine * 0.24);
        col += uAccentColor * (cornerGlow * 0.35 + capGlow * 0.22);
        col += uShearColor * (shearIntensity * 0.34);

        float alpha = clamp(
          uOpacity * (0.24 + 0.52 * fresnel + ringLine * 0.22 + genLine * 0.14 + cornerGlow * 0.18 + shearIntensity * 0.16),
          0.12,
          0.92
        );

        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
}

/**
 * Custom GLSL ShaderMaterial for animated quantum propagator & entanglement filaments.
 */
export function createPropagatorShaderMaterial(colorA: number, colorB: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColorA: { value: new THREE.Color(colorA) },
      uColorB: { value: new THREE.Color(colorB) },
      uStrength: { value: 1.0 },
      uFreq: { value: 8.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform float uStrength;
      uniform float uFreq;
      varying vec2 vUv;

      void main() {
        float wave = 0.5 + 0.5 * sin(vUv.x * uFreq * 6.283185 - uTime * 3.2);
        float pulse = pow(wave, 2.0);
        vec3 col = mix(uColorA, uColorB, vUv.x) * (0.45 + 0.85 * pulse) * max(0.18, uStrength);
        float edgeFade = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);
        float alpha = clamp((0.35 + 0.65 * pulse) * uStrength * (0.4 + 0.6 * edgeFade), 0.08, 0.95);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}
