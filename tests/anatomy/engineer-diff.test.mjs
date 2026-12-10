// tests/anatomy/engineer-diff.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { differences, idealReadsFrom, highlightKey } from '../../tools/body-engineer/diff.js';
import { solveUpper, U_DEFAULTS } from '../../tools/anatomy-studio/upper/model.js';
import { DEFAULTS, PRESETS } from '../../tools/anatomy-studio/lower/model.js';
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
