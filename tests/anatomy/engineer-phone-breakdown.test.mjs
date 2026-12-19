// tests/anatomy/engineer-phone-breakdown.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PRESETS } from '../../tools/anatomy-studio/lower/model.js';
import { READ_LABELS, SIGNED, warningLines, patternChoices, patternSummary, studioFor, handover, studioHash, sessionPattern, openingPattern, startLayout, LAYOUT_KEY, LAYOUT_LABELS, partsFor, anatomyCaption } from '../../tools/engineer/breakdown-logic.js';
const fx = n => JSON.parse(readFileSync(new URL(`../body/fixtures/${n}.review.json`, import.meta.url), 'utf8'));
const front = fx('goblet-front'), side = fx('goblet-side-roll5');
const fit = { height_m: 1.88, segments_m: { thigh: 0.46, shank: 0.46, ankle: 0.07, torso: 0.56 }, stance_half_m: 0.2, toe_out_deg: 12 };
const BAN = ['-', '–', '—', 'tripod', 'measured', 'inferred', 'confirmed', 'fixed', 'cured', 'healed', 'pain free', 'cm', 'kg'];

test('every read id the card knows has a plain label', () => {
  const py = readFileSync(new URL('../../reel_engine/body/cards/squat.py', import.meta.url), 'utf8');
  for (const [, id] of py.matchAll(/_read\("([a-z_]+)"/g)) assert.ok(READ_LABELS[id], id);
  for (const l of Object.values(READ_LABELS)) for (const w of BAN) assert.ok(!l.includes(w), l);
});
test('signed reads keep their direction in words, never a minus sign', () => {
  const sideFx = fx('goblet-side');
  const say = (rv, id, side) => { const r = side ? rv.reads.summary[id][side] : rv.reads.summary[id]; return SIGNED[id](r.worst, r.tag); };
  // the side fixture: hip_below_knee -4.33 cm (hip above the knee), trunk_minus_shin -15.4° (trunk more upright)
  assert.equal(say(sideFx, 'hip_below_knee'), 'Hip 1.7 in above the knee');
  assert.equal(say(sideFx, 'trunk_minus_shin'), 'Trunk 15° more upright than the shin');
  // the front fixture: both knees 8.7 and 6.5 cm outside the line
  assert.equal(say(front, 'knee_vs_toe_line', 'left'), '3.4 in outside');
  assert.equal(say(front, 'knee_vs_toe_line', 'right'), '2.6 in outside');
  // the other way round for each
  const flip = JSON.parse(JSON.stringify(sideFx));
  flip.reads.summary.hip_below_knee.worst = 4.332; flip.reads.summary.trunk_minus_shin.worst = 12.2;
  assert.equal(say(flip, 'hip_below_knee'), 'Hip 1.7 in below the knee');
  assert.equal(say(flip, 'trunk_minus_shin'), 'Trunk 12° more forward than the shin');
  const flat = JSON.parse(JSON.stringify(flip));
  flat.reads.summary.hip_below_knee.worst = 0.1; flat.reads.summary.trunk_minus_shin.worst = -0.3;
  assert.equal(say(flat, 'hip_below_knee'), 'Hip level with the knee');
  assert.equal(say(flat, 'trunk_minus_shin'), 'Trunk in line with the shin');
  const cave = JSON.parse(JSON.stringify(front));
  cave.reads.summary.knee_vs_toe_line.left.worst = -5.08; cave.reads.summary.knee_vs_toe_line.right.tag = 'inferred';
  assert.equal(say(cave, 'knee_vs_toe_line', 'left'), '2.0 in inside');
  assert.equal(say(cave, 'knee_vs_toe_line', 'right'), 'about 2.6 in outside');
  const all = [say(sideFx, 'hip_below_knee'), say(sideFx, 'trunk_minus_shin'), say(flip, 'hip_below_knee'), say(flip, 'trunk_minus_shin'),
    say(flat, 'hip_below_knee'), say(flat, 'trunk_minus_shin'), say(cave, 'knee_vs_toe_line', 'left'), say(cave, 'knee_vs_toe_line', 'right')];
  for (const t of all) for (const w of [...BAN, '−']) assert.ok(!t.includes(w), t);
});
test('openingPattern: a confirmed pattern opens active and goes in the handover; otherwise the Ideal, as the Mac page does', () => {
  assert.equal(openingPattern(front, null), 'Ideal');
  assert.equal(openingPattern(front, 'Knees caving'), 'Knees caving');
  assert.equal(openingPattern(front, 'Not a pattern'), 'Ideal');
  const { Ideal: _, ...noIdeal } = front.suggestion.presets;
  assert.equal(openingPattern({ ...front, suggestion: { ...front.suggestion, presets: noIdeal } }, null), front.suggestion.pattern);
  assert.equal(handover(front, fit, openingPattern(front, 'Knees caving')).preset, 'Knees caving');
  const bd = readFileSync(new URL('../../tools/engineer/breakdown.js', import.meta.url), 'utf8');
  assert.match(bd, /let pattern = openingPattern\(review, confirmed\)/);
  const main = readFileSync(new URL('../../tools/engineer/main.js', import.meta.url), 'utf8');
  assert.match(main, /confirmed: session\.patternConfirmed \? session\.pattern\?\.name : null/);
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
  assert.deepEqual(studioFor(front, front.suggestion.pattern), { ...front.suggestion.studio_fault, uLoad: 0 });
  assert.deepEqual(studioFor(front, 'Ideal'), { ...front.suggestion.studio_ideal, uLoad: 0 });
  const other = studioFor(front, 'Knees caving');
  assert.equal(other.preset, 'Knees caving'); assert.equal(other.stance, front.suggestion.studio_ideal.stance);
  assert.equal(other.cave, PRESETS['Knees caving'].cave);
});
test('studioFor: a review with measured settings for every pattern draws any chip on the client\'s body, bodyweight', () => {
  const rv = JSON.parse(JSON.stringify(front));
  rv.suggestion.studios = { 'Knees caving': { preset: 'Knees caving', pelvisTilt: 17, femurBias: 15, cave: 0.4, knee: -0.2, stance: 0.2, uLoad: 5 } };
  assert.deepEqual(studioFor(rv, 'Knees caving'), { preset: 'Knees caving', pelvisTilt: 17, femurBias: 15, cave: 0.4, knee: -0.2, stance: 0.2, uLoad: 0 });
  assert.equal(studioFor(rv, 'Knees shoved out').knee, PRESETS['Knees shoved out'].knee);      // not in studios: the preset path as before
  assert.equal(studioFor(front, 'Knees caving').pelvisTilt, PRESETS['Knees caving'].pelvisTilt);   // no studios at all: as before
});
test('the phone\'s Ideal is bodyweight: every Studio setting it builds is at zero load, even from a loaded review', () => {
  const sideFx = fx('goblet-side');
  assert.ok(sideFx.suggestion.studio_ideal.uLoad > 0, 'the fixture carries a load');
  assert.equal(studioFor(sideFx, 'Ideal').uLoad, 0);
  assert.equal(studioFor(sideFx, 'Knees caving').uLoad, 0);
  assert.equal(studioFor(sideFx, sideFx.suggestion.pattern).uLoad, 0);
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
  for (const m of ['review.js', 'ideal.js', 'skeleton.js', 'align.js', 'camera.js', 'pose.js', 'phase.js']) assert.ok(bd.includes(`../body-engineer/${m}`), m);
});
test('Arch drops reads in inches of ankle drift, not a bare ratio; the constant is the engine\'s', async () => {
  const { PRONATION_FULL_CM, pronationText } = await import('../../tools/engineer/units.js');
  const py = readFileSync(new URL('../../reel_engine/body/cards/squat.py', import.meta.url), 'utf8');
  assert.equal(PRONATION_FULL_CM, Number(py.match(/^PRONATION_FULL_CM = ([\d.]+)/m)[1]));
  // the front fixture: both sides at the clamp (1.0, inferred): 2 cm of drift or more
  for (const side of ['left', 'right']) {
    const r = front.reads.summary.pronation[side], t = SIGNED.pronation(r.worst, r.tag);
    assert.equal(t, 'about 0.8 in or more'); assert.ok(!/%/.test(t));
  }
  assert.equal(pronationText(0.5, 'inferred'), 'about 0.4 in'); assert.equal(pronationText(0, 'measured'), '0.0 in');
});

test('the phone opens Beside whatever the clip\'s orientation; Over only when this phone last picked it', () => {
  // The Ideal laid over the clip hid both the client and the figure on the first phone test (12/17), so Beside is the
  // default; the desktop Body Engineer keeps its own orientation rule (review.js defaultMode).
  for (const saved of [null, undefined, '', 'beside', 'nonsense']) assert.equal(startLayout(saved), 'beside', String(saved));
  assert.equal(startLayout('overlay'), 'overlay');
  assert.equal(LAYOUT_LABELS.beside, 'Beside'); assert.equal(LAYOUT_LABELS.overlay, 'Over');
  assert.equal(startLayout('anatomy'), 'anatomy'); assert.equal(startLayout('anatomy', false), 'beside');
  assert.deepEqual(Object.keys(LAYOUT_LABELS), ['beside', 'overlay', 'anatomy']);
  assert.deepEqual(partsFor(['shin-left', 'foot-right', 'trunk', 'shin-right']), ['tibia', 'foot', 'pelvis']);
  assert.equal(anatomyCaption('Ideal'), 'Both figures show the Ideal.');
  assert.equal(anatomyCaption('Knees caving'), 'Left: Knees caving. Right: the Ideal.');
  assert.match(LAYOUT_KEY, /^igt-engineer-/);
  const bd = readFileSync(new URL('../../tools/engineer/breakdown.js', import.meta.url), 'utf8');
  assert.ok(!bd.includes('defaultMode'), 'the phone does not use the orientation rule');
  assert.match(bd, /mode = startLayout\(/);
  assert.match(bd, /function applyLayout\(/);
  assert.match(bd, /ideal\.setMode\(m\b/);                         // the Ideal follows the toggle
  assert.match(bd, /LAYOUT_LABELS\[/);                            // the chips carry the labels
  const html = readFileSync(new URL('../../tools/engineer/index.html', import.meta.url), 'utf8');
  assert.match(html, /\.bd-row\.portrait \{[^}]*flex-direction:\s*row/);      // a portrait clip and the Ideal side by side
  assert.match(html, /\.bd-row\.landscape \{[^}]*flex-direction:\s*column/);  // a landscape clip over the Ideal
});
test('the breakdown builds its readout from the Mac page\'s reads, the Ideal at its bottom, no schedule', () => {
  const bd = readFileSync(new URL('../../tools/engineer/breakdown.js', import.meta.url), 'utf8');
  assert.match(bd, /import \{[^}]*\breadoutRows\b[^}]*\} from '\.\/readout\.js'/);
  const logic = readFileSync(new URL('../../tools/engineer/breakdown-logic.js', import.meta.url), 'utf8');
  assert.match(logic, /import \{[^}]*\bidealReadsFrom\b[^}]*\} from '\.\.\/body-engineer\/diff\.js'/);
  assert.ok(!bd.includes('schedule.js'), 'the skeleton draws from the first frame');
  assert.ok(logic.includes('uPhase: 1'));
  assert.match(bd, /idealReads = ideal \? idealColumn\(review\) : null/);   // once per open, from the Ideal's own settings
  assert.ok(!bd.includes('ideal.P'), 'the column never reads the figure the chips drive');
  assert.match(bd, /function showRead\(r\) \{[^}]*heldRep = i;/);          // a tapped row shows its rep
  assert.match(bd, /if \(!playing && !dragging\) return heldRep;/);
  assert.match(bd, /'data-read': r\.id, 'data-side': r\.side/);          // rows are found again after a rebuild
  assert.match(bd, /tr\.dataset\.read === focused\.dataset\.read && tr\.dataset\.side === focused\.dataset\.side\)\?\.focus\(/);
  assert.match(bd, /pointerdown', e => \{ dragging = true; heldRep = null;/);   // a scrub lets go of it
});
test('the Anatomy layout: the Studio\'s Lower figure of the pattern beside the Ideal, offered only with a Studio figure', () => {
  const bd = readFileSync(new URL('../../tools/engineer/breakdown.js', import.meta.url), 'utf8');
  assert.match(bd, /import \{[^}]*\bAnatomyPane\b[^}]*\} from '\.\/anatomy-pane\.js'/);
  assert.ok(bd.includes('partsFor('), 'the lit segments reach the pane');
  assert.ok(bd.includes('anatomyCaption('), 'the caption under the stage');
  assert.match(bd, /cardFor\(review\.exercise\)\?\.studio/);              // offered only when the card has a Studio figure
  assert.match(bd, /startLayout\(.*, hasStudio\)/);                     // a saved Anatomy without one opens Beside
  assert.match(bd, /const hasStudio = !!\(cardFor\(review\.exercise\)\?\.studio && ideal\)/);   // and without a drawn Ideal
  assert.match(bd, /if \(m === 'anatomy' && !ensurePanes\(\)\) \{[^}]*return applyLayout\('beside', false\);/);   // no empty panes
  assert.match(bd, /applyLayout\(mode, false\)/);                          // ... and the saved pick is not overwritten
  assert.match(bd, /for \(const p of panes\) \{ p\.highlight\(parts\); p\.update\(ph\); p\.render\(\); \}/);   // both figures on the clip's clock, one feed
  assert.match(bd, /ph = storyPh \?\? phaseNow\(t\)/);
  assert.match(bd, /for \(const p of panes \?\? \[\]\) p\.dispose\(\)/);              // no WebGL context left behind on Close
  for (const w of ['-', '–', '—']) for (const p of ['Ideal', 'Knees caving']) assert.ok(!anatomyCaption(p).includes(w));
  const html = readFileSync(new URL('../../tools/engineer/index.html', import.meta.url), 'utf8');
  assert.match(html, /\.bd-anatomy/);
});
test('each figure pane is labelled with what it shows: the pattern, or Ideal; the clip is YOU', () => {
  const bd = readFileSync(new URL('../../tools/engineer/breakdown.js', import.meta.url), 'utf8');
  assert.match(bd, /idealHost = el\('div', \{ className: 'bd-ideal hidden', 'data-tag': pattern \}\)/);
  assert.match(bd, /anatomyHost = el\('div', \{ className: 'bd-anatomy hidden', 'data-tag': pattern \}\)/);
  assert.match(bd, /anatomyIdealHost = el\('div', \{ className: 'bd-anatomy hidden', 'data-tag': 'Ideal' \}\)/);
  assert.match(bd, /function choose\(name\) \{[^]*?idealHost\.setAttribute\('data-tag', name\); anatomyHost\.setAttribute\('data-tag', name\);/);
  const html = readFileSync(new URL('../../tools/engineer/index.html', import.meta.url), 'utf8');
  assert.match(html, /\.bd-anatomy::after, #breakdown \.bd-ideal\.beside::after \{ content:attr\(data-tag\)/);
  assert.ok(!html.includes('content:"IDEAL"'), 'no fixed IDEAL label on a pane that shows a fault');
  assert.match(html, /\.bd-row:has\(\.bd-ideal\.hidden\) \.bd-stage::after \{ content:none; \}/);   // Over: no labels
});

test('Show them: one tap puts the client face on the breakdown; Coach brings everything back', () => {
  const bd = readFileSync(new URL('../../tools/engineer/breakdown.js', import.meta.url), 'utf8');
  assert.match(bd, /import \{[^}]*\bclientPattern\b[^}]*\} from '\.\/client-face-logic\.js'/);
  assert.match(bd, /import \{ renderFace, renderWhy \} from '\.\/client-face\.js'/);
  assert.match(bd, /import \{ holdAwake \} from '\.\/awake\.js'/);
  assert.match(bd, /const copy = copyFor\(review\)/);
  assert.match(bd, /button\('Show them', enterFace\)/);
  assert.match(bd, /ideal && copy/, 'no Show them without a drawn Ideal and the card\'s copy');
  assert.match(bd, /className: 'note bd-status'/); assert.match(bd, /className: 'note bd-face-note'/); assert.match(bd, /className: 'bd-coach'/); assert.match(bd, /className: 'bd-face'/);
  assert.match(bd, /function enterFace\(\) \{[^]*?face = \{ mode, pattern \};[^]*?const shown = clientPattern\(review, pattern\); if \(shown !== pattern\) choose\(shown\);[^]*?root\.dataset\.face = 'client';[^]*?anatomyHost\.setAttribute\('data-tag', TAGS\.you\); anatomyIdealHost\.setAttribute\('data-tag', TAGS\.goal\); idealHost\.setAttribute\('data-tag', TAGS\.goal\);[^]*?applyLayout\(faceLayout\(hasStudio\), false\);[^]*?awake = holdAwake\(doc\);/);
  assert.match(bd, /function exitFace\(\) \{[^]*?delete root\.dataset\.face; delete root\.dataset\.story;[^]*?const saved = face; face = null;[^]*?closeWhy\(\);[^]*?awake\?\.release\(\);[^]*?choose\(saved\.pattern\);[^]*?anatomyIdealHost\.setAttribute\('data-tag', 'Ideal'\);[^]*?applyLayout\(saved\.mode, false\);/);
  assert.match(bd, /legend: mode === 'anatomy' \? LEGEND : ''/);
  assert.match(bd, /function exitFace\(\) \{[^]*?showBtn\.hidden = !canShow\(\); faceEl\.replaceChildren\(\);/);
  assert.ok(!/if \(face\.pattern !== pattern\)/.test(bd), 'Coach always puts the coach\'s pattern back on the figure');
  assert.match(bd, /function closeWhy\(\) \{[^]*?if \(face\) drawFace\(\);/, 'leaving the face never redraws the block');
  assert.match(bd, /dispose\(\) \{[^]*?awake\?\.release\(\);[^]*?root\.replaceChildren\(\)/, 'dispose releases the lock');
  assert.match(bd, /dispose\(\) \{[^]*?delete root\.dataset\.face; delete root\.dataset\.story;[^]*?root\.replaceChildren\(\)/, 'the persistent root leaves no face behind');
});
test('Why: the story poses the client\'s own figure step by step with the clock paused; the card otherwise; Back to the cue restores', () => {
  const bd = readFileSync(new URL('../../tools/engineer/breakdown.js', import.meta.url), 'utf8');
  assert.match(bd, /story = faceStory\(review, pattern, hasStudio && mode === 'anatomy'\)/, 'no story without the Anatomy panes drawn');
  assert.ok(!/storyIdx/.test(bd), 'no dead story index');
  assert.match(bd, /wasPlaying = playing; if \(playing\) toggle\(\); root\.dataset\.story = 'on'; showStep\(0\)/);
  assert.match(bd, /renderWhy\(faceEl, \{ card, onBack: closeWhy \}\)/);
  assert.match(bd, /storyPh = storyPhase\(step\); storyParts = \[\.\.\.step\.highlight\]; if \(panes\) panes\[0\]\.setSettings\(storyPaneSettings\(review, pattern, step\)\);/);
  assert.match(bd, /function closeWhy\(\) \{[^]*?storyPh = null; storyParts = null;[^]*?panes\[0\]\.setSettings\(anatomyPanes\(review, pattern\)\[0\]\.settings\)[^]*?delete root\.dataset\.story;[^]*?if \(wasPlaying\) \{ wasPlaying = false; toggle\(\); \}/);
  assert.match(bd, /const parts = storyParts \?\? partsFor\(lit\), ph = storyPh \?\? phaseNow\(t\);/);
  assert.match(bd, /noteEl\.textContent = faceNote\(review, name\)/);
});
test('Show them: the Beside figure tagged The goal draws the Ideal; Coach puts the coach\'s pattern back', () => {
  const bd = readFileSync(new URL('../../tools/engineer/breakdown.js', import.meta.url), 'utf8');
  assert.match(bd, /const setIdealStudio = s => \{ if \(ideal && s\) \{ ideal\.studio = s; ideal\.setStudio\(\{ \.\.\.LOWER_DEFAULTS, \.\.\.s \}\); \} \};/);
  assert.match(bd, /function choose\(name\) \{[^]*?pattern = name; studio = studioFor\(review, name\);[^]*?setIdealStudio\(studio\);/);
  assert.match(bd, /function enterFace\(\) \{[^]*?if \(shown !== pattern\) choose\(shown\);[^]*?setIdealStudio\(studioFor\(review, 'Ideal'\)\);[^]*?idealHost\.setAttribute\('data-tag', TAGS\.goal\);/);
  assert.match(bd, /function exitFace\(\) \{[^]*?choose\(saved\.pattern\);[^]*?idealHost\.setAttribute\('data-tag', pattern\);/);
});
test('Show them is offered only when the client\'s pattern has a copy block, and the face never draws without one', () => {
  const bd = readFileSync(new URL('../../tools/engineer/breakdown.js', import.meta.url), 'utf8');
  assert.match(bd, /const canShow = \(\) => !!clientBlock\(copy, clientPattern\(review, pattern\)\);/);
  assert.match(bd, /if \(showBtn\) \{ controls\.append\(showBtn\); showBtn\.hidden = !canShow\(\); \}/);
  assert.match(bd, /function choose\(name\) \{[^]*?if \(face\) drawFace\(\); else if \(showBtn\) showBtn\.hidden = !canShow\(\);/);
  assert.match(bd, /function enterFace\(\) \{\s*if \(face \|\| !canShow\(\)\) return;/);
  assert.match(bd, /function drawFace\(\) \{\s*const block = clientBlock\(copy, pattern\);\s*if \(!block\) \{ faceEl\.replaceChildren\(\); return; \}/);
  assert.match(bd, /const card = whyCard\(review, copy, pattern\); if \(card\) renderWhy\(faceEl, \{ card, onBack: closeWhy \}\);/);
});
