import test from 'node:test';
import assert from 'node:assert/strict';
import { STORIES, HIGHLIGHTS, READ_IDS, figureFor } from '../../tools/anatomy-studio/stories/goblet-squat.js';
import { DEFAULTS, PRESETS, solve, muscleState } from '../../tools/anatomy-studio/lower/model.js';

const SQUAT = ['Ideal', 'Knees caving', 'Knees shoved out', 'Weight on the toes', 'Weak glute medius'];
const story = STORIES['Knees caving'];

test('one entry per squat pattern; only Knees caving has steps', () => {
  assert.deepEqual(Object.keys(STORIES), SQUAT);
  for (const n of SQUAT) if (n !== 'Knees caving') assert.equal(STORIES[n], null);
  assert.equal(story.length, 5);
  assert.deepEqual(story.map(s => s.title), ['Pelvis tipped forward', 'No inward turn left', 'The knee caves to make room',
    'The shin cannot rotate, so the foot stays on its outside edge', 'The bill']);
});

test('every step names only model keys, highlights and reads that exist', () => {
  for (const s of story) {
    for (const k of Object.keys(s.figure)) assert.ok(k === 'preset' || Object.hasOwn(DEFAULTS, k), `${s.title}: ${k}`);
    assert.ok(Object.hasOwn(PRESETS, s.figure.preset));
    assert.ok(s.highlight.length > 0); for (const h of s.highlight) assert.ok(HIGHLIGHTS.includes(h), h);
    for (const r of s.read || []) assert.ok(READ_IDS.includes(r), r);
    assert.equal(typeof s.play, 'boolean');
  }
  assert.deepEqual(story.map(s => s.play), [true, true, true, true, false]);
  assert.deepEqual(story.map(s => [s.figure.depth, s.figure.cave]), [[0, 0], [0.4, 0.3], [0.8, 0.7], [0.8, 0.7], [0.8, 1.0]]);
});

test('the copy has no dash, no tripod, no claim words', () => {
  for (const s of story) for (const text of [s.title, s.line, ...(s.notes || [])]) {
    for (const d of ['-', '–', '—']) assert.ok(!text.includes(d), `${s.title}: ${text}`);
    for (const w of ['tripod', 'measured', 'inferred', 'confirmed', 'fixed', 'cured', 'healed', 'pain free']) assert.ok(!text.toLowerCase().includes(w), w);
  }
  assert.ok(story[3].line.includes('big toe ball and inside heel'));
});

test('figureFor builds a solvable figure that follows the chain', () => {
  const S = story.map(s => solve(figureFor(s)));
  for (const s of S) for (const v of [...s.pelvis.toArray(), ...s.legs[0].knee.toArray()]) assert.ok(Number.isFinite(v));
  const P0 = figureFor(story[0]);
  assert.equal(P0.pelvisTilt, 12); assert.equal(P0.femurBias, 15); assert.equal(P0.knee, 0); assert.equal(P0.depth, 0);
  assert.ok(S[2].legs[0].overBigToe < S[1].legs[0].overBigToe && S[4].legs[0].overBigToe < S[2].legs[0].overBigToe);
  assert.ok(muscleState(figureFor(story[4]), S[4]).find(m => m.m.id === 'gmed' && m.l.ls === 1).weak, 'the bill: glute med under working');
});
