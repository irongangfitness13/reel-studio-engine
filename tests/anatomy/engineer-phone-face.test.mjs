// tests/anatomy/engineer-phone-face.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { caveSliders, PRESETS } from '../../tools/anatomy-studio/lower/model.js';
import { STORIES } from '../../tools/anatomy-studio/stories/goblet-squat.js';
import { studioFor, patternChoices } from '../../tools/engineer/breakdown-logic.js';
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
  rv.suggestion.studios = { 'Knees caving': { preset: 'Knees caving', pelvisTilt: 17 }, 'Ideal': { preset: 'Ideal' } };   // a 1.21 review keys every pattern, the Ideal too
  assert.equal(clientPattern(rv, 'Knees caving'), 'Knees caving'); assert.equal(faceNote(rv, 'Knees caving'), '');
  assert.equal(clientPattern(rv, 'Ideal'), rv.suggestion.pattern); assert.equal(faceNote(rv, 'Ideal'), '');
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
test('an inferred read says about before its value; a measured one does not', () => {
  const rv = JSON.parse(JSON.stringify(side));
  rv.reads.per_rep = [{ com_over_midfoot: { worst: 7.6, unit: 'cm', tag: 'inferred' } }];
  const about = measuredLine(rv, copy, 'Centre of mass drifts forward');
  assert.ok(about.includes('about 3 in'), about);
  rv.reads.per_rep[0].com_over_midfoot.tag = 'measured';
  const flat = measuredLine(rv, copy, 'Centre of mass drifts forward');
  assert.ok(flat.includes('3 in') && !flat.includes('about'), flat);
  for (const s of [about, flat]) { for (const w of BAN) assert.ok(!s.toLowerCase().includes(w), `${w} in ${s}`); assert.ok(s.length < 140, s); }
  const tuck = JSON.parse(JSON.stringify(side));                                                                   // no value slot: no about
  tuck.reads.per_rep = [{ bottom_tuck: { worst: 1.0, unit: '', tag: 'inferred' } }];
  assert.equal(measuredLine(tuck, copy, 'Pelvis tucks at the bottom'), fill(copy.cues['Pelvis tucks at the bottom'].freeze.bottom_tuck, 1.0, ''));
});
test('a pattern with no copy block gives no block and no Why card; every chip a fixture offers has a block', () => {
  assert.equal(clientBlock(copy, 'No such pattern'), null);
  assert.equal(whyCard(front, copy, 'No such pattern'), null);
  const names = readdirSync(new URL('../body/fixtures/', import.meta.url)).filter(f => f.endsWith('.review.json')).map(f => f.replace('.review.json', ''));
  assert.ok(names.length >= 2);
  for (const n of names) {
    const rv = fx(n), c = copyFor(rv);
    for (const p of patternChoices(rv)) assert.ok(c.cues[p], `${n}: ${p} has no copy block`);
  }
});
test('every Studio story step a client can read passes the copy rules, under 140 characters', () => {
  let count = 0;
  for (const story of Object.values(STORIES)) for (const step of story ?? []) for (const s of [step.title, step.line]) {
    count++;
    for (const w of BAN) assert.ok(!s.toLowerCase().includes(w), `${w} in ${s}`);
    assert.ok(s.length < 140, s); assert.ok(!/\d\s?(cm|kg|mm)\b/.test(s), s);
  }
  assert.ok(count > 0);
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

test('client-face.js imports under Node and writes the block, the Why and the story walker, no numbers', async () => {
  const mod = await import('../../tools/engineer/client-face.js');
  assert.equal(typeof mod.renderFace, 'function'); assert.equal(typeof mod.renderWhy, 'function');
  const src = readFileSync(new URL('../../tools/engineer/client-face.js', import.meta.url), 'utf8');
  assert.match(src, /import \{ attachSwipe \} from '\.\/story-view\.js'/);
  for (const s of ['bd-legend', 'bd-why', 'bd-dots', 'bd-nav', 'bd-cue-back', "'Why'", "'Back to the cue'", "'Back'", "'Next'", "'aria-current', 'step'"]) assert.ok(src.includes(s), s);
  assert.ok(!/\$\{index \+ 1\}|of \$\{count\}/.test(src), 'no step count in words');
  for (const d of ['–', '—']) assert.ok(!src.includes(d));
});
test('the client face CSS hides every coach element, shows the face and the Coach tap only on the face, and hides the clock during a story', () => {
  const html = readFileSync(new URL('../../tools/engineer/index.html', import.meta.url), 'utf8');
  const rule = html.match(/^\s*((?:#breakdown\[data-face="client"\] [^,{]+,\s*)+#breakdown\[data-face="client"\] [^,{]+)\s*\{ display:none; \}/m);
  assert.ok(rule, 'one display:none rule for the coach elements under the face');
  const suffixes = rule[1].split(',').map(s => s.trim().replace('#breakdown[data-face="client"] ', '')).sort();
  assert.deepEqual(suffixes, ['.bd-actions', '.bd-caption', '.bd-face-note', '.bd-head', '.bd-pattern', '.bd-readout', '.bd-status', '.bd-warnings', '.chips']);
  assert.match(html, /#breakdown:not\(\[data-face="client"\]\) \.bd-face, #breakdown:not\(\[data-face="client"\]\) \.bd-coach \{ display:none; \}/);
  assert.match(html, /#breakdown \.bd-face-note:empty \{ display:none; \}/, 'an empty note takes no room on the coach view');
  assert.match(html, /#breakdown\[data-story="on"\] \.bd-controls, #breakdown\[data-story="on"\] \.bd-timeline \{ display:none; \}/);
  for (const cls of ['.bd-coach', '.bd-why', '.bd-cue-back', '.bd-nav button']) {
    const i = html.indexOf(`#breakdown ${cls} {`); assert.ok(i > 0, cls);
    assert.ok(html.slice(i, html.indexOf('}', i)).includes('min-height:var(--tap)'), `${cls} is a 44 px tap`);
  }
});
test('renderWhy attaches one swipe listener per element however many steps are drawn', async () => {
  const { renderWhy } = await import('../../tools/engineer/client-face.js');
  const mk = tag => ({ tag, className: '', textContent: '', children: [], attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, addEventListener() {}, append(...c) { this.children.push(...c); } });
  const had = globalThis.document;
  globalThis.document = { createElement: mk };
  try {
    const adds = [];
    const el = { children: [], replaceChildren(...k) { this.children = k; }, addEventListener(t) { adds.push(t); }, append(...c) { this.children.push(...c); } };
    const story = STORIES['Knees caving'];
    for (const index of [0, 1, 2]) renderWhy(el, { story, index, onStep() {}, onBack() {} });
    assert.equal(adds.filter(t => t === 'touchstart').length, 1);
    assert.equal(adds.filter(t => t === 'touchend').length, 1);
    assert.equal(el.children.find(c => c.tag === 'h3').textContent, story[2].title);
  } finally { if (had === undefined) delete globalThis.document; else globalThis.document = had; }
});
test('a swipe on the card or the block does nothing, on the story it steps', async () => {
  const { renderWhy, renderFace } = await import('../../tools/engineer/client-face.js');
  const mk = tag => ({ tag, className: '', textContent: '', children: [], attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, addEventListener() {}, append(...c) { this.children.push(...c); } });
  const had = globalThis.document;
  globalThis.document = { createElement: mk };
  try {
    const h = {};
    const el = { children: [], replaceChildren(...k) { this.children = k; }, addEventListener(t, fn) { h[t] = fn; }, append(...c) { this.children.push(...c); } };
    const calls = [], onStep = i => calls.push(i), onBack = () => {};
    const story = STORIES['Knees caving'];
    const swipe = () => { h.touchstart({ touches: [{ clientX: 300, clientY: 0 }] }); h.touchend({ changedTouches: [{ clientX: 100, clientY: 0 }] }); };
    renderWhy(el, { story, index: 1, onStep, onBack });
    renderWhy(el, { card: { lines: ['a'] }, onBack }); swipe();
    assert.deepEqual(calls, []);
    renderWhy(el, { story, index: 1, onStep, onBack }); swipe();
    assert.deepEqual(calls, [2]);
    renderFace(el, { block: { headline: 'h', lines: [], why: false }, legend: '' }); swipe();
    assert.deepEqual(calls, [2]);
  } finally { if (had === undefined) delete globalThis.document; else globalThis.document = had; }
});
