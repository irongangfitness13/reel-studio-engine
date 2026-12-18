// tests/anatomy/engineer-diff.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { differences, idealReadsFrom, highlightKey } from '../../tools/body-engineer/diff.js';
import { solveUpper, U_DEFAULTS } from '../../tools/anatomy-studio/upper/model.js';
import { DEFAULTS, PRESETS, FOOT_PTS } from '../../tools/anatomy-studio/lower/model.js';
const TH = { knee_vs_toe_line: 1.5, trunk_angle: 5, load_over_midfoot: 4, heel_lift: 1 };
const ideal = idealReadsFrom(solveUpper({ ...U_DEFAULTS, ...DEFAULTS, ...PRESETS.Ideal, uPosition: 'Goblet', uPhase: 1, uDepthMax: 0.7 }));
test('a caving knee and a collapsing trunk light their segments; a near miss does not', () => {
  const client = { knee_vs_toe_line: { left: { value: -4 }, right: { value: ideal.knee_vs_toe_line.left.value + 1.0 } },
                   trunk_angle: { value: ideal.trunk_angle.value + 12 }, heel_lift: { left: { value: 0.4 }, right: { value: 0.2 } } };
  const d = differences(TH, client, ideal);
  assert.deepEqual(d.map(x => x.segment).sort(), ['shin-left', 'trunk']);
  assert.ok(d.find(x => x.segment === 'shin-left').delta < -2);
});
test('restrictionMovesIdealNotDifferences', () => {
  const blocked = idealReadsFrom(solveUpper({ ...U_DEFAULTS, ...DEFAULTS, ...PRESETS.Ideal, uPosition: 'Goblet', uPhase: 1, uDepthMax: 0.7, lean: 12 }));
  assert.ok(blocked.trunk_angle.value > ideal.trunk_angle.value + 5, 'the Ideal leans more with a blocked ankle');
  const client = { trunk_angle: { value: blocked.trunk_angle.value + 1 } };
  assert.deepEqual(differences(TH, client, blocked), [], 'a client matching their own Ideal shows no difference');
});
test('highlightKey: same lit set and solve match in any order; either changing changes it', () => {
  assert.equal(highlightKey(['trunk', 'shin-left'], 3), highlightKey(new Set(['shin-left', 'trunk']), 3));
  assert.notEqual(highlightKey(['trunk'], 3), highlightKey(['trunk'], 4));
  assert.notEqual(highlightKey(['trunk'], 3), highlightKey([], 3));
});
test('an Ideal suggestion for a leaning client keeps the preset lean, so the trunk lights', () => {
  // review.suggestion.studio for "Ideal" (reel_engine/body/cards/squat.py studio_settings): the preset's lean, not the client's
  const studio = { uPosition: 'Goblet', preset: 'Ideal', ...PRESETS.Ideal, uDepthMax: 0.7 };
  assert.equal(studio.lean, PRESETS.Ideal.lean);
  const idealNow = idealReadsFrom(solveUpper({ ...U_DEFAULTS, ...DEFAULTS, ...studio, uPhase: 1 }));
  const client = { trunk_angle: { value: idealNow.trunk_angle.value + 15 } };
  assert.deepEqual(differences(TH, client, idealNow).map(x => x.segment), ['trunk']);
  // the old behaviour (lean copied from the client) cancelled it out
  const mirrored = idealReadsFrom(solveUpper({ ...U_DEFAULTS, ...DEFAULTS, ...studio, lean: 15, uPhase: 1 }));
  assert.ok(Math.abs(client.trunk_angle.value - mirrored.trunk_angle.value) < Math.abs(client.trunk_angle.value - idealNow.trunk_angle.value));
});

test('idealReadsFrom gives the centre of mass over the midfoot in cm', () => {
  const US = solveUpper({ ...U_DEFAULTS, ...DEFAULTS, ...PRESETS.Ideal, uPosition: 'Goblet', uLoad: 0, uPhase: 1, uDepthMax: 0.7 });
  const r = idealReadsFrom(US);
  assert.ok(Number.isFinite(r.com_over_midfoot.value));
  // The engine's midfoot: per foot the mean of the ankle and the toe tip (squat.py _com_over_midfoot). The Studio's
  // comFwd measures from its own midfoot (foot frame [0, 0, 0.05]), so the read is comFwd less the gap between the two.
  const mean = f => US.lower.sides.reduce((s, side) => s + f(side), 0) / US.lower.sides.length;
  const engineMid = mean(f => (f.ankle.z + f.toWorld(FOOT_PTS.bigToeTip).z) / 2), studioMid = mean(f => f.toWorld([0, 0, 0.05]).z);
  assert.ok((engineMid - studioMid) * 100 > 1, `the two midfoot points are ${((engineMid - studioMid) * 100).toFixed(1)} cm apart`);
  assert.ok(Math.abs(r.com_over_midfoot.value - (US.angles.comFwd - (engineMid - studioMid)) * 100) < 0.5);
  const d = differences({ com_over_midfoot: 5.08 }, { com_over_midfoot: { value: r.com_over_midfoot.value + 10 } }, r);
  assert.deepEqual(d.map(x => [x.read, x.segment]), [['com_over_midfoot', 'trunk']]);
});
