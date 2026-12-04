// Generates fixtures/lower-solve.json: the Phase 1 lower-body model's solve() output over a parameter grid.
//
// IMPORTANT: this must be run against tools/anatomy-studio/index.html as of commit 55d0772, i.e. BEFORE the
// page is split into modules (the model is extracted from the page's inline <script type="module">).
// To regenerate later: `git show 55d0772:tools/anatomy-studio/index.html` into a temp file and pass its
// path as the first argument, e.g.
//   git show 55d0772:tools/anatomy-studio/index.html > /tmp/phase1.html
//   node --import ./tests/anatomy/register.mjs tests/anatomy/make-lower-fixture.mjs /tmp/phase1.html
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { roundAll } from './serialize.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_HTML = join(HERE, '..', '..', 'tools', 'anatomy-studio', 'index.html');
export const FIXTURE_PATH = join(HERE, 'fixtures', 'lower-solve.json');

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

export async function buildFixture(htmlPath = DEFAULT_HTML) {
  const { PRESETS, DEFAULTS, solve, REST } = await loadModel(htmlPath);
  const grid = [];
  for (const k of Object.keys(PRESETS))
    for (const exercise of ['Squat', 'Single-leg squat'])
      for (const depth of [0, 0.3, 0.65, 1])
        grid.push({ ...DEFAULTS, ...PRESETS[k], exercise, depth });
  const ideal = { ...DEFAULTS, ...PRESETS['Ideal (tripod foot)'], depth: 0.65 };
  for (const exercise of ['Squat', 'Single-leg squat'])
    for (const extra of [{ knee: -1 }, { lean: 25 }, { toeOut: 35, stance: 0.25 }])
      grid.push({ ...ideal, ...extra, exercise });
  return roundAll({
    rest: [...REST].map(([key, len]) => [key, len]),
    cases: grid.map(params => ({ params, S: solve(params) })),
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const fixture = await buildFixture(process.argv[2] || DEFAULT_HTML);
  writeFileSync(FIXTURE_PATH, JSON.stringify(fixture, null, 1) + '\n');
  console.log(`wrote ${FIXTURE_PATH}: ${fixture.cases.length} cases, ${fixture.rest.length} rest lengths`);
}
