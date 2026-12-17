import test from 'node:test';
import assert from 'node:assert/strict';
import { phaseAt, depthPhase } from '../../tools/body-engineer/phase.js';
const r = { start: 2, hold: [3.4, 3.6], end: 5 };
test('phaseAt', () => {
  assert.equal(phaseAt(r, 1), 0); assert.equal(phaseAt(r, 2), 0); assert.ok(Math.abs(phaseAt(r, 2.7) - 0.5) < 1e-9);
  assert.equal(phaseAt(r, 3.4), 1); assert.equal(phaseAt(r, 3.6), 1); assert.ok(Math.abs(phaseAt(r, 4.3) - 0.5) < 1e-9);
  assert.equal(phaseAt(r, 5), 0); assert.equal(phaseAt(r, 6), 0);
});
test('depthPhase follows the hips and stands between reps', () => {
  const lv = { standing_y: 0.50, deepest_y: 0.70 };
  const lm = (y) => ({ lHip: [0.4, y, 1], rHip: [0.6, y, 1] });
  assert.equal(depthPhase(lm(0.50), lv), 0); assert.ok(Math.abs(depthPhase(lm(0.60), lv) - 0.5) < 1e-9); assert.equal(depthPhase(lm(0.70), lv), 1);
  assert.equal(depthPhase(lm(0.45), lv), 0); assert.equal(depthPhase(lm(0.80), lv), 1);
  assert.equal(depthPhase({ lHip: [0.4, 0.6, 0.1], rHip: [0.6, 0.6, 1] }, lv), null);
  assert.equal(depthPhase(lm(0.6), { standing_y: 0.5, deepest_y: 0.5 }), null);
});
