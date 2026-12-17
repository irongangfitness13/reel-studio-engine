// tests/anatomy/engineer-phone-breakdown.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PRESETS } from '../../tools/anatomy-studio/lower/model.js';
import { READ_LABELS, summaryLines, warningLines, patternChoices, patternSummary, studioFor, handover, studioHash, sessionPattern } from '../../tools/engineer/breakdown-logic.js';
const fx = n => JSON.parse(readFileSync(new URL(`../body/fixtures/${n}.review.json`, import.meta.url), 'utf8'));
const front = fx('goblet-front'), side = fx('goblet-side-roll5');
const fit = { height_m: 1.88, segments_m: { thigh: 0.46, shank: 0.46, ankle: 0.07, torso: 0.56 }, stance_half_m: 0.2, toe_out_deg: 12 };
const BAN = ['-', '–', '—', 'tripod', 'measured', 'inferred', 'confirmed', 'fixed', 'cured', 'healed', 'pain free', 'cm', 'kg'];

test('every read id the card knows has a plain label', () => {
  const py = readFileSync(new URL('../../reel_engine/body/cards/goblet_squat.py', import.meta.url), 'utf8');
  for (const [, id] of py.matchAll(/_read\("([a-z_]+)"/g)) assert.ok(READ_LABELS[id], id);
  for (const l of Object.values(READ_LABELS)) for (const w of BAN) assert.ok(!l.includes(w), l);
});
test('summaryLines: client units, labels, sides, about for inferred', () => {
  const lines = summaryLines(front);
  const by = Object.fromEntries(lines.map(l => [l.label, l.value]));
  assert.equal(by['Pelvis drops to one side'], '5°');
  assert.match(by['Knee against the big toe line'], /^Left: .* in, right: .* in$/);
  assert.match(by['Rib cage turns'], /^about \d+°$/);
  for (const l of lines) for (const w of BAN) assert.ok(!(l.label + ' ' + l.value).includes(w), l.label);
});
test('warnings are the engine\'s own words; the side roll5 fixture carries its tilt warning', () => {
  assert.deepEqual(warningLines(front), []);
  assert.ok(warningLines(side).some(w => /tilted about 6 degrees/.test(w)));
});
test('pattern choices lead with the suggestion, then also, Ideal last', () => {
  const c = patternChoices(front);
  assert.equal(c[0], front.suggestion.pattern); assert.equal(c[1], front.suggestion.also); assert.equal(c.at(-1), 'Ideal');
  assert.deepEqual([...c].sort(), [...Object.keys(front.suggestion.presets)].sort());
  assert.deepEqual(patternSummary(front), { lead: 'Pelvis drops to one side', also: 'Knees shoved out' });
});
test('studioFor: the client\'s measured fault, the Ideal, or a preset over the client\'s stance', () => {
  assert.deepEqual(studioFor(front, front.suggestion.pattern), front.suggestion.studio_fault);
  assert.deepEqual(studioFor(front, 'Ideal'), front.suggestion.studio_ideal);
  const other = studioFor(front, 'Knees caving');
  assert.equal(other.preset, 'Knees caving'); assert.equal(other.stance, front.suggestion.studio_ideal.stance);
  assert.equal(other.cave, PRESETS['Knees caving'].cave);
});
test('handover carries the fit, the yaw and the pattern into a Studio hash', () => {
  const h = handover(front, fit, 'Knees caving');
  assert.equal(h.region, 'Lower'); assert.equal(h.exercise, 'Squat'); assert.equal(h.preset, 'Knees caving');
  assert.deepEqual(h.fit, fit); assert.equal(h.yaw, 0); assert.equal(h.compare, false); assert.equal(h.playing, false);
  assert.equal(handover(side, fit, 'Ideal').yaw, side.camera.yaw_deg < 0 ? -90 : 90);
  assert.equal(handover(front, fit, 'Pelvis drops to one side').preset, front.suggestion.presets['Pelvis drops to one side']);
  assert.ok(!('fit' in handover(front, null, 'Ideal')));
  const hash = studioHash(h);
  assert.ok(hash.startsWith('#')); assert.deepEqual(JSON.parse(decodeURIComponent(hash.slice(1))), h);
  assert.deepEqual(sessionPattern('Ideal', { a: 1 }), { name: 'Ideal', studio: { a: 1 } });
});
test('main.js applies a handed over fit and yaw; breakdown.js never imports the desktop modules', () => {
  const main = readFileSync(new URL('../../tools/engineer/main.js', import.meta.url), 'utf8');
  assert.match(main, /fitFromJson\(P\.fit\)/);
  assert.match(main, /function closeBreakdown\(\) \{[^}]*?resetFit\(\)/s);   // Done puts the shell's own fit back
  assert.match(main, /P\.yaw/);
  const bd = readFileSync(new URL('../../tools/engineer/breakdown.js', import.meta.url), 'utf8');
  for (const m of ['panel.js', 'body-engineer/main.js', 'export.js', 'zip.js', 'outline.js']) assert.ok(!bd.includes(m), m);
  for (const m of ['review.js', 'ideal.js', 'skeleton.js', 'align.js', 'camera.js', 'pose.js', 'phase.js', 'schedule.js']) assert.ok(bd.includes(`../body-engineer/${m}`), m);
});
