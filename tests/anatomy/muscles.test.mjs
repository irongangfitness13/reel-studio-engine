// Upper-body muscles: attachments, lengths against the standing rest pose, effort and the under-working (grey) rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { U_DEFAULTS, U_POSITIONS, presetsFor, applyPreset, solveUpper } from '../../tools/anatomy-studio/upper/model.js';
import { U_MUSCLES, U_REST, upperMuscleState } from '../../tools/anatomy-studio/upper/muscles.js';
import { ribDistance } from '../../tools/anatomy-studio/upper/skeleton.js';

const IDS = ['uTrap', 'mTrap', 'lTrap', 'rhomb', 'serr', 'pecMin', 'pecMaj', 'lat', 'dAnt', 'dMid', 'dPost', 'infra',
  'subscap', 'biceps', 'triceps', 'flexPron'];
const FRAMES = ['T', 'S', 'C', 'H', 'F', 'Pv'];
const PHASES = [0, 0.5, 1];

const settings = (position, preset, phase) => ({ ...applyPreset(U_DEFAULTS, preset), uPosition: position, uPhase: phase });
const state = (position, preset, phase) => {
  const p = settings(position, preset, phase);
  return upperMuscleState(p, solveUpper(p));
};
// The left side's entry for a muscle.
const get = (st, id) => st.find(s => s.m.id === id && s.side === 1);

test('sixteen muscles, unique ids, attachments in the known bone frames', () => {
  assert.equal(U_MUSCLES.length, 16);
  assert.deepEqual(U_MUSCLES.map(m => m.id).sort(), [...IDS].sort());
  assert.equal(new Set(U_MUSCLES.map(m => m.id)).size, 16);
  for (const m of U_MUSCLES) {
    assert.ok(typeof m.name === 'string' && m.name.length > 0, m.id);
    assert.ok(m.r > 0 && m.r < 0.03, `${m.id} radius`);
    assert.ok(m.pts.length >= 2, `${m.id} has at least two points`);
    for (const pt of m.pts) {
      assert.equal(pt.length, 4, `${m.id} point shape`);
      assert.ok(FRAMES.includes(pt[0]), `${m.id} frame ${pt[0]}`);
      assert.ok(pt.slice(1).every(Number.isFinite), `${m.id} numbers`);
    }
  }
});

test('U_REST: every muscle, both sides, the same length left and right', () => {
  assert.equal(U_REST.size, 32);
  for (const id of IDS) {
    const l = U_REST.get(id + 1), r = U_REST.get(id + -1);
    assert.ok(l > 0.02 && l < 0.9, `${id} rest length ${l}`);
    assert.ok(Math.abs(l - r) < 1e-6, `${id} left ${l} vs right ${r}`);
  }
});

test('output shape; every act in [0, 1]; left and right mirror', () => {
  for (const position of U_POSITIONS) for (const preset of presetsFor(position)) for (const phase of PHASES) {
    const st = state(position, preset, phase), tag = `${position} / ${preset} / ${phase}`;
    assert.equal(st.length, 32, tag);
    for (const s of st) {
      assert.ok(U_MUSCLES.includes(s.m), tag);
      assert.ok(s.side === 1 || s.side === -1, tag);
      assert.ok(s.pts.length >= s.m.pts.length, tag);
      assert.ok(s.pts.every(p => [p.x, p.y, p.z].every(Number.isFinite)), `${tag} ${s.m.id} points`);
      assert.ok(Number.isFinite(s.len) && s.len > 0, `${tag} ${s.m.id} len`);
      assert.ok(s.act >= 0 && s.act <= 1, `${tag} ${s.m.id} act ${s.act}`);
      assert.equal(typeof s.weak, 'boolean', tag);
      const o = st.find(x => x.m === s.m && x.side === -s.side);
      assert.ok(Math.abs(o.len - s.len) < 1e-4, `${tag} ${s.m.id} mirror len ${s.len} vs ${o.len}`);
      assert.ok(Math.abs(o.act - s.act) < 1e-4 && o.weak === s.weak, `${tag} ${s.m.id} mirror act`);
    }
  }
});

test('lines of action stay outside the rib cage (all positions, patterns and phases)', () => {
  for (const position of U_POSITIONS) for (const preset of presetsFor(position)) for (const phase of PHASES) {
    const p = settings(position, preset, phase), US = solveUpper(p);
    for (const s of upperMuscleState(p, US)) {
      let worst = Infinity;
      for (let i = 1; i < s.pts.length; i++)
        for (let j = 0; j <= 20; j++) worst = Math.min(worst, ribDistance(US.T, s.pts[i - 1].clone().lerp(s.pts[i], j / 20)));
      assert.ok(worst >= 0, `${position} / ${preset} / ${phase}: ${s.m.id} side ${s.side} dips ${(worst * 1000).toFixed(1)} mm into the ribs`);
    }
  }
});

test('pinned blades: rhomboids and middle trapezius work hard (>= .7) everywhere; Ideal does not', () => {
  for (const position of U_POSITIONS) for (const phase of PHASES) {
    const pin = state(position, 'Pinned shoulder blades', phase), ideal = state(position, 'Ideal', phase);
    for (const id of ['rhomb', 'mTrap']) {
      assert.ok(get(pin, id).act >= 0.7, `${position} ${phase} pinned ${id} ${get(pin, id).act}`);
      assert.ok(get(ideal, id).act < 0.55, `${position} ${phase} Ideal ${id} ${get(ideal, id).act}`);
      assert.equal(get(pin, id).weak, false);
    }
  }
  // Just past the threshold (k = .4) the rule already holds.
  const p = { ...settings('Overhead', 'Ideal', 0.5), uBlade: 0.6 }, st = upperMuscleState(p, solveUpper(p));
  for (const id of ['rhomb', 'mTrap']) assert.ok(get(st, id).act >= 0.7, `k .4 ${id}`);
});

test('pinned blades overhead: serratus and lower trapezius grey (under-working); Ideal has them working', () => {
  for (const phase of [0.5, 1]) {
    const pin = state('Overhead', 'Pinned shoulder blades', phase), ideal = state('Overhead', 'Ideal', phase);
    for (const id of ['serr', 'lTrap']) {
      assert.equal(get(pin, id).weak, true, `pinned ${id} ${phase}`);
      assert.equal(get(ideal, id).weak, false, `Ideal ${id} ${phase}`);
      assert.ok(get(ideal, id).act > get(pin, id).act + 0.25, `${id} ${phase}: Ideal ${get(ideal, id).act} vs pinned ${get(pin, id).act}`);
    }
  }
  for (const id of ['serr', 'lTrap']) assert.ok(get(state('Overhead', 'Ideal', 1), id).act >= 0.6, `Ideal ${id} works overhead`);
  // Arms down: nothing is asked, nothing reads as under-working.
  for (const s of state('Overhead', 'Pinned shoulder blades', 0)) assert.equal(s.weak, false, s.m.id);
});

test('pinned blades at the push-up top: serratus and lower trapezius grey; Ideal and the bottom not', () => {
  const pin = state('Push-up', 'Pinned shoulder blades', 0), ideal = state('Push-up', 'Ideal', 0);
  for (const id of ['serr', 'lTrap']) {
    assert.equal(get(pin, id).weak, true, `pinned ${id}`);
    assert.equal(get(ideal, id).weak, false, `Ideal ${id}`);
    assert.ok(get(ideal, id).act > get(pin, id).act + 0.25, `${id} Ideal ${get(ideal, id).act} vs pinned ${get(pin, id).act}`);
  }
  assert.ok(get(ideal, 'serr').act >= 0.6, 'Ideal serratus holds the top (protraction)');
  for (const id of ['serr', 'lTrap']) assert.equal(get(state('Push-up', 'Pinned shoulder blades', 1), id).weak, false);
});

test('limited ER bar hold: flexor-pronators and subscapularis rise with the inner-elbow load', () => {
  const rows = ['Ideal', 'Limited shoulder ER', 'Limited ER + pinned blades'].map(preset => {
    const p = settings('Bar hold', preset, 0.6), US = solveUpper(p), st = upperMuscleState(p, US);
    return { preset, innerElbow: US.loads.innerElbow, flexPron: get(st, 'flexPron').act, subscap: get(st, 'subscap').act };
  });
  for (let i = 1; i < rows.length; i++) {
    assert.ok(rows[i].innerElbow > rows[i - 1].innerElbow, 'loads ordered as expected');
    for (const id of ['flexPron', 'subscap'])
      assert.ok(rows[i][id] > rows[i - 1][id], `${id}: ${rows[i - 1].preset} ${rows[i - 1][id]} -> ${rows[i].preset} ${rows[i][id]}`);
  }
  assert.ok(rows[1].flexPron > rows[0].flexPron + 0.15, 'clearly up with limited ER');
  assert.ok(rows[1].subscap > rows[0].subscap + 0.1, 'clearly up with limited ER');
});

test('tight lats overhead: the lat is lengthened and works harder than Ideal', () => {
  for (const phase of [0.5, 1]) {
    const tight = get(state('Overhead', 'Tight lats', phase), 'lat'), ideal = get(state('Overhead', 'Ideal', phase), 'lat');
    assert.ok(tight.len > U_REST.get('lat1') * 1.1, `lengthened vs standing ${tight.len} vs ${U_REST.get('lat1')}`);
    assert.ok(tight.act > ideal.act + 0.2, `${phase}: tight ${tight.act} vs Ideal ${ideal.act}`);
  }
});

test('lengths move the right way', () => {
  const up = state('Overhead', 'Ideal', 1), down = state('Overhead', 'Ideal', 0);
  for (const id of ['lat', 'pecMaj', 'triceps', 'lTrap']) assert.ok(get(up, id).len > get(down, id).len, `${id} longer arms up`);
  for (const id of ['dMid', 'dAnt', 'uTrap']) assert.ok(get(up, id).len < get(down, id).len, `${id} shorter arms up`);
  const top = state('Push-up', 'Ideal', 0), bottom = state('Push-up', 'Ideal', 1);
  assert.ok(get(top, 'serr').len < get(bottom, 'serr').len, 'serratus shorter at the top (protracted)');
  assert.ok(get(top, 'rhomb').len > get(bottom, 'rhomb').len, 'rhomboids longer at the top');
  assert.ok(get(bottom, 'triceps').len > get(top, 'triceps').len, 'triceps longer with the elbow bent');
  // Standing arms down is close to rest (within the slightly different blade and arm).
  for (const s of down.filter(s => s.side === 1))
    assert.ok(Math.abs(s.len / U_REST.get(s.m.id + 1) - 1) < 0.12, `${s.m.id} overhead phase 0 vs rest ${s.len / U_REST.get(s.m.id + 1)}`);
});

test('cuff origins on the right face of the blade: subscapularis costal (+z in S), infraspinatus posterior (-z)', () => {
  for (const [id, sign] of [['subscap', 1], ['infra', -1], ['serr', 1]]) {
    const listed = U_MUSCLES.find(m => m.id === id).pts[0];
    assert.equal(listed[0], 'S', id);
    assert.ok(sign * listed[3] >= 0, `${id} listed on the ${sign > 0 ? 'costal' : 'posterior'} side`);
  }
  // As placed (after any lift off the ribs), in every position, pattern and phase.
  for (const position of U_POSITIONS) for (const preset of presetsFor(position)) for (const phase of PHASES) {
    const p = settings(position, preset, phase), US = solveUpper(p), st = upperMuscleState(p, US);
    for (const s of US.sides) {
      const inv = s.scap.q.clone().invert();
      const zS = id => st.find(x => x.m.id === id && x.side === s.side).pts[0].clone().sub(s.scap.medialTop).applyQuaternion(inv).z;
      const tag = `${position} / ${preset} / ${phase} side ${s.side}`;
      assert.ok(zS('subscap') >= 0, `${tag}: subscap origin z ${zS('subscap')}`);
      assert.ok(zS('infra') < 0, `${tag}: infra origin z ${zS('infra')}`);
    }
  }
});

test('external rotation winds the cuff: subscapularis long in the bar hold; more ER, longer subscap and shorter infra', () => {
  const st = state('Bar hold', 'Ideal', 0.6);
  assert.ok(get(st, 'subscap').len / U_REST.get('subscap1') > 1.05, `subscap ${get(st, 'subscap').len / U_REST.get('subscap1')}`);
  // Same blade and arm aim, more ER: the subscapularis lengthens and the infraspinatus shortens.
  const run = p => upperMuscleState(p, solveUpper(p));
  const lo = run({ ...settings('Overhead', 'Ideal', 0.5), uER: 10 }), hi = run(settings('Overhead', 'Ideal', 0.5));
  assert.ok(get(hi, 'subscap').len > get(lo, 'subscap').len, 'subscap longer with more ER');
  assert.ok(get(hi, 'infra').len < get(lo, 'infra').len, 'infra shorter with more ER');
});

test('grey rule just past the pinning threshold, and not just before it', () => {
  const at = (position, phase, uBlade) => {
    const p = { ...settings(position, 'Ideal', phase), uBlade };
    return upperMuscleState(p, solveUpper(p));
  };
  for (const id of ['serr', 'lTrap']) {
    assert.equal(get(at('Overhead', 1, 0.6), id).weak, true, `overhead k .4 ${id}`);
    assert.equal(get(at('Push-up', 0, 0.6), id).weak, true, `push-up top k .4 ${id}`);
    assert.equal(get(at('Overhead', 1, 0.7), id).weak, false, `overhead k .3 ${id}`);
    assert.equal(get(at('Push-up', 0, 0.7), id).weak, false, `push-up top k .3 ${id}`);
  }
});

test('push-up grey follows the winging (no pop at mid-rep)', () => {
  for (let i = 0; i <= 20; i++) {
    const phase = i / 20, p = settings('Push-up', 'Pinned shoulder blades', phase), US = solveUpper(p);
    assert.equal(get(upperMuscleState(p, US), 'serr').weak, US.winging >= 0.2, `phase ${phase} winging ${US.winging}`);
  }
});
