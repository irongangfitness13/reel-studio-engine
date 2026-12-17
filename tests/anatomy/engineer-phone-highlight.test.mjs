// tests/anatomy/engineer-phone-highlight.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { DEFAULTS, PRESETS } from '../../tools/anatomy-studio/lower/model.js';
import { HIGHLIGHTS } from '../../tools/anatomy-studio/stories/goblet-squat.js';
register('./scene-stub-resolver.mjs', import.meta.url);
// The pressure plate paints a canvas; Node has none, so stand in a canvas whose 2d context accepts every call.
const ctx2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (...a) => ({ addColorStop() {} })), set: (t, k, v) => (t[k] = v, true) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }), getElementById: () => null };
const { LowerRig, GLUTES } = await import('../../tools/anatomy-studio/lower/rig.js');
const { scene, MAT } = await import('../../tools/anatomy-studio/core/scene.js');

const PARTS = ['pelvis', 'spine', 'femur', 'knee', 'tibia', 'foot', 'muscle', 'force'];
const base = { ...DEFAULTS, ...PRESETS['Knees caving'], exercise: 'Squat', depth: 0.8, bones: true, muscles: true,
  pressure: true, force: true, loads: true, toeLine: true, ghost: true, colorBy: 'Activity' };
const look = rig => { const out = []; rig.dyn.traverse(o => { if (o.isMesh || o.isLine) out.push({ part: o.userData.part, muscle: o.userData.muscle,
  mat: o.material === MAT.bone ? 'bone' : o.material === MAT.boneDim ? 'dim' : o.material === MAT.boneHi ? 'hi' : 'own',
  opacity: o.material.opacity, visible: o.visible }); }); return out; };
const rig = () => new LowerRig(scene);

test('every mesh names its part; no highlight draws today\'s figure', () => {
  const a = rig(); a.update(base); const b = rig(); b.update({ ...base, highlight: [] }); const c = rig(); c.update({ ...base, highlight: undefined });
  const A = look(a);
  assert.ok(A.length > 40);
  for (const m of A) assert.ok(PARTS.includes(m.part), `part missing: ${JSON.stringify(m)}`);
  assert.deepEqual(look(b), A); assert.deepEqual(look(c), A);
  assert.ok(A.some(m => m.mat === 'bone') && !A.some(m => m.mat === 'hi'));
  assert.deepEqual(GLUTES, ['gmax', 'gmed']); assert.deepEqual(HIGHLIGHTS, ['pelvis', 'femur', 'knee', 'foot', 'glutes']);
});

test('knee: knee bones lit, other bones dim, muscles faint, plate and force hidden', () => {
  const r = rig(); r.update({ ...base, highlight: ['knee'] }); const L = look(r);
  assert.ok(L.filter(m => m.part === 'knee' && m.mat === 'hi').length >= 3);
  for (const m of L.filter(m => ['pelvis', 'femur', 'tibia', 'foot'].includes(m.part) && m.mat !== 'own')) assert.equal(m.mat, 'dim', m.part);
  for (const m of L.filter(m => m.part === 'muscle')) assert.ok(m.opacity <= 0.2, m.muscle);
  for (const m of L.filter(m => m.part === 'spine' || m.part === 'force')) assert.equal(m.visible, false, m.part);
  assert.ok(L.filter(m => m.part === 'foot' && m.mat === 'own').every(m => m.visible === false), 'pressure plate hidden');
});

test('glutes: gmax and gmed keep their look, other muscles faint, bones dim', () => {
  const r = rig(); r.update({ ...base, highlight: ['glutes'] }); const L = look(r);
  for (const m of L.filter(m => m.part === 'muscle')) {
    if (GLUTES.includes(m.muscle)) assert.ok(m.opacity > 0.5, m.muscle); else assert.ok(m.opacity <= 0.2, m.muscle);
  }
  assert.ok(L.filter(m => m.part !== 'muscle' && m.mat !== 'own').every(m => m.mat === 'dim'));
});

test('foot: plate and force arrow stay, pelvis dims, foot bones lit', () => {
  const r = rig(); r.update({ ...base, highlight: ['foot'] }); const L = look(r);
  assert.ok(L.some(m => m.part === 'force' && m.visible));
  assert.ok(L.filter(m => m.part === 'foot' && m.mat === 'own').some(m => m.visible), 'pressure plate visible');
  assert.ok(L.filter(m => m.part === 'foot' && m.mat === 'hi').length >= 5);
  assert.ok(L.filter(m => m.part === 'pelvis').every(m => m.mat === 'dim'));
});

test('the highlight makes no material of its own: faint muscles keep the one muscleMat gave them, update after update', () => {
  const r = rig(), made = new Set(), own = r.muscleMat.bind(r);
  r.muscleMat = (p, s) => { const m = own(p, s); made.add(m); return m; };
  const faint = () => { const out = []; r.dyn.traverse(o => { if (o.userData.part === 'muscle' && o.isMesh) out.push(o.material); }); return out; };
  for (let i = 0; i < 2; i++) {
    made.clear(); r.update({ ...base, highlight: ['knee'] });
    const mats = faint();
    assert.ok(mats.length > 5);
    for (const m of mats) { assert.ok(made.has(m), 'a muscle drew a material muscleMat did not make'); assert.equal(m.opacity, 0.2); assert.equal(m.depthWrite, false); }
    assert.equal(new Set(mats).size, mats.length, 'one material per tube');
  }
  r.update(base);
  for (const m of faint()) assert.ok(m.opacity > 0.5, 'the highlight clears');
});
