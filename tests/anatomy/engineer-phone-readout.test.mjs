// tests/anatomy/engineer-phone-readout.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readOrder, readoutRows, worstRep, seekTime } from '../../tools/engineer/readout.js';
import { diffText } from '../../tools/engineer/units.js';
const fx = n => JSON.parse(readFileSync(new URL(`../body/fixtures/${n}.review.json`, import.meta.url), 'utf8'));

test('readOrder puts the evidence first and copes without it', () => {
  const rv = fx('goblet-side');
  const withEv = { ...rv, suggestion: { ...rv.suggestion, evidence: ['rib_tilt'] } };
  assert.equal(readOrder(withEv)[0], 'rib_tilt');
  const { evidence, ...rest } = withEv.suggestion;
  assert.deepEqual(readOrder({ ...rv, suggestion: rest }), Object.keys(rv.reads.summary));
});
test('readoutRows: client, Ideal, difference, red by the card threshold', () => {
  const rv = fx('goblet-side');
  const ideal = { trunk_angle: { value: 20 }, knee_vs_toe_line: { left: { value: 1 }, right: { value: 1 } } };
  const rows = readoutRows(rv, null, ideal);
  const trunk = rows.find(r => r.id === 'trunk_angle');
  assert.match(trunk.client, /^\d+°$/); assert.equal(trunk.ideal, '20°'); assert.match(trunk.diff, /^(\+|−)\d+°$|^same$/);
  const com = rows.find(r => r.id === 'com_over_midfoot');
  assert.equal(com.ideal, 'no figure value'); assert.equal(com.diff, '');
  assert.equal(com.red, Math.abs(rv.reads.summary.com_over_midfoot.mean) > rv.thresholds.com_over_midfoot);
  assert.ok(rows.some(r => r.id === 'load_over_midfoot'), 'an old review with a load keeps its load row');
  // The side view has no knee line read (heel_lift is its sided read); the front fixture carries one.
  assert.ok(readoutRows(fx('goblet-front'), null, ideal).find(r => r.id === 'knee_vs_toe_line' && r.side === 'left').segment === 'shin-left');
  assert.equal(rows.find(r => r.id === 'heel_lift' && r.side === 'right').segment, 'foot-right');
  for (const r of rows) {
    const text = `${r.label} ${r.client} ${r.ideal} ${r.diff}`;
    for (const w of ['measured', 'inferred', 'confirmed', '-']) assert.ok(!text.includes(w), `${r.id}: ${w}`);
    assert.doesNotMatch(text, /\d ?(cm|m)\b/, r.id);
  }
  // a length keeps its sign, so the three columns agree: the side fixture's centre of mass is behind the midfoot
  const comIdeal = readoutRows(rv, null, { com_over_midfoot: { value: 2.286 } }).find(r => r.id === 'com_over_midfoot');
  assert.equal(comIdeal.client, 'about \u22121.1 in'); assert.equal(comIdeal.ideal, '0.9 in'); assert.equal(comIdeal.diff, '\u22122.0 in');
  assert.equal(readoutRows(rv, null, { trunk_angle: { value: -0.3 } }).find(r => r.id === 'trunk_angle').ideal, '0°');   // never a signed zero
  // red by the difference where the Ideal has a value: the client's trunk is near 29°
  assert.equal(trunk.red, true);                                                         // |29 − 20| > 5
  assert.equal(readoutRows(rv, null, { trunk_angle: { value: 27 } }).find(r => r.id === 'trunk_angle').red, false);   // within 5°
  const rep0 = readoutRows(rv, 0, ideal).find(r => r.id === 'trunk_angle');
  assert.match(rep0.client, /^\d+°$/);
});
test('You and Ideal use the phone\'s own read wording; the difference stays a number', () => {
  const side = fx('goblet-side'), front = fx('goblet-front');
  const sideRows = readoutRows(side, null, { trunk_angle: { value: 20 } }), frontRows = readoutRows(front, null, { knee_vs_toe_line: { left: { value: 1 }, right: { value: 1 } } });
  // bottom_tuck is a 0..1 score with no phone formatter: its percent is the page's own wording, as readValue shows it
  for (const r of [...sideRows, ...frontRows].filter(r => r.id !== 'bottom_tuck')) {
    assert.ok(!r.client.endsWith('%') && !r.ideal.endsWith('%'), `${r.label}: ${r.client} / ${r.ideal}`);
  }
  for (const r of frontRows.filter(r => r.id === 'pronation')) assert.match(r.client, /in( or more)?$|^no read$/, r.label);
  assert.ok(frontRows.some(r => r.id === 'pronation'));
  const knee = frontRows.filter(r => r.id === 'knee_vs_toe_line');
  assert.equal(knee.length, 2);
  for (const r of knee) { assert.match(r.client, /outside|inside/); assert.match(r.ideal, /outside|inside|over it/); assert.match(r.diff, /^(\+|\u2212)[\d.]+ in$|^same$/); }
  // a twist shows its size only (the front fixture carries the twists; its rib turn mean is negative)
  for (const id of ['rib_twist', 'hip_twist']) assert.ok(!frontRows.find(r => r.id === id).client.includes('\u2212'), id);
  assert.match(sideRows.find(r => r.id === 'hip_below_knee').client, /above|below|level/);
  assert.match(sideRows.find(r => r.id === 'trunk_minus_shin').client, /upright|forward|in line/);
});
test('worstRep and seekTime point at the worst moment', () => {
  const rv = fx('goblet-side');
  const i = worstRep(rv, 'trunk_angle', null);
  assert.ok(Number.isInteger(i));
  const t = seekTime(rv, i);
  assert.ok(t > 0 && t < rv.duration);
  if (i > 0) assert.ok(t > seekTime(rv, i - 1));   // the rep fields are the ones phaseAt reads
});
test('diffText', () => {
  assert.equal(diffText(3.2, 'deg'), '+3°'); assert.equal(diffText(-2.4, 'deg'), '−2°');
  assert.equal(diffText(2.54, 'cm'), '+1.0 in'); assert.equal(diffText(0, 'cm'), 'same');
});

test('the Ideal column solves the Ideal\'s own settings, never the fault the figure opens on', async () => {
  const { idealColumn, idealParams, studioFor } = await import('../../tools/engineer/breakdown-logic.js');
  const { idealReadsFrom } = await import('../../tools/body-engineer/diff.js');
  const { solveUpper } = await import('../../tools/anatomy-studio/upper/model.js');
  for (const [name, read] of [['goblet-side', 'trunk_angle'], ['goblet-front', 'knee_vs_toe_line']]) {
    const rv = fx(name), fault = rv.suggestion.pattern;
    assert.notEqual(fault, 'Ideal', name);
    const col = idealColumn(rv);
    assert.deepEqual(col, idealReadsFrom(solveUpper({ ...idealParams(rv, 'Ideal'), uPhase: 1 })), name);
    assert.deepEqual(idealParams(rv), { ...idealParams(rv, 'Ideal') });
    assert.equal(idealParams(rv).uLoad, 0, 'the Ideal is bodyweight');
    // where the fault's settings differ from the Ideal's (the side's lean, the front's knee), the fault solve reads
    // differently, and the column is not it
    const faultCol = idealReadsFrom(solveUpper({ ...idealParams(rv, fault), uPhase: 1 }));
    const v = r => (read === 'knee_vs_toe_line' ? r[read].left.value : r[read].value);
    assert.notEqual(studioFor(rv, fault)[read === 'trunk_angle' ? 'lean' : 'knee'], studioFor(rv, 'Ideal')[read === 'trunk_angle' ? 'lean' : 'knee']);
    assert.ok(Math.abs(v(faultCol) - v(col)) > 1, `${name}: ${read} ${v(faultCol)} against ${v(col)}`);
    // so the fault's row goes red against the column where the mirrored one would not
    const rows = readoutRows(rv, null, col), mirrored = readoutRows(rv, null, faultCol);
    assert.ok(rows.every(r => typeof r.red === 'boolean') && mirrored.length === rows.length);
  }
  const side = fx('goblet-side');
  const trunk = readoutRows(side, null, idealColumn(side)).find(r => r.id === 'trunk_angle');
  assert.equal(trunk.red, true, `the client's lean against the Ideal's own: ${trunk.client} / ${trunk.ideal}`);
  const { suggestion, ...rest } = side;
  assert.equal(idealColumn({ ...rest, suggestion: { ...suggestion, studio_ideal: null, studio: null } }), null);
});
