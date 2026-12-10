import test from 'node:test';
import assert from 'node:assert/strict';
import { trunkAnchor, overlayTransform, similarity } from '../../tools/body-engineer/align.js';
test('similarity maps the segment exactly', () => {
  const T = similarity({ x: 100, y: 500 }, { x: 100, y: 300 }, { x: 400, y: 900 }, { x: 440, y: 500 });
  const map = p => ({ x: T.s * (Math.cos(T.theta) * p.x - Math.sin(T.theta) * p.y) + T.tx,
                      y: T.s * (Math.sin(T.theta) * p.x + Math.cos(T.theta) * p.y) + T.ty });
  const a = map({ x: 100, y: 500 }), b = map({ x: 100, y: 300 });
  assert.ok(Math.abs(a.x - 400) < 1e-6 && Math.abs(a.y - 900) < 1e-6 && Math.abs(b.x - 440) < 1e-6 && Math.abs(b.y - 500) < 1e-6);
  assert.ok(Math.abs(T.s - Math.hypot(40, 400) / 200) < 1e-9);
});

test('trunkAnchor stretches the pelvis -> shoulder segment by k, so the figure aligns at the pose landmark height', () => {
  const pelvis = { x: 1, y: 2, z: 3 }, shoulder = { x: 1, y: 2.4642, z: 3 };
  const a = trunkAnchor(pelvis, shoulder, 0.534 / 0.4642);
  assert.ok(Math.abs(a.y - 2.534) < 1e-9 && a.x === 1 && a.z === 3);
  const b = trunkAnchor(pelvis, shoulder, 1);
  assert.deepEqual(b, shoulder);
});

test('overlayTransform keeps the given scale, anchors the pelvis, and turns only when both trunks are long enough', () => {
  // Ideal trunk 20 px (foreshortened), client trunk 200 px: a similarity would scale by 10; the overlay keeps s = 2.
  const T = overlayTransform({ x: 50, y: 100 }, { x: 50, y: 80 }, { x: 500, y: 900 }, { x: 500, y: 700 }, 2, 40, 100);
  assert.equal(T.s, 2); assert.equal(T.theta, 0);
  assert.equal(T.tx, 500 - 2 * 50); assert.equal(T.ty, 900 - 2 * 100);
  // both long enough: the angle between them is used (client trunk tilted 90 deg from the Ideal's)
  const U = overlayTransform({ x: 50, y: 100 }, { x: 50, y: 0 }, { x: 500, y: 900 }, { x: 700, y: 900 }, 2, 40, 100);
  assert.ok(Math.abs(U.theta - Math.PI / 2) < 1e-9);
  const p = { x: 50 + 0, y: 100 - 100 };   // the Ideal's shoulder maps onto the client's
  const c = Math.cos(U.theta), sn = Math.sin(U.theta);
  assert.ok(Math.abs(U.tx + U.s * (c * p.x - sn * p.y) - 700) < 1e-6 && Math.abs(U.ty + U.s * (sn * p.x + c * p.y) - 900) < 1e-6);
});
