// tests/anatomy/goblet.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { U_POSITIONS, U_DEFAULTS, U_PRESET_POSITIONS, solveUpper } from '../../tools/anatomy-studio/upper/model.js';
import { solve as solveLower, DEFAULTS, PRESETS } from '../../tools/anatomy-studio/lower/model.js';

const goblet = extra => solveUpper({ ...U_DEFAULTS, uPosition: 'Goblet', ...extra });

test('position, defaults and pattern offer', () => {
  assert.ok(U_POSITIONS.includes('Goblet')); assert.equal(U_POSITIONS.indexOf('Goblet'), 3);
  assert.equal(U_DEFAULTS.uLoad, 0.2); assert.equal(U_DEFAULTS.uDepthMax, 0.85);
  assert.ok(U_PRESET_POSITIONS.Ideal.includes('Goblet'));
  assert.ok(!U_PRESET_POSITIONS['Limited shoulder ER'].includes('Goblet'));
});

test('the goblet squats the lower body with the held load, hands on the load', () => {
  for (const uPhase of [0, 0.5, 1]) {
    const US = goblet({ uPhase, uLoad: 0.25, uDepthMax: 0.7 });
    assert.equal(US.position, 'Goblet');
    assert.ok(Math.abs(US.lowerParams.depth - 0.7 * uPhase) < 1e-9);
    assert.equal(US.lowerParams.external.frac, 0.25);
    assert.ok(US.held && US.held.radius === 0.09);
    for (const s of US.sides) assert.ok(s.hold.distanceTo(US.held.centre) < 0.12, 'hands at the load');
    for (const v of Object.values(US.angles)) assert.ok(Number.isFinite(v));
    for (const [k, v] of Object.entries(US.loads)) assert.ok(v >= 0 && v <= 1.2, `${k} ${v}`);
  }
});

test('Ideal reads low at a typical load; load raises the knee, hip, elbow and low back monotonically', () => {
  for (const uPhase of [0, 0.5, 1]) {
    const US = goblet({ uPhase, uLoad: 0.3, preset: 'Ideal' });
    for (const k of ['innerElbow', 'wrist', 'frontShoulder', 'subacromial', 'lowBack', 'innerKnee', 'outerKnee'])
      assert.ok(US.loads[k] <= 0.35, `Ideal ${k} ${US.loads[k]} at phase ${uPhase}`);
  }
  let prev = goblet({ uPhase: 1, uLoad: 0 });
  for (const uLoad of [0.2, 0.4, 0.6]) {
    const cur = goblet({ uPhase: 1, uLoad });
    for (const k of ['knee', 'hips', 'lowBack', 'innerElbow']) assert.ok(cur.loads[k] >= prev.loads[k], k);
    prev = cur;
  }
});

test('lower sliders pass through: Knees caving glows the inner knee', () => {
  const US = goblet({ uPhase: 1, ...PRESETS['Knees caving'], preset: 'Knees caving' });
  assert.ok(US.loads.innerKnee > 0.5);
  assert.ok(Math.abs(US.lowerParams.knee - PRESETS['Knees caving'].knee) < 1e-9);
});
