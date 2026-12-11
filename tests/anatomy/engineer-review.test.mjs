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

import { loadReview } from '../../tools/body-engineer/review.js';
const file = (name, v) => ({ name, type: 'application/json', text: async () => JSON.stringify(v) });
const session = (video = 'side.mov') => [
  file('side.review.json', { schema: 2, video, size: [1080, 1920], reps: [], reads: { per_rep: [], summary: {} } }),
  file('side.pose.json', { fps: 15, frames: [] }), file('fit.json', { schema: 1, px_per_m: { side: 480 } })];
test('loadReview: a lesson plan for this video loads; one for another video is rejected by name; none is null', async () => {
  const got = await loadReview([...session(), file('side.lesson.json', { schema: 1, id: 'abc123', video: '/clips/side.mov', stretches: [] })]);
  assert.equal(got.plan.id, 'abc123');
  await assert.rejects(loadReview([...session(), file('front.lesson.json', { schema: 1, id: 'x', video: 'front.mov', stretches: [] })]),
    /front\.lesson\.json.*front\.mov/);
  assert.equal((await loadReview(session())).plan, null);
});
