import test from 'node:test';
import assert from 'node:assert/strict';
import { Ideal } from '../../tools/body-engineer/ideal.js';
import { DEFAULTS, PRESETS } from '../../tools/anatomy-studio/lower/model.js';

// setPattern needs no stage: run it on a plain object holding the two fields it reads.
const page = studio => ({ studio, P: { ...DEFAULTS, ...studio } });
const DRIVERS = ['pelvisTilt', 'femurBias', 'cave'];

test('switching back to an older review pattern resets the pelvis drivers Knees caving set', () => {
  for (const preset of ['Ideal', 'Weak glute medius']) {
    const { pelvisTilt, femurBias, cave, ...old } = PRESETS[preset];   // a review from before 1.13: no drivers
    const me = page({ preset, ...old });
    Ideal.prototype.setPattern.call(me, 'Knees caving');
    assert.deepEqual(DRIVERS.map(k => me.P[k]), [12, 15, 0.7]);
    Ideal.prototype.setPattern.call(me, preset);
    for (const k of DRIVERS) assert.equal(me.P[k], PRESETS[preset][k], `${preset} ${k}`);
    assert.equal(me.P.preset, preset);
  }
});

test("a pattern with no Studio preset falls back to the Studio's lower defaults", () => {
  const me = page({ preset: 'Not a pattern', knee: 0.2 });
  me.P.pelvisTilt = 12; me.P.femurBias = 15; me.P.cave = 0.7;
  Ideal.prototype.setPattern.call(me, 'Not a pattern');
  for (const k of DRIVERS) assert.equal(me.P[k], DEFAULTS[k], k);
  assert.equal(me.P.knee, 0.2);
});
