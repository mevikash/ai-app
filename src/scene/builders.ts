import * as THREE from 'three';
import {
  BlackHoleMetrics,
  BlackHoleParams,
  BoostMetrics,
  BoostParams,
  DiamondMetrics,
  DiamondParams,
  ShearPulse,
  UVMetrics,
  UVParams,
  evaluateShearAt,
} from '../physics/nullConePhysics';
import {
  createNullConeShaderMaterial,
  createPropagatorShaderMaterial,
} from './materials';

// Pre-allocated scratch helpers (zero GC inside per-frame updates)
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _color = new THREE.Color();

/**
 * Helper: Builds a composite precision 3D vector arrow (shaft + collar + beveled tip)
 */
function createCompositeVectorArrow(
  length: number,
  colorHex: number,
  roughnessMap: THREE.Texture
): THREE.Group {
  const group = new THREE.Group();
  const shaftMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    metalness: 0.72,
    roughness: 0.28,
    roughnessMap,
    emissive: colorHex,
    emissiveIntensity: 0.28,
  });
  const tipMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    metalness: 0.35,
    roughness: 0.2,
    emissive: colorHex,
    emissiveIntensity: 0.45,
  });

  const shaftLen = length * 0.78;
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.024, 0.028, shaftLen, 12),
    shaftMat
  );
  shaft.position.y = shaftLen * 0.5;
  group.add(shaft);

  const collar = new THREE.Mesh(
    new THREE.TorusGeometry(0.045, 0.012, 8, 18),
    tipMat
  );
  collar.rotation.x = Math.PI / 2;
  collar.position.y = shaftLen;
  group.add(collar);

  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.068, length * 0.24, 14), tipMat);
  tip.position.y = shaftLen + length * 0.12;
  group.add(tip);

  return group;
}

/**
 * Builds a custom indexed cone mesh (v in [0,1] from cap to corner, phi in [0, 2*pi))
 * with an extra float vertex attribute `aShear` for real-time Raychaudhuri focusing shading.
 */
function createParametricConeGeometry(radialSegs: number, angularSegs: number): THREE.BufferGeometry {
  const vertCount = (radialSegs + 1) * (angularSegs + 1);
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const shears = new Float32Array(vertCount);

  let ptr = 0;
  for (let ir = 0; ir <= radialSegs; ir++) {
    const vFrac = ir / radialSegs;
    for (let ia = 0; ia <= angularSegs; ia++) {
      const uFrac = ia / angularSegs;
      uvs[ptr * 2] = uFrac;
      uvs[ptr * 2 + 1] = vFrac;
      ptr++;
    }
  }

  const indices: number[] = [];
  const stride = angularSegs + 1;
  for (let ir = 0; ir < radialSegs; ir++) {
    for (let ia = 0; ia < angularSegs; ia++) {
      const a = ir * stride + ia;
      const b = a + 1;
      const c = (ir + 1) * stride + ia;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aShear', new THREE.BufferAttribute(shears, 1));
  geo.setIndex(indices);
  return geo;
}

/* ========================================================================== */
/* MODE 1: CAUSAL DIAMOND & GRAVITATIONAL CLOCK                               */
/* ========================================================================== */

export interface DiamondSceneRig {
  group: THREE.Group;
  interactables: THREE.Object3D[];
  update: (
    time: number,
    params: DiamondParams,
    metrics: DiamondMetrics,
    pulses: readonly ShearPulse[]
  ) => void;
}

export function buildDiamondSceneRig(roughnessMap: THREE.Texture): DiamondSceneRig {
  const group = new THREE.Group();
  const radialSegs = 28;
  const angularSegs = 56;

  // 1. Incoming null cone H_p (lower) & outgoing null cone H_q (upper)
  const lowerGeo = createParametricConeGeometry(radialSegs, angularSegs);
  const upperGeo = createParametricConeGeometry(radialSegs, angularSegs);

  const lowerMat = createNullConeShaderMaterial({
    baseColor: 0x0c3c68,
    accentColor: 0x38bdf8,
    shearColor: 0xf5a623,
    isUpper: false,
  });
  const upperMat = createNullConeShaderMaterial({
    baseColor: 0x103052,
    accentColor: 0x7dd3fc,
    shearColor: 0xf5a623,
    isUpper: true,
  });

  const lowerMesh = new THREE.Mesh(lowerGeo, lowerMat);
  lowerMesh.name = 'incoming-null-cone';
  lowerMesh.renderOrder = 2;

  const upperMesh = new THREE.Mesh(upperGeo, upperMat);
  upperMesh.name = 'outgoing-null-cone';
  upperMesh.renderOrder = 2;

  group.add(lowerMesh, upperMesh);

  // 2. Shear-free reference wireframe ghost cone (visualizes Fig. 9 & Fig. 17 delay u_* - u_0)
  const refConeGeo = new THREE.ConeGeometry(1.0, 1.0, 24, 6, true);
  const refWireGeo = new THREE.WireframeGeometry(refConeGeo);
  refConeGeo.dispose();
  const refWireMat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.24,
  });
  const refLowerWire = new THREE.LineSegments(refWireGeo, refWireMat);
  refLowerWire.rotation.x = Math.PI;
  group.add(refLowerWire);

  // 3. Composite Corner 2-Sphere Ring S (metallic titanium rim + inner bevel + edge-mode nodes)
  const cornerGroup = new THREE.Group();
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xdbeafe,
    metalness: 0.88,
    roughness: 0.22,
    roughnessMap,
    emissive: 0x1d4ed8,
    emissiveIntensity: 0.18,
  });
  const innerRimMat = new THREE.MeshStandardMaterial({
    color: 0xf5a623,
    metalness: 0.75,
    roughness: 0.25,
    emissive: 0xf5a623,
    emissiveIntensity: 0.42,
  });

  const cornerTorus = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.036, 16, 72), ringMat);
  cornerTorus.rotation.x = Math.PI / 2;
  const cornerInnerTorus = new THREE.Mesh(new THREE.TorusGeometry(0.955, 0.015, 12, 72), innerRimMat);
  cornerInnerTorus.rotation.x = Math.PI / 2;
  cornerGroup.add(cornerTorus, cornerInnerTorus);

  // 12 edge-mode reference frame nodes around corner S
  const nodeGeo = new THREE.OctahedronGeometry(0.055, 0);
  const nodeMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    metalness: 0.5,
    roughness: 0.25,
    emissive: 0xf5a623,
    emissiveIntensity: 0.5,
  });
  const cornerNodes = new THREE.InstancedMesh(nodeGeo, nodeMat, 12);
  cornerNodes.frustumCulled = false;
  cornerGroup.add(cornerNodes);

  // 4 Future-directed null generator tangent vectors l_p^a and l_q^a at corner S (Fig. 7)
  const generatorArrows: THREE.Group[] = [];
  for (let i = 0; i < 4; i++) {
    const lp = createCompositeVectorArrow(0.68, 0x38bdf8, roughnessMap);
    const lq = createCompositeVectorArrow(0.68, 0xf5a623, roughnessMap);
    cornerGroup.add(lp, lq);
    generatorArrows.push(lp, lq);
  }
  group.add(cornerGroup);

  // 4. Composite Spacelike Caps Sigma_0 (past) and Sigma_1 (future)
  const buildCap = (accentHex: number) => {
    const cap = new THREE.Group();
    const discMat = new THREE.MeshStandardMaterial({
      color: 0x162438,
      metalness: 0.45,
      roughness: 0.55,
      roughnessMap,
      emissive: accentHex,
      emissiveIntensity: 0.16,
    });
    const rimMat = new THREE.MeshStandardMaterial({
      color: accentHex,
      metalness: 0.85,
      roughness: 0.2,
      emissive: accentHex,
      emissiveIntensity: 0.35,
    });
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.045, 36), discMat);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1, 0.035, 12, 42), rimMat);
    rim.rotation.x = Math.PI / 2;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.09, 18), rimMat);
    cap.add(disc, rim, hub);
    return cap;
  };

  const pastCap = buildCap(0x38bdf8);
  const futureCap = buildCap(0x60a5fa);
  group.add(pastCap, futureCap);

  // 5. Instanced Null Generator Wavefront Pulses streaming along H_p -> S -> H_q
  const photonCount = 120; // 24 generators x 5 sleek luminous light pulses
  const photonGeo = new THREE.CapsuleGeometry(0.014, 0.065, 4, 8);
  const photonMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.88,
  });
  const photons = new THREE.InstancedMesh(photonGeo, photonMat, photonCount);
  photons.frustumCulled = false;
  group.add(photons);

  // Update function — updates vertex buffers in-place (zero allocation)
  const update = (
    time: number,
    params: DiamondParams,
    metrics: DiamondMetrics,
    pulses: readonly ShearPulse[]
  ) => {
    lowerMat.uniforms.uTime.value = time;
    upperMat.uniforms.uTime.value = time;
    const oob = metrics.inHilbertSpace ? 0.0 : 1.0;
    lowerMat.uniforms.uOutOfBounds.value = oob;
    upperMat.uniforms.uOutOfBounds.value = oob;

    // Visual scaling: corner radius maps cleanly to 1.1..2.1 world units
    const R = 0.72 + params.rhoS * 0.42;
    const shearFreeH = (1 - params.epsilon) * R * 1.08;
    // Physical affine stretching from gravitational shear focusing
    const delayStretch = Math.min(metrics.timeDelay / Math.max(metrics.uStarShearFree, 0.2), 1.35);
    const H = shearFreeH * (1 + delayStretch * 0.55);

    const lowPos = lowerGeo.attributes.position as THREE.BufferAttribute;
    const lowShear = lowerGeo.attributes.aShear as THREE.BufferAttribute;
    const upPos = upperGeo.attributes.position as THREE.BufferAttribute;
    const upShear = upperGeo.attributes.aShear as THREE.BufferAttribute;

    const eps = params.epsilon;
    const span = 1 - eps;

    for (let ir = 0; ir <= radialSegs; ir++) {
      const w = ir / radialSegs; // 0 at cap, 1 at corner
      const v = eps + w * span;
      // Nonlinear affine vertical progression slowed by focusing
      const profIdx = Math.min(
        metrics.profile.length - 1,
        Math.round(w * (metrics.profile.length - 1))
      );
      const prof = metrics.profile[profIdx];
      const uNorm =
        metrics.uStarMean > 1e-5 ? prof.uAffine / metrics.uStarMean : w;

      const yLower = -H * (1 - uNorm);
      const yUpper = H * (1 - uNorm);

      for (let ia = 0; ia <= angularSegs; ia++) {
        const phi = (ia / angularSegs) * Math.PI * 2;
        const idx = ir * (angularSegs + 1) + ia;

        const sh = evaluateShearAt(v, phi, params, pulses, time);
        const shearEnergy = Math.sqrt(sh.dz1 * sh.dz1 + sh.dz2 * sh.dz2);

        // Conformal metric deformation of cross-section (+ and x quadrupole modes)
        const aniso = 1 + 0.14 * params.areaAnisotropy * Math.cos(2 * phi) * w;
        const deformPlus = 1 + 0.16 * sh.z1;
        const deformCross = 0.15 * sh.z2;
        const baseR = R * v * aniso;

        const cosP = Math.cos(phi);
        const sinP = Math.sin(phi);
        const rx = baseR * (cosP * deformPlus + sinP * deformCross);
        const rz = baseR * (sinP / Math.max(0.55, deformPlus) + cosP * deformCross);

        lowPos.setXYZ(idx, rx, yLower, rz);
        lowShear.setX(idx, shearEnergy * 0.45);

        // Outgoing null cone carries propagated transverse shear at reduced phase shift
        const shUp = evaluateShearAt(v, phi + 0.35, params, pulses, time * 0.85);
        const rxU = baseR * (cosP * (1 + 0.1 * shUp.z1) + sinP * 0.1 * shUp.z2);
        const rzU = baseR * (sinP / Math.max(0.6, 1 + 0.1 * shUp.z1) + cosP * 0.1 * shUp.z2);
        upPos.setXYZ(idx, rxU, yUpper, rzU);
        upShear.setX(idx, Math.sqrt(shUp.dz1 * shUp.dz1 + shUp.dz2 * shUp.dz2) * 0.3);
      }
    }

    lowPos.needsUpdate = true;
    lowShear.needsUpdate = true;
    upPos.needsUpdate = true;
    upShear.needsUpdate = true;
    lowerGeo.computeVertexNormals();
    upperGeo.computeVertexNormals();

    // Update shear-free reference ghost cone
    refLowerWire.scale.set(R, shearFreeH, R);
    refLowerWire.position.set(0, -shearFreeH * 0.5, 0);
    refWireMat.opacity = delayStretch > 0.02 ? 0.32 : 0.14;

    // Update corner ring S & edge mode nodes
    const sx = R * (1 + 0.14 * params.areaAnisotropy);
    const sz = R * (1 - 0.14 * params.areaAnisotropy);
    cornerTorus.scale.set(sx, sz, 1);
    cornerInnerTorus.scale.set(sx, sz, 1);
    innerRimMat.emissive.setHex(metrics.inHilbertSpace ? 0xf5a623 : 0xef4444);

    for (let i = 0; i < 12; i++) {
      const phi = (i / 12) * Math.PI * 2 + time * 0.08;
      const nx = Math.cos(phi) * sx;
      const nz = Math.sin(phi) * sz;
      _vecA.set(nx, 0, nz);
      _quat.setFromAxisAngle(_up, -phi + time * 0.6);
      _scale.setScalar(1.0);
      _mat4.compose(_vecA, _quat, _scale);
      cornerNodes.setMatrixAt(i, _mat4);
    }
    cornerNodes.instanceMatrix.needsUpdate = true;

    // Position null generator tangent vectors l_p (outward-future) & l_q (inward-future) at S
    for (let i = 0; i < 4; i++) {
      const phi = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const cx = Math.cos(phi) * sx;
      const cz = Math.sin(phi) * sz;
      const lp = generatorArrows[i * 2];
      const lq = generatorArrows[i * 2 + 1];

      lp.position.set(cx, 0, cz);
      _vecA.set(Math.cos(phi) * 0.72, 0.72, Math.sin(phi) * 0.72).normalize();
      lp.quaternion.setFromUnitVectors(_up, _vecA);

      lq.position.set(cx, 0, cz);
      _vecA.set(-Math.cos(phi) * 0.72, 0.72, -Math.sin(phi) * 0.72).normalize();
      lq.quaternion.setFromUnitVectors(_up, _vecA);
    }

    // Update caps Sigma_0 (past) and Sigma_1 (future)
    const capR = Math.max(0.18, R * eps);
    pastCap.position.set(0, -H, 0);
    pastCap.scale.set(capR, 1, capR);
    futureCap.position.set(0, H, 0);
    futureCap.scale.set(capR, 1, capR);

    // Update streaming null-generator pulses (InstancedMesh, oriented along cone generators)
    let pIdx = 0;
    for (let g = 0; g < 24; g++) {
      const phi = (g / 24) * Math.PI * 2;
      const cosP = Math.cos(phi);
      const sinP = Math.sin(phi);
      const aniso = 1 + 0.14 * params.areaAnisotropy * Math.cos(2 * phi);
      for (let k = 0; k < 5; k++) {
        // tCycle in [0, 2): [0,1) travels up H_p to S, [1,2) travels up H_q to Sigma_1
        const tCycle = (time * 0.34 + k / 5 + (g % 3) * 0.08) % 2.0;
        const onLower = tCycle < 1.0;
        const w = onLower ? tCycle : 2.0 - tCycle;
        const v = eps + w * span;
        const y = onLower ? -H * (1 - w) : H * (1 - w);

        const sh = evaluateShearAt(v, phi, params, pulses, time);
        const rBase = R * v * (1 + (aniso - 1) * w);
        const px = rBase * (cosP * (1 + 0.16 * sh.z1) + sinP * 0.15 * sh.z2);
        const pz = rBase * (sinP / Math.max(0.55, 1 + 0.16 * sh.z1) + cosP * 0.15 * sh.z2);

        _vecA.set(px, y, pz);
        // Align capsule tangent along the null generator direction
        const radialDir = onLower ? 1 : -1;
        _vecB.set(cosP * radialDir * R * span, H, sinP * radialDir * R * span).normalize();
        _quat.setFromUnitVectors(_up, _vecB);

        const sAmp = Math.min(1, Math.hypot(sh.dz1, sh.dz2) * 0.45);
        _scale.set(0.9 + sAmp * 0.35, 0.9 + sAmp * 0.65, 0.9 + sAmp * 0.35);
        _mat4.compose(_vecA, _quat, _scale);
        photons.setMatrixAt(pIdx, _mat4);

        _color.setRGB(
          0.22 + sAmp * 0.78,
          0.76 - sAmp * 0.1,
          1.0 - sAmp * 0.82
        );
        photons.setColorAt(pIdx, _color);
        pIdx++;
      }
    }
    photons.instanceMatrix.needsUpdate = true;
    if (photons.instanceColor) photons.instanceColor.needsUpdate = true;
  };

  return {
    group,
    interactables: [lowerMesh, upperMesh],
    update,
  };
}

/* ========================================================================== */
/* MODE 2: CORNER BOOSTS, TWO-SIDED GRAVITON CORRELATOR & DISCRETE SPECTRUM   */
/* ========================================================================== */

export interface BoostSceneRig {
  group: THREE.Group;
  update: (time: number, params: BoostParams, metrics: BoostMetrics) => void;
}

export function buildBoostSceneRig(roughnessMap: THREE.Texture): BoostSceneRig {
  const group = new THREE.Group();

  // 1. Shared Corner Surface S (central precision gimbal ring)
  const cornerMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.85,
    roughness: 0.22,
    roughnessMap,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.18,
  });
  const cornerRing = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.045, 16, 64), cornerMat);
  cornerRing.rotation.y = Math.PI / 2;
  group.add(cornerRing);

  // 2. Left & Right Null Congruence Planes (extending from S along -x/+y and +x/+y)
  const sheetGeo = new THREE.PlaneGeometry(2.6, 1.5, 20, 12);
  const leftSheetMat = createNullConeShaderMaterial({
    baseColor: 0x0c3c68,
    accentColor: 0x38bdf8,
    shearColor: 0xf5a623,
    isUpper: false,
  });
  const rightSheetMat = createNullConeShaderMaterial({
    baseColor: 0x2a2414,
    accentColor: 0xf5a623,
    shearColor: 0x38bdf8,
    isUpper: true,
  });

  const leftSheet = new THREE.Mesh(sheetGeo, leftSheetMat);
  leftSheet.position.set(-1.3, 0, 0);
  leftSheet.rotation.x = -Math.PI * 0.22;
  const rightSheet = new THREE.Mesh(sheetGeo, rightSheetMat);
  rightSheet.position.set(1.3, 0, 0);
  rightSheet.rotation.x = -Math.PI * 0.22;
  group.add(leftSheet, rightSheet);

  // 3. Left & Right Articulated Null Frame Tetrads (l_L, n_L) & (l_R, n_R)
  const leftFrame = new THREE.Group();
  const lL = createCompositeVectorArrow(1.25, 0x38bdf8, roughnessMap);
  const nL = createCompositeVectorArrow(1.25, 0x0284c7, roughnessMap);
  lL.rotation.z = -Math.PI / 4;
  nL.rotation.z = Math.PI / 4;
  leftFrame.add(lL, nL);
  leftFrame.position.set(-0.08, 0, 0);
  group.add(leftFrame);

  const rightFrame = new THREE.Group();
  const lR = createCompositeVectorArrow(1.25, 0xf5a623, roughnessMap);
  const nR = createCompositeVectorArrow(1.25, 0xd97706, roughnessMap);
  lR.rotation.z = -Math.PI / 4;
  nR.rotation.z = Math.PI / 4;
  rightFrame.add(lR, nR);
  rightFrame.position.set(0.08, 0, 0);
  group.add(rightFrame);

  // 4. Two Graviton Insertion Probes sigma_{f_L} at -d and sigma_{f_R} at e^eta * d (Fig. 27)
  const buildProbe = (colorHex: number) => {
    const p = new THREE.Group();
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.2,
      roughness: 0.15,
      emissive: colorHex,
      emissiveIntensity: 0.9,
    });
    const ringM = new THREE.MeshStandardMaterial({
      color: colorHex,
      metalness: 0.8,
      roughness: 0.25,
    });
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.11, 18, 18), coreMat);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.018, 10, 28), ringM);
    const halo2 = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.012, 8, 28), ringM);
    halo2.rotation.x = Math.PI / 2;
    p.add(sphere, halo, halo2);
    return p;
  };

  const leftProbe = buildProbe(0x38bdf8);
  const rightProbe = buildProbe(0xf5a623);
  group.add(leftProbe, rightProbe);

  // Ghost marker showing original unboosted position +d
  const unboostedMarker = new THREE.Mesh(
    new THREE.TorusGeometry(0.14, 0.014, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.55 })
  );
  group.add(unboostedMarker);

  // 5. Dynamic Two-Point Propagator Wave Arc across S
  const propMat = createPropagatorShaderMaterial(0x38bdf8, 0xf5a623);
  const propSegs = 48;
  const initCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1, 0, 0),
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(1, 0, 0),
  ]);
  const propGeo = new THREE.TubeGeometry(initCurve, propSegs, 0.036, 10, false);
  const propMesh = new THREE.Mesh(propGeo, propMat);
  group.add(propMesh);

  // 6. Discrete Area Eigenvalue Rings (H_D = oplus H_{D, A_j}, Eq. 5.40)
  const maxRings = 16;
  const eigenRings: THREE.Mesh[] = [];
  const eigenRingMats: THREE.MeshStandardMaterial[] = [];
  for (let i = 0; i < maxRings; i++) {
    const r = 1.18 + i * 0.1;
    const m = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      metalness: 0.6,
      roughness: 0.3,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.5,
    });
    const mesh = new THREE.Mesh(new THREE.TorusGeometry(r, 0.012, 8, 64), m);
    mesh.rotation.y = Math.PI / 2;
    group.add(mesh);
    eigenRings.push(mesh);
    eigenRingMats.push(m);
  }

  let lastPropXLeft = -99;
  let lastPropXRight = -99;

  const update = (time: number, params: BoostParams, metrics: BoostMetrics) => {
    leftSheetMat.uniforms.uTime.value = time;
    rightSheetMat.uniforms.uTime.value = time;
    propMat.uniforms.uTime.value = time;
    propMat.uniforms.uStrength.value = 0.25 + 0.85 * metrics.correlatorRatio;

    // Lorentz boost scaling of right-sided null normal frame: l_R -> e^eta l_R, n_R -> e^-eta n_R
    const eta = params.rapidity;
    const scaleL = THREE.MathUtils.clamp(Math.exp(eta * 0.42), 0.42, 2.35);
    const scaleN = THREE.MathUtils.clamp(Math.exp(-eta * 0.42), 0.42, 2.35);
    lR.scale.set(1, scaleL, 1);
    nR.scale.set(1, scaleN, 1);
    rightSheet.rotation.z = THREE.MathUtils.clamp(eta * 0.14, -0.45, 0.45);

    // Position left probe at -d and right probe at e^eta * d along null generator
    const xL = -Math.min(2.2, params.insertionDist * 2.2);
    const xR = Math.min(2.55, metrics.rightInsertionPos * 2.2);
    const xOrigR = Math.min(2.2, params.insertionDist * 2.2);

    leftProbe.position.set(xL, 0.05, 0);
    leftProbe.rotation.y = time * 1.1;
    rightProbe.position.set(xR, 0.05 + Math.sin(rightSheet.rotation.z) * xR, 0);
    rightProbe.rotation.y = -time * 1.1;

    unboostedMarker.position.set(xOrigR, 0.05, 0);

    // Update propagator arc geometry when probe positions move significantly
    if (Math.abs(xL - lastPropXLeft) > 0.015 || Math.abs(xR - lastPropXRight) > 0.015) {
      lastPropXLeft = xL;
      lastPropXRight = xR;
      const archH = 0.85 + 0.32 * Math.abs(xR - xL);
      const pts = [
        new THREE.Vector3(xL, 0.05, 0),
        new THREE.Vector3(xL * 0.45, archH * 0.82, 0.22),
        new THREE.Vector3((xL + xR) * 0.25, archH, 0.28),
        new THREE.Vector3(xR * 0.55, archH * 0.8 + rightProbe.position.y * 0.4, 0.18),
        new THREE.Vector3(xR, rightProbe.position.y, 0),
      ];
      const curve = new THREE.CatmullRomCurve3(pts);
      const newGeo = new THREE.TubeGeometry(curve, propSegs, 0.032 + 0.025 * metrics.correlatorRatio, 10, false);
      propMesh.geometry.dispose();
      propMesh.geometry = newGeo;
    }

    // Animate discrete area spectrum rings around S
    const count = Math.min(maxRings, metrics.eigenvalues.length);
    for (let i = 0; i < maxRings; i++) {
      const ring = eigenRings[i];
      const mat = eigenRingMats[i];
      if (i < count) {
        const ev = metrics.eigenvalues[i];
        ring.visible = true;
        const phase = ev.boostPhaseRad + time * 0.8;
        const pulse = 0.5 + 0.5 * Math.cos(phase);
        const w = Math.min(1, ev.gaussianWeight * 1.45 + 0.15);
        mat.opacity = 0.16 + 0.58 * w * (0.6 + 0.4 * pulse);
        mat.color.setHSL(0.56 - w * 0.44, 0.85, 0.58);
        mat.emissive.copy(mat.color);
        mat.emissiveIntensity = 0.35 + 0.55 * w;
        ring.position.x = Math.sin(phase) * 0.04;
      } else {
        ring.visible = false;
      }
    }
  };

  return { group, update };
}

/* ========================================================================== */
/* MODE 3: NONPERTURBATIVE GRAVITON PAIR CREATION & UV FINITENESS             */
/* ========================================================================== */

export interface UVSceneRig {
  group: THREE.Group;
  update: (time: number, params: UVParams, metrics: UVMetrics) => void;
}

export function buildUVSceneRig(roughnessMap: THREE.Texture): UVSceneRig {
  const group = new THREE.Group();

  // 1. Incoming null cone H_p centered slightly left so the 3D complex spiral floats beside it
  const coneGroup = new THREE.Group();
  coneGroup.position.set(-1.05, 0, 0);
  group.add(coneGroup);

  const coneGeo = createParametricConeGeometry(20, 44);
  const conePos = coneGeo.attributes.position as THREE.BufferAttribute;
  const coneShear = coneGeo.attributes.aShear as THREE.BufferAttribute;
  for (let ir = 0; ir <= 20; ir++) {
    const w = ir / 20;
    const r = 0.25 + w * 1.25;
    const y = -1.35 + w * 2.7;
    for (let ia = 0; ia <= 44; ia++) {
      const phi = (ia / 44) * Math.PI * 2;
      const idx = ir * 45 + ia;
      conePos.setXYZ(idx, Math.cos(phi) * r, y, Math.sin(phi) * r);
      coneShear.setX(idx, 0.2 + 0.35 * Math.sin(w * Math.PI));
    }
  }
  coneGeo.computeVertexNormals();
  const coneMat = createNullConeShaderMaterial({
    baseColor: 0x0b2c4c,
    accentColor: 0x38bdf8,
    shearColor: 0xa78bfa,
    isUpper: false,
  });
  const coneMesh = new THREE.Mesh(coneGeo, coneMat);
  coneMesh.renderOrder = 2;
  coneGroup.add(coneMesh);

  // Corner ring S and past cap boundary dSigma_0 on the UV null cone
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.85,
    roughness: 0.2,
    roughnessMap,
  });
  const sRing = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.032, 12, 60), rimMat);
  sRing.rotation.x = Math.PI / 2;
  sRing.position.y = 1.35;
  const capRing = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.025, 10, 36), rimMat);
  capRing.rotation.x = Math.PI / 2;
  capRing.position.y = -1.35;
  coneGroup.add(sRing, capRing);

  // Creation vertex (a_k^dagger)^2 and annihilation vertex e^{-2ik/s} a_k^2 (Fig. 20)
  const vertexMatA = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.85,
    roughness: 0.2,
    metalness: 0.4,
  });
  const vertexMatB = new THREE.MeshStandardMaterial({
    color: 0xf5a623,
    emissive: 0xf5a623,
    emissiveIntensity: 0.85,
    roughness: 0.2,
    metalness: 0.4,
  });
  const createNode = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 1), vertexMatA);
  createNode.position.set(0.58, -0.58, 0.25);
  const annihilateNode = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 1), vertexMatB);
  annihilateNode.position.set(0.95, 0.65, 0.35);
  coneGroup.add(createNode, annihilateNode);

  // 2. Virtual Graviton Pair Loops on the Null Cone (16 distinct radial modes k = 1..16)
  const pairLoops: THREE.Line[] = [];
  const pairMats: THREE.LineBasicMaterial[] = [];
  const numLoops = 16;
  const ptsPerLoop = 36;

  for (let k = 1; k <= numLoops; k++) {
    const pts = new Float32Array(ptsPerLoop * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    const mat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.8,
    });
    const line = new THREE.Line(geo, mat);
    coneGroup.add(line);
    pairLoops.push(line);
    pairMats.push(mat);
  }

  // 3. Floating 3D Complex Amplitude Comparison Sculpture (Right side)
  // Shows the convergent exact dilogarithm spiral Li_2(e^{-2i/s})/(2s^2) vs diverging O(G_N^3) pillar
  const spiralGroup = new THREE.Group();
  spiralGroup.position.set(1.55, 0.22, 0);
  group.add(spiralGroup);

  // Base plate for complex plane Re / Im
  const planeMat = new THREE.MeshStandardMaterial({
    color: 0x111a2c,
    metalness: 0.6,
    roughness: 0.4,
    roughnessMap,
    transparent: true,
    opacity: 0.84,
  });
  const complexDisc = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.05, 0.04, 48), planeMat);
  complexDisc.position.y = -0.78;
  const complexRim = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.02, 10, 54), rimMat);
  complexRim.rotation.x = Math.PI / 2;
  complexRim.position.y = -0.78;
  spiralGroup.add(complexDisc, complexRim);

  // Exact convergent Li_2 spiral rendered as a glowing 3D TubeGeometry ribbon
  const initSpiralCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.75, 0),
    new THREE.Vector3(0.25, 0, 0.25),
    new THREE.Vector3(0, 0.75, 0),
  ]);
  const spiralTubeMat = createPropagatorShaderMaterial(0x38bdf8, 0x7dd3fc);
  const spiralTube = new THREE.Mesh(
    new THREE.TubeGeometry(initSpiralCurve, 64, 0.024, 8, false),
    spiralTubeMat
  );
  spiralGroup.add(spiralTube);

  // Convergent limit attractor beacon (finite amplitude at finite G_N)
  const limitBeacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 18, 18),
    new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.0,
      roughness: 0.15,
    })
  );
  const limitRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.16, 0.014, 8, 32),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.75,
    })
  );
  limitRing.rotation.x = Math.PI / 2;
  spiralGroup.add(limitBeacon, limitRing);

  // Perturbative O(G_N^3) UV-divergent column (grows logarithmically with N!)
  const pertBarMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xea580c,
    emissiveIntensity: 0.62,
    metalness: 0.35,
    roughness: 0.28,
    transparent: true,
    opacity: 0.88,
  });
  const pertBar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.072, 1.0, 16), pertBarMat);
  pertBar.position.set(0.62, -0.28, -0.18);
  const pertCap = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.16, 16), pertBarMat);
  pertCap.position.set(0.62, 0.25, -0.18);
  spiralGroup.add(pertBar, pertCap);

  let lastUvS = -1;
  let lastUvN = -1;

  const update = (time: number, params: UVParams, metrics: UVMetrics) => {
    coneMat.uniforms.uTime.value = time;
    spiralTubeMat.uniforms.uTime.value = time;
    coneGroup.position.y = 0.22;
    coneGroup.rotation.y = Math.sin(time * 0.22) * 0.25;

    // Update helical graviton pair loops between creation & annihilation insertions
    const activeLoops = Math.min(numLoops, Math.max(2, Math.round(Math.log2(params.cutoffN + 1) * 2.2)));
    for (let i = 0; i < numLoops; i++) {
      const line = pairLoops[i];
      const mat = pairMats[i];
      if (i >= activeLoops) {
        line.visible = false;
        continue;
      }
      line.visible = true;
      const k = i + 1;
      const side = i % 2 === 0 ? 1 : -1;
      const phaseAngle = (-2 * k) / Math.max(params.sArea, 0.25);
      const posAttr = line.geometry.attributes.position as THREE.BufferAttribute;

      const hue = (((phaseAngle / (Math.PI * 2)) % 1) + 1) % 1;
      mat.color.setHSL(0.52 + hue * 0.36, 0.9, 0.65);
      mat.opacity = Math.max(0.28, 0.95 / Math.pow(k, 0.38));

      for (let j = 0; j < ptsPerLoop; j++) {
        const t = j / (ptsPerLoop - 1);
        const bulge = Math.sin(t * Math.PI);
        const y = THREE.MathUtils.lerp(-0.58, 0.65, t);
        const w = (y + 1.35) / 2.7;
        const rCone = 0.26 + w * 1.25;

        const basePhi = THREE.MathUtils.lerp(0.4, 0.35, t);
        const spread = side * bulge * (0.16 + 0.05 * Math.min(k, 10));
        const ripple = Math.sin(t * k * Math.PI * 2 - time * (2.2 + k * 0.22)) * 0.036 * bulge;
        const phi = basePhi + spread + ripple;

        posAttr.setXYZ(j, Math.cos(phi) * (rCone + 0.04), y, Math.sin(phi) * (rCone + 0.04));
      }
      posAttr.needsUpdate = true;
    }

    // Rebuild 3D complex dilogarithm TubeGeometry spiral when s or N changes
    const scaleFactor = Math.min(2.6, 0.55 / Math.max(metrics.exactLimitMag, 0.04));
    if (Math.abs(params.sArea - lastUvS) > 0.005 || params.cutoffN !== lastUvN) {
      lastUvS = params.sArea;
      lastUvN = params.cutoffN;

      // Sample first 36 exact partial sums directly so the complex spiral is clearly resolved in 3D
      const inv2s2 = 1 / (2 * params.sArea * params.sArea);
      const curvePts: THREE.Vector3[] = [];
      let sumRe = 0;
      let sumIm = 0;
      const maxPlotK = Math.min(params.cutoffN, 48);
      curvePts.push(new THREE.Vector3(0, -0.75, 0));
      for (let k = 1; k <= maxPlotK; k++) {
        const ang = (-2 * k) / params.sArea;
        sumRe += Math.cos(ang) / (k * k);
        sumIm += Math.sin(ang) / (k * k);
        const re = sumRe * inv2s2;
        const im = sumIm * inv2s2;
        // Exaggerate deviation from limit slightly with a damped spiral radius so phase convergence is vivid
        const t = Math.log(k + 1) / Math.log(maxPlotK + 1);
        const y = -0.75 + t * 1.52;
        const x = THREE.MathUtils.clamp((re - metrics.exactLimitRe * 0.35) * scaleFactor * 1.5, -0.82, 0.82);
        const z = THREE.MathUtils.clamp((im - metrics.exactLimitIm * 0.35) * scaleFactor * 1.5, -0.82, 0.82);
        curvePts.push(new THREE.Vector3(x, y, z));
      }
      const endX = THREE.MathUtils.clamp(metrics.exactLimitRe * 0.65 * scaleFactor * 1.5, -0.82, 0.82);
      const endZ = THREE.MathUtils.clamp(metrics.exactLimitIm * 0.65 * scaleFactor * 1.5, -0.82, 0.82);
      curvePts.push(new THREE.Vector3(endX, 0.8, endZ));

      const curve = new THREE.CatmullRomCurve3(curvePts);
      const newGeo = new THREE.TubeGeometry(curve, 72, 0.024, 8, false);
      spiralTube.geometry.dispose();
      spiralTube.geometry = newGeo;

      limitBeacon.position.set(endX, 0.82, endZ);
      limitRing.position.set(endX, 0.82, endZ);
    }

    const pulseScale = 1 + 0.12 * Math.sin(time * 2.8);
    limitBeacon.scale.setScalar(pulseScale);
    limitRing.rotation.z = time * 0.9;

    // Perturbative UV divergence bar height scales with ln(N)
    const pertHeight = THREE.MathUtils.clamp(0.28 + metrics.harmonicHN * 0.32, 0.28, 2.2);
    pertBar.scale.set(1, pertHeight, 1);
    pertBar.position.y = -0.78 + pertHeight * 0.5;
    pertCap.position.y = -0.78 + pertHeight + 0.08;
  };

  return { group, update };
}

/* ========================================================================== */
/* MODE 4: BLACK HOLE MARGINALLY TRAPPED SURFACE & ER = EPR FACTORIZATION     */
/* ========================================================================== */

export interface BlackHoleSceneRig {
  group: THREE.Group;
  update: (time: number, params: BlackHoleParams, metrics: BlackHoleMetrics) => void;
}

export function buildBlackHoleSceneRig(roughnessMap: THREE.Texture): BlackHoleSceneRig {
  const group = new THREE.Group();

  // Build two exterior Schwarzschild horizon + causal diamond assemblies (Left & Right)
  const buildSideAssembly = (accentHex: number, sideSign: number) => {
    const side = new THREE.Group();

    // Marginally trapped surface core (light-absorbing event horizon S_L / S_R)
    const horizonMat = new THREE.MeshStandardMaterial({
      color: 0x02040a,
      metalness: 0.06,
      roughness: 0.94,
    });
    const horizonSphere = new THREE.Mesh(new THREE.SphereGeometry(0.68, 36, 28), horizonMat);
    side.add(horizonSphere);

    // Relativistic photon-sphere Fresnel halo shell around the horizon
    const haloMat = createNullConeShaderMaterial({
      baseColor: 0x030712,
      accentColor: accentHex,
      shearColor: 0xc084fc,
      isUpper: sideSign > 0,
    });
    haloMat.uniforms.uOpacity.value = 0.46;
    const haloShell = new THREE.Mesh(new THREE.SphereGeometry(0.715, 32, 24), haloMat);
    haloShell.renderOrder = 2;
    side.add(haloShell);

    // Photon sphere / marginally trapped rim ring (Theta_(l)=0, Theta_(n)<0)
    const ringMat = new THREE.MeshStandardMaterial({
      color: accentHex,
      metalness: 0.78,
      roughness: 0.22,
      emissive: accentHex,
      emissiveIntensity: 0.65,
    });
    const trappedRing = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.026, 12, 64), ringMat);
    trappedRing.rotation.x = Math.PI / 2;
    const meridianRing = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.016, 10, 64), ringMat);
    side.add(trappedRing, meridianRing);

    // Exterior null horizon cone H_L^- / H_R^+
    const coneGeo = new THREE.ConeGeometry(1.15, 1.55, 36, 8, true);
    const coneMat = createNullConeShaderMaterial({
      baseColor: sideSign < 0 ? 0x0c345e : 0x2f210f,
      accentColor: accentHex,
      shearColor: 0xc084fc,
      isUpper: sideSign > 0,
    });
    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.position.set(sideSign * 0.55, sideSign * 0.45, 0);
    cone.rotation.z = sideSign > 0 ? -Math.PI * 0.32 : Math.PI * 0.68;
    cone.renderOrder = 2;
    side.add(cone);

    // Graviton insertion marker on horizon at -u_L or +u_R (Fig. 34)
    const marker = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.095, 1),
      new THREE.MeshStandardMaterial({
        color: 0xf5d0fe,
        emissive: 0xc084fc,
        emissiveIntensity: 0.95,
        roughness: 0.2,
      })
    );
    side.add(marker);

    return { side, coneMat, trappedRing, meridianRing, marker };
  };

  const leftSide = buildSideAssembly(0x38bdf8, -1);
  const rightSide = buildSideAssembly(0xf5a623, 1);
  group.add(leftSide.side, rightSide.side);

  // Einstein-Rosen Throat (hyperboloid wormhole surface that solidifies as topologyMorph -> 1)
  const throatRadial = 24;
  const throatAng = 42;
  const throatGeo = createParametricConeGeometry(throatRadial, throatAng);
  const tPos = throatGeo.attributes.position as THREE.BufferAttribute;
  const tShear = throatGeo.attributes.aShear as THREE.BufferAttribute;
  for (let ir = 0; ir <= throatRadial; ir++) {
    const s = (ir / throatRadial) * 2 - 1; // -1..1 across throat
    const r = 0.42 + 0.52 * s * s;
    const x = s * 1.1;
    for (let ia = 0; ia <= throatAng; ia++) {
      const phi = (ia / throatAng) * Math.PI * 2;
      const idx = ir * (throatAng + 1) + ia;
      tPos.setXYZ(idx, x, Math.cos(phi) * r, Math.sin(phi) * r);
      tShear.setX(idx, 1.0 - Math.abs(s));
    }
  }
  throatGeo.computeVertexNormals();
  const throatMat = createNullConeShaderMaterial({
    baseColor: 0x1e1b4b,
    accentColor: 0x38bdf8,
    shearColor: 0xf5a623,
    isUpper: false,
  });
  const throatMesh = new THREE.Mesh(throatGeo, throatMat);
  throatMesh.renderOrder = 1;
  group.add(throatMesh);

  // Entangled Graviton Bell-Pair Filaments linking left & right horizons (Eq. 5.75, Fig. 34a)
  const filamentCount = 7;
  const filaments: THREE.Mesh[] = [];
  const filamentMat = createPropagatorShaderMaterial(0xc084fc, 0x38bdf8);
  for (let i = 0; i < filamentCount; i++) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.5, 0, 0),
      new THREE.Vector3(0, 0.5, 0),
      new THREE.Vector3(1.5, 0, 0),
    ]);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 28, 0.022, 8, false), filamentMat);
    group.add(tube);
    filaments.push(tube);
  }

  let lastMorph = -1;
  let lastUL = -1;
  let lastUR = -1;

  const update = (time: number, params: BlackHoleParams, metrics: BlackHoleMetrics) => {
    leftSide.coneMat.uniforms.uTime.value = time;
    rightSide.coneMat.uniforms.uTime.value = time;
    throatMat.uniforms.uTime.value = time;
    filamentMat.uniforms.uTime.value = time;

    const morph = params.topologyMorph; // 0 = disconnected caps, 1 = connected wormhole
    const massScale = 0.72 + Math.log10(Math.max(2, params.massPlanck)) * 0.34;

    // Separation smoothly shrinks from 1.65 (disconnected) to 0.0 (shared bifurcation surface S)
    const sep = THREE.MathUtils.lerp(1.55, 0.0, morph);
    leftSide.side.position.set(-sep, 0, 0);
    rightSide.side.position.set(sep, 0, 0);
    leftSide.side.scale.setScalar(massScale);
    rightSide.side.scale.setScalar(massScale);

    leftSide.meridianRing.rotation.y = time * 0.35;
    rightSide.meridianRing.rotation.y = -time * 0.35;

    // Throat visibility ramps smoothly in the middle/connected regime
    throatMesh.visible = morph > 0.08;
    throatMat.uniforms.uOpacity.value = Math.min(0.82, morph * 0.9);
    const throatScaleX = THREE.MathUtils.lerp(1.4, 0.78, morph);
    throatMesh.scale.set(throatScaleX, massScale * 0.95, massScale * 0.95);

    // Place left (-u_L) and right (+u_R) graviton insertion probes along horizons
    const lOff = 0.45 + params.uLeft * 0.38;
    const rOff = 0.45 + params.uRight * 0.38;
    leftSide.marker.position.set(-lOff * 0.65, -lOff * 0.55, 0.25);
    rightSide.marker.position.set(rOff * 0.65, rOff * 0.55, 0.25);

    // Entanglement strength from <a_L a_R> = 1/(2 sinh(b omega))
    filamentMat.uniforms.uStrength.value = THREE.MathUtils.clamp(
      0.35 + metrics.pairEntanglement * 0.95,
      0.3,
      1.35
    );

    // Rebuild entanglement arcs only when morph or affine positions change
    if (
      Math.abs(morph - lastMorph) > 0.015 ||
      Math.abs(params.uLeft - lastUL) > 0.02 ||
      Math.abs(params.uRight - lastUR) > 0.02
    ) {
      lastMorph = morph;
      lastUL = params.uLeft;
      lastUR = params.uRight;

      const startX = -sep - lOff * 0.65 * massScale;
      const startY = -lOff * 0.55 * massScale;
      const endX = sep + rOff * 0.65 * massScale;
      const endY = rOff * 0.55 * massScale;

      for (let i = 0; i < filamentCount; i++) {
        const angle = (i / filamentCount) * Math.PI * 2;
        const arcSpread = THREE.MathUtils.lerp(0.95, 0.38, morph);
        const midY = Math.cos(angle) * arcSpread;
        const midZ = Math.sin(angle) * arcSpread + 0.22;

        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(startX, startY, 0.25 * massScale),
          new THREE.Vector3(startX * 0.35, midY * 0.9, midZ),
          new THREE.Vector3(endX * 0.35, midY * 0.9, midZ),
          new THREE.Vector3(endX, endY, 0.25 * massScale),
        ]);
        const newGeo = new THREE.TubeGeometry(curve, 26, 0.018, 7, false);
        filaments[i].geometry.dispose();
        filaments[i].geometry = newGeo;
      }
    }
  };

  return { group, update };
}

/**
 * Shared grounded observatory stage (contact shadow disc + astrolabe floor grid + deep starfield)
 */
export function buildObservatoryStage(
  contactShadowTex: THREE.Texture,
  astrolabeTex: THREE.Texture
): THREE.Group {
  const stage = new THREE.Group();

  // Soft radial contact shadow plane (prevents floating void feel, offset cleanly below)
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 7.2),
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.65,
    })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = -2.46;
  stage.add(shadowPlane);

  // Subtle astrolabe polar grid floor (+0.03 above contact shadow to avoid Z-fighting)
  const gridPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(8.5, 8.5),
    new THREE.MeshBasicMaterial({
      map: astrolabeTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.62,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  gridPlane.rotation.x = -Math.PI / 2;
  gridPlane.position.y = -2.43;
  stage.add(gridPlane);

  // Subtle ambient starfield (deterministic PRNG, single Points draw call)
  const starCount = 340;
  const starPos = new Float32Array(starCount * 3);
  const starCol = new Float32Array(starCount * 3);
  let seed = 9187;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < starCount; i++) {
    const r = 14 + rand() * 24;
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(2 * rand() - 1);
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.cos(phi);
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

    const warm = rand() > 0.72;
    starCol[i * 3] = warm ? 0.96 : 0.72;
    starCol[i * 3 + 1] = warm ? 0.82 : 0.86;
    starCol[i * 3 + 2] = warm ? 0.64 : 1.0;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3));
  const starMat = new THREE.PointsMaterial({
    size: 0.085,
    vertexColors: true,
    transparent: true,
    opacity: 0.55,
    sizeAttenuation: true,
  });
  const stars = new THREE.Points(starGeo, starMat);
  stage.add(stars);

  return stage;
}
