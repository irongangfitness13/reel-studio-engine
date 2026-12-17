// Anatomy Studio, headless: set up a shot by its on-screen control names and save the transparent PNG frames,
// with no one clicking. Called by `reel-engine anatomy-clip`; can also be run on its own:
//
//   node export.cjs --setup '{"Region":"Lower","Pattern":"Knees caving","Camera":"Front"}' --out DIR [--size 1080x1920]
//                   [--clip rep|hold] [--seconds S] [--list]
//
// It needs Node and Playwright's Chromium. Three.js, lil-gui and JSZip come from a local node_modules folder
// (ANATOMY_NODE_MODULES, default ~/.cache/reel-engine-dev/node/node_modules), never from the CDN, so it works where
// jsDelivr is blocked. Install them once:  npm install --prefix ~/.cache/reel-engine-dev/node three@0.170.0 lil-gui@0.19.2 jszip@3.10.1
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');

function args(argv) {
  const a = { size: '1080x1920', clip: 'rep' };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--list') a.list = true;
    else if (['--setup', '--out', '--size', '--clip', '--seconds'].includes(k)) a[k.slice(2)] = argv[++i];
    else throw new Error(`unknown argument ${k}`);
  }
  if (!/^\d+x\d+$/.test(a.size)) throw new Error('--size must look like 1080x1920');
  if (!['rep', 'hold'].includes(a.clip)) throw new Error('--clip must be rep or hold');
  a.setup = a.setup ? JSON.parse(a.setup) : {};
  if (!a.list && !a.out) throw new Error('--out DIR is required');
  return a;
}

function loadPlaywright() {
  try { return require('playwright'); } catch (e) {}
  const { execSync } = require('child_process');
  const root = execSync('npm root -g').toString().trim();
  return require(path.join(root, 'playwright'));
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };

(async () => {
  const a = args(process.argv.slice(2));
  const studio = path.resolve(__dirname, '..');
  const nm = process.env.ANATOMY_NODE_MODULES || path.join(os.homedir(), '.cache/reel-engine-dev/node/node_modules');
  for (const f of ['three/build/three.module.js', 'lil-gui/dist/lil-gui.esm.js', 'jszip/dist/jszip.min.js'])
    if (!fs.existsSync(path.join(nm, f)))
      throw new Error(`missing ${f} in ${nm}; run: npm install --prefix ~/.cache/reel-engine-dev/node three@0.170.0 lil-gui@0.19.2 jszip@3.10.1`);
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1000, height: 1200 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', route => {
      const u = new URL(route.request().url());
      let file;
      if (u.host === 'studio.local') file = path.join(studio, decodeURIComponent(u.pathname === '/' ? '/index.html' : u.pathname));
      else if (u.host === 'cdn.jsdelivr.net') {
        const m = u.pathname.match(/^\/npm\/((?:@[^/]+\/)?[^@/]+)@[^/]+\/(.*)$/);
        if (m) file = path.join(nm, m[1], m[2]);
      }
      if (!file) return route.abort();                       // nothing else leaves the machine
      const root = u.host === 'studio.local' ? studio : nm;
      if (!path.resolve(file).startsWith(path.resolve(root) + path.sep) || !fs.existsSync(file))
        return route.fulfill({ status: 404, body: 'not found' });
      route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
    });
    await page.goto('http://studio.local/');
    await page.waitForFunction(() => window.__studio, null, { timeout: 60000 }).catch(() => {
      throw new Error(`the studio did not start${errors.length ? ': ' + errors.join('; ') : ''}`);
    });
    const P = await page.evaluate(s => window.__studio.configure(s), a.setup);
    if (a.list) {
      console.log(JSON.stringify(await page.evaluate(() => window.__studio.controls()), null, 1));
      return;
    }
    const seconds = a.seconds ? Number(a.seconds) : null;
    const frames = await page.evaluate(async o => {
      const shots = await window.__studio.exportFrames({ noZip: true, size: o.size, mode: o.clip === 'rep' ? 'One rep' : 'Hold',
        fit: true, frames: o.seconds ? Math.round(o.seconds * 30) : undefined });
      const out = [];
      for (const b of shots) {
        const u8 = new Uint8Array(await b.arrayBuffer());
        let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
        out.push(btoa(s));
      }
      return out;
    }, { size: a.size, clip: a.clip, seconds });
    fs.mkdirSync(a.out, { recursive: true });
    frames.forEach((b64, i) => fs.writeFileSync(path.join(a.out, `frame_${String(i).padStart(4, '0')}.png`), Buffer.from(b64, 'base64')));
    if (errors.length) throw new Error(`page errors: ${errors.join('; ')}`);
    console.log(JSON.stringify({ frames: frames.length, size: a.size, region: P.region, out: a.out }));
  } finally { await browser.close(); }
})().catch(e => { console.error(`anatomy export: ${e.message}`); process.exit(1); });
