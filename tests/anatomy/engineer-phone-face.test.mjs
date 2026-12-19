// tests/anatomy/engineer-phone-face.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { caveSliders, PRESETS } from '../../tools/anatomy-studio/lower/model.js';
import { STORIES } from '../../tools/anatomy-studio/stories/goblet-squat.js';
import { studioFor } from '../../tools/engineer/breakdown-logic.js';
import { CARD_COPY } from '../../tools/engineer/card-copy.js';
import { fill } from '../../tools/engineer/units.js';
import { TAGS, LEGEND, OLD_REVIEW_NOTE, copyFor, clientPattern, faceNote, faceLayout, clientBlock, measuredLine, whyCard, faceStory, storyPaneSettings, storyPhase } from '../../tools/engineer/client-face-logic.js';
const fx = n => JSON.parse(readFileSync(new URL(`../body/fixtures/${n}.review.json`, import.meta.url), 'utf8'));
const BAN = ['-', '–', '—', 'tripod', 'measured', 'inferred', 'confirmed', 'fixed', 'cured', 'healed', 'pain free', 'cm', 'kg'];
const front = fx('goblet-front'), side = fx('goblet-side');
const copy = copyFor(front);

test('copyFor resolves the card through its alias', () => {
  assert.equal(copyFor(front), CARD_COPY.squat);                     // exercise "goblet-squat"
  assert.equal(copyFor({ exercise: 'deadlift' }), null);
});
test('clientPattern: the active chip when the client\'s body can show it, else the suggested pattern', () => {
  assert.equal(clientPattern(front, front.suggestion.pattern), front.suggestion.pattern);
  assert.equal(clientPattern(front, 'Ideal'), front.suggestion.pattern);                // Ideal is never "You"
  assert.equal(clientPattern(front, 'Knees caving'), front.suggestion.pattern);         // an old review: no studios
  assert.equal(faceNote(front, 'Knees caving'), OLD_REVIEW_NOTE);
  assert.equal(faceNote(front, 'Ideal'), ''); assert.equal(faceNote(front, front.suggestion.pattern), '');
  const rv = JSON.parse(JSON.stringify(front));
  rv.suggestion.studios = { 'Knees caving': { preset: 'Knees caving', pelvisTilt: 17 } };
  assert.equal(clientPattern(rv, 'Knees caving'), 'Knees caving'); assert.equal(faceNote(rv, 'Knees caving'), '');
  const ideal = JSON.parse(JSON.stringify(front)); ideal.suggestion.pattern = 'Ideal';
  assert.equal(clientPattern(ideal, 'Ideal'), 'Ideal');
  for (const w of BAN) assert.ok(!OLD_REVIEW_NOTE.includes(w), w);
});
test('faceLayout: the Anatomy panes with a Studio figure, else Beside', () => {
  assert.equal(faceLayout(true), 'anatomy'); assert.equal(faceLayout(false), 'beside');
});
test('clientBlock: headline, one cue and the feel check; the Ideal is the good spot line with no Why', () => {
  const b = clientBlock(copy, 'Knees caving');
  assert.equal(b.headline, copy.cues['Knees caving'].headline);
  assert.deepEqual(b.lines, [copy.cues['Knees caving'].fix[0], copy.cues['Knees caving'].feel]); assert.equal(b.why, true);
  const noFeel = { cues: { X: { ...copy.cues['Knees caving'], feel: '' } } };
  assert.deepEqual(clientBlock(noFeel, 'X').lines, [copy.cues['Knees caving'].fix[0]]);     // no empty line
  const i = clientBlock(copy, 'Ideal');
  assert.deepEqual(i.lines, [copy.cues.Ideal.also]); assert.equal(i.why, false);
});
test('measuredLine follows the lesson video: the worst rep in the fault direction, over the band, else nothing', () => {
  const rv = JSON.parse(JSON.stringify(side));
  rv.reads.per_rep = [{ rib_tilt: { worst: 3, worst_back: -7.2, unit: 'deg', tag: 'measured' } }, { rib_tilt: { worst: 9.4, worst_back: -2, unit: 'deg', tag: 'measured' } }];
  assert.equal(measuredLine(rv, copy, 'Rib cage flares back'), 'Rib cage flares 7° back. Your low back is arching to hold the bell up.');
  rv.reads.per_rep = [{ rib_tilt: { worst: 9, worst_back: 7.2, unit: 'deg', tag: 'measured' } }];                  // points forward: wrong way
  assert.equal(measuredLine(rv, copy, 'Rib cage flares back'), null);
  rv.reads.per_rep = [{ rib_tilt: { worst: -5, worst_back: -5.9, unit: 'deg', tag: 'measured' } }];                 // under the 6.0 band
  assert.equal(measuredLine(rv, copy, 'Rib cage flares back'), null);
  const knees = JSON.parse(JSON.stringify(front));
  knees.reads.per_rep = [{ knee_vs_toe_line: { left: { worst: -2.1, unit: 'cm', tag: 'measured' }, right: { worst: 0.5, unit: 'cm', tag: 'measured' } } }];
  assert.equal(measuredLine(knees, copy, 'Knees caving'), 'Knee caves 1 in inside the toe line. Your arch and the inside of the knee take it.');
  assert.equal(measuredLine(knees, copy, 'Knees shoved out'), null);                                               // 0.5 is under 1.5
  const tuck = JSON.parse(JSON.stringify(side));                                                                   // the lesson's 0.5 default band
  tuck.reads.per_rep = [{ bottom_tuck: { worst: 1.0, unit: '', tag: 'measured' } }];
  assert.equal(measuredLine(tuck, copy, 'Pelvis tucks at the bottom'), fill(copy.cues['Pelvis tucks at the bottom'].freeze.bottom_tuck, 1.0, ''));
  tuck.reads.per_rep = [{ bottom_tuck: { worst: 0.4, unit: '', tag: 'measured' } }];
  assert.equal(measuredLine(tuck, copy, 'Pelvis tucks at the bottom'), null);
  assert.equal(measuredLine(front, copy, 'Ideal'), null);                                                          // no evidence read
  for (const p of Object.keys(copy.cues)) for (const rv2 of [front, side]) { const l = measuredLine(rv2, copy, p); assert.ok(l === null || typeof l === 'string'); }
});
test('every line the client could read passes the copy rules, under 140 characters', () => {
  const lines = [LEGEND, OLD_REVIEW_NOTE, TAGS.you, TAGS.goal];
  for (const p of Object.keys(copy.cues)) {
    const b = clientBlock(copy, p); lines.push(b.headline, ...b.lines);
    for (const rv of [front, side]) lines.push(...whyCard(rv, copy, p).lines);
  }
  for (const s of lines) { for (const w of BAN) assert.ok(!s.toLowerCase().includes(w), `${w} in ${s}`); assert.ok(s.length < 140, s); assert.ok(!/\d\s?(cm|kg|mm)\b/.test(s), s); }
});
test('faceStory: the Studio story behind the pattern\'s preset, only with a Studio figure and never for the Ideal', () => {
  assert.equal(faceStory(front, 'Knees caving', true), STORIES['Knees caving']);
  assert.equal(faceStory(front, 'Rib cage flares back', true), null);     // drawn as Ideal: no story
  assert.equal(faceStory(front, 'Knees caving', false), null);
  assert.equal(faceStory(front, 'Ideal', true), null);
});
test('a story step poses the client\'s own figure: their pelvis and thigh stay, only the cave table moves', () => {
  const rv = JSON.parse(JSON.stringify(front));
  rv.suggestion.studios = { 'Knees caving': { ...PRESETS['Knees caving'], preset: 'Knees caving', pelvisTilt: 17, femurBias: 15, cave: 0.4, uDepthMax: 0.9, stance: 0.2 } };
  const story = STORIES['Knees caving'];
  const s0 = storyPaneSettings(rv, 'Knees caving', story[0]), s4 = storyPaneSettings(rv, 'Knees caving', story[4]);
  assert.equal(s0.pelvisTilt, 17); assert.equal(s4.pelvisTilt, 17); assert.equal(s0.femurBias, 15); assert.equal(s0.uDepthMax, 0.9);
  assert.equal(s0.cave, 0); assert.equal(s0.knee, caveSliders(0).knee); assert.equal(s4.cave, 1); assert.equal(s4.knee, caveSliders(1).knee); assert.equal(s4.pronation, caveSliders(1).pronation);
  assert.equal(studioFor(rv, 'Knees caving').cave, 0.4, 'the review is untouched');
  assert.deepEqual(story.map(storyPhase), [0, 0.4, 0.8, 0.8, 0.8]);
});
