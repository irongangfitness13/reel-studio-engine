// tests/anatomy/engineer-phone-cards.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CARDS, ALIASES, cardFor, cardList, filmLines } from '../../tools/engineer/cards.js';
import { CARD_COPY } from '../../tools/engineer/card-copy.js';

// The engine's registry read as text (no Python run): the card modules named in cards/__init__.py, each one's ID,
// NAME, KIND, FILM strings and STUDIO, and the ALIASES dict.
const pyFile = name => readFileSync(new URL(`../../reel_engine/body/cards/${name}`, import.meta.url), 'utf8');
// A Python literal of strings, dicts, None and booleans, read as JSON.
const pyLiteral = text => JSON.parse(text.replace(/\bNone\b/g, 'null').replace(/\bTrue\b/g, 'true').replace(/\bFalse\b/g, 'false').replace(/,(\s*[}\]])/g, '$1'));
// A module level constant: one line, or a dict that closes on its own line. undefined when the module lacks it.
const constant = (py, name) => {
  const m = py.match(new RegExp(`^${name} = (\\{[^\\n]*\\}|\\{\\n[\\s\\S]*?^\\}|[^\\n]*)$`, 'm'));
  return m ? pyLiteral(m[1]) : undefined;
};
function engineRegistry() {
  const init = pyFile('__init__.py');
  const tuple = init.match(/^CARDS = \{m\.ID: m for m in \(([^)]*)\)\}$/m);
  assert.ok(tuple, 'cards/__init__.py builds CARDS from a tuple of modules');
  const modules = tuple[1].split(',').map(s => s.trim()).filter(Boolean);
  // every card module imported is in the tuple, and every module in the tuple is imported
  const imported = [...init.matchAll(/^from \. import (.+)$/gm)].flatMap(m => m[1].split(',').map(s => s.trim()))
    .filter(mod => /^ID = /m.test(pyFile(`${mod}.py`)));
  assert.deepEqual([...imported].sort(), [...modules].sort(), 'the imports and the CARDS tuple name the same card modules');
  const cards = modules.map(mod => {
    const py = pyFile(`${mod}.py`);
    return { module: mod, id: constant(py, 'ID'), name: constant(py, 'NAME'), kind: constant(py, 'KIND'), film: constant(py, 'FILM'), studio: constant(py, 'STUDIO') };
  });
  return { cards, aliases: constant(init, 'ALIASES') };
}

test('the phone card list mirrors the engine registry, both ways', () => {
  const { cards, aliases } = engineRegistry();
  assert.ok(cards.length >= 1);
  assert.deepEqual(Object.keys(CARDS).sort(), cards.map(c => c.id).sort(), 'the same card ids on both sides');
  for (const c of cards) {
    const js = CARDS[c.id];
    assert.ok(js, `${c.module}: no phone entry for ${c.id}`);
    assert.equal(js.id, c.id); assert.equal(js.name, c.name, `${c.id} NAME`); assert.equal(js.kind, c.kind, `${c.id} KIND`);
    assert.ok(c.film && typeof c.film === 'object' && Object.keys(c.film).length, `${c.id} has FILM`);
    assert.deepEqual(js.film, c.film, `${c.id} FILM`);
    assert.ok(c.studio !== undefined, `${c.id} has STUDIO (a dict or None)`);
    assert.deepEqual(js.studio ?? null, c.studio, `${c.id} STUDIO`);
  }
  assert.deepEqual(ALIASES, aliases);
});

test('the registry reader takes a one line dict, a dict over lines and None', () => {
  const py = 'ID = "plank"\nNAME = "Plank"\nKIND = "hold"\n\nFILM = {\n    "side": "Film from the side.",\n}\n\nSTUDIO = None\nOTHER = {"a": 1}\n';
  assert.equal(constant(py, 'ID'), 'plank'); assert.equal(constant(py, 'KIND'), 'hold');
  assert.deepEqual(constant(py, 'FILM'), { side: 'Film from the side.' });
  assert.equal(constant(py, 'STUDIO'), null);
  assert.deepEqual(constant(py, 'OTHER'), { a: 1 });
  assert.equal(constant(py, 'MISSING'), undefined);
});

test('cardFor resolves the old id; the list and the filming lines', () => {
  assert.equal(cardFor('goblet-squat'), CARDS.squat);
  assert.equal(cardFor('squat'), CARDS.squat);
  assert.equal(cardFor('leg-press'), null);
  assert.deepEqual(cardList(), Object.values(CARDS));
  assert.deepEqual(filmLines(CARDS.squat, 'auto'), [CARDS.squat.film.front, CARDS.squat.film.side]);
  assert.deepEqual(filmLines(CARDS.squat, 'side'), [CARDS.squat.film.side]);
  // a table card is filmed from one view: only the line it has, never a blank one
  assert.deepEqual(filmLines(CARDS.slr, 'auto'), [CARDS.slr.film.side]);
  assert.deepEqual(filmLines(CARDS['hip-abduction'], 'auto'), [CARDS['hip-abduction'].film.front]);
  assert.deepEqual(filmLines(CARDS.slr, 'front'), []);
});

test('the copy mirror covers every card and carries the client face keys', () => {
  assert.deepEqual(Object.keys(CARD_COPY).sort(), Object.keys(CARDS).sort());
  const c = CARD_COPY.squat;
  assert.deepEqual(Object.keys(c).sort(), ['cues', 'evidence', 'faultSign', 'patternSign', 'patternThresholds', 'thresholds', 'worstKeyOf']);
  for (const [p, b] of Object.entries(c.cues)) {
    assert.deepEqual(Object.keys(b).sort(), ['also', 'cost', 'feel', 'fix', 'freeze', 'headline'], p);
    assert.equal(b.fix.length, 2);
  }
  assert.equal(c.cues['Knees caving'].feel.length > 0, true);
  assert.deepEqual(c.evidence['Knees caving'], ['knee_vs_toe_line']);
  assert.equal(CARD_COPY.slr.kind, 'table'); assert.ok(CARD_COPY['shoulder-rotation'].cues.shoulder_er.goal);
});
