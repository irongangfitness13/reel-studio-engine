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
  assert.deepEqual(await pass(), { email: null, signOut: null });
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
