// The Lower solver reading the coach's reference (curves over depth from his filmed goblet squat). With no reference
// the solver is the built-in figure, to the digit; with one, depth 1.0 is the coach's own bottom and his fit
// reproduces it. The test reference is the fixture built from the 12/10 session (tests/body/fixtures/README.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { roundAll } from './serialize.mjs';
import { solve, DEFAULTS, PRESETS, referenceFor, idealDepth, idealSourceLine, idealSourceValue, L1, L2, ANKLE_H }
  from '../../tools/anatomy-studio/lower/model.js';
import { GOBLET_REFERENCE } from '../../tools/anatomy-studio/lower/reference.js';
import { curveAt } from '../../tools/anatomy-studio/lower/curves.js';
import { fitFromJson, applyFit, resetFit } from '../../tools/anatomy-studio/core/fit.js';
import { U_DEFAULTS, solveUpper } from '../../tools/anatomy-studio/upper/model.js';
import { DEFAULTS as LOWER_DEFAULTS } from '../../tools/anatomy-studio/lower/model.js';

const viaJson = v => JSON.parse(JSON.stringify(roundAll(v)));
const read = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');
const REF = JSON.parse(read('../body/fixtures/goblet-reference.json'));
const fixture = JSON.parse(read('./fixtures/lower-solve-1.10.json'));
const DEG = Math.PI / 180;

// The coach's own body: his height, his thigh and shank from the reference, the rest scaled.
const h = REF.source.height_m;
const COACH = fitFromJson({ height_m: h, segments_m: { thigh: REF.legs.thigh * h, shank: REF.legs.shank * h,
  torso: 0.33 * h, upper_arm: 0.17 * h, forearm: 0.12 * h } });
const withCoach = fn => { applyFit(COACH); try { return fn(); } finally { resetFit(); } };

const squat = (extra) => solve({ ...DEFAULTS, ...PRESETS.Ideal, exercise: 'Squat', ...extra });
const trunkLean = S => Math.atan2(S.trunkDir.z, S.trunkDir.y) / DEG;
// What a side camera sees: the shin's tilt forward of vertical.
const shinSide = l => Math.atan2(l.knee.z - l.ankle.z, l.knee.y - l.ankle.y) / DEG;

test('reference off is byte-identical', () => {
  assert.equal(GOBLET_REFERENCE, null, 'no reference ships in this change');
  assert.ok(fixture.cases.length > 0);
  for (const { params, S } of fixture.cases) {
    const off = solve({ ...params, reference: null });
    assert.deepEqual(viaJson(off), S);
    assert.deepEqual(viaJson(solve(params)), S);
    assert.equal(off.reference, undefined, 'the result object keeps its keys');
  }
});

test("the coach's fit at depth 1 reproduces his bottom", () => withCoach(() => {
  const S = squat({ depth: 1, reference: REF });
  const trunkErr = trunkLean(S) - REF.curves.trunk_lean_deg[10], shinErr = shinSide(S.legs[0]) - REF.curves.shin_deg[10];
  assert.ok(Math.abs(trunkErr) <= 1, `trunk ${trunkLean(S)} vs ${REF.curves.trunk_lean_deg[10]}`);
  assert.ok(Math.abs(shinErr) <= 1.5, `shin ${shinSide(S.legs[0])} vs ${REF.curves.shin_deg[10]}`);
  assert.ok(Math.abs(S.pelvis.y - (ANKLE_H + L1 + L2 - 0.012 - REF.coach_bottom * (L1 + L2))) < 1e-6);
  assert.equal(S.refClamped, false);
  assert.equal(S.reference, true);
}));

test("past the coach's bottom the curves extend and stop at 1.25", () => withCoach(() => {
  const at1 = squat({ depth: 1, reference: REF }), at11 = squat({ depth: 1.1, reference: REF });
  const drop = REF.curves.hip_drop;
  assert.ok(Math.abs((at1.pelvis.y - at11.pelvis.y) - (curveAt(drop, 1.1) - drop[10]) * (L1 + L2)) < 1e-9);
  assert.ok(at11.pelvis.y < at1.pelvis.y);
  const at125 = squat({ depth: 1.25, reference: REF });
  assert.deepEqual(viaJson(squat({ depth: 1.5, reference: REF })), viaJson(at125));
  assert.ok(at125.pelvis.y > 0);
}));

test('fault presets still move the figure the same way', () => withCoach(() => {
  const sign = v => (Math.abs(v) < 1e-9 ? 0 : Math.sign(v));
  const read2 = (name, reference) => {
    const S = squat({ ...PRESETS[name], depth: 0.65, reference });
    return { lean: trunkLean(S), knee: S.legs[0].overToe };
  };
  for (const reference of [null, REF]) {
    const ideal = read2('Ideal', reference);
    assert.ok(read2('Weight on the toes', reference).lean < ideal.lean, 'weight on the toes: less lean');
    assert.ok(read2('Knees shoved out', reference).lean > ideal.lean, 'knees shoved out: more lean');
    assert.ok(read2('Knees shoved out', reference).knee > ideal.knee, 'knees shoved out: knee further out');
    assert.ok(read2('Knees caving', reference).knee < ideal.knee, 'knees caving: knee further in');
  }
  const offIdeal = read2('Ideal', null), onIdeal = read2('Ideal', REF);
  for (const name of ['Weight on the toes', 'Knees shoved out', 'Knees caving']) {
    const off = read2(name, null), on = read2(name, REF);
    assert.equal(sign(on.lean - onIdeal.lean), sign(off.lean - offIdeal.lean), `${name}: trunk lean`);
    assert.equal(sign(on.knee - onIdeal.knee), sign(off.knee - offIdeal.knee), `${name}: knee across the foot`);
  }
}));

test('referenceFor', () => {
  assert.equal(referenceFor({ exercise: 'Squat' }), GOBLET_REFERENCE);
  assert.equal(referenceFor({ exercise: 'Single-leg squat' }), null);
  assert.equal(referenceFor({ exercise: 'Squat', reference: null }), null);
  assert.equal(referenceFor({ exercise: 'Squat', reference: REF }), REF);
  assert.equal(idealDepth(), 0.85);
});

test("solveGoblet lets a client go past the coach's bottom", () => {
  const goblet = extra => solveUpper({ ...U_DEFAULTS, ...LOWER_DEFAULTS, uPosition: 'Goblet', uPhase: 1, ...extra });
  assert.ok(goblet({ uDepthMax: 1.2, reference: REF }).lower.pelvis.y < goblet({ uDepthMax: 1, reference: REF }).lower.pelvis.y);
  assert.deepEqual(viaJson(goblet({ uDepthMax: 1.2, reference: null })), viaJson(goblet({ uDepthMax: 1, reference: null })));
});

test('the ghost constants come from idealDepth', () => {
  for (const file of ['ideal.js', 'panel.js']) {
    const src = read(`../../tools/body-engineer/${file}`);
    assert.match(src, /idealDepth\(\)/, file);
    assert.doesNotMatch(src, /STUDIO_DEPTH = 0\.85/, file);
  }
});

test('the readout line names the Ideal\'s source in plain words', () => {
  const line = idealSourceLine();
  assert.equal(line, GOBLET_REFERENCE ? `Ideal: coach reference, ${GOBLET_REFERENCE.made}` : 'Ideal: built-in figure');
  assert.equal(line, 'Ideal: built-in figure');            // this change ships no reference
  assert.doesNotMatch(line, /[\u2013\u2014]|\s-\s|--/);   // no dash as punctuation (the hyphen in built-in is a compound)
  assert.doesNotMatch(line, /measured|inferred|confirmed/i);
});

test('both readouts show the Ideal row only where the reference applies', () => {
  assert.equal(idealSourceLine(), `Ideal: ${idealSourceValue()}`);
  // The readouts need a live rig and DOM, so the gate is pinned in source: the row sits inside the condition.
  const lower = read('../../tools/anatomy-studio/lower/rig.js'), upper = read('../../tools/anatomy-studio/upper/rig.js');
  for (const src of [lower, upper]) assert.match(src, /import\s*\{[^}]*\bidealSourceValue\b[^}]*\}\s*from/);
  assert.match(lower, /P\.exercise === 'Squat' \? `[^`]*idealSourceValue\(\)/);
  assert.match(upper, /gob \? \[\['Ideal', idealSourceValue\(\)\]\]/);
});

test('the reference stands upright at depth 0, with the built-in figure\'s pelvis', () => withCoach(() => {
  const S = squat({ depth: 0, reference: REF }), B = squat({ depth: 0, reference: null });
  assert.equal(S.refClamped, false);
  assert.ok(Math.abs(trunkLean(S)) < 10, `trunk ${trunkLean(S)}`);
  // Where the coach's own standing read puts his hips: hip_back[0] leg lengths behind the ankles (negative, ahead).
  const own = S.legs[0].ankle.z - REF.curves.hip_back[0] * (L1 + L2);
  assert.ok(Math.abs(S.pelvis.z - own) <= 0.03, `pelvis z ${S.pelvis.z} vs his standing read ${own}`);
  // The built-in figure stands on a 10 deg shin (its hip sits 0.012 m under a straight leg); the coach's standing
  // shin is about 7 deg, which leaves his pelvis about 4.5 cm behind the built-in's. 0.05, not 0.03: the gap is
  // his standing shin, not a solver error (the 12/10 fixture before the standing seed put it 14 cm off, clamped).
  assert.ok(Math.abs(S.pelvis.z - B.pelvis.z) <= 0.05, `pelvis z ${S.pelvis.z} vs built-in ${B.pelvis.z}`);
}));

test('a plan the solver cannot meet says so', () => withCoach(() => {
  const huge = structuredClone(REF);
  huge.curves.hip_drop[10] = 1.5;
  assert.equal(squat({ depth: 1, reference: huge }).refClamped, true);
}));
