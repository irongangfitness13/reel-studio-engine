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
  assert.match(html, /input\[type="text"\], input\[type="number"\][^}]*min-height:var\(--tap\)/);
  assert.match(html, /#capture \.door \{[^}]*min-height:64px/);
});
