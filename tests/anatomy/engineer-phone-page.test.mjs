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
  for (const f of ['capture.js', 'breakdown.js', 'save.js', 'session.js']) {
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
  assert.match(main, /mountCapture\(\$\('capture'\)/); assert.match(main, /\$\('film'\)/);
  assert.match(html, /<button id="film"/); assert.match(html, /<section id="capture"/);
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
  // analyse stops short of the breakdown once the screen is gone
  const analyse = cap.slice(cap.indexOf('async function analyse('));
  assert.match(analyse, /if \(!gone\) onBreakdown\(session\)/); assert.match(analyse, /gone \? undefined : analyseStep\(\)/);
  assert.match(main, /onClose: \(\) => \{ if \(!capture\) openCapture\(\);/);
  // the retry: on open, on the Analyse step and rows, and before Confirm talks to the server
  assert.match(cap, /await retrySave\(s\)/); assert.match(cap, /'Save to account'/); assert.match(main, /needsAccountSave\(next, who\?\.api\)/);
  assert.ok(!cap.includes("inputMode: 'numeric'") && cap.includes("inputMode: 'decimal'"));
});

test('no append call writes a null child as the text "null"', () => {
  for (const f of ['capture.js', 'breakdown.js']) {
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
