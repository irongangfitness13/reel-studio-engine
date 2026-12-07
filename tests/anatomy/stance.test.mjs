// Single-leg stance (1.11, Week 6: Seated Hip Abduction Machine vs Single Leg Hip Control). Each pattern against Ideal:
// the readings move the way the row says ("if your hip shifts out or the other side drops"), the squats never feel
// the stance sliders, and a link from before 1.11 still opens.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { solve, muscleState, DEFAULTS, PRESETS, STANCE, EXERCISES, presetsFor, REST, ANKLE_H }
  from '../../tools/anatomy-studio/lower/model.js';
register('./scene-stub-resolver.mjs', import.meta.url);
const { lower } = await import('../../tools/anatomy-studio/lower/region.js');
const { loadState, SHARED_DEFAULTS } = await import('../../tools/anatomy-studio/core/state.js');
const { scene } = await import('../../tools/anatomy-studio/core/scene.js');

const LIFTS = [0, 0.5, 1];
const params = (name, depth = 0.5, extra = {}) => ({ ...DEFAULTS, ...PRESETS[name], exercise: STANCE, depth, ...extra });
const at = (name, depth) => { const p = params(name, depth), S = solve(p); return { p, S, l: S.legs[0], ms: muscleState(p, S) }; };
const muscle = (r, id) => r.ms.find(m => m.m.id === id && m.l.ls === 1);
const lenPct = (r, id) => (muscle(r, id).len / REST.get(id + '1') - 1) * 100;

test('the stance is a movement with its own three patterns; the squats keep theirs', () => {
  assert.deepEqual(EXERCISES, ['Squat', 'Single-leg squat', STANCE]);
  assert.deepEqual(presetsFor(STANCE), ['Ideal', 'Hip shifts out', 'Other hip drops']);
  for (const ex of ['Squat', 'Single-leg squat'])
    assert.deepEqual(presetsFor(ex), ['Ideal', 'Knees caving', 'Knees shoved out', 'Weight on the toes', 'Weak glute medius']);
  assert.deepEqual(lower.compareOptions({ exercise: STANCE }), presetsFor(STANCE));
});

test('Ideal: pelvis level, hip over the foot, trunk upright, soft standing knee, no outer-hip load, free foot off the floor', () => {
  for (const d of LIFTS) {
    const { S, l } = at('Ideal', d), st = S.stance, free = S.legs[1];
    assert.ok(st.drop < 0.5 && st.shiftCm < 0.5 && st.trunkLean < 0.5, JSON.stringify(st));
    assert.ok(l.kneeFlex > 5 && l.kneeFlex < 20, `soft knee ${l.kneeFlex}`);
    assert.ok(l.loads.outerHip < 0.15, `outer hip ${l.loads.outerHip} (under the glow)`);
    assert.ok(Math.abs(S.com.x - l.cop.x) < 0.005, 'centre of mass over the foot');
    assert.ok(free.ankle.y - ANKLE_H > 0.01, `free foot off the floor at lift ${d}`);
    assert.equal(l.loads.valgus, 0); assert.equal(l.loads.varus, 0);
  }
  assert.ok(at('Ideal', 1).S.legs[1].ankle.y > at('Ideal', 0).S.legs[1].ankle.y + 0.2, 'Depth lifts the free foot');
});

test('Hip shifts out: the pelvis slides out, the trunk leans the other way, the thigh angles in, the outer hip loads', () => {
  for (const d of LIFTS) {
    const I = at('Ideal', d), F = at('Hip shifts out', d);
    assert.ok(F.S.stance.shiftCm > 4, `shift ${F.S.stance.shiftCm}`);
    assert.ok(F.l.hip.x > I.l.hip.x + 0.04, 'standing hip further out over the foot');
    assert.ok(F.S.stance.trunkLean > 8, `trunk lean ${F.S.stance.trunkLean}`);
    assert.ok(F.S.trunkDir.x < 0, 'leans toward the free (right, -x) side');
    assert.ok(Math.abs(F.S.com.x - F.l.cop.x) < 0.005, 'still balanced over the foot');
    assert.ok(F.S.stance.drop < 0.5, 'pelvis still level');
    assert.ok(F.S.stance.hipAdd > I.S.stance.hipAdd + 3, `adduction ${I.S.stance.hipAdd} -> ${F.S.stance.hipAdd}`);
    assert.ok(F.l.loads.outerHip > 0.5, `outer hip ${F.l.loads.outerHip}`);
    assert.ok(F.l.loads.hipAbd > I.l.loads.hipAbd, 'the abductors are asked for more');
    assert.ok(F.S.w.little > I.S.w.little, 'weight rolls to the outside of the foot');
  }
});

test('Other hip drops: the pelvis drops on the free side, the thigh angles in, the outer hip loads', () => {
  for (const d of LIFTS) {
    const I = at('Ideal', d), F = at('Other hip drops', d);
    assert.ok(F.S.stance.drop > 5, `drop ${F.S.stance.drop}`);
    assert.ok(F.S.legs[1].hip.y < F.l.hip.y - 0.02, 'the free-side hip sits lower');
    assert.ok(Math.abs(I.S.legs[1].hip.y - I.l.hip.y) < 0.005, 'Ideal: both hips level');
    assert.ok(F.S.stance.shiftCm < 0.5 && F.S.stance.trunkLean < 0.5);
    assert.ok(F.S.stance.hipAdd > I.S.stance.hipAdd + 5, `adduction ${I.S.stance.hipAdd} -> ${F.S.stance.hipAdd}`);
    assert.ok(F.l.loads.outerHip > 0.5, `outer hip ${F.l.loads.outerHip}`);
  }
});

test('muscles: Ideal works glute med and the adductors together; each fault hands the job to the side of the hip', () => {
  for (const d of LIFTS) {
    const I = at('Ideal', d);
    assert.ok(muscle(I, 'gmed').act > 0.6 && !muscle(I, 'gmed').weak, 'Ideal: glute med working');
    assert.ok(muscle(I, 'add').act > 0.5, 'Ideal: adductors working with it');
    for (const name of ['Hip shifts out', 'Other hip drops']) {
      const F = at(name, d);
      assert.ok(muscle(F, 'gmed').act < muscle(I, 'gmed').act && muscle(F, 'gmed').weak, `${name}: glute med under-working`);
      assert.ok(muscle(F, 'add').act < muscle(I, 'add').act, `${name}: adductors ease off`);
      assert.ok(muscle(F, 'tfl').act > muscle(I, 'tfl').act, `${name}: TFL / IT band takes over`);
      assert.ok(lenPct(F, 'gmed') > lenPct(I, 'gmed'), `${name}: glute med on more stretch`);
    }
  }
});

test('the stance sliders never touch the squats', () => {
  for (const exercise of ['Squat', 'Single-leg squat']) for (const depth of [0, 0.65, 1]) {
    const base = { ...DEFAULTS, exercise, depth };
    const a = JSON.stringify(solve(base)), b = JSON.stringify(solve({ ...base, hipShift: 1, hipDrop: 1 }));
    assert.equal(b, a, `${exercise} ${depth}`);
    assert.equal(solve(base).stance, undefined);
  }
});

test('links: a pre-1.11 link opens with the stance sliders at 0; a pattern the movement does not offer falls back', () => {
  const enc = o => encodeURIComponent(JSON.stringify(o));
  let P = loadState(enc({ exercise: 'Single-leg squat', preset: 'Weak glute medius', gluteMed: 0.9 }), [lower]);
  assert.equal(P.hipShift, 0); assert.equal(P.hipDrop, 0); assert.equal(P.preset, 'Weak glute medius');
  P = loadState(enc({ exercise: STANCE, preset: 'Knees caving', compareTo: 'Knees caving', hipShift: 7 }), [lower]);
  assert.equal(P.preset, 'Ideal'); assert.equal(P.compareTo, 'Hip shifts out'); assert.equal(P.hipShift, 1);
  P = loadState(enc({ exercise: 'Squat', preset: 'Hip shifts out', compareTo: 'Other hip drops' }), [lower]);
  assert.equal(P.preset, 'Ideal'); assert.equal(P.compareTo, 'Ideal');
});

test('stance readout: the hip story, the coach cue, teaching-model wording, no numbers missing', () => {
  const prevDoc = globalThis.document;
  globalThis.document = { getElementById: () => null };
  try {
    for (const name of presetsFor(STANCE)) {
      const P = { ...SHARED_DEFAULTS, ...DEFAULTS, ...PRESETS[name], exercise: STANCE, preset: name, compare: true, compareTo: 'Ideal', pressure: false };
      const rigA = lower.makeRig(scene), rigB = lower.makeRig(scene);
      rigA.update(lower.paramsFor(P, 'A')); rigB.update(P);
      const el = { innerHTML: '' };
      lower.renderReadout(el, P, rigA, rigB);
      const html = el.innerHTML.toLowerCase();
      for (const want of ['pelvis, free side', 'standing hip adduction', 'outer hip compression', 'not a diagnosis',
        'hip over your foot, other hip level', 'inner thigh working together', 'big-toe ball'])
        assert.ok(html.includes(want), `${name}: ${want}`);
      assert.ok(!html.includes('tripod') && !html.includes('nan') && !html.includes('undefined'), name);
      rigA.root.removeFromParent(); rigB.root.removeFromParent();
    }
  } finally { globalThis.document = prevDoc; }
});

test('stance camera: Pelvis (back) is offered and looks from behind at pelvis height', () => {
  const [pos, tgt] = lower.cams({})['Pelvis (back)'];
  assert.ok(pos.z < -1.5 && Math.abs(pos.y - tgt.y) < 0.3 && tgt.y > 0.7 && tgt.y < 1.0);
});
