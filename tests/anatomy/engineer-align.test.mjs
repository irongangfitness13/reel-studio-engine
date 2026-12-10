import test from 'node:test';
import assert from 'node:assert/strict';
import { similarity } from '../../tools/body-engineer/align.js';
test('similarity maps the segment exactly', () => {
  const T = similarity({ x: 100, y: 500 }, { x: 100, y: 300 }, { x: 400, y: 900 }, { x: 440, y: 500 });
  const map = p => ({ x: T.s * (Math.cos(T.theta) * p.x - Math.sin(T.theta) * p.y) + T.tx,
                      y: T.s * (Math.sin(T.theta) * p.x + Math.cos(T.theta) * p.y) + T.ty });
  const a = map({ x: 100, y: 500 }), b = map({ x: 100, y: 300 });
  assert.ok(Math.abs(a.x - 400) < 1e-6 && Math.abs(a.y - 900) < 1e-6 && Math.abs(b.x - 440) < 1e-6 && Math.abs(b.y - 500) < 1e-6);
  assert.ok(Math.abs(T.s - Math.hypot(40, 400) / 200) < 1e-9);
});
