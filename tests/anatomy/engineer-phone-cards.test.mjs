// tests/anatomy/engineer-phone-cards.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CARDS, ALIASES, cardFor, cardList, filmLines } from '../../tools/engineer/cards.js';

test('the phone card list mirrors the engine registry', () => {
  const init = readFileSync(new URL('../../reel_engine/body/cards/__init__.py', import.meta.url), 'utf8');
  const py = readFileSync(new URL('../../reel_engine/body/cards/squat.py', import.meta.url), 'utf8');
  assert.deepEqual(Object.keys(CARDS), ['squat']);
  assert.match(init, /ALIASES = \{"goblet-squat": "squat"\}/);
  assert.deepEqual(ALIASES, { 'goblet-squat': 'squat' });
  assert.match(py, /^ID = "squat"$/m); assert.match(py, /^NAME = "Squat"$/m); assert.match(py, /^KIND = "reps-on-feet"$/m);
  for (const v of ['front', 'side']) assert.ok(py.includes(CARDS.squat.film[v]), `film ${v} copy differs from the card`);
  assert.match(py, /^STUDIO = \{"region": "Lower", "exercise": "Squat", "uPosition": "Goblet"\}$/m);
  assert.deepEqual(CARDS.squat.studio, { region: 'Lower', exercise: 'Squat', uPosition: 'Goblet' });
  assert.equal(cardFor('goblet-squat'), CARDS.squat);
  assert.equal(cardFor('squat'), CARDS.squat);
  assert.equal(cardFor('leg-press'), null);
  assert.deepEqual(cardList(), [CARDS.squat]);
  assert.deepEqual(filmLines(CARDS.squat, 'auto'), [CARDS.squat.film.front, CARDS.squat.film.side]);
  assert.deepEqual(filmLines(CARDS.squat, 'side'), [CARDS.squat.film.side]);
});
