import test from 'node:test';
import assert from 'node:assert/strict';
import { inches, deg, pct, kneeLineText } from '../../tools/engineer/units.js';
test('client units', () => {
  assert.equal(inches(0.0254), '1.0 in'); assert.equal(inches(0.03), '1.2 in'); assert.equal(inches(0.03, 2), '1.18 in');
  assert.equal(deg(15.4), '15°'); assert.equal(deg(14.6), '15°'); assert.equal(deg(0), '0°');
  assert.equal(pct(0.8), '80%'); assert.equal(pct(1.5), '120%'); assert.equal(pct(-1), '0%');
  assert.equal(kneeLineText(-0.03), '1.2 in inside'); assert.equal(kneeLineText(0.03), '1.2 in outside');
  assert.equal(kneeLineText(0.002), 'over it'); assert.equal(kneeLineText(-0.004), 'over it');
  for (const s of [inches(0.03), deg(15), pct(0.8), kneeLineText(-0.03)]) for (const d of ['-', '–', '—']) assert.ok(!s.includes(d));
});
