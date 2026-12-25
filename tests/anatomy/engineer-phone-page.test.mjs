// tests/anatomy/engineer-phone-page.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
const root = new URL('../../tools/', import.meta.url);
const read = p => readFileSync(new URL(p, root), 'utf8');
const importMap = html => JSON.parse(html.match(/<script type="importmap">\s*([\s\S]*?)<\/script>/)[1]).imports;

test('index.html: the Studio\'s import map, boot only, phone metas, manifest link', () => {
  const html = read('engineer/index.html');
  assert.deepEqual(importMap(html), importMap(read('anatomy-studio/index.html')));
  assert.match(html, /<script type="module" src="\.\/boot\.js"><\/script>/);
  assert.ok(!/main\.js/.test(html), 'main.js loads only after the gate');
  assert.ok(!/cdn\.jsdelivr\.net/.test(html.replace(/<script type="importmap">[\s\S]*?<\/script>/, '')), 'no CDN outside the import map');
  assert.match(html, /viewport-fit=cover/); assert.match(html, /apple-mobile-web-app-capable/);
  assert.match(html, /<link rel="manifest" href="\.\/manifest\.webmanifest">/);
  for (const d of ['–', '—']) assert.ok(!html.includes(d));
});

test('gate stub passes an open page; boot imports gate then main', async () => {
  const { pass } = await import('../../tools/engineer/gate.js');
  assert.deepEqual(await pass(), { email: null, signOut: null, api: null });
  const boot = read('engineer/boot.js');
  assert.ok(boot.indexOf("import('./gate.js')") < boot.indexOf("import('./main.js')"));
});

test('every import from the page is ./, ../anatomy-studio/ or ../body-engineer/ (the app\'s sync rewrites both prefixes)', () => {
  for (const f of readdirSync(new URL('engineer/', root)).filter(f => f.endsWith('.js'))) {
    for (const m of read('engineer/' + f).matchAll(/from\s+['"]([^'"]+)['"]|import\(['"]([^'"]+)['"]\)/g)) {
      const s = m[1] || m[2];
      if (s.startsWith('.')) assert.ok(s.startsWith('./') || s.startsWith('../anatomy-studio/') || s.startsWith('../body-engineer/'), `${f}: ${s}`);
      else assert.ok(['three', 'lil-gui'].includes(s) || s.startsWith('three/addons/'), `${f}: ${s}`);
    }
  }
});

test('the capture and breakdown screens reach for no CDN and no Google storage at run time', () => {
  for (const f of ['capture.js', 'breakdown.js', 'save.js', 'session.js', 'home.js', 'home-logic.js', 'sets.js']) {
    const src = read('engineer/' + f);
    assert.ok(!src.includes('cdn.jsdelivr.net'), f); assert.ok(!src.includes('storage.googleapis.com'), f);
  }
});

test('capture.js and save.js import under Node (no browser API at load) and main.js wires Film to them', async () => {
  const cap = await import('../../tools/engineer/capture.js');
  assert.equal(typeof cap.mount, 'function'); assert.equal(typeof cap.saveSessionVideo, 'function');
  const save = await import('../../tools/engineer/save.js');
  assert.equal(typeof save.saveVideo, 'function');
  const main = read('engineer/main.js'), html = read('engineer/index.html');
  assert.match(main, /mountCapture\(\$\('capture'\)/); assert.match(main, /onFilm: openCapture/);
  assert.match(html, /<section id="capture"/); assert.match(html, /<button id="back" class="back">Back<\/button>/);
  assert.ok(!/href="\.\.\/"/.test(html), 'the header back is a button; main.js sends the home to ../');
  assert.match(main, /location\.href = '\.\.\/'/);
});

test('every button and field on the capture screen is at least 44 px tall, and the doors 64', () => {
  const html = read('engineer/index.html');
  assert.match(html, /--tap:44px/);
  assert.match(html, /#capture input\[type="text"\], #capture input\[type="number"\] \{[^}]*min-height:var\(--tap\)/);
  assert.ok(!/(^|\n)\s*input\[type=/.test(html), 'the field rule is scoped to #capture, so the Adjust sheet is untouched');
  assert.match(html, /#capture \.door \{[^}]*min-height:64px/);
});

test('Save video reaches the share sheet with no wait, a closed screen opens nothing, and a failed account save can be retried', () => {
  const cap = read('engineer/capture.js'), main = read('engineer/main.js');
  // saveSessionVideo calls saveVideo before any await or then; the buttons call it straight from the tap
  const fn = cap.match(/export function saveSessionVideo\(([^)]*)\) \{([\s\S]*?)\n\}/)[2];
  assert.ok(fn.indexOf('saveVideo(') >= 0 && !/await/.test(fn.slice(0, fn.indexOf('saveVideo('))));
  const tap = cap.match(/const b = button\(only \?[\s\S]*?\{ className: 'cap-save' \}\)/)[0];
  assert.ok(!/await|getVideo|getSession/.test(tap), 'no awaited work in the tap handler');
  assert.match(main, /onSaveVideo: video \? \(\) => saveSessionVideo\(current, clip\.clipId, video\)/);
  assert.match(main, /openBreakdown\(\{\s*\.\.\.shared,/);   // the squat keeps Save video and close
  // analyse stops short of the breakdown once the screen is gone
  const analyse = cap.slice(cap.indexOf('async function analyse('));
  // ...and opens the clip it just analysed
  assert.match(analyse, /if \(!gone\) onBreakdown\(session, clip\.clipId\)/); assert.match(analyse, /gone \? undefined : analyseStep\(\)/);
  assert.match(main, /async function showBreakdown\(session, clipId, origin = 'capture'\) \{\s*current = session;\s*const clip = breakdownClip\(session, clipId\);/);
  assert.match(main, /onClose: \(\) => \{\s*if \(closeTarget\(origin\) === 'sets'\)[^\n]*\n\s*if \(!capture\) openCapture\(\);/);
  // the retry: on open, on the Analyse step and rows, and before Confirm talks to the server
  assert.match(cap, /retrySave\(s\)\.then/); assert.match(cap, /'Save to account'/); assert.match(main, /needsAccountSave\(next, who\?\.api\)/);
  assert.match(main, /if \(needsAccountSave\(s, who\?\.api\)\) s = \(await saveToAccount\(who\.api, s\)\)\.session \?\? s;/);   // a set opened from Sets
  const sets = read('engineer/sets.js');
  const setTap = sets.match(/const b = button\(only \?[\s\S]*?\{ className: 'set-save' \}\)/)[0];
  assert.ok(!/await|getVideo|getSession/.test(setTap), 'no awaited work in the Sets tap handler');
  assert.match(sets, /'Save to account'/); assert.match(sets, /toast\(saveFailureCopy\(kind\)\)/);
  assert.ok(!cap.includes("inputMode: 'numeric'") && cap.includes("inputMode: 'decimal'"));
});

test('no append call writes a null child as the text "null"', () => {
  for (const f of ['capture.js', 'breakdown.js', 'home.js', 'sets.js']) {
    const src = read('engineer/' + f);
    for (const m of src.matchAll(/\.append\(([^;]*)\);/g)) assert.ok(!/:\s*null\b/.test(m[1]), `${f}: ${m[0]}`);
    // the element helper drops null children before it appends them
    assert.match(src, /n\.append\(\.\.\.kids\.filter\(Boolean\)\)/, f);
  }
});

test('Confirm says Saved only when the pattern was stored; a failed account save says it stayed on the phone', () => {
  const main = read('engineer/main.js'), bd = read('engineer/breakdown.js'), cap = read('engineer/capture.js');
  assert.match(main, /const \{ session: saved \} = await saveToAccount\(who\.api, next\);\s*if \(!saved\) return 'Kept on this phone\. Not saved to your account yet\.';/);
  assert.match(bd, /typeof note === 'string' \? note : `Saved: \$\{pattern\}`/);
  assert.match(cap, /toast\(saveFailureCopy\(kind\)\)/); assert.ok(!cap.includes("toast('No signal."));
});

test('two analysed clips: the breakdown carries a Front and Side switch above the reads', () => {
  const main = read('engineer/main.js'), bd = read('engineer/breakdown.js');
  assert.match(main, /const views = clipViews\(session\);/);
  assert.match(main, /onPick: \(\) => showBreakdown\(current, v\.clipId, origin\)/);
  assert.match(bd, /views && views\.length > 1 \? el\('div', \{ className: 'chips bd-views', role: 'group', 'aria-label': 'View' \}/);
  assert.match(bd, /timeline, \.\.\.\(viewSwitch \? \[viewSwitch\] : \[\]\), reads,/);
});

test('a failed write to a session the account has is marked and sent again in full', () => {
  const main = read('engineer/main.js'), cap = read('engineer/capture.js');
  // Confirm: the pattern stays on the phone, the session is marked, and the coach reads where it is
  assert.match(main, /catch \{\s*current = syncFailed\(next\);[\s\S]{0,160}return 'Kept on this phone\. Not saved to your account yet\.';/);
  // Analyse: a second clip's failed update marks the session
  const analyse = cap.slice(cap.indexOf('async function analyse('));
  assert.match(analyse, /session = syncFailed\(session\);/);
  // Save to account: an update over the account's copy with every clip, or a new document
  const save = cap.match(/export async function saveToAccount\(api, session\) \{([\s\S]*?)\n\}/)[1];
  assert.match(save, /if \(w\.update\) await api\.updateSession\(w\.id, w\.doc, w\.clips\); else remoteId = await api\.saveSession\(session\.id, w\.doc, w\.clips\);/);
  assert.ok(!/saveSession\(sessionDoc|saveSession\(w\.doc/.test(cap), 'every saveSession call passes the session id first');
  assert.match(read('engineer/gate.js'), /saveSession\(id, doc, clipDocs\)/); assert.match(read('engineer/README.md'), /saveSession\(id, doc, clipDocs\)/);
});

test('a filmed set is kept on the phone before tracking, and a failed track keeps it with Track again', () => {
  const cap = read('engineer/capture.js');
  const track = cap.slice(cap.indexOf('async function track('), cap.indexOf('function trackFailed('));
  assert.ok(track.indexOf('store.putVideo(') >= 0 && track.indexOf('store.putVideo(') < track.indexOf('trackVideo('), 'putVideo before trackVideo');
  assert.ok(track.indexOf('store.putSession(kept)') < track.indexOf('trackVideo('), 'the filmed session is stored before tracking');
  assert.ok(!/disposeChosen\(\)/.test(track.slice(track.indexOf('} catch (e) {'))), 'no failure path throws the clip away');
  assert.match(track, /trackFailed\(kept,/);
  assert.match(read('engineer/awake.js'), /wakeLock\?\.request\('screen'\)/);
  assert.match(track, /addEventListener\('visibilitychange', onVisible\)/); assert.match(track, /removeEventListener\('visibilitychange', onVisible\)/);
  assert.match(track, /seekHooks\.reseek\?\.\(\)/);
  assert.match(cap, /button\('Track again', \(\) => trackAgain\(s\)/);
  assert.match(cap, /if \(s\.state === 'filmed'\) return resumeFilmed\(s\);/);
});

test('a Sets row can be deleted from the phone, asked once in the page\'s own markup', () => {
  const sets = read('engineer/sets.js'), cap = read('engineer/capture.js'), store = read('engineer/store.js'), html = read('engineer/index.html');
  assert.match(sets, /button\('Delete', \(\) => askDelete\(/);
  assert.match(sets, /await store\.deleteSession\(get\(\)\.id\)/);
  assert.match(sets, /button\('Keep',/);
  assert.match(sets, /deleteCopy\(get\(\)\)/);
  assert.ok(!/window\.confirm|\bconfirm\(/.test(sets), 'no window.confirm');
  assert.ok(!/Earlier sessions|askDelete/.test(cap), 'the list moved out of the Film screen');
  assert.match(store, /tx\.objectStore\('videos'\)\.delete\(IDBKeyRange\.bound\(id \+ ':'/);   // the second clip's video goes too
  assert.match(store, /navigator\?\.storage\?\.persist\?\.\(\)/);
  assert.match(html, /#sets \.set-ask/);
});

test('the second view is the one not yet used, and a third is never offered', () => {
  const cap = read('engineer/capture.js');
  assert.match(cap, /done && nextViews\(s\)\.length \? button\('Add the other view'/);
  assert.match(cap, /const allowed = adding \? nextViews\(session\)/);
});

test('fixed copy for a failed video save; the gate and README give updateSession its clip docs', () => {
  const cap = read('engineer/capture.js');
  assert.match(cap, /toast\('Could not save the video\. Try again\.'\)/); assert.ok(!cap.includes('${e.message}'));
  assert.match(read('engineer/gate.js'), /updateSession\(id, patch, clipDocs = \[\]\)/);
  assert.match(read('engineer/README.md'), /updateSession\(id, patch, clipDocs = \[\]\)/);
});

test('the Film screen has a movement picker and a load note', () => {
  const cap = readFileSync(new URL('../../tools/engineer/capture.js', import.meta.url), 'utf8');
  assert.match(cap, /import \{[^}]*cardList[^}]*\} from '\.\/cards\.js'/);
  assert.match(cap, /id: 'exercise'/); assert.match(cap, /id: 'exercise-door'/); assert.match(cap, /LOAD_KINDS/); assert.match(cap, /loadNote\(/);
  assert.doesNotMatch(cap, /\bFILM\b/);
  const session = readFileSync(new URL('../../tools/engineer/session.js', import.meta.url), 'utf8');
  assert.doesNotMatch(session, /export const FILM/);
  const html = readFileSync(new URL('../../tools/engineer/index.html', import.meta.url), 'utf8');
  assert.match(html, /\.cap-load/); assert.match(html, /\.cap-pick/);
});

test('a resumed clip keeps its own movement and a finished set clears the pick', () => {
  const cap = readFileSync(new URL('../../tools/engineer/capture.js', import.meta.url), 'utf8');
  assert.match(cap, /resume = s;[^\n]*\n\s*exerciseId = s\.typed\?\.exercise \?\? s\.exercise/);
  assert.match(cap, /session = null; exerciseId = null/);
});

test('the screen wake lock is one module, used by the Film screen and the breakdown', async () => {
  const { holdAwake } = await import('../../tools/engineer/awake.js');
  const h = holdAwake({ defaultView: null });          // no navigator: a harmless hold
  h.again(); h.release();
  assert.match(read('engineer/awake.js'), /export function holdAwake\(doc\)/);
  assert.match(read('engineer/capture.js'), /import \{ holdAwake \} from '\.\/awake\.js'/);
  assert.match(read('engineer/breakdown.js'), /import \{ holdAwake \} from '\.\/awake\.js'/);
  assert.ok(!/function holdAwake\(\)/.test(read('engineer/capture.js')));
});
