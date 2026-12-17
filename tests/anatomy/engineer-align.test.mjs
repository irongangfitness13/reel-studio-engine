import test from 'node:test';
import assert from 'node:assert/strict';
import { trunkAnchor, overlayTransform, similarity, holdTransform, figureBounds } from '../../tools/body-engineer/align.js';
import { outlineAlpha } from '../../tools/body-engineer/outline.js';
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

test('overlayTransform keeps the given scale, anchors the pelvis and never turns', () => {
  // Ideal trunk 20 px (foreshortened), client trunk 200 px: a similarity would scale by 10; the overlay keeps s = 2.
  const T = overlayTransform({ x: 50, y: 100 }, { x: 500, y: 900 }, 2);
  assert.equal(T.s, 2); assert.equal(T.theta, 0);
  assert.equal(T.tx, 500 - 2 * 50); assert.equal(T.ty, 900 - 2 * 100);
  assert.deepEqual({ x: T.s * 50 + T.tx, y: T.s * 100 + T.ty }, { x: 500, y: 900 });
});

test('holdTransform holds the last transform through a gap under 0.5 s', () => {
  const T = { s: 1, theta: 0, tx: 0, ty: 0 };
  let st = holdTransform(null, T, 10.0);
  assert.deepEqual(st, { tf: T, t: 10.0 });
  assert.deepEqual(holdTransform(st, null, 10.4), st);           // dropout, held
  assert.equal(holdTransform(st, null, 10.5), null);              // exactly 0.5 s: under, not up to
  assert.equal(holdTransform(st, null, 10.6), null);              // gone too long
  assert.equal(holdTransform(null, null, 1), null);
});

test('figureBounds: the padded, clamped box of the drawn image under T', () => {
  assert.deepEqual(figureBounds({ s: 2, theta: 0, tx: 10, ty: 20 }, 5, 4, 3, 100, 100), { x: 7, y: 17, w: 16, h: 14 });
  const b = figureBounds({ s: 1, theta: Math.PI / 2, tx: 50, ty: 10 }, 20, 10, 0, 100, 100);   // turned: (x, y) -> (-y, x)
  assert.deepEqual(b, { x: 40, y: 10, w: 10, h: 20 });
  assert.deepEqual(figureBounds({ s: 1, theta: 0, tx: -3, ty: 95 }, 10, 10, 2, 100, 100), { x: 0, y: 93, w: 9, h: 7 });   // clamped
  assert.equal(figureBounds({ s: 1, theta: 0, tx: 200, ty: 0 }, 10, 10, 2, 100, 100), null);
});

test('the outline cropped to figureBounds equals the whole-canvas outline', () => {
  // a figure (alpha in a rotated blob) on a 60 x 50 canvas, drawn as T would place a 12 x 9 image
  const W = 60, H = 50, T = { s: 1.5, theta: 0.4, tx: 25, ty: 8 }, d = new Uint8ClampedArray(W * H * 4);
  const c = T.s * Math.cos(T.theta), s = T.s * Math.sin(T.theta);
  for (let y = 0; y < 9; y += 0.25) for (let x = 0; x < 12; x += 0.25) {
    const X = Math.round(c * x - s * y + T.tx), Y = Math.round(s * x + c * y + T.ty), o = (Y * W + X) * 4;
    if ((x - 6) ** 2 / 36 + (y - 4.5) ** 2 / 20 < 1) d.set([200, 90, 40, 140 + ((x * 7) | 0)], o);
  }
  const full = outlineAlpha(d, W, H, 2), box = figureBounds(T, 12, 9, 4, W, H), crop = new Uint8ClampedArray(box.w * box.h * 4);
  for (let y = 0; y < box.h; y++) crop.set(d.subarray(((box.y + y) * W + box.x) * 4, ((box.y + y) * W + box.x + box.w) * 4), y * box.w * 4);
  const out = d.slice(), o = outlineAlpha(crop, box.w, box.h, 2);
  for (let y = 0; y < box.h; y++) out.set(o.subarray(y * box.w * 4, (y + 1) * box.w * 4), ((box.y + y) * W + box.x) * 4);
  assert.deepEqual(out, full);
});
