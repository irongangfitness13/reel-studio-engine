// tests/anatomy/fit.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { roundAll } from './serialize.mjs';
import { STANDARD, fitFromJson, applyFit, resetFit, currentFit } from '../../tools/anatomy-studio/core/fit.js';
import * as lower from '../../tools/anatomy-studio/lower/model.js';
import { UA } from '../../tools/anatomy-studio/upper/skeleton.js';
import * as upper from '../../tools/anatomy-studio/upper/model.js';
import { solveUpper, U_DEFAULTS } from '../../tools/anatomy-studio/upper/model.js';
import { SHARED_DEFAULTS } from '../../tools/anatomy-studio/core/state.js';

const viaJson = v => JSON.parse(JSON.stringify(roundAll(v)));
const fixture = JSON.parse(readFileSync(new URL('./fixtures/lower-solve-1.10.json', import.meta.url), 'utf8'));

test('standard fit is the 1.11 body and leaves every fixture case unchanged', () => {
  assert.equal(STANDARD.thigh, 0.245 * 1.78);
  applyFit(STANDARD);
  for (const { params, S } of fixture.cases) assert.deepEqual(viaJson(lower.solve(params)), S);
});

test('a taller client lengthens the legs and arms, and reset restores', () => {
  const tall = fitFromJson({ height_m: 1.96, segments_m: { thigh: 0.50, shank: 0.49, torso: 0.60, upper_arm: 0.37, forearm: 0.29 } });
  applyFit(tall);
  assert.equal(lower.L1, 0.50); assert.equal(lower.L2, 0.49); assert.equal(UA.upperArm, 0.37);
  assert.ok(Math.abs(lower.HIP_HALF - 0.085 * 1.96 / 1.78) < 1e-9);
  const P = { ...lower.DEFAULTS, ...lower.PRESETS.Ideal, depth: 0.65 }, S = lower.solve(P);
  const standing = lower.solve({ ...lower.DEFAULTS, ...lower.PRESETS.Ideal, depth: 0 });
  assert.ok(standing.pelvis.y > 1.0, 'a 1.96 m body stands with its hips above 1 m');
  // Every leg load is finite, and so is the muscle state (which reads the re-measured REST).
  for (const leg of S.legs) for (const v of Object.values(leg.loads)) assert.ok(Number.isFinite(v));
  for (const m of lower.muscleState(P, S)) assert.ok(Number.isFinite(m.len) && Number.isFinite(m.act));
  // the femur-anchored gmax point (L1 - .12 along the thigh) follows the fitted L1, through musclePoints too
  const gmax = lower.MUSCLES.find(m => m.id === 'gmax'), leg = S.legs[0];
  assert.ok(Math.abs(gmax.pts[2][2] - (0.50 - 0.12)) < 1e-12);
  const gPt = lower.musclePoints(gmax, S, leg)[2];
  assert.ok(Math.abs(gPt.distanceTo(leg.knee) - Math.hypot(0.045, 0.50 - 0.12, 0.02)) < 1e-9);
  // single-leg stance: the pelvis stands higher on the longer leg
  const stanceP = { ...lower.DEFAULTS, ...lower.PRESETS.Ideal, exercise: lower.STANCE, depth: 0 };
  const tallY = lower.solve(stanceP).pelvis.y;
  const US = solveUpper({ ...U_DEFAULTS, uPhase: 0.5 });
  for (const v of Object.values(US.angles)) assert.ok(Number.isFinite(v));
  resetFit();
  assert.ok(tallY > lower.solve(stanceP).pelvis.y, 'single-leg stance pelvis is higher on the tall body');
  assert.equal(gmax.pts[2][2], 0.245 * 1.78 - 0.12);
  assert.equal(lower.L1, 0.245 * 1.78); assert.deepEqual(currentFit(), STANDARD);
  for (const { params, S: S0 } of fixture.cases) assert.deepEqual(viaJson(lower.solve(params)), S0);
});

test('missing segments fall back to the standard body scaled by height', () => {
  const f = fitFromJson({ height_m: 1.60 });
  assert.ok(Math.abs(f.thigh - 0.245 * 1.60) < 1e-9); assert.ok(Math.abs(f.forearm - 0.146 * 1.60) < 1e-9);
});

// Pelvis -> shoulder midpoint (the gleno-humeral centres): the segment the Body Engineer aligns the Ideal on.
const trunkLen = (phase, pos = 'Goblet') => {
  const US = solveUpper({ ...SHARED_DEFAULTS, ...lower.DEFAULTS, ...U_DEFAULTS, uPosition: pos, uPhase: phase });
  const [a, b] = US.sides.map(s => s.arm.shoulder);
  return { len: a.clone().add(b).multiplyScalar(0.5).distanceTo(US.lower.pelvis), US };
};

test('the torso fits the trunk: the solved shoulders move with it, in proportion, and reset restores', () => {
  resetFit();
  assert.equal(upper.LUMBAR, upper.LUMBAR0);
  const std = trunkLen(0);
  assert.ok(Math.abs(std.len - upper.TRUNK0) < 0.001, `TRUNK0 ${upper.TRUNK0} is the standard standing length ${std.len}`);
  for (const k of [0.9, 1.12]) {
    applyFit({ ...STANDARD, torso: STANDARD.torso * k });
    for (const pos of ['Goblet', 'Bar hold']) {
      for (const ph of [0, 0.5, 1]) {
        const base = (resetFit(), trunkLen(ph, pos).len);
        applyFit({ ...STANDARD, torso: STANDARD.torso * k });
        const fitted = trunkLen(ph, pos);
        // standing: in proportion to within half a percent; squatting the trunk tips and the shoulders sit off its
        // line, so within 2 %
        const tol = ph === 0 ? 0.005 : 0.02;
        assert.ok(Math.abs(fitted.len / base - k) < tol, `${pos} phase ${ph}: ${fitted.len / base} vs ${k}`);
        for (const v of Object.values(fitted.US.angles)) assert.ok(Number.isFinite(v));
      }
    }
    // only the trunk: the pelvis and the legs stand where they did
    const shoulderY = trunkLen(0).US.sides[0].arm.shoulder.y;
    resetFit();
    const std0 = trunkLen(0).US;
    assert.equal(trunkLen(0).US.lower.pelvis.y, std0.lower.pelvis.y);
    assert.ok(k > 1 ? shoulderY > std0.sides[0].arm.shoulder.y : shoulderY < std0.sides[0].arm.shoulder.y);
  }
  // a fit.json torso goes the same way, and resetFit puts the standard trunk back
  applyFit(fitFromJson({ height_m: 1.70, segments_m: { torso: 0.48 } }));
  assert.ok(upper.LUMBAR < upper.LUMBAR0);
  resetFit();
  assert.equal(upper.LUMBAR, upper.LUMBAR0); assert.deepEqual(currentFit(), STANDARD);
});
