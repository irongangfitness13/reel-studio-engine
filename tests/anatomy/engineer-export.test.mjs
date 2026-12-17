// tests/anatomy/engineer-export.test.mjs: the lesson export's pure frame-time helper and its command line.
import test from 'node:test';
import assert from 'node:assert/strict';
import { stretchTimes, lessonCommand, lessonManifest } from '../../tools/body-engineer/export.js';

test('stretchTimes: 30 per source second at speed, 60 slow', () => {
  assert.equal(stretchTimes({ in: 10, out: 12, fps: 30 }).length, 60);
  const slow = stretchTimes({ in: 10, out: 11.5, fps: 60 });
  assert.equal(slow.length, 90); assert.ok(Math.abs(slow[1] - 10 - 1 / 60) < 1e-9);
  assert.equal(stretchTimes({ in: 10, out: 10.01, fps: 30 }).length, 1);   // a partial frame still gets one
});

test('lessonCommand: the lesson render with the session and the lesson overlay zip', () => {
  const S = { review: { video: 'goblet-side.mov' }, plan: { video: 'clips/goblet-side.mov' } };
  assert.equal(lessonCommand(S), 'reel-engine lesson goblet-side.mov --session <session-folder> --overlay goblet-side_lesson_overlay.zip');
});

test('lessonManifest: one stretch per plan stretch, in plan order, empty where the plan has no overlay', () => {
  const plan = { id: 'abc', stretches: [
    { in: 1, out: 2, fps: 30, overlay: false }, { in: 3, out: 4, fps: 30, overlay: false },
    { in: 5, out: 6, fps: 30, overlay: true }, { in: 5, out: 6, fps: 60, overlay: true }] };
  const frames = new Map([[2, ['s02_0000.png', 's02_0001.png']], [3, ['s03_0000.png']]]);
  const m = lessonManifest(plan, 'ideal', frames);
  assert.equal(m.kind, 'lesson-overlay'); assert.equal(m.plan_id, 'abc'); assert.equal(m.show, 'ideal');
  assert.equal(m.stretches.length, plan.stretches.length);
  assert.deepEqual(m.stretches[0], { from: 1, fps: 30, frames: [] });
  assert.deepEqual(m.stretches[1], { from: 3, fps: 30, frames: [] });
  assert.deepEqual(m.stretches[2], { from: 5, fps: 30, frames: ['s02_0000.png', 's02_0001.png'] });
  assert.deepEqual(m.stretches[3], { from: 5, fps: 60, frames: ['s03_0000.png'] });
});
