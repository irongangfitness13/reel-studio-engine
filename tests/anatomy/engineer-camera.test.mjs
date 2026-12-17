import test from 'node:test';
import assert from 'node:assert/strict';
import { cameraFromFit, renderYaw } from '../../tools/body-engineer/camera.js';
test('cameraFromFit', () => {
  const [front, t] = cameraFromFit({ yaw_deg: 0 }, 1.78);
  assert.ok(Math.abs(front.x) < 1e-9 && front.z > 3 && Math.abs(front.y - 0.9) < 1e-9 && Math.abs(t.y - 0.6) < 1e-9);
  const [left] = cameraFromFit({ yaw_deg: 90 }, 1.78);
  assert.ok(left.x > 3 && Math.abs(left.z) < 1e-9, 'camera on the subject\'s left (+x)');
});
test('cameraFromFitRightSide', () => {
  const [right, t] = cameraFromFit({ yaw_deg: -90 }, 1.96);
  assert.ok(right.x < -3 && Math.abs(right.z) < 1e-9);
  assert.ok(Math.abs(t.y - 0.6 * 1.96 / 1.78) < 1e-9, 'target scales with the client');
});

test('renderYaw: a named front or side view renders square, an oblique one at its estimate', () => {
  assert.equal(renderYaw({ view: 'front', yaw_deg: -34.1 }), 0);
  assert.equal(renderYaw({ view: 'side', yaw_deg: -84 }), -90);
  assert.equal(renderYaw({ view: 'side', yaw_deg: 71 }), 90);
  assert.equal(renderYaw({ view: 'oblique', yaw_deg: 47.6 }), 47.6);
  assert.equal(renderYaw(null), 0);
  const [pos] = cameraFromFit({ view: 'front', yaw_deg: -34.1 }, 1.78);
  assert.ok(Math.abs(pos.x) < 1e-9 && pos.z > 0);
});
