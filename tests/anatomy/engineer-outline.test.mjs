import test from 'node:test';
import assert from 'node:assert/strict';
import { outlineAlpha } from '../../tools/body-engineer/outline.js';

test('outlineAlpha draws a 2 px dark rim round the alpha and leaves the figure alone', () => {
  const W = 9, H = 9, d = new Uint8ClampedArray(W * H * 4);
  const at = (x, y) => (y * W + x) * 4;
  d.set([200, 100, 50, 255], at(4, 4));
  const o = outlineAlpha(d, W, H, 2);
  assert.deepEqual([...o.slice(at(4, 4), at(4, 4) + 4)], [200, 100, 50, 255]);
  assert.equal(o[at(2, 4) + 3], 255); assert.equal(o[at(6, 6) + 3], 255); assert.equal(o[at(2, 4)], 0);
  assert.equal(o[at(1, 4) + 3], 0); assert.equal(o[at(4, 1) + 3], 0);
});

test('outlineAlpha takes the nearest covered pixel\'s alpha, does not mutate the input, and honours rgb', () => {
  const W = 7, H = 3, d = new Uint8ClampedArray(W * H * 4);
  const at = (x, y) => (y * W + x) * 4;
  d.set([9, 9, 9, 128], at(1, 1)); d.set([9, 9, 9, 255], at(5, 1));
  const copy = d.slice();
  const o = outlineAlpha(d, W, H, 1, [10, 20, 30]);
  assert.deepEqual(d, copy);
  assert.deepEqual([...o.slice(at(0, 1), at(0, 1) + 4)], [10, 20, 30, 128]);
  assert.deepEqual([...o.slice(at(6, 1), at(6, 1) + 4)], [10, 20, 30, 255]);
  assert.equal(o[at(3, 1) + 3], 0);
});
