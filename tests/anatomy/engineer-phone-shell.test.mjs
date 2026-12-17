import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { DEFAULTS, PRESETS, CAVE_ROWS, solve, muscleState, presetsFor } from '../../tools/anatomy-studio/lower/model.js';
import { STORIES, figureFor } from '../../tools/anatomy-studio/stories/goblet-squat.js';
import { chipsFor, storyFor, selectPattern, stepFigure, highlightFor, readLines, figureLabels, GLUTES } from '../../tools/engineer/shell.js';
import { inches } from '../../tools/engineer/units.js';
register('./scene-stub-resolver.mjs', import.meta.url);
const { lower } = await import('../../tools/anatomy-studio/lower/region.js');
const { upper } = await import('../../tools/anatomy-studio/upper/region.js');
const { loadState } = await import('../../tools/anatomy-studio/core/state.js');
const { GLUTES: RIG_GLUTES } = await import('../../tools/anatomy-studio/lower/rig.js');
const story = STORIES['Knees caving'];
const P0 = () => loadState('', [lower, upper]);
const BAN = ['-', '–', '—', 'tripod', 'measured', 'inferred', 'confirmed', 'fixed', 'cured', 'healed', 'pain free'];

test('chips and stories follow the region and the movement', () => {
  const P = P0();
  assert.deepEqual(chipsFor(lower, P), presetsFor('Squat'));
  assert.equal(storyFor(lower, P), null);                                   // Ideal
  assert.equal(storyFor(lower, { ...P, preset: 'Knees caving' }), story);
  assert.equal(storyFor(lower, { ...P, preset: 'Knees caving', exercise: 'Single-leg squat' }), null);
  assert.equal(storyFor(upper, { ...P, region: 'Upper', preset: 'Knees caving' }), null);
  assert.ok(Array.isArray(chipsFor(upper, P)) && chipsFor(upper, P).length >= 2 && chipsFor(upper, P).includes('Ideal'));
  assert.deepEqual(GLUTES, RIG_GLUTES);
});

test('a chip tap mid story: new preset, depth kept, story and highlight gone, compare kept', () => {
  const P = { ...stepFigure({ ...P0(), compare: true, stance: 0.15 }, story[2]), compare: true };
  const Q = selectPattern(P, lower, 'Ideal');
  assert.notEqual(Q, P);
  assert.equal(Q.preset, 'Ideal'); assert.equal(Q.knee, 0); assert.equal(Q.cave, 0); assert.equal(Q.depth, 0.8);
  assert.equal(Q.compare, true); assert.equal(Q.stance, 0.15);
  assert.equal(storyFor(lower, Q), null); assert.deepEqual(highlightFor(storyFor(lower, Q)?.[0] ?? null), []);
  assert.deepEqual(highlightFor(story[2]), ['knee']);
});

test('stepFigure: the step\'s values over the preset, the coach\'s stance kept, a legacy link reset', () => {
  const P = { ...P0(), stance: 0.14, toeOut: 20, compare: true, playing: true };
  const s1 = stepFigure(P, story[0]);
  assert.equal(s1.preset, 'Knees caving'); assert.equal(s1.pelvisTilt, 12); assert.equal(s1.femurBias, 15);
  assert.equal(s1.depth, 0); assert.equal(s1.cave, 0); assert.equal(s1.knee, 0); assert.equal(s1.pronation, 0.3);
  assert.equal(s1.stance, 0.14); assert.equal(s1.toeOut, 20); assert.equal(s1.compare, true); assert.equal(s1.playing, true);
  const s3 = stepFigure(P, story[2]);
  assert.equal(s3.depth, 0.8); assert.equal(s3.cave, 0.7); assert.equal(s3.knee, CAVE_ROWS.find(r => r[0] === 0.7)[1].knee);
  assert.equal(stepFigure(P, story[4]).playing, false);
  const legacy = loadState('#' + encodeURIComponent(JSON.stringify({ preset: 'Knees caving', pronation: 0.8, knee: -0.3, gluteMed: 0.2 })), [lower, upper]);
  assert.equal(legacy.preset, 'Knees caving'); assert.equal(legacy.pronation, 0.8);
  const back = stepFigure(legacy, story[0]);
  assert.equal(back.pronation, 0.3); assert.equal(back.knee, 0); assert.equal(back.pelvisTilt, 12);
  assert.notEqual(back, legacy);
});

test('read lines in client units, labelled, no banned words', () => {
  const lines = story.map(s => { const f = figureFor(s); const S = solve(f); return readLines(s, S, muscleState(f, S)); });
  assert.deepEqual(lines[0], []); assert.deepEqual(lines[3], []);
  assert.deepEqual(lines[1], [{ kind: 'text', label: 'Thigh starts turned out', value: '15°' }]);
  const S3 = solve(figureFor(story[2]));
  assert.deepEqual(lines[2], [{ kind: 'text', label: 'Knee against the big toe line', value: `${inches(-S3.legs[0].overBigToe)} inside` }]);
  assert.equal(lines[4].length, 3);
  assert.equal(lines[4][0].kind, 'bar'); assert.equal(lines[4][0].label, 'Inner knee stress, what the position asks'); assert.equal(lines[4][0].hot, true);
  assert.ok(typeof lines[4][0].value === 'number' && lines[4][0].value > 0);
  assert.equal(lines[4][1].label, 'Hip extensors, what the position asks'); assert.equal(typeof lines[4][1].value, 'number');
  assert.deepEqual(lines[4][2], { kind: 'text', label: 'Glutes, what the muscle can give', value: 'under working, shown grey' });
  for (const L of lines) for (const l of L) for (const s of [l.label, String(l.value)]) for (const b of BAN) assert.ok(!s.toLowerCase().includes(b), `${s}: ${b}`);
});

test('figure labels are the pattern names', () => {
  const P = { ...P0(), preset: 'Knees caving', compareTo: 'Ideal' };
  assert.deepEqual(figureLabels(lower, P), { left: 'Ideal', right: 'Knees caving' });
  assert.deepEqual(figureLabels(upper, { ...P, uPreset: 'Ideal', uCompareTo: 'Ideal' }), { left: 'Ideal', right: 'Ideal' });
});
