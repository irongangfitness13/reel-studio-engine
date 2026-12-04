import test from 'node:test';
import assert from 'node:assert/strict';
import { V, ik2 } from '../../tools/anatomy-studio/core/math.js';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);

test('ik2 within reach keeps both bone lengths and reaches the target', () => {
  const a = V(0, 1, 0), c = V(0.2, 0.2, 0.3), la = 0.45, lb = 0.43;
  const { mid, end } = ik2(a, c, V(0, 0, 1), la, lb);
  close(mid.distanceTo(a), la);
  close(end.distanceTo(mid), lb);
  close(end.distanceTo(c), 0);
});

test('ik2 bends the middle joint toward the pole', () => {
  const a = V(0, 1, 0), c = V(0, 0.2, 0);
  assert.ok(ik2(a, c, V(0, 0, 1), 0.45, 0.43).mid.z > 0);
  assert.ok(ik2(a, c, V(0, 0, -1), 0.45, 0.43).mid.z < 0);
});

test('ik2 target beyond reach is clamped on the line toward the target, lengths kept', () => {
  const a = V(0.1, 1.2, -0.2), la = 0.3, lb = 0.25;
  const dir = V(1, -2, 2).normalize();
  const c = a.clone().add(dir.clone().multiplyScalar(2));
  const { mid, end } = ik2(a, c, V(0, 1, 0), la, lb);
  close(mid.distanceTo(a), la);
  close(end.distanceTo(mid), lb);
  const reach = end.clone().sub(a);
  close(reach.length(), la + lb - 1e-4);            // pulled in to just inside full extension
  close(reach.clone().normalize().dot(dir), 1);      // and still on the line toward the target
});
