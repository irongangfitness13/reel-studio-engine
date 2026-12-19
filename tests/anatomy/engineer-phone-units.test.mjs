import test from 'node:test';
import assert from 'node:assert/strict';
import { inches, deg, pct, kneeLineText, ftInToM, lbToKg, cmToIn, mToFtIn, kgToLb, readValue, formatValue, fill } from '../../tools/engineer/units.js';
test('client units', () => {
  assert.equal(inches(0.0254), '1.0 in'); assert.equal(inches(0.03), '1.2 in'); assert.equal(inches(0.03, 2), '1.18 in');
  assert.equal(deg(15.4), '15°'); assert.equal(deg(14.6), '15°'); assert.equal(deg(0), '0°');
  assert.equal(pct(0.8), '80%'); assert.equal(pct(1.5), '120%'); assert.equal(pct(-1), '0%');
  assert.equal(kneeLineText(-0.03), '1.2 in inside'); assert.equal(kneeLineText(0.03), '1.2 in outside');
  assert.equal(kneeLineText(0.002), 'over it'); assert.equal(kneeLineText(-0.004), 'over it');
  for (const s of [inches(0.03), deg(15), pct(0.8), kneeLineText(-0.03)]) for (const d of ['-', '–', '—']) assert.ok(!s.includes(d));
});
test('typed units go metric and come back in client units', () => {
  assert.equal(ftInToM(6, 2), 1.88); assert.equal(ftInToM(5, 0), 1.524); assert.equal(lbToKg(190), 86.2); assert.equal(lbToKg(25), 11.3);
  assert.deepEqual(mToFtIn(1.88), { ft: 6, in: 2 }); assert.deepEqual(mToFtIn(1.829), { ft: 6, in: 0 }); assert.equal(kgToLb(86.2), 190);
  assert.equal(cmToIn(2.54), '1.0 in');
  assert.equal(readValue(4.554, 'deg', 'measured'), '5°'); assert.equal(readValue(-3.2, 'cm', 'measured'), '1.3 in');
  assert.equal(readValue(15.4, 'deg', 'inferred'), 'about 15°'); assert.equal(readValue(0.8, '', 'inferred'), 'about 80%');
  assert.equal(readValue(0.05, 'm', 'measured'), '2.0 in'); assert.equal(readValue(null, 'cm', 'measured'), 'no read');
  for (const s of [readValue(15, 'deg', 'inferred'), readValue(null, 'cm', 'x')]) for (const w of ['-', '–', '—', 'inferred', 'measured']) assert.ok(!s.includes(w));
});
test('formatValue and fill match the engine\'s units.py for cm, deg and no unit', () => {
  assert.equal(formatValue(2.54, 'cm'), '1 in');
  assert.equal(formatValue(6.6, 'cm'), '2.5 in');
  assert.equal(formatValue(0.3, 'cm'), '0 in');
  assert.equal(formatValue(12.918, 'deg'), '13°');
  assert.equal(formatValue(6.5, 'deg'), '7°');
  assert.equal(formatValue(null, 'cm'), '');
  assert.equal(formatValue(1, ''), '');
  assert.throws(() => formatValue(1, 'furlong'));
  assert.equal(fill('Knee caves {value} inside the toe line.', 2.1, 'cm'), 'Knee caves 1 in inside the toe line.');
  assert.equal(fill('Rib cage flares {value} back.', 7.2, 'deg'), 'Rib cage flares 7° back.');
  assert.equal(fill('Pelvis tucks under at the bottom. Sad dog tail.', 0.7, ''), 'Pelvis tucks under at the bottom. Sad dog tail.');
  assert.equal(fill('Heels come up {value}. You ran out of foot.', null, 'cm'), 'Heels come up. You ran out of foot.');
});
test('formatValue ports the engine\'s m and kg cases: feet and inches past three feet, whole pounds', () => {
  assert.equal(formatValue(0.5, 'm'), '19.5 in');
  assert.equal(formatValue(1.0, 'm'), '3 ft 3 in');
  assert.equal(formatValue(1.88, 'm'), '6 ft 2 in');
  assert.equal(formatValue(-1.0, 'm'), '-3 ft 3 in');
  assert.equal(formatValue(0.9144, 'm'), '3 ft 0 in');
  assert.equal(formatValue(0, 'm'), '0 in');
  assert.equal(formatValue(null, 'm'), '');
  assert.equal(formatValue(11.3, 'kg'), '25 lb');
  assert.equal(formatValue(86.2, 'kg'), '190 lb');
  assert.equal(formatValue(0.1, 'kg'), '0 lb');
  assert.equal(formatValue(null, 'kg'), '');
  assert.equal(fill('Bar travels {value}.', 1.0, 'm'), 'Bar travels 3 ft 3 in.');
  assert.equal(fill('Load {value}.', 11.3, 'kg'), 'Load 25 lb.');
});
