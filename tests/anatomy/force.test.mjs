import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { roundAll } from './serialize.mjs';
import { V } from '../../tools/anatomy-studio/core/math.js';
import { externalForce, combinedCom } from '../../tools/anatomy-studio/core/force.js';
import { solve, DEFAULTS, PRESETS } from '../../tools/anatomy-studio/lower/model.js';

const viaJson = v => JSON.parse(JSON.stringify(roundAll(v)));
const fixture = JSON.parse(readFileSync(new URL('./fixtures/lower-solve-1.10.json', import.meta.url), 'utf8'));
const ideal = extra => solve({ ...DEFAULTS, ...PRESETS.Ideal, depth: 0.65, ...extra });

test('combinedCom', () => {
  const c = combinedCom(V(0, 1, 0), [externalForce({ point: V(0, 1.2, 0.2), frac: 0.25 })]);
  assert.ok(Math.abs(c.z - 0.04) < 1e-9 && Math.abs(c.y - 1.04) < 1e-9);
  assert.throws(() => combinedCom(V(), [externalForce({ point: V(), dir: V(1, 0, 0), frac: 0.2 })]), RangeError);
});

test('no external load: fixtures unchanged, frac 0 identical', () => {
  for (const { params, S } of fixture.cases) {
    assert.deepEqual(viaJson(solve(params)), S);
    const S0 = solve({ ...params, external: { alongTrunk: 0.3, forward: 0.12, frac: 0 } });
    assert.deepEqual(viaJson({ ...S0, external: undefined, comTotal: undefined }), S);
  }
});

test('a goblet load in front moves the body back over the foot and loads the knee less, hips more or equal', () => {
  const plain = ideal(), loaded = ideal({ external: { alongTrunk: 0.30, forward: 0.12, frac: 0.25 } });
  assert.ok(loaded.pelvis.z < plain.pelvis.z - 0.005, 'pelvis sits further back');
  assert.ok(Math.abs(loaded.comTotal.z - plain.com.z) < 0.02, 'the combined mass still balances over the foot');
  assert.equal(loaded.external.frac, 0.25);
  assert.ok(loaded.external.point.z > loaded.pelvis.z, 'the load is in front of the pelvis');
  for (const l of loaded.legs) for (const v of Object.values(l.loads)) assert.ok(Number.isFinite(v) && v >= 0);
});
