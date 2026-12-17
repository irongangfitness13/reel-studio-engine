// The lower-body model. Since 1.10 the foot follows the coach's model (pressure under the big-toe ball and inside
// heel, controlled pronation with the thigh turning in, knee over the big toe); the 1.9 results stay on file
// (fixtures/lower-solve.json) so the last test can say which readings moved for each 1.9 pattern.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { roundAll } from './serialize.mjs';
import { solve, REST, PRESETS, LEGACY_PRESETS, PRESET_ALIASES, DEFAULTS, pressureWeights, muscleState, STANCE,
  CAVE_ROWS, caveSliders, applyCave }
  from '../../tools/anatomy-studio/lower/model.js';
// lower/region.js draws with core/scene.js (DOM + WebGL): swap in tests/anatomy/scene-stub.mjs before loading it.
register('./scene-stub-resolver.mjs', import.meta.url);
const { lower } = await import('../../tools/anatomy-studio/lower/region.js');
const { loadState, SHARED_DEFAULTS } = await import('../../tools/anatomy-studio/core/state.js');
const { scene } = await import('../../tools/anatomy-studio/core/scene.js');

// The fixtures went through JSON, which turns -0 into 0; push the live values through it too.
const viaJson = v => JSON.parse(JSON.stringify(roundAll(v)));
const fixture = JSON.parse(readFileSync(new URL('./fixtures/lower-solve-1.10.json', import.meta.url), 'utf8'));
const old = JSON.parse(readFileSync(new URL('./fixtures/lower-solve.json', import.meta.url), 'utf8'));
const enc = o => encodeURIComponent(JSON.stringify(o));
const at = (name, extra = {}) => solve({ ...DEFAULTS, ...PRESETS[name], depth: 0.65, exercise: 'Squat', ...extra });
// The 1.9 / 1.10 sliders (the moved-readings list compares these), and since 1.11 the two stance sliders every pattern
// also sets.
const SLIDERS = ['pronation', 'gluteMed', 'knee', 'heel', 'big', 'little', 'lean'];
const ALL_SLIDERS = [...SLIDERS, 'hipShift', 'hipDrop', 'pelvisTilt', 'femurBias', 'cave'];

test('lower solve matches the 1.10 fixture', () => {
  assert.ok(fixture.cases.length > 0);
  for (const { params, S } of fixture.cases) assert.deepEqual(viaJson(solve(params)), S);
});

test('REST lengths unchanged', () => assert.deepEqual(viaJson([...REST]), fixture.rest));

test('antTilt 0 and absent both match the fixture exactly', () => {
  for (const { params, S } of fixture.cases) {
    assert.deepEqual(viaJson(solve({ ...params, antTilt: 0 })), S);
  }
});

test('antTilt tips the pelvis forward and stays finite', () => {
  const base = fixture.cases.find(c => c.params.depth === 0.65).params;
  const plain = solve(base), tipped = solve({ ...base, antTilt: 12 });
  assert.ok(tipped.pelvisQ.x > plain.pelvisQ.x, 'pelvis x-rotation should grow with antTilt');
  for (const v of [...tipped.pelvisQ.toArray(), ...tipped.pelvis.toArray()]) assert.ok(Number.isFinite(v));
});

test('pelvisTilt, femurBias and cave at 0 or absent match the fixture exactly', () => {
  // Only the cases stored with the three drivers off (the Knees caving cases carry them, so zeroing those cannot match).
  const undriven = fixture.cases.filter(c => !c.params.pelvisTilt && !c.params.femurBias && !c.params.cave);
  assert.ok(undriven.length > 0, 'some fixture cases have the drivers off');
  for (const { params, S } of undriven)
    assert.deepEqual(viaJson(solve({ ...params, pelvisTilt: 0, femurBias: 0, cave: 0 })), S);
  // Absent: an Ideal squat case with the three keys deleted gives the same stored result.
  const ideal = undriven.find(c => c.params.exercise === 'Squat'
    && Object.entries(PRESETS.Ideal).every(([k, v]) => (c.params[k] ?? 0) === v));
  assert.ok(ideal, 'an Ideal squat case');
  const { pelvisTilt, femurBias, cave, ...bare } = ideal.params;
  assert.deepEqual(viaJson(solve(bare)), ideal.S);
  for (const k of ['pelvisTilt', 'femurBias', 'cave']) assert.equal(DEFAULTS[k], 0, k);
});

test('pelvisTilt tips the pelvis forward like antTilt and adds to it', () => {
  const base = fixture.cases.find(c => c.params.depth === 0.65).params;
  const plain = solve(base), tipped = solve({ ...base, pelvisTilt: 12 }), both = solve({ ...base, pelvisTilt: 12, antTilt: 5 });
  assert.ok(tipped.pelvisQ.x > plain.pelvisQ.x);
  assert.ok(both.pelvisQ.x > tipped.pelvisQ.x);
  assert.deepEqual(viaJson(solve({ ...base, antTilt: 12 })), viaJson(tipped), 'pelvisTilt 12 is antTilt 12');
});

test('femurBias turns the thigh out about its own axis and leaves the knee where the target put it', () => {
  for (const depth of [0, 0.4, 0.8]) {
    const plain = at('Ideal', { depth }), biased = at('Ideal', { depth, femurBias: 15 });
    for (const i of [0, 1]) {
      const a = plain.legs[i], b = biased.legs[i];
      assert.deepEqual(viaJson(b.knee), viaJson(a.knee), `depth ${depth}: the knee does not move`);
      assert.ok((b.patella.x - a.patella.x) * b.ls > 0.003, `depth ${depth}: the kneecap turns out (lateral)`);
      assert.equal(b.femurBias, 15); assert.equal(a.femurBias, 0);
      assert.ok(Math.abs(b.femurRot - a.femurRot) < 1e-9, 'the swing read is not the bias');
    }
  }
});

test('femurBias turns only stance legs and stays finite in every movement', () => {
  for (const exercise of ['Squat', 'Single-leg squat', STANCE]) {
    const S = solve({ ...DEFAULTS, ...PRESETS.Ideal, exercise, depth: 0.5, femurBias: 25 });
    for (const l of S.legs) {
      assert.equal(l.femurBias, l.stance ? 25 : 0);
      for (const v of [...l.femurQ.toArray(), ...l.patella.toArray()]) assert.ok(Number.isFinite(v));
    }
  }
});

test('the readout shows the standing bias as words, and the swing read once the knee bends', () => {
  const prevDoc = globalThis.document;
  globalThis.document = { getElementById: () => null };
  try {
    const render = P => { const rig = lower.makeRig(scene); rig.update(P); const el = { innerHTML: '' }; lower.renderReadout(el, P, rig, rig); rig.root.removeFromParent(); return el.innerHTML; };
    const base = { ...SHARED_DEFAULTS, ...DEFAULTS, pressure: false };
    assert.ok(render({ ...base, depth: 0, femurBias: 15 }).includes('starts turned out 15°'));
    assert.ok(!render({ ...base, depth: 0, femurBias: 15 }).includes('-15'));
    assert.ok(render({ ...base, depth: 0 }).includes('–'), 'no bias standing: the dash as today');
    assert.ok(!render({ ...base, depth: 0.65, femurBias: 15 }).includes('starts turned out'), 'bent knee: the swing read');
    assert.ok(render({ ...base, pelvisTilt: 12 }).includes('Pelvis tilt'));
    assert.ok(render({ ...base, pelvisTilt: 12 }).includes('12° forward'));
    const tiltRow = render({ ...base, pelvisTilt: -5 }).match(/Pelvis tilt \(set\)<\/span><b>([^<]*)</)[1];
    assert.ok(tiltRow.includes('5° back') && !tiltRow.includes('-5'), `direction is a word, never a sign: ${tiltRow}`);
  } finally { globalThis.document = prevDoc; }
});

test('lower.sanitize clamps the three new sliders', () => {
  const P = loadState(enc({ cave: 3, pelvisTilt: 'x', femurBias: -5 }), [lower]);
  assert.equal(P.cave, 1); assert.equal(P.pelvisTilt, 0); assert.equal(P.femurBias, 0);
  const Q = loadState(enc({ pelvisTilt: 40, femurBias: 30, cave: -1 }), [lower]);
  assert.equal(Q.pelvisTilt, 20); assert.equal(Q.femurBias, 25); assert.equal(Q.cave, 0);
});

// ---------- 1.10: the coach's foot model --------------------------------------------------------------------------
test('patterns: new names in order, the 1.9 ones kept as legacy values, and the old -> new map', () => {
  assert.deepEqual(Object.keys(PRESETS), ['Ideal', 'Knees caving', 'Knees shoved out', 'Weight on the toes', 'Weak glute medius',
    'Hip shifts out', 'Other hip drops']);
  assert.deepEqual(LEGACY_PRESETS, {
    'Ideal (tripod foot)':  { pronation: 0,   gluteMed: 0,   knee: 0.15, heel: 0.40, big: 0.35, little: 0.25, lean: 0 },
    'Foot collapse':        { pronation: 0.9, gluteMed: 0.2, knee: 0,    heel: 0.35, big: 0.50, little: 0.15, lean: 0 },
    'Knees out (overdone)': { pronation: 0,   gluteMed: 0,   knee: 1.0,  heel: 0.35, big: 0.15, little: 0.50, lean: 0 },
  });
  assert.deepEqual(PRESET_ALIASES, { 'Ideal (tripod foot)': 'Ideal', 'Foot collapse': 'Knees caving', 'Knees out (overdone)': 'Knees shoved out' });
  for (const [name, v] of Object.entries(PRESETS)) assert.deepEqual(Object.keys(v).sort(), [...ALL_SLIDERS].sort(), `${name} sets every slider`);
  assert.equal(DEFAULTS.preset, 'Ideal'); assert.equal(DEFAULTS.compareTo, 'Ideal');
  for (const k of ALL_SLIDERS) assert.equal(DEFAULTS[k], PRESETS.Ideal[k], k);
});

test('Ideal: pressure under the big-toe ball and inside heel, controlled pronation, knee over the big toe, thigh turned in', () => {
  const w = pressureWeights(PRESETS.Ideal);
  assert.ok(w.big + w.heel >= 0.8, `big + heel ${w.big + w.heel}`);
  assert.ok(w.little <= 0.12 && w.little > 0.03, `little ${w.little}: small, but there`);
  assert.ok(w.big > w.little && w.heel > w.little);
  assert.ok(Math.abs(PRESETS.Ideal.pronation - 0.3) <= 0.1, 'controlled pronation (about 0.3)');
  for (const exercise of ['Squat', 'Single-leg squat']) {
    const l = at('Ideal', { exercise }).legs[0];
    assert.ok(Math.abs(l.overBigToe) <= 0.01, `${exercise}: knee ${l.overBigToe} from the big-toe line`);
    assert.ok(l.femurRot > 0, `${exercise}: femur internally rotated (${l.femurRot})`);
    assert.ok(l.loads.valgus < 0.1 && l.loads.varus < 0.1, `${exercise}: no inner/outer knee load ${l.loads.valgus} ${l.loads.varus}`);
  }
});

// Through the rep (depth .1 to 1, both movements): Ideal shows no inner- or outer-knee stress (threshold .05, ie it
// never glows: the rig lights the inner knee above .05); the femur rotation reads Ideal mildly in, Knees caving further
// in, Knees shoved out out (from depth .3, where the readout shows it).
const DEPTHS = [0.1, 0.2, 0.3, 0.4, 0.5, 0.65, 0.8, 0.9, 1];
const MOVES = ['Squat', 'Single-leg squat'];
test('Ideal: no inner- or outer-knee stress anywhere in the rep, both movements', () => {
  for (const exercise of MOVES) for (const depth of DEPTHS) {
    const l = at('Ideal', { exercise, depth }).legs[0];
    assert.ok(l.loads.valgus <= 0.05 && l.loads.varus <= 0.05, `${exercise} ${depth}: inner ${l.loads.valgus} outer ${l.loads.varus}`);
  }
});

test('femur rotation through the rep: Ideal mildly in, caving further in, shoved out turned out (both movements)', () => {
  for (const exercise of MOVES) for (const depth of DEPTHS.filter(d => d >= 0.3)) {
    const [i, c, o] = ['Ideal', 'Knees caving', 'Knees shoved out'].map(n => at(n, { exercise, depth }).legs[0].femurRot);
    const tag = `${exercise} ${depth}: ideal ${i.toFixed(1)} caving ${c.toFixed(1)} out ${o.toFixed(1)}`;
    assert.ok(i > 1 && i < 12, `${tag}: Ideal mildly in`);
    assert.ok(c > i + 3, `${tag}: caving further in`);
    assert.ok(o < -1, `${tag}: shoved out turned out`);
  }
});

test('Weak glute medius: in the two-foot squat a milder drift than Knees caving; on one leg the pelvis drops and glute med under-works', () => {
  const W = at('Weak glute medius').legs[0], C = at('Knees caving').legs[0];
  // Knees caving now caves through the pelvis and the turned-out thigh (cave 0.7, pronation 0.35), not a collapsed arch
  // (pronation 0.8), so its knee drift sits closer to Weak glute medius than before: the margin is 1 cm, was 2.
  assert.ok(W.overBigToe < -0.01 && W.overBigToe > C.overBigToe + 0.01, `inside ${W.overBigToe} vs caving ${C.overBigToe}`);
  assert.ok(W.loads.valgus < C.loads.valgus - 0.2, `inner knee ${W.loads.valgus} vs caving ${C.loads.valgus}`);
  const p = { ...DEFAULTS, ...PRESETS['Weak glute medius'], depth: 0.65, exercise: 'Single-leg squat' };
  const S = solve(p), I = solve({ ...p, ...PRESETS.Ideal });
  assert.ok(Math.abs(S.pelvisQ.z) > Math.abs(I.pelvisQ.z) + 0.03, 'the pelvis drops on the free side');
  assert.ok(muscleState(p, S).find(s => s.m.id === 'gmed' && s.l.ls === 1).weak, 'glute med under-working');
});

test('Knees caving: knee inside the big-toe line, inside heel lost, inner-knee load up', () => {
  const I = at('Ideal'), C = at('Knees caving'), i = I.legs[0], c = C.legs[0];
  assert.ok(c.overBigToe <= -0.03, `knee ${c.overBigToe} inside the line`);
  assert.ok(C.w.heel < I.w.heel - 0.05, `heel ${C.w.heel} vs ${I.w.heel}`);
  assert.ok(c.loads.valgus > i.loads.valgus + 0.3, `inner knee ${c.loads.valgus} vs ${i.loads.valgus}`);
  assert.ok(c.femurRot > i.femurRot, 'the thigh turns in further');
  assert.ok(c.fppa > i.fppa, 'the knee angle seen from the front caves');
});

const SIX = ['knee', 'pronation', 'gluteMed', 'heel', 'big', 'little'];
test('the cave table: rows exact, Ideal at 0, linear between', () => {
  assert.deepEqual(CAVE_ROWS.map(r => r[0]), [0, 0.3, 0.7, 1.0]);
  assert.deepEqual(caveSliders(0), { knee: 0, pronation: 0.3, gluteMed: 0, heel: 0.42, big: 0.42, little: 0.16 });
  assert.deepEqual(caveSliders(0.3), { knee: -0.2, pronation: 0.05, gluteMed: 0.3, heel: 0.30, big: 0.25, little: 0.45 });
  assert.deepEqual(caveSliders(0.7), { knee: -0.4, pronation: 0.35, gluteMed: 0.5, heel: 0.28, big: 0.40, little: 0.32 });
  assert.deepEqual(caveSliders(1.0), { knee: -0.5, pronation: 0.9, gluteMed: 0.6, heel: 0.25, big: 0.55, little: 0.10 });
  assert.ok(Math.abs(caveSliders(0.5).knee - -0.3) < 1e-9); assert.ok(Math.abs(caveSliders(0.5).pronation - 0.2) < 1e-9);
  assert.deepEqual(caveSliders(2), caveSliders(1)); assert.deepEqual(caveSliders(-1), caveSliders(0));
  for (const k of SIX) assert.equal(caveSliders(0)[k], PRESETS.Ideal[k], k);
});

test('Ideal is unchanged to the digit; Knees caving is the 0.7 row on a tipped pelvis and a turned out thigh', () => {
  assert.deepEqual(PRESETS.Ideal, { pronation: 0.3, gluteMed: 0, knee: 0, heel: 0.42, big: 0.42, little: 0.16, lean: 0, hipShift: 0, hipDrop: 0, pelvisTilt: 0, femurBias: 0, cave: 0 });
  assert.deepEqual(PRESETS['Knees caving'], { ...caveSliders(0.7), pelvisTilt: 12, femurBias: 15, cave: 0.7, lean: 0, hipShift: 0, hipDrop: 0 });
  for (const [name, v] of Object.entries(PRESETS)) if (name !== 'Knees caving') { assert.equal(v.pelvisTilt, 0, name); assert.equal(v.femurBias, 0, name); assert.equal(v.cave, 0, name); }
  const P = applyCave({ ...DEFAULTS, ...PRESETS['Knees caving'] }, 1.0);
  assert.equal(P.cave, 1.0); assert.equal(P.knee, -0.5); assert.equal(P.pelvisTilt, 12);
  assert.equal(applyCave({}, 3).cave, 1);
});

test('as cave rises the knee goes further inside the line, the little toe unloads, the inner knee loads, the glutes grey', () => {
  const run = cave => { const p = applyCave({ ...DEFAULTS, ...PRESETS['Knees caving'], depth: 0.8, exercise: 'Squat' }, cave); const S = solve(p); return { p, S, l: S.legs[0] }; };
  const [a, b, c] = [0.3, 0.7, 1.0].map(run);
  assert.ok(a.l.overBigToe < -0.01, `mild: ${a.l.overBigToe}`);
  assert.ok(b.l.overBigToe < a.l.overBigToe && c.l.overBigToe < b.l.overBigToe, 'further inside each step');
  assert.ok(b.S.w.little < a.S.w.little && c.S.w.little < b.S.w.little && c.S.w.little < 0.05, 'the little toe side unloads');
  assert.ok(b.l.loads.valgus > a.l.loads.valgus && c.l.loads.valgus > b.l.loads.valgus, 'inner knee load rises');
  const gmedWeak = ({ p, S }) => muscleState(p, S).find(s => s.m.id === 'gmed' && s.l.ls === 1).weak;
  assert.equal(gmedWeak(a), false); assert.equal(gmedWeak(b), true); assert.equal(gmedWeak(c), true);
  assert.ok(c.l.femurBias === 15 && b.l.femurBias === 15, 'the bias does not fade with cave');
});

test("a link's stored sliders win over its cave value", () => {
  const P = loadState(enc({ preset: 'Knees caving', ...PRESETS['Knees caving'], knee: -0.1 }), [lower]);
  assert.equal(P.cave, 0.7); assert.equal(P.knee, -0.1);
});

test('Knees shoved out: knee outside the line, femur externally rotated, little-toe side up, rigid high arch, ankle range blocked', () => {
  const I = at('Ideal'), O = at('Knees shoved out'), i = I.legs[0], o = O.legs[0];
  assert.ok(o.overBigToe >= 0.03, `knee ${o.overBigToe} outside the line`);
  assert.ok(o.femurRot < 0 && o.femurRot < i.femurRot, `femur ${o.femurRot} vs ${i.femurRot}`);
  assert.ok(O.w.little > I.w.little + 0.1, `little ${O.w.little} vs ${I.w.little}`);
  assert.ok(PRESETS['Knees shoved out'].pronation <= 0.05, 'no pronation (rigid, high arch)');
  assert.ok(o.dorsi <= i.dorsi - 5, `dorsiflexion ${o.dorsi} vs ${i.dorsi}`);
  assert.ok(o.loads.varus > i.loads.varus + 0.3, `outer knee ${o.loads.varus} vs ${i.loads.varus}`);
  const gmax = (name, S) => muscleState({ ...DEFAULTS, ...PRESETS[name], depth: 0.65 }, S).find(s => s.m.id === 'gmax' && s.l.ls === 1).len;
  assert.ok(gmax('Knees shoved out', O) < gmax('Ideal', I), 'glute max shorter');
});

test('Weight on the toes: forefoot loaded, inside heel lost', () => {
  const I = at('Ideal'), T = at('Weight on the toes');
  assert.ok(T.w.heel < 0.15 && T.w.heel < I.w.heel - 0.2, `heel ${T.w.heel}`);
  assert.ok(T.legs[0].loads.ankle > I.legs[0].loads.ankle, 'calf / ankle load up');
});

test('old link keeps tweaked sliders', () => {
  const regions = [lower];
  const oldIdeal = { ...LEGACY_PRESETS['Ideal (tripod foot)'] };
  // Untouched 1.9 Ideal: the link meant "Ideal", so it opens the new Ideal values.
  const P = loadState(enc({ depth: 0.5, preset: 'Ideal (tripod foot)', ...oldIdeal }), regions);
  assert.equal(P.preset, 'Ideal');
  for (const k of SLIDERS) assert.equal(P[k], PRESETS.Ideal[k], k);
  assert.equal(P.depth, 0.5);
  // The coach moved one slider: everything he stored is kept, only the name changes.
  const Q = loadState(enc({ depth: 0.5, preset: 'Ideal (tripod foot)', ...oldIdeal, heel: 0.5 }), regions);
  assert.equal(Q.preset, 'Ideal');
  assert.equal(Q.heel, 0.5);
  for (const k of SLIDERS.filter(k => k !== 'heel')) assert.equal(Q[k], oldIdeal[k], k);
});

test('a hand-made old link with only the name opens that pattern with its values', () => {
  for (const [from, to] of Object.entries(PRESET_ALIASES)) {
    const P = loadState(enc({ preset: from }), [lower]);
    assert.equal(P.preset, to);
    for (const k of SLIDERS) assert.equal(P[k], PRESETS[to][k], `${from}: ${k}`);
  }
  // A partial link with one stored slider that differs from 1.9 is a tweak: kept, the rest stay as merged.
  const Q = loadState(enc({ preset: 'Foot collapse', knee: -0.5 }), [lower]);
  assert.equal(Q.preset, 'Knees caving'); assert.equal(Q.knee, -0.5);
});

test('old names open the new patterns (preset and compareTo)', () => {
  const regions = [lower];
  for (const [from, to] of Object.entries(PRESET_ALIASES)) {
    const P = loadState(enc({ preset: from, ...LEGACY_PRESETS[from], compare: true, compareTo: from }), regions);
    assert.equal(P.preset, to); assert.equal(P.compareTo, to);
    for (const k of SLIDERS) assert.equal(P[k], PRESETS[to][k], `${from}: ${k}`);
  }
  assert.equal(loadState(enc({ compareTo: 'Foot collapse' }), regions).compareTo, 'Knees caving');
  assert.equal(loadState(enc({ compareTo: 'Knees out (overdone)' }), regions).compareTo, 'Knees shoved out');
  // New names, and unknown names, are left to the usual rules.
  assert.equal(loadState(enc({ preset: 'Weak glute medius', compareTo: 'Nope' }), regions).preset, 'Weak glute medius');
  assert.equal(loadState(enc({ compareTo: 'Nope' }), regions).compareTo, 'Ideal');
});

test('lower.sanitize puts out-of-range or broken sliders back', () => {
  const P = loadState(enc({ exercise: 'Lunge', depth: 4, knee: -3, heel: 'x', toeOut: null, lean: 99, pronation: 0.4 }), [lower]);
  assert.equal(P.exercise, 'Squat'); assert.equal(P.depth, 1); assert.equal(P.knee, -1);
  assert.equal(P.heel, DEFAULTS.heel); assert.equal(P.toeOut, DEFAULTS.toeOut); assert.equal(P.lean, 25);
  assert.equal(P.pronation, 0.4);
});

test('readout and GUI say "big-toe ball and inside heel" and the big-toe line, never "tripod"', () => {
  const prevDoc = globalThis.document;
  globalThis.document = { getElementById: () => null };
  try {
    const P = { ...SHARED_DEFAULTS, ...DEFAULTS, pressure: false, compare: true, compareTo: 'Knees caving' };
    const rigA = lower.makeRig(scene), rigB = lower.makeRig(scene);
    rigA.update(lower.paramsFor(P, 'A')); rigB.update(P);
    const el = { innerHTML: '' };
    lower.renderReadout(el, P, rigA, rigB);
    const html = el.innerHTML.toLowerCase();
    for (const want of ['big-toe ball and inside heel', 'knee vs big-toe line', 'femur rotation', 'inside heel'])
      assert.ok(html.includes(want), want);
    assert.ok(!html.includes('tripod') && !html.includes('2nd-toe'), 'no tripod, no 2nd-toe line');
    assert.ok(!html.includes('nan') && !html.includes('undefined'));
    rigA.root.removeFromParent(); rigB.root.removeFromParent();
    // GUI labels: a fake lil-gui that records every name.
    const names = [];
    const ctl = { name: n => (names.push(n), ctl), onChange: () => ctl, show: () => ctl, options: () => ctl };
    const folder = { add: () => ctl, addFolder: () => folder };
    lower.buildGui({ ...folder, controllersRecursive: () => [] }, { ...P }, () => {}, { onPlay() {} });
    const all = names.join(' | ').toLowerCase();
    assert.ok(!all.includes('tripod'), all);
    for (const want of ['knee vs big-toe line', 'big-toe line + knee marker', 'inside heel', 'pelvis tilt', 'thigh starts turned out', 'knee cave']) assert.ok(all.includes(want), all);
  } finally { globalThis.document = prevDoc; }
});

// ---------- which readings moved from 1.9 (the list goes into the CHANGELOG) ---------------------------------------
// Each 1.9 pattern on the Phase 1 grid (both movements, depths 0 / .3 / .65 / 1) against the pattern an old link with
// that name now opens. Readings are the readout's, for the left leg; the biggest change over the grid is reported.
const OLD_VALUES = { ...LEGACY_PRESETS,
  'Weak glute medius':  { pronation: 0.2, gluteMed: 0.9, knee: 0,   heel: 0.40, big: 0.40, little: 0.20, lean: 0 },
  'Weight on the toes': { pronation: 0.2, gluteMed: 0,   knee: 0.1, heel: 0.08, big: 0.55, little: 0.37, lean: -6 } };
const READINGS = [
  ['knee bend (deg)', S => S.legs[0].kneeFlex, 0.1], ['hip bend (deg)', S => S.legs[0].hipFlex, 0.1],
  ['ankle dorsiflexion (deg)', S => S.legs[0].dorsi, 0.1],
  ['knee vs 2nd-toe line (cm)', S => S.legs[0].overToe * 100, 0.1], ['knee vs ground-force line (cm)', S => S.legs[0].kneeOffset * 100, 0.1],
  ...['heel', 'big', 'little', 'arch'].map(k => [`pressure ${k} (%)`, S => S.w[k] * 100, 0.5]),
  ...['valgus', 'varus', 'quad', 'hipExt', 'hipAbd', 'ankle'].map(k => [`load ${k} (%)`, S => S.legs[0].loads[k] * 100, 0.5]),
];
export function movedReadings() {
  const moved = {};
  for (const { params, S: S0 } of old.cases.slice(0, 40)) {
    const name = Object.keys(OLD_VALUES).find(n => SLIDERS.every(k => params[k] === OLD_VALUES[n][k]));
    assert.ok(name, 'every 1.9 grid case is one of the 1.9 patterns');
    const to = PRESET_ALIASES[name] || name, key = to === name ? name : `${name} -> ${to}`;
    const S1 = viaJson(solve({ ...params, ...PRESETS[to] }));
    for (const [reading, get, tol] of READINGS) {
      const d = get(S1) - get(S0);
      if (Math.abs(d) > tol && Math.abs(d) > Math.abs(moved[key]?.[reading] || 0)) (moved[key] ||= {})[reading] = d;
    }
  }
  return moved;
}

test('which readings moved from 1.9, per pattern (CHANGELOG list)', t => {
  const moved = movedReadings();
  for (const [k, v] of Object.entries(moved))
    t.diagnostic(`${k}: ${Object.entries(v).map(([r, d]) => `${r} ${d > 0 ? '+' : ''}${d.toFixed(1)}`).join(', ')}`);
  // Every 1.9 pattern moves: the knee is placed against the big-toe line now (Ideal: over it, about 5 cm further in
  // than 1.9's "outside the 2nd toe"), and the heel point is the inside heel. The two patterns that kept their name
  // and values keep their foot pressure.
  assert.deepEqual(Object.keys(moved).sort(), ['Foot collapse -> Knees caving', 'Ideal (tripod foot) -> Ideal',
    'Knees out (overdone) -> Knees shoved out', 'Weak glute medius', 'Weight on the toes']);
  for (const k of ['Weak glute medius', 'Weight on the toes'])
    assert.deepEqual(Object.keys(moved[k]).filter(r => r.startsWith('pressure')), [], `${k}: foot pressure unchanged`);
});
