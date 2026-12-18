// tests/anatomy/engineer-phone-anatomy.test.mjs
// The Anatomy pane's figure, headless: the pane itself needs WebGL and is not built in Node; this covers the recipe it
// uses (its settings, its depth from the clip's phase, its camera) on a real LowerRig with the scene stub.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { PRESETS, idealDepth } from '../../tools/anatomy-studio/lower/model.js';
register('./scene-stub-resolver.mjs', import.meta.url);
const ctx2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (...a) => ({ addColorStop() {} })), set: (t, k, v) => (t[k] = v, true) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }), getElementById: () => null };
const { LowerRig } = await import('../../tools/anatomy-studio/lower/rig.js');
const { scene, MAT } = await import('../../tools/anatomy-studio/core/scene.js');
const { paneParams, paneDepth, paneCamera } = await import('../../tools/engineer/anatomy-pane.js');

const mats = (rig, part) => { const out = []; rig.dyn.traverse(o => { if ((o.isMesh || o.isLine) && o.userData.part === part) out.push(o.material); }); return out; };

test('the pane\'s recipe solves the Studio\'s Lower figure for a pattern, and a lit shin dims the thigh', () => {
  const P = paneParams({ ...PRESETS['Knees caving'] });
  assert.equal(P.exercise, 'Squat'); assert.equal(P.bones, true); assert.equal(P.muscles, true);
  assert.equal(P.colorBy, 'Activity'); assert.equal(P.loads, false);
  assert.equal(P.cave, PRESETS['Knees caving'].cave);
  const rig = new LowerRig(scene);
  rig.update({ ...P, depth: 0.85 });
  assert.equal(rig.S.legs.length, 2);
  assert.ok(mats(rig, 'tibia').includes(MAT.bone) && mats(rig, 'femur').includes(MAT.bone), 'unlit: every bone drawn as bone');
  rig.applyHighlight(['tibia']);
  const tib = mats(rig, 'tibia').filter(m => m === MAT.bone || m === MAT.boneHi || m === MAT.boneDim);
  const fem = mats(rig, 'femur').filter(m => m === MAT.bone || m === MAT.boneHi || m === MAT.boneDim);
  assert.ok(tib.length >= 5 && tib.every(m => m === MAT.boneHi), 'the shin bones stay full bone, lit');
  assert.ok(fem.length >= 4 && fem.every(m => m === MAT.boneDim), 'the thigh goes dim');
});

test('depth follows the clip\'s phase up to the client\'s own depth, or the Ideal\'s bottom without one', () => {
  assert.equal(paneDepth({ uDepthMax: 0.7 }, 0.5), 0.35);
  assert.equal(paneDepth({}, 1), idealDepth());
  assert.equal(paneDepth({ uDepthMax: 1 }, 0), 0);
});

test('the camera is the Studio\'s Side camera turned to the Ideal\'s yaw', () => {
  const [pos, tgt] = paneCamera(90);
  assert.ok(Math.abs(pos.x - 3.1) < 1e-9 && Math.abs(pos.z - 0.1) < 1e-9 && pos.y === 0.85, 'yaw 90 is the Side camera');
  assert.deepEqual([tgt.x, tgt.y, tgt.z], [0, 0.6, 0]);
  const [back] = paneCamera(-90);
  assert.ok(Math.abs(back.x + 3.1) < 1e-9 && Math.abs(back.z + 0.1) < 1e-9, 'yaw -90 looks from the other side');
  const [front] = paneCamera(0);
  assert.ok(Math.abs(front.z - 3.1) < 1e-9 && Math.abs(front.x + 0.1) < 1e-9, 'yaw 0 is in front');
});
