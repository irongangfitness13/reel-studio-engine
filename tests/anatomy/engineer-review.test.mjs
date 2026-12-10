import test from 'node:test';
import assert from 'node:assert/strict';
import { pickStudio } from '../../tools/body-engineer/review.js';
test('pickStudio: ideal by default, fault on request, legacy studio when unsplit', () => {
  const sug = { pattern: 'Knees caving', studio_ideal: { preset: 'Ideal' }, studio_fault: { preset: 'Knees caving' }, studio: { preset: 'Knees caving' } };
  assert.equal(pickStudio(sug).preset, 'Ideal');
  assert.equal(pickStudio(sug, 'fault').preset, 'Knees caving');
  assert.equal(pickStudio({ pattern: 'Knees caving', studio: { preset: 'Knees caving' } }).preset, 'Knees caving');
  assert.equal(pickStudio(null), null);
});
