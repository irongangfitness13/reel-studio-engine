import test from 'node:test';
import assert from 'node:assert/strict';
import { pickStudio, presetSliders } from '../../tools/body-engineer/review.js';
test('pickStudio: ideal by default, fault on request, legacy studio when unsplit', () => {
  const sug = { pattern: 'Knees caving', studio_ideal: { preset: 'Ideal' }, studio_fault: { preset: 'Knees caving' }, studio: { preset: 'Knees caving' } };
  assert.equal(pickStudio(sug).preset, 'Ideal');
  assert.equal(pickStudio(sug, 'fault').preset, 'Knees caving');
  assert.equal(pickStudio({ pattern: 'Knees caving', studio: { preset: 'Knees caving' } }).preset, 'Knees caving');
  assert.equal(pickStudio(null), null);
});
test('presetSliders: the review maps a pattern to its Studio preset, the Studio table is the fallback', () => {
  const table = { 'Ideal': { knee: 0 }, 'Weight on the toes': { lean: -6 } };
  const presets = { 'Centre of mass drifts forward': 'Weight on the toes', 'Rib cage tips forward': 'Ideal' };
  assert.deepEqual(presetSliders('Centre of mass drifts forward', presets, table), { lean: -6 });
  assert.deepEqual(presetSliders('Weight on the toes', presets, table), { lean: -6 });   // an old review's Studio name
  assert.deepEqual(presetSliders('Ideal', undefined, table), { knee: 0 });
  assert.equal(presetSliders('Nope', presets, table), null);
});
