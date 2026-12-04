// Generates the lower-body solve() fixtures over a parameter grid (every pattern x both movements x four depths, plus
// a few extremes around the first pattern, Ideal).
//
// --current: imports tools/anatomy-studio/lower/model.js and writes fixtures/lower-solve-1.10.json (the 1.10 foot
// model: big-toe ball and inside heel). Regenerate it only when the model is meant to change, and say which readings
// moved (lower.test.mjs prints them against the 1.9 record). From the repo root:
//   node --import ./tests/anatomy/register.mjs tests/anatomy/make-lower-fixture.mjs --current
//
// fixtures/lower-solve.json is the 1.9 record (kept so the moved readings can be listed). IMPORTANT: that mode extracts the model from the inline <script type="module"> of the Phase 1 page, which no longer
// exists in the working tree (the model now lives in tools/anatomy-studio/lower/model.js). It is documented as running
// against commit 55d0772's index.html. To regenerate:
//   git show 55d0772:tools/anatomy-studio/index.html > /tmp/x.html
//   node --import ./tests/anatomy/register.mjs tests/anatomy/make-lower-fixture.mjs /tmp/x.html
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { roundAll } from './serialize.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const FIXTURE_PATH = join(HERE, 'fixtures', 'lower-solve.json');
export const CURRENT_PATH = join(HERE, 'fixtures', 'lower-solve-1.10.json');

const NAMES = ['PRESETS', 'DEFAULTS', 'solve', 'REST'];

// Evaluate the pure model section (const HEIGHT ... const REST) with three imported; the DOM-reading
// P / location.hash lines are dropped.
async function loadModel(htmlPath) {
  const html = readFileSync(htmlPath, 'utf8');
  const start = html.indexOf('const HEIGHT');
  const restIdx = html.indexOf('const REST =');
  if (start < 0 || restIdx < 0) throw new Error('model section not found in ' + htmlPath);
  const end = html.indexOf('\n', restIdx);
  const body = html.slice(start, end).split('\n')
    .filter(l => !/^const P = |location\.hash|^P\.playing/.test(l)).join('\n');
  const dir = mkdtempSync(join(tmpdir(), 'anatomy-model-'));
  const file = join(dir, 'model.mjs');
  writeFileSync(file, `import * as THREE from 'three';\n${body}\nexport { ${NAMES.join(', ')} };\n`);
  try { return await import(pathToFileURL(file).href); } finally { rmSync(dir, { recursive: true, force: true }); }
}

export async function buildFixture(htmlPath) {
  const model = htmlPath === '--current' ? await import('../../tools/anatomy-studio/lower/model.js') : await loadModel(htmlPath);
  const { PRESETS, DEFAULTS, solve, REST } = model;
  const grid = [];
  for (const k of Object.keys(PRESETS))
    for (const exercise of ['Squat', 'Single-leg squat'])
      for (const depth of [0, 0.3, 0.65, 1])
        grid.push({ ...DEFAULTS, ...PRESETS[k], exercise, depth });
  const ideal = { ...DEFAULTS, ...PRESETS[Object.keys(PRESETS)[0]], depth: 0.65 };
  for (const exercise of ['Squat', 'Single-leg squat'])
    for (const extra of [{ knee: -1 }, { lean: 25 }, { toeOut: 35, stance: 0.25 }])
      grid.push({ ...ideal, ...extra, exercise });
  return roundAll({
    rest: [...REST].map(([key, len]) => [key, len]),
    cases: grid.map(params => ({ params, S: solve(params) })),
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  if (!process.argv[2]) throw new Error('usage: make-lower-fixture.mjs --current | <path to the 55d0772 index.html>');
  const fixture = await buildFixture(process.argv[2]);
  const out = process.argv[2] === '--current' ? CURRENT_PATH : FIXTURE_PATH;
  writeFileSync(out, JSON.stringify(fixture, null, 1) + '\n');
  console.log(`wrote ${out}: ${fixture.cases.length} cases, ${fixture.rest.length} rest lengths`);
}
