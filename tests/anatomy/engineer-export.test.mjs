// tests/anatomy/engineer-export.test.mjs: the lesson export's pure frame-time helper and its command line.
import test from 'node:test';
import assert from 'node:assert/strict';
import { stretchTimes, lessonCommand } from '../../tools/body-engineer/export.js';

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
