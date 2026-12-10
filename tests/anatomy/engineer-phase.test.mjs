import test from 'node:test';
import assert from 'node:assert/strict';
import { phaseAt } from '../../tools/body-engineer/phase.js';
const r = { start: 2, hold: [3.4, 3.6], end: 5 };
test('phaseAt', () => {
  assert.equal(phaseAt(r, 1), 0); assert.equal(phaseAt(r, 2), 0); assert.ok(Math.abs(phaseAt(r, 2.7) - 0.5) < 1e-9);
  assert.equal(phaseAt(r, 3.4), 1); assert.equal(phaseAt(r, 3.6), 1); assert.ok(Math.abs(phaseAt(r, 4.3) - 0.5) < 1e-9);
  assert.equal(phaseAt(r, 5), 0); assert.equal(phaseAt(r, 6), 0);
});
