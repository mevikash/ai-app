export type ExperimentMode = 'diamond' | 'boost' | 'uv' | 'blackhole';

export interface DiamondParams {
  epsilon: number;
  rhoS: number;
  z1Amp: number;
  z2Amp: number;
  radialMode: number;
  maxClockL: number;
  areaAnisotropy: number;
}

export interface BoostParams {
  rapidity: number;
  maxClockL: number;
  epsilon: number;
  insertionDist: number;
  gaussianCenterS: number;
}

export interface UVParams {
  sArea: number;
  cutoffN: number;
}

export interface BlackHoleParams {
  massPlanck: number;
  topologyMorph: number;
  uLeft: number;
  uRight: number;
  wallBeta: number;
}

export interface ShearPulse {
  vCenter: number;
  phiCenter: number;
  amplitude: number;
  polarization: 'cross' | 'plus';
  age: number;
}

export interface DiamondMetrics {
  profile: Array<{ v: number; uAffine: number; uShearFree: number }>;
  uStarMean: number;
  uStarShearFree: number;
  timeDelay: number;
  xiCornerMean: number;
  cornerArea: number;
  inHilbertSpace: boolean;
}

export interface BoostMetrics {
  correlatorRatio: number;
  rightInsertionPos: number;
  sStarMax: number;
  boostChargeK: number;
  eigenvalues: Array<{ boostPhaseRad: number; gaussianWeight: number }>;
}

export interface UVMetrics {
  cutoffN: number;
  exactLimitMag: number;
  exactPartialMag: number;
  exactLimitRe: number;
  exactLimitIm: number;
  perturbativeIm: number;
  harmonicHN: number;
  convergenceError: number;
  trajectory: Array<{ n: number; mag: number; pertIm: number }>;
}

export interface BlackHoleMetrics {
  sBekensteinHawking: number;
  senFixedMassCoeff: number;
  logCorrectionFixedMass: number;
  shearCorrelator: number;
  areaFluctCorrelator: number;
  entropyCurve: Array<{ mass: number; logCorrection: number }>;
  pairEntanglement: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function evaluateShearAt(
  v: number,
  phi: number,
  params: DiamondParams,
  pulses: readonly ShearPulse[],
  time: number
): number {
  const background =
    params.z1Amp * Math.sin(Math.PI * v) * Math.cos(phi * Math.max(1, params.radialMode)) +
    params.z2Amp * Math.sin(2 * Math.PI * v) * Math.sin(2 * phi);
  const pulseShear = pulses.reduce((sum, pulse) => {
    const dv = (v - pulse.vCenter) / 0.075;
    const dPhi = Math.atan2(Math.sin(phi - pulse.phiCenter), Math.cos(phi - pulse.phiCenter));
    const angular = pulse.polarization === 'cross' ? Math.sin(2 * dPhi) : Math.cos(2 * dPhi);
    const envelope = Math.exp(-0.5 * (dv * dv + (dPhi / 0.55) ** 2));
    const decay = Math.exp(-Math.max(0, pulse.age + time) * 0.35);
    return sum + pulse.amplitude * envelope * angular * decay;
  }, 0);
  return background + pulseShear;
}

export function computeDiamondPhysics(
  params: DiamondParams,
  pulses: readonly ShearPulse[],
  time = 0,
  samples = 36,
  angularSamples = 12
): DiamondMetrics {
  const epsilon = clamp(params.epsilon, 0, 0.999);
  const count = Math.max(2, Math.floor(samples));
  const angleCount = Math.max(1, Math.floor(angularSamples));
  const profile = Array.from({ length: count }, (_, index) => {
    const fraction = index / (count - 1);
    const v = epsilon + (1 - epsilon) * fraction;
    let shear = 0;
    for (let angle = 0; angle < angleCount; angle++) {
      const phi = (angle / angleCount) * Math.PI * 2;
      shear += Math.abs(evaluateShearAt(v, phi, params, pulses, time));
    }
    shear /= angleCount;
    const uShearFree = params.maxClockL * fraction;
    return { v, uAffine: uShearFree + shear * fraction * 0.12, uShearFree };
  });
  const uStarMean = profile.reduce((sum, point) => sum + point.uAffine, 0) / profile.length;
  const uStarShearFree =
    profile.reduce((sum, point) => sum + point.uShearFree, 0) / profile.length;
  const timeDelay = uStarMean - uStarShearFree;
  const xiCornerMean = timeDelay / Math.max(1e-6, params.maxClockL);
  const cornerArea =
    4 *
    Math.PI *
    params.rhoS ** 2 *
    (1 + 0.5 * params.areaAnisotropy ** 2);

  return {
    profile,
    uStarMean,
    uStarShearFree,
    timeDelay,
    xiCornerMean,
    cornerArea,
    inHilbertSpace: uStarMean <= params.maxClockL,
  };
}

export function computeBoostPhysics(params: BoostParams): BoostMetrics {
  const rapidity = clamp(params.rapidity, -20, 20);
  const correlatorRatio = 1 / Math.cosh(rapidity / 2) ** 2;
  const eigenvalues = Array.from({ length: 16 }, (_, index) => {
    const s = index + 1;
    const offset = (s - params.gaussianCenterS) / Math.max(0.1, params.maxClockL);
    return {
      boostPhaseRad: rapidity * s,
      gaussianWeight: Math.exp(-0.5 * offset * offset),
    };
  });

  return {
    correlatorRatio,
    rightInsertionPos: params.insertionDist * Math.exp(rapidity),
    sStarMax: params.maxClockL * Math.cosh(rapidity),
    boostChargeK: Math.sinh(rapidity),
    eigenvalues,
  };
}

export function computeUVPhysics(params: UVParams): UVMetrics {
  const sArea = Math.max(0.05, params.sArea);
  const cutoffN = Math.max(1, Math.floor(params.cutoffN));
  let real = 0;
  let imaginary = 0;
  let harmonicHN = 0;
  let exactLimitRe = 0;
  let exactLimitIm = 0;
  const trajectory: UVMetrics['trajectory'] = [];

  for (let n = 1; n <= Math.max(cutoffN, 4096); n++) {
    const angle = (-2 * n) / sArea;
    const term = 1 / (2 * sArea ** 2 * n ** 2);
    const termRe = term * Math.cos(angle);
    const termIm = term * Math.sin(angle);
    exactLimitRe += termRe;
    exactLimitIm += termIm;
    if (n <= cutoffN) {
      real += termRe;
      imaginary += termIm;
      harmonicHN += 1 / n;
      if (n === cutoffN || n % Math.max(1, Math.floor(cutoffN / 100)) === 0) {
        trajectory.push({
          n,
          mag: Math.hypot(real, imaginary),
          pertIm: harmonicHN / (2 * sArea ** 2),
        });
      }
    }
  }

  const exactLimitMag = Math.hypot(exactLimitRe, exactLimitIm);
  return {
    cutoffN,
    exactLimitMag,
    exactPartialMag: Math.hypot(real, imaginary),
    exactLimitRe,
    exactLimitIm,
    perturbativeIm: harmonicHN / (2 * sArea ** 2),
    harmonicHN,
    convergenceError: Math.hypot(real - exactLimitRe, imaginary - exactLimitIm),
    trajectory,
  };
}

export function computeBlackHolePhysics(params: BlackHoleParams): BlackHoleMetrics {
  const mass = Math.max(0.1, params.massPlanck);
  const senFixedMassCoeff = 106 / 45;
  const logCorrectionFixedMass = senFixedMassCoeff * Math.log(mass);
  const entropyCurve = Array.from({ length: 39 }, (_, index) => {
    const curveMass = index + 2;
    return { mass: curveMass, logCorrection: senFixedMassCoeff * Math.log(curveMass) };
  });
  const shearCorrelator = params.wallBeta * (params.uLeft + params.uRight) / 2;

  return {
    sBekensteinHawking: 4 * Math.PI * mass ** 2,
    senFixedMassCoeff,
    logCorrectionFixedMass,
    shearCorrelator,
    areaFluctCorrelator: (params.uLeft - params.uRight) ** 2 * params.wallBeta,
    entropyCurve,
    pairEntanglement: clamp(params.topologyMorph, 0, 1),
  };
}
