// tests/anatomy/engineer-phone-anatomy.test.mjs
// The Anatomy pane's figure, headless: the pane itself needs WebGL and is not built in Node; this covers the recipe it
// uses (its settings, its depth from the clip's phase, its camera) on a real LowerRig with the scene stub.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { PRESETS, referenceFor } from '../../tools/anatomy-studio/lower/model.js';
import { U_DEFAULTS } from '../../tools/anatomy-studio/upper/model.js';
import { D_MAX } from '../../tools/anatomy-studio/lower/curves.js';
register('./scene-stub-resolver.mjs', import.meta.url);
const ctx2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (...a) => ({ addColorStop() {} })), set: (t, k, v) => (t[k] = v, true) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }), getElementById: () => null };
const { LowerRig } = await import('../../tools/anatomy-studio/lower/rig.js');
const { scene, MAT } = await import('../../tools/anatomy-studio/core/scene.js');
const THREE = await import('three');
const { paneParams, paneDepth, paneCamera, fitView } = await import('../../tools/engineer/anatomy-pane.js');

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
  rig.update({ ...P, depth: 0.85, highlight: ['pelvis'] });   // a trunk read: the pelvis lights
  assert.ok(mats(rig, 'pelvis').filter(m => m === MAT.bone || m === MAT.boneHi || m === MAT.boneDim).every(m => m === MAT.boneHi) && mats(rig, 'pelvis').includes(MAT.boneHi));
});

test('the fitted camera keeps the Side direction and holds the whole figure, standing and at the bottom, in a half width pane', () => {
  const P = paneParams({ ...PRESETS['Knees caving'] }), rig = new LowerRig(scene), box = new THREE.Box3();
  for (const ph of [0, 1]) { rig.update({ ...P, depth: paneDepth(P, ph) }); box.expandByObject(rig.root); }
  for (const yaw of [90, -90]) {
    const [pos, tgt] = paneCamera(yaw), [fp, ft] = fitView(box, pos, tgt, 32, 0.56);
    const d0 = tgt.clone().sub(pos).normalize(), d1 = ft.clone().sub(fp).normalize();
    assert.ok(d0.angleTo(d1) < 1e-9, 'same direction');
    const cam = new THREE.PerspectiveCamera(32, 0.56, 0.05, 50); cam.position.copy(fp); cam.lookAt(ft); cam.updateMatrixWorld();
    let m = 0;
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
      const q = new THREE.Vector3(x, y, z).project(cam); m = Math.max(m, Math.abs(q.x), Math.abs(q.y));
    }
    assert.ok(m <= 1 && m > 0.7, `the box fills the pane with a margin: ${m}`);
  }
});

test('depth follows the clip\'s phase up to the client\'s own depth, or the Ideal\'s bottom without one', () => {
  assert.equal(paneDepth({ uDepthMax: 0.7 }, 0.5), 0.35);
  assert.equal(paneDepth({}, 1), U_DEFAULTS.uDepthMax);                 // the Ideal's own fallback, so both bottom out together
  assert.equal(paneDepth({ uDepthMax: 3 }, 1.5), referenceFor({ exercise: 'Squat' }) ? D_MAX : 1);   // clamped as solveGoblet does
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

test('Anatomy is two panes, both the Studio\'s Lower figure: the pattern on the left, the Ideal on the right', async () => {
  const { readFileSync } = await import('node:fs');
  const { anatomyPanes, studioFor } = await import('../../tools/engineer/breakdown-logic.js');
  const rv = JSON.parse(readFileSync(new URL('../body/fixtures/goblet-side.review.json', import.meta.url), 'utf8'));
  const [left, right] = anatomyPanes(rv, rv.suggestion.pattern);
  assert.equal(left.tag, rv.suggestion.pattern); assert.equal(right.tag, 'Ideal');
  assert.equal(right.settings.lean, studioFor(rv, 'Ideal').lean); assert.equal(left.settings.lean, studioFor(rv, rv.suggestion.pattern).lean);
  assert.notEqual(left.settings.lean, right.settings.lean);
  for (const pane of [left, right]) {
    const P = paneParams(pane.settings), rig = new LowerRig(scene);
    assert.equal(P.exercise, 'Squat'); assert.equal(P.bones, true); assert.equal(P.muscles, true); assert.equal(P.uLoad, 0);
    rig.update({ ...P, depth: paneDepth(P, 1) });
    assert.equal(rig.S.legs.length, 2, `${pane.tag}: the Lower rig solves`);
  }
  assert.deepEqual(anatomyPanes(rv, 'Ideal').map(p => p.tag), ['Ideal', 'Ideal']);
  // the breakdown builds both on the Lower pane class, one host each, and fits both to one box (one scale)
  const bd = readFileSync(new URL('../../tools/engineer/breakdown.js', import.meta.url), 'utf8');
  assert.match(bd, /new AnatomyPane\(i === 0 \? anatomyHost : anatomyIdealHost, p\.settings, yaw\)/);
  assert.match(bd, /for \(const \[i, p\] of anatomyPanes\(review, pattern\)\.entries\(\)\)/);
  assert.match(bd, /const box = panes\[0\]\.box\(\)\.union\(panes\[1\]\.box\(\)\);\s*for \(const p of panes\) p\.resize\(box\);/);
  assert.ok(!/ideal\.setStudio\([^)]*studioFor\(review, 'Ideal'\)/.test(bd), 'the whole body Ideal is no longer the Anatomy right pane');
});
