import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeBlackHolePhysics,
  computeBoostPhysics,
  computeDiamondPhysics,
  computeUVPhysics,
  evaluateShearAt,
  type BlackHoleParams,
  type BoostParams,
  type DiamondParams,
  type UVParams,
} from './nullConePhysics';

const diamondParams: DiamondParams = {
  epsilon: 0.16,
  rhoS: 1.9,
  z1Amp: 0.36,
  z2Amp: 0.22,
  radialMode: 1,
  maxClockL: 2.35,
  areaAnisotropy: 0.12,
};

test('diamond physics samples the clock profile and responds to shear pulses', () => {
  const baseline = computeDiamondPhysics(diamondParams, [], 0, 36, 12);
  const pulses = [{
    vCenter: 0.55,
    phiCenter: 1,
    amplitude: 0.72,
    polarization: 'plus' as const,
    age: 0,
  }];
  const sheared = computeDiamondPhysics(diamondParams, pulses, 0, 36, 12);

  assert.equal(baseline.profile.length, 36);
  assert.ok(Number.isFinite(baseline.uStarMean));
  assert.ok(sheared.timeDelay > baseline.timeDelay);
  assert.notEqual(
    evaluateShearAt(0.55, 1, diamondParams, pulses, 0),
    evaluateShearAt(0.55, 1, diamondParams, [], 0)
  );
});

test('boost correlator is symmetric and bounded by one', () => {
  const makeParams = (rapidity: number): BoostParams => ({
    rapidity,
    maxClockL: 2.6,
    epsilon: 0.15,
    insertionDist: 0.42,
    gaussianCenterS: 14,
  });

  assert.equal(computeBoostPhysics(makeParams(0)).correlatorRatio, 1);
  assert.equal(
    computeBoostPhysics(makeParams(1)).correlatorRatio,
    computeBoostPhysics(makeParams(-1)).correlatorRatio
  );
  assert.ok(computeBoostPhysics(makeParams(2)).correlatorRatio < 1);
});

test('UV partial sums and black-hole metrics remain finite', () => {
  const uvParams: UVParams = { sArea: 2.4, cutoffN: 120 };
  const uv = computeUVPhysics(uvParams);
  const bhParams: BlackHoleParams = {
    massPlanck: 12,
    topologyMorph: 0.65,
    uLeft: 0.75,
    uRight: 0.85,
    wallBeta: 0.95,
  };
  const blackHole = computeBlackHolePhysics(bhParams);

  assert.equal(uv.trajectory.at(-1)?.n, uvParams.cutoffN);
  assert.ok(uv.convergenceError >= 0);
  assert.ok(uv.convergenceError > 0);
  assert.ok(Number.isFinite(uv.exactLimitMag));
  assert.ok(Number.isFinite(blackHole.sBekensteinHawking));
  assert.ok(blackHole.entropyCurve.length > 0);
});
