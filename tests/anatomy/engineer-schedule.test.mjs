import test from 'node:test';
import assert from 'node:assert/strict';
import { overlaySchedule } from '../../tools/body-engineer/schedule.js';
const reps = (n, start = 2, each = 3) => Array.from({ length: n }, (_, i) => ({ index: i + 1, start: start + i * each,
  hold: [start + i * each + 1.4, start + i * each + 1.6], end: start + (i + 1) * each }));
test('shortSetReplays', () => {
  assert.deepEqual(overlaySchedule(reps(3), 3, 12), { skeleton_in: null, ideal_in: null, replay: { from: 1.5, to: 11.5 }, mode: 'replay' });
  assert.equal(overlaySchedule(reps(5), 3, 20).mode, 'replay');
});
test('sixRepsGoLive', () => {
  const s = overlaySchedule(reps(6), 3, 20);
  assert.equal(s.mode, 'live'); assert.equal(s.skeleton_in, 11); assert.equal(s.ideal_in, 12); assert.equal(s.replay, null);
  assert.equal(overlaySchedule(reps(4), 3, 20, 'live').skeleton_in, 11);
  assert.deepEqual(overlaySchedule([], 3, 5), { skeleton_in: null, ideal_in: null, replay: null, mode: 'live' });
});
