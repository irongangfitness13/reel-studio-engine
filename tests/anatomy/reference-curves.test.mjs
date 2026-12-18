import test from 'node:test'; import assert from 'node:assert/strict';
import { curveAt, BINS, D_MAX } from '../../tools/anatomy-studio/lower/curves.js';
const ramp = Array.from({ length: 11 }, (_, i) => i * 10);          // 0, 10, ..., 100
test('curveAt: linear between bins, flat below 0, extended and capped above 1', () => {
  assert.equal(BINS, 11); assert.equal(D_MAX, 1.25);
  assert.equal(curveAt(ramp, 0), 0); assert.equal(curveAt(ramp, -1), 0);
  assert.equal(curveAt(ramp, 0.25), 25); assert.equal(curveAt(ramp, 1), 100);
  assert.equal(curveAt(ramp, 1.1), 110); assert.equal(curveAt(ramp, 2), 125);
  assert.equal(curveAt([5, 7, 7, 7, 7, 7, 7, 7, 7, 7, 3], 1.25), 3 - 4 * 2.5);
});
