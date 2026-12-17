# Engineer on the phone, Part 2: the phone shell. Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Anatomy Studio's lower body, its patterns and the Knees caving chain story open on the coach's phone at `app.irongangfit.com/engineer`, behind the training app's coach sign in, installable to the home screen, usable with one thumb, and working with no network once cached.

**Architecture:** Two repos, one page. The engine repo gains `tools/engineer/`, a static page that imports the Studio's own modules (model, rigs, regions, stories) and draws them for a thumb: full bleed figure, a bottom bar (depth, Play, Compare, Adjust), pattern chips and story step cards. The lower rig learns one render only key, `highlight`, so a step can light the pelvis, femur, knee, foot or glutes. The training app repo owns serving: a sync script copies a named engine commit into `web/engineer/`, vendors Three.js, lil-gui and JSZip and rewrites the CDN imports; Firebase Hosting rewrites `/engineer` to the page; the app's service worker keeps an `igt-engineer-*` cache apart from the app shell; a small Firebase gate lets only `users/{uid}.role == "coach"` load the Studio.

**Tech Stack:** Browser ES modules, Three.js 0.170.0, lil-gui 0.19.2, JSZip 3.10.1 (vendored, no CDN on the phone). Node 22 tests (`node:test`) in both repos. Firebase Hosting, Auth and Firestore (web SDK 13.1.0 via esbuild, as the app already does). Python untouched.

**Spec:** `docs/superpowers/specs/2026-12-17-engineer-phone-design.md`, section "Part 2. The phone shell (door two)", plus Goals, Non-goals, Anti-goals and Constraints. Part 1 (merged into branch `feature/engineer-phone-design`, PR #16) supplies the drivers, the cave table and the story data this plan draws.

## Where the work runs

- **Engine (Tasks 1 to 3):** worktree `/Users/joshgangaware/Documents/reel-studio-engine/.worktrees/week-6`, branch `feature/engineer-phone-part-2`, created off `feature/engineer-phone-design` at 744cf7f. Its PR targets `feature/engineer-phone-design` (stacks on PR #16). Node suite: `export PATH="$HOME/.cache/reel-engine-dev/node/bin:$PATH"; node --import ./tests/anatomy/register.mjs --test tests/anatomy/*.test.mjs`. Python suite (`PYTHONPATH=. ~/.local/share/reel-engine/venv/bin/python3.14 -m unittest discover tests`) must stay at Ran 361, OK; `tests/test_anatomy_studio.py` runs the Node suite inside it.
- **App (Tasks 4 to 7):** repo `/Users/joshgangaware/iron-gang-training`. Before Task 4: `git fetch origin && git worktree add .claude/worktrees/engineer-phone -b engineer-phone origin/main` and work there (the repo's existing worktree folder, excluded locally; the main checkout is on another branch with its own open PR). The Firebase emulators need Java: `export PATH=/opt/homebrew/opt/openjdk@21/bin:$PATH` before `npm run dev`. Its PR targets `main`. Tests: `node --test tests/engineer-*.test.mjs`. **Never deploy in this plan**; Josh deploys (pull main, `npm run build`, then deploy).
- The shell's cwd resets between Bash calls: start every command with `cd` to the right worktree.
- Pushes only on Josh's word. Never force push, never merge, never enable auto merge. The engine repo is public: never a client name in a file, commit message, PR body or URL (a workflow fails the push if one appears).

## Global Constraints

- "Browser only, no bundler. The Studio and Body Engineer are static ES modules on Three.js 0.170, lil-gui 0.19.2 and JSZip 3.10.1 from jsDelivr. On the phone the libraries are served from the app itself and cached by the app's service worker." No CDN at run time on the phone.
- "Nothing with a person in it goes in the engine repo." "A client's name, video or landmarks ever landing in the public engine repo, a commit message or a URL" is an anti-goal.
- Voice: "plain words, the why, no hype, no dashes as punctuation, no emoji. Inches, feet and pounds on anything the client sees; metric inside the engine. The foot is 'big-toe ball and inside heel', never 'tripod'." In the phone's own copy write "big toe ball" (the stories test forbids every dash character in client copy; Part 1 set this). The Studio's own slider labels keep their hyphens: they show only inside Adjust.
- Anti-goals: "A number shown as a bare measurement": every read on the phone carries its label. No "fixed", "cured", "healed", "pain free". "A screen that needs two hands or a desk. If a control is smaller than a thumb, it is wrong": every tappable control is at least 44 by 44 CSS px.
- "Rib cage, pelvis and centre of mass first. Knees and feet are evidence of a driver, not the headline."
- `highlight` is a render key only: never stored in `P`, never written into a link, never in `DEFAULTS` or a preset. With it absent or empty the rigs draw exactly what they draw today, so no fixture moves.
- Training app: "Firebase Hosting serves `web/`, with a `**` rewrite to `index.html` and named rewrites before it. Firestore: `users/{uid}` carries `{wid, role}`. A service worker caches the app shell. Sign in is by email code." Hosting serves an existing file or directory index before any rewrite. Builder's call, replacing the spec's `^/engineer(/.*)?$` rewrite: the page's module URLs are relative (`./boot.js`, `./anatomy-studio/...`, so the same file opens on the Mac from the engine repo), and a document served at `/engineer` would resolve them against `/`; so `/engineer` redirects (301) to `/engineer/`, where Hosting serves `web/engineer/index.html` as the directory index, and every address of the page is written `/engineer/`.
- The sync's copy is committed in the app repo: "a deploy of the app is a deploy of a known engine version."
- Commits end with exactly `Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>`. PR bodies end with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
- No feature needs a paid AI key. Nothing here touches MailerLite or the live website forms.

## Review Focus

1. A pattern chip tapped in the middle of the story (Compare on, step 3 showing): the story area clears, the highlight clears, the figure takes the new preset at the current depth, Compare stays on. Test in Task 2 (`selectPattern`, `storyFor`, `highlightFor`).
2. A Knees caving link made before 1.13 (foot first sliders, no `cave` key) opened on the phone: the page opens, the chip row shows Knees caving, and step 1 of the story resets the figure to the pelvis driven values. Test in Task 2 (`stepFigure` over a legacy `P`).
3. The gate with no network: a coach who has passed before passes again; a client or a lead never passes; a signed out visitor goes to sign in; a `next` path that does not begin with `/engineer` is never followed. Test in Task 6 (`decide`, `isEngineerPath`).
4. The service worker never answers an `/engineer/...` module request with the app shell, never answers `/` from the engineer cache, and offline it still redirects `/engineer` to `/engineer/` so the page's relative URLs hold. Test in Task 5.
5. A short viewport (375 by 600): the figure keeps at least 40 percent of the height and the chip row stays on screen. Browser check in Task 7 (the controller runs it in the browser pane).

---

### Task 1: The lower rig lights up a part (engine)

**Files:**
- Modify: `tools/anatomy-studio/core/stage.js` (one material), `tools/anatomy-studio/lower/rig.js`
- Modify: `tools/anatomy-studio/README.md` (Stories section, two sentences), `CHANGELOG.md` (under `## 1.13.0 (unreleased)`)
- Test: `tests/anatomy/engineer-phone-highlight.test.mjs`

**Interfaces:**
- Consumes: `HIGHLIGHTS` from `tools/anatomy-studio/stories/goblet-squat.js` (`['pelvis', 'femur', 'knee', 'foot', 'glutes']`); `MAT` from `core/stage.js` (`bone`, `boneDim`, `upper`, `ghost`, `grf`, `white`, `toe`); `LowerRig.update(p)` rebuilds `this.dyn` every call.
- Produces: `MAT.boneHi` (bone colour `0xe9e1d2`, roughness `.65`, `emissive: 0xD4B896`, `emissiveIntensity: 0.35`). `LowerRig.update(p)` reads `p.highlight` (an array of HIGHLIGHTS names, or absent). Every mesh and line added to `rig.dyn` carries `userData.part`, one of `'pelvis'`, `'spine'`, `'femur'`, `'knee'`, `'tibia'`, `'foot'`, `'muscle'`, `'force'`; muscle meshes also carry `userData.muscle` (the muscle id). `export const GLUTES = ['gmax', 'gmed']`.

Parts: pelvis = wings, rami, ischium, tuberosities, ASIS, sacrum. spine = vertebrae, ribcage, head, the ghost body capsules. femur = femoral head, neck, greater trochanter, shaft, the hip halos (`hipAbd`, `outerHip`). knee = condyles, patella, tibial plateau, the knee marker sphere, the big toe line and its cross bar, the knee halos (`valgus`, `varus`). tibia = tibia shaft, tuberosity, fibula, both malleoli. foot = the rear foot group, navicular, metatarsals, toes, the pressure plate. force = the ground force arrow, cone, dashed line and centre of pressure sphere. muscle = every muscle tube.

Rule, applied after the figure is built, only when `p.highlight` is a non empty array: a bone mesh (material `MAT.bone`) whose part is in the highlight takes `MAT.boneHi`; every other bone mesh takes `MAT.boneDim`; `spine` and `force` meshes become `visible = false` (force stays visible when `'foot'` is highlighted); the pressure plate stays visible only when `'foot'` is highlighted; a muscle whose id is in `GLUTES` keeps its material when `'glutes'` is highlighted, every other muscle gets a clone of its material with `transparent: true, opacity: 0.2`. The `cutaway` dimmed leg (`MAT.boneDim` today) is left as it is. With `p.highlight` absent or empty nothing in this rule runs.

- [ ] **Step 1: Write the failing test**

```js
// tests/anatomy/engineer-phone-highlight.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { DEFAULTS, PRESETS } from '../../tools/anatomy-studio/lower/model.js';
import { HIGHLIGHTS } from '../../tools/anatomy-studio/stories/goblet-squat.js';
register('./scene-stub-resolver.mjs', import.meta.url);
const { LowerRig, GLUTES } = await import('../../tools/anatomy-studio/lower/rig.js');
const { scene, MAT } = await import('../../tools/anatomy-studio/core/scene.js');

const PARTS = ['pelvis', 'spine', 'femur', 'knee', 'tibia', 'foot', 'muscle', 'force'];
const base = { ...DEFAULTS, ...PRESETS['Knees caving'], exercise: 'Squat', depth: 0.8, bones: true, muscles: true,
  pressure: true, force: true, loads: true, toeLine: true, ghost: true, colorBy: 'Activity' };
const look = rig => { const out = []; rig.dyn.traverse(o => { if (o.isMesh || o.isLine) out.push({ part: o.userData.part, muscle: o.userData.muscle,
  mat: o.material === MAT.bone ? 'bone' : o.material === MAT.boneDim ? 'dim' : o.material === MAT.boneHi ? 'hi' : 'own',
  opacity: o.material.opacity, visible: o.visible }); }); return out; };
const rig = () => new LowerRig(scene);

test('every mesh names its part; no highlight draws today\'s figure', () => {
  const a = rig(); a.update(base); const b = rig(); b.update({ ...base, highlight: [] }); const c = rig(); c.update({ ...base, highlight: undefined });
  const A = look(a);
  assert.ok(A.length > 40);
  for (const m of A) assert.ok(PARTS.includes(m.part), `part missing: ${JSON.stringify(m)}`);
  assert.deepEqual(look(b), A); assert.deepEqual(look(c), A);
  assert.ok(A.some(m => m.mat === 'bone') && !A.some(m => m.mat === 'hi'));
  assert.deepEqual(GLUTES, ['gmax', 'gmed']); assert.deepEqual(HIGHLIGHTS, ['pelvis', 'femur', 'knee', 'foot', 'glutes']);
});

test('knee: knee bones lit, other bones dim, muscles faint, plate and force hidden', () => {
  const r = rig(); r.update({ ...base, highlight: ['knee'] }); const L = look(r);
  assert.ok(L.filter(m => m.part === 'knee' && m.mat === 'hi').length >= 3);
  for (const m of L.filter(m => ['pelvis', 'femur', 'tibia', 'foot'].includes(m.part) && m.mat !== 'own')) assert.equal(m.mat, 'dim', m.part);
  for (const m of L.filter(m => m.part === 'muscle')) assert.ok(m.opacity <= 0.2, m.muscle);
  for (const m of L.filter(m => m.part === 'spine' || m.part === 'force')) assert.equal(m.visible, false, m.part);
  assert.ok(L.filter(m => m.part === 'foot' && m.mat === 'own').every(m => m.visible === false), 'pressure plate hidden');
});

test('glutes: gmax and gmed keep their look, other muscles faint, bones dim', () => {
  const r = rig(); r.update({ ...base, highlight: ['glutes'] }); const L = look(r);
  for (const m of L.filter(m => m.part === 'muscle')) {
    if (GLUTES.includes(m.muscle)) assert.ok(m.opacity > 0.5, m.muscle); else assert.ok(m.opacity <= 0.2, m.muscle);
  }
  assert.ok(L.filter(m => m.part !== 'muscle' && m.mat !== 'own').every(m => m.mat === 'dim'));
});

test('foot: plate and force arrow stay, pelvis dims, foot bones lit', () => {
  const r = rig(); r.update({ ...base, highlight: ['foot'] }); const L = look(r);
  assert.ok(L.some(m => m.part === 'force' && m.visible));
  assert.ok(L.filter(m => m.part === 'foot' && m.mat === 'own').some(m => m.visible), 'pressure plate visible');
  assert.ok(L.filter(m => m.part === 'foot' && m.mat === 'hi').length >= 5);
  assert.ok(L.filter(m => m.part === 'pelvis').every(m => m.mat === 'dim'));
});
```

- [ ] **Step 2: Run it, expect failure**

Run: `cd /Users/joshgangaware/Documents/reel-studio-engine/.worktrees/week-6 && export PATH="$HOME/.cache/reel-engine-dev/node/bin:$PATH"; node --import ./tests/anatomy/register.mjs --test tests/anatomy/engineer-phone-highlight.test.mjs`
Expected: FAIL (`GLUTES` is not exported; `userData.part` undefined).

- [ ] **Step 3: Implement**

In `core/stage.js` add `boneHi` to `MAT` with the values above. In `lower/rig.js`: a module level `let part = 'pelvis'` is wrong (two rigs); instead make `add` inside `update` tag with a local `part` variable set before each section (`part = 'pelvis'`, `'spine'`, `'femur'`, …) and tag muscle meshes with `userData.muscle = s.m.id`; the pressure plate group's meshes get `part = 'foot'` (tag inside `pressurePlate` or after `add`). Export `GLUTES`. At the end of `update`, before `return S`, call a new method `applyHighlight(p.highlight)` that implements the rule by traversing `this.dyn`. Dim muscles with `mat.clone()` so `this.muscleMat` is not changed.

- [ ] **Step 4: Run the new test and the whole Node suite**

Run: the test file, then `node --import ./tests/anatomy/register.mjs --test tests/anatomy/*.test.mjs`
Expected: new file 4 pass; suite 242 pass, 0 fail (238 plus 4). The existing lower and feet fixtures must not change (they never set `highlight`).

- [ ] **Step 5: Docs**

`tools/anatomy-studio/README.md`, Stories section: "The lower rig takes one render only key, `highlight`, an array of the story's part names; a part in it is lit, the rest dims. It is never stored or put in a link." `CHANGELOG.md` under 1.13.0: one bullet, same content, naming `MAT.boneHi` and `userData.part`.

- [ ] **Step 6: Commit**

```bash
git add tools/anatomy-studio/core/stage.js tools/anatomy-studio/lower/rig.js tools/anatomy-studio/README.md CHANGELOG.md tests/anatomy/engineer-phone-highlight.test.mjs
git commit -m "Let the lower rig light up one part of the figure for the story" -m "Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

### Task 2: Units and the shell's pure logic (engine)

**Files:**
- Create: `tools/engineer/units.js`, `tools/engineer/shell.js`
- Test: `tests/anatomy/engineer-phone-units.test.mjs`, `tests/anatomy/engineer-phone-shell.test.mjs`

**Interfaces:**
- Consumes: `STORIES`, `figureFor`, `HIGHLIGHTS`, `READ_IDS` from `stories/goblet-squat.js`; `PRESETS`, `DEFAULTS`, `applyCave`, `solve`, `muscleState` from `lower/model.js`; `GLUTES` (Task 1 exports it from `lower/rig.js`; to keep `shell.js` free of the rig, define `GLUTES` in `shell.js` as the same literal, and the test asserts the two are equal). A region object (`lower`, `upper`, `full`) with `id`, `PRESETS`, `presetKey`, `compareKey`, `phaseKey`, optional `compareOptions(P)`.
- Produces, `units.js`: `inches(m, d = 1) -> string` ("1.2 in"), `deg(v) -> string` ("15°", whole degrees), `pct(v) -> string` ("80%", v clamped to 0..1.2), `kneeLineText(overBigToe_m) -> string` ("over it" when |m| < 0.005, else "1.2 in inside" or "1.2 in outside").
- Produces, `shell.js`: `chipsFor(region, P) -> string[]`; `storyFor(region, P) -> Step[] | null`; `selectPattern(P, region, name) -> P'` (a new object); `stepFigure(P, step) -> P'` (a new object); `highlightFor(step) -> string[]`; `readLines(step, S, ms) -> Line[]` with `Line = { kind: 'text' | 'bar', label: string, value: string | number, hot?: boolean }`; `figureLabels(region, P) -> { left: string, right: string }`; `GLUTES`.

Rules:
- `chipsFor`: `region.compareOptions ? region.compareOptions(P) : Object.keys(region.PRESETS)`.
- `storyFor`: `region.id === 'Lower' && P.exercise === 'Squat' ? (STORIES[P.preset] ?? null) : null`.
- `selectPattern`: `{ ...P, ...region.PRESETS[name], [region.presetKey]: name }` (what the Studio's Pattern control does; depth and stance are untouched).
- `stepFigure`: `const f = step.figure; const out = { ...P, ...PRESETS[f.preset], exercise: 'Squat', preset: f.preset }; for every key of f except cave: out[key] = f[key]; if typeof f.cave === 'number': applyCave(out, f.cave); if (!step.play) out.playing = false; return out`. Stance, toe out, compare and the shared keys come from `P`.
- `highlightFor`: `step ? [...step.highlight] : []`.
- `readLines(step, S, ms)`, with `l = S.legs[0]`, in the order of `step.read` (none when `step.read` is absent):
  - `femurBias` → `{ kind: 'text', label: 'Thigh starts turned out', value: deg(l.femurBias) }`
  - `kneeLine` → `{ kind: 'text', label: 'Knee against the big toe line', value: kneeLineText(l.overBigToe) }`
  - `innerKnee` → `{ kind: 'bar', label: 'Inner knee stress, what the position asks', value: l.loads.valgus, hot: true }`
  - `hipExt` → `{ kind: 'bar', label: 'Hip extensors, what the position asks', value: l.loads.hipExt }`, then, when any `ms` entry with `m.id` in `GLUTES` and `l.ls === 1` is `weak`, `{ kind: 'text', label: 'Glutes, what the muscle can give', value: 'under working, shown grey' }`.
- `figureLabels`: `{ left: P[region.compareKey], right: P[region.presetKey] }` (a client sees the pattern names, never "YOUR SETTINGS").

- [ ] **Step 1: Write the failing unit tests**

```js
// tests/anatomy/engineer-phone-units.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { inches, deg, pct, kneeLineText } from '../../tools/engineer/units.js';
test('client units', () => {
  assert.equal(inches(0.0254), '1.0 in'); assert.equal(inches(0.03), '1.2 in'); assert.equal(inches(0.03, 2), '1.18 in');
  assert.equal(deg(15.4), '15°'); assert.equal(deg(14.6), '15°'); assert.equal(deg(0), '0°');
  assert.equal(pct(0.8), '80%'); assert.equal(pct(1.5), '120%'); assert.equal(pct(-1), '0%');
  assert.equal(kneeLineText(-0.03), '1.2 in inside'); assert.equal(kneeLineText(0.03), '1.2 in outside');
  assert.equal(kneeLineText(0.002), 'over it'); assert.equal(kneeLineText(-0.004), 'over it');
  for (const s of [inches(0.03), deg(15), pct(0.8), kneeLineText(-0.03)]) for (const d of ['-', '–', '—']) assert.ok(!s.includes(d));
});
```

```js
// tests/anatomy/engineer-phone-shell.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { DEFAULTS, PRESETS, CAVE_ROWS, solve, muscleState, presetsFor } from '../../tools/anatomy-studio/lower/model.js';
import { STORIES, figureFor } from '../../tools/anatomy-studio/stories/goblet-squat.js';
import { chipsFor, storyFor, selectPattern, stepFigure, highlightFor, readLines, figureLabels, GLUTES } from '../../tools/engineer/shell.js';
import { inches } from '../../tools/engineer/units.js';
register('./scene-stub-resolver.mjs', import.meta.url);
const { lower } = await import('../../tools/anatomy-studio/lower/region.js');
const { upper } = await import('../../tools/anatomy-studio/upper/region.js');
const { loadState } = await import('../../tools/anatomy-studio/core/state.js');
const { GLUTES: RIG_GLUTES } = await import('../../tools/anatomy-studio/lower/rig.js');
const story = STORIES['Knees caving'];
const P0 = () => loadState('', [lower, upper]);
const BAN = ['-', '–', '—', 'tripod', 'measured', 'inferred', 'confirmed', 'fixed', 'cured', 'healed', 'pain free'];

test('chips and stories follow the region and the movement', () => {
  const P = P0();
  assert.deepEqual(chipsFor(lower, P), presetsFor('Squat'));
  assert.equal(storyFor(lower, P), null);                                   // Ideal
  assert.equal(storyFor(lower, { ...P, preset: 'Knees caving' }), story);
  assert.equal(storyFor(lower, { ...P, preset: 'Knees caving', exercise: 'Single-leg squat' }), null);
  assert.equal(storyFor(upper, { ...P, region: 'Upper', preset: 'Knees caving' }), null);
  assert.ok(Array.isArray(chipsFor(upper, P)) && chipsFor(upper, P).length >= 2 && chipsFor(upper, P).includes('Ideal'));
  assert.deepEqual(GLUTES, RIG_GLUTES);
});

test('a chip tap mid story: new preset, depth kept, story and highlight gone, compare kept', () => {
  const P = { ...stepFigure({ ...P0(), compare: true, stance: 0.15 }, story[2]), compare: true };
  const Q = selectPattern(P, lower, 'Ideal');
  assert.notEqual(Q, P);
  assert.equal(Q.preset, 'Ideal'); assert.equal(Q.knee, 0); assert.equal(Q.cave, 0); assert.equal(Q.depth, 0.8);
  assert.equal(Q.compare, true); assert.equal(Q.stance, 0.15);
  assert.equal(storyFor(lower, Q), null); assert.deepEqual(highlightFor(storyFor(lower, Q)?.[0] ?? null), []);
  assert.deepEqual(highlightFor(story[2]), ['knee']);
});

test('stepFigure: the step\'s values over the preset, the coach\'s stance kept, a legacy link reset', () => {
  const P = { ...P0(), stance: 0.14, toeOut: 20, compare: true, playing: true };
  const s1 = stepFigure(P, story[0]);
  assert.equal(s1.preset, 'Knees caving'); assert.equal(s1.pelvisTilt, 12); assert.equal(s1.femurBias, 15);
  assert.equal(s1.depth, 0); assert.equal(s1.cave, 0); assert.equal(s1.knee, 0); assert.equal(s1.pronation, 0.3);
  assert.equal(s1.stance, 0.14); assert.equal(s1.toeOut, 20); assert.equal(s1.compare, true); assert.equal(s1.playing, true);
  const s3 = stepFigure(P, story[2]);
  assert.equal(s3.depth, 0.8); assert.equal(s3.cave, 0.7); assert.equal(s3.knee, CAVE_ROWS.find(r => r[0] === 0.7)[1]);
  assert.equal(stepFigure(P, story[4]).playing, false);
  const legacy = loadState('#' + encodeURIComponent(JSON.stringify({ preset: 'Knees caving', pronation: 0.8, knee: -0.3, gluteMed: 0.2 })), [lower, upper]);
  assert.equal(legacy.preset, 'Knees caving'); assert.equal(legacy.pronation, 0.8);
  const back = stepFigure(legacy, story[0]);
  assert.equal(back.pronation, 0.3); assert.equal(back.knee, 0); assert.equal(back.pelvisTilt, 12);
  assert.notEqual(back, legacy);
});

test('read lines in client units, labelled, no banned words', () => {
  const lines = story.map(s => { const f = figureFor(s); const S = solve(f); return readLines(s, S, muscleState(f, S)); });
  assert.deepEqual(lines[0], []); assert.deepEqual(lines[3], []);
  assert.deepEqual(lines[1], [{ kind: 'text', label: 'Thigh starts turned out', value: '15°' }]);
  const S3 = solve(figureFor(story[2]));
  assert.deepEqual(lines[2], [{ kind: 'text', label: 'Knee against the big toe line', value: `${inches(-S3.legs[0].overBigToe)} inside` }]);
  assert.equal(lines[4].length, 3);
  assert.equal(lines[4][0].kind, 'bar'); assert.equal(lines[4][0].label, 'Inner knee stress, what the position asks'); assert.equal(lines[4][0].hot, true);
  assert.ok(typeof lines[4][0].value === 'number' && lines[4][0].value > 0);
  assert.equal(lines[4][1].label, 'Hip extensors, what the position asks'); assert.equal(typeof lines[4][1].value, 'number');
  assert.deepEqual(lines[4][2], { kind: 'text', label: 'Glutes, what the muscle can give', value: 'under working, shown grey' });
  for (const L of lines) for (const l of L) for (const s of [l.label, String(l.value)]) for (const b of BAN) assert.ok(!s.toLowerCase().includes(b), `${s}: ${b}`);
});

test('figure labels are the pattern names', () => {
  const P = { ...P0(), preset: 'Knees caving', compareTo: 'Ideal' };
  assert.deepEqual(figureLabels(lower, P), { left: 'Ideal', right: 'Knees caving' });
  assert.deepEqual(figureLabels(upper, { ...P, uPreset: 'Ideal', uCompareTo: 'Ideal' }), { left: 'Ideal', right: 'Ideal' });
});
```

- [ ] **Step 2: Run them, expect failure**

Run: `cd /Users/joshgangaware/Documents/reel-studio-engine/.worktrees/week-6 && export PATH="$HOME/.cache/reel-engine-dev/node/bin:$PATH"; node --import ./tests/anatomy/register.mjs --test tests/anatomy/engineer-phone-units.test.mjs tests/anatomy/engineer-phone-shell.test.mjs`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `units.js` and `shell.js`** with the signatures and rules above. Both files import nothing from the DOM or three (so `shell.js` imports model and stories only).

- [ ] **Step 4: Run the two files, then the whole Node suite**

Expected: 6 new tests pass; suite 248 pass, 0 fail.

- [ ] **Step 5: Commit**

```bash
git add tools/engineer/units.js tools/engineer/shell.js tests/anatomy/engineer-phone-units.test.mjs tests/anatomy/engineer-phone-shell.test.mjs
git commit -m "Add the phone shell's units and pure logic: chips, story steps, read lines" -m "Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

### Task 3: The page (engine)

**Files:**
- Create: `tools/engineer/index.html`, `tools/engineer/boot.js`, `tools/engineer/gate.js`, `tools/engineer/main.js`, `tools/engineer/sheet.js`, `tools/engineer/story-view.js`, `tools/engineer/README.md`
- Modify: `CHANGELOG.md`
- Test: `tests/anatomy/engineer-phone-page.test.mjs`

**Interfaces:**
- Consumes: Task 2's `shell.js` and `units.js`; the Studio's `core/stage.js` (`createStage(el, { width, height, clear })` returns `{ renderer, scene, camera, controls, ground, resize }`), `core/state.js` (`loadState(hash, regions)`, `saveState(P)`, `regionById`), `core/labels.js` (`labelPlace(region, P, rootX, camera, W, H)`), the three regions `lower`, `upper`, `full` (Region contract at the top of `core/state.js`: `makeRig(scene)`, `paramsFor(P, 'A' | 'B')`, `cams(P)`, `defaultCam`, `buildGui(gui, P, touch, hooks)`, `renderReadout(el, P, rigA, rigB, camName)`, `compareGap?.(P)`), and `lil-gui` through the import map.
- Produces: `tools/engineer/gate.js` exporting `async function pass() -> { email: string | null, signOut: (() => Promise<void>) | null }` (the engine's stub resolves `{ email: null, signOut: null }` at once: the page is open on the Mac; the training app's sync replaces this file with its Firebase gate of the same shape). `tools/engineer/boot.js`: `const { pass } = await import('./gate.js'); const who = await pass(); if (who) (await import('./main.js')).start(who);` so nothing of the Studio loads before the gate passes. `tools/engineer/main.js` exports `start(who)` and sets `window.__engineer = { P, update, setRegion, step, get rig() }` for checks. `index.html`'s import map is exactly the Studio's three entries (`three`, `three/addons/`, `lil-gui`), its only script is `<script type="module" src="./boot.js"></script>`, it links `./manifest.webmanifest` (the app's sync writes that file), and it carries `viewport-fit=cover` and `apple-mobile-web-app-capable`. Every relative import in `tools/engineer/*.js` into the Studio begins with `../anatomy-studio/` (the sync rewrites that prefix).

Layout and behaviour (the spec's drawing; styling within the Studio's palette, `--bg #111214`, `--panel #1b1c1f`, `--accent #D4B896`, `--punch #A82323`, is the builder's):

```
┌──────────────────────────┐
│ ◀ Engineer      Lower ▾  │  title; Sign out under it when who.signOut; region select
│       [3D figure]        │  #view, flex: 1, min-height 40vh; one finger orbits, two zoom, double tap resets
│   (Ideal | Knees caving) │  labels follow the figures (labelPlace), names from figureLabels
│  ○━━━━━━━━●━━━━━━━○      │  depth range 0..1 step .01 bound to P[region.phaseKey]; "Lift the other leg" for the stance
│ ▶ Play   ⇆ Compare  ⚙    │  Play toggles P.playing; Compare toggles P.compare; Adjust opens the sheet; Share copies the link
├──────────────────────────┤
│ Ideal  Knees caving  …   │  chips = chipsFor(region, P), horizontal scroll, the active one filled
│ Beside: Ideal  …         │  second chip row, shown only when Compare is on, bound to P[region.compareKey]
│ 1 of 5  Pelvis tipped…   │  story card when storyFor is not null: title, line, read lines, ◀ ▶, swipe
└──────────────────────────┘
```

- `start(who)`: `P = loadState(location.hash, [lower, upper, full])`; stage on `#view` sized from the element (a `ResizeObserver` calls `resize`); rigs built per region on first show, as the Studio's `rigsFor`; `layout()`, `update(phaseOverride)`, `setCam`, `repPhase`, `frame()` as the Studio's `main.js`, except `rigB.update({ ...pB, highlight })` where `highlight` is a module variable (never put on `P`), and `history.replaceState` writes `saveState(P)`.
- Chips: tap → `Object.assign(P, selectPattern(P, region, name))`, `story = storyFor(region, P)`, `stepIndex = story ? 0 : null`, `highlight = []`, then `showStep()` when a story exists; the chip rows redraw; `hooks.onPosition` style refresh of the compare list.
- `showStep(i)`: `Object.assign(P, stepFigure(P, story[i]))`; `highlight = highlightFor(story[i])`; render the card: "i+1 of n", `title`, `line`, then `readLines(step, rigB.S, rigB.ms)` after an `update()`: text lines as label and value, bars as label, `pct(value)` and a bar whose width is `clamp(value, 0, 1) * 100%` (`hot` uses `--punch`); `notes` as small lines when present. Play is disabled on a step with `play: false`. Prev and next are 44 px buttons; a horizontal swipe of more than 50 px on the card moves a step.
- Compare: `P.compare = !P.compare`; `layout(); setCam(cam)`; the Beside chip row appears, its tap sets `P[region.compareKey]`.
- Adjust (`sheet.js`: `openSheet(el)`, `closeSheet(el)`, `toggleSheet(el) -> boolean`, with `aria-expanded` on the button): the sheet holds one `lil-gui` (`new GUI({ container, title: 'Adjust' })`) with every region's folders built once through `region.buildGui(gui, P, touch, hooks)`, shown per region as the Studio's `showRegionFolders`, and the region's readout (`region.renderReadout(readoutEl, P, rigA, rigB, camName)`) refreshed on every `update()` while the sheet is open. A slider change marks dirty and redraws the chips (the Pattern control changes `P.preset`).
- Gestures: `controls.enablePan = false`; `controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }` (pan is off, so two fingers only zoom); `touch-action: none` on the canvas; a double tap (two `touchend` within 300 ms and 30 px) or `dblclick` calls `setCam(region.defaultCam)`.
- Region select: `setRegion(id)` as the Studio's (stop playing, swap rigs, default camera), then chips and story redraw (`story` is null outside Lower).
- Share: `navigator.share({ url })` when present, else `navigator.clipboard.writeText(url)`, with `url = location.origin + location.pathname + '#' + saveState(P)`; a 2 second "Link copied" toast. The hash is the Studio's own permalink format, so it opens on the Mac's Studio too.
- Sign out: when `who.signOut` is a function, a "Sign out" link under the title calls it; otherwise the link is not rendered.
- A caught error during `start` writes its message into `#view` in plain words instead of a blank page.

- [ ] **Step 1: Write the failing static test**

```js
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

test('every Studio import from the page is ../anatomy-studio/', () => {
  for (const f of readdirSync(new URL('engineer/', root)).filter(f => f.endsWith('.js'))) {
    for (const m of read('engineer/' + f).matchAll(/from\s+['"]([^'"]+)['"]|import\(['"]([^'"]+)['"]\)/g)) {
      const s = m[1] || m[2];
      if (s.startsWith('.')) assert.ok(s.startsWith('./') || s.startsWith('../anatomy-studio/'), `${f}: ${s}`);
      else assert.ok(['three', 'lil-gui'].includes(s) || s.startsWith('three/addons/'), `${f}: ${s}`);
    }
  }
});
```

- [ ] **Step 2: Run it, expect failure** (no `tools/engineer/index.html`).

- [ ] **Step 3: Write `index.html`, `boot.js`, `gate.js`, `sheet.js`, `story-view.js`, `main.js`** per the behaviour list. `story-view.js` exports `renderStep(el, { index, count, step, lines, onPrev, onNext })` and `attachSwipe(el, onDir)`; `main.js` owns everything else. Keep `main.js` under about 250 lines by leaning on the Studio's modules.

- [ ] **Step 4: Run the test file and the whole Node suite**

Expected: 3 new pass; suite 251 pass, 0 fail.

- [ ] **Step 5: Browser check on the Mac (the controller runs it)**

Serve the engine worktree root: `cd /Users/joshgangaware/Documents/reel-studio-engine/.worktrees/week-6 && python3 -m http.server 8765 --bind 127.0.0.1` (background), open `http://127.0.0.1:8765/tools/engineer/` in the browser pane at 375 by 812. Must see: the figure, the chip row with the five squat patterns, Ideal active. Tap Knees caving: the card "1 of 5, Pelvis tipped forward" with the line and no read line; Next: "2 of 5" with "Thigh starts turned out 15°"; Next twice more; step 5 shows two bars and the glutes line, Play disabled. Compare: two figures with labels "IDEAL" and "KNEES CAVING". Adjust: the slider folders and the readout. Share: the toast. Console: no errors. Take a screenshot of step 3 for the report. Stop the server.

- [ ] **Step 6: Docs**

`tools/engineer/README.md`: what the page is (the Studio for a thumb), how to open it on the Mac (the command above), the bottom bar and chips, the story, the gate contract (`pass()` shape, the app replaces the stub), what the training app's sync does to this folder (copies, rewrites the import map and the `../anatomy-studio/` prefix, writes `manifest.webmanifest`, `VERSION`, `files.json`), and the `highlight` key. `CHANGELOG.md` 1.13.0: one bullet for the page.

- [ ] **Step 7: Commit**

```bash
git add tools/engineer tests/anatomy/engineer-phone-page.test.mjs CHANGELOG.md
git commit -m "Add the Engineer phone page: the Studio for a thumb with the chain story" -m "Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

### Task 4: The sync script (training app)

**Files:**
- Modify: `package.json` (devDependencies `"three": "0.170.0"`, `"lil-gui": "0.19.2"`, `"jszip": "3.10.1"`; script `"sync:engineer": "node scripts/sync-engineer.mjs"`; script `"test:engineer": "node --test tests/engineer-*.test.mjs"`), `package-lock.json` (by `npm install`), `.gitignore` (one line: `web/engineer/gate.js`, because `npm run build` writes that file)
- Create: `scripts/sync-engineer.mjs`
- Test: `tests/engineer-sync.test.mjs`

**Interfaces:**
- Produces: `export async function syncEngineer({ engine, commit = 'HEAD', out = 'web/engineer', sw = 'web/sw.js', vendorFrom = 'node_modules' }) -> { commit: string, files: string[] }` and a CLI `node scripts/sync-engineer.mjs <engine-dir> [commit] [--out dir] [--sw file]` that prints the commit and the file count. Later tasks rely on: `out/VERSION` (the full commit hash and a newline), `out/files.json` (a sorted JSON array of served paths, each `/engineer/<relative path>`, including `/engineer/index.html`, `/engineer/VERSION`, `/engineer/manifest.webmanifest` and `/engineer/gate.js`, excluding `files.json` itself), `out/manifest.webmanifest`, and in `sw` the line `const ENGINEER = "igt-engineer-<first 7 of commit>";` replacing the existing `const ENGINEER = "igt-engineer-…";` line (the script fails if that line is missing).

Behaviour:
1. `git -C <engine> rev-parse <commit>` gives the full hash (fail on error). `git -C <engine> archive <hash> tools/anatomy-studio tools/body-engineer tools/engineer | tar -x -C <tmp>` extracts the three folders.
2. Empty `out` except `out/gate.js` (the app's build writes that; never copy the engine's stub `tools/engineer/gate.js`).
3. Copy `tools/anatomy-studio` → `out/anatomy-studio`, `tools/body-engineer` → `out/body-engineer`, `tools/engineer/*` → `out/*` (minus `gate.js`).
4. Rewrite in every `.html` and `.js` under `out` (not under `out/vendor`): `https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js` → `/engineer/vendor/three/build/three.module.js`; `https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/` → `/engineer/vendor/three/examples/jsm/`; `https://cdn.jsdelivr.net/npm/lil-gui@0.19.2/dist/lil-gui.esm.js` → `/engineer/vendor/lil-gui/lil-gui.esm.js`; `https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js` → `/engineer/vendor/jszip/jszip.min.js`. Fail, naming the file, if any `cdn.jsdelivr.net` remains afterwards.
5. In `out/*.js` and `out/index.html` only (the page's own files), rewrite `'../anatomy-studio/` → `'./anatomy-studio/` and `'../body-engineer/` → `'./body-engineer/` (both quote styles).
6. Vendor from `vendorFrom`: `three/build/three.module.js`; every `three/addons/<path>` found by scanning the copy's `.js` and `.html` for `three/addons/([^'"]+)` → `three/examples/jsm/<path>`; `lil-gui/dist/lil-gui.esm.js` → `out/vendor/lil-gui/lil-gui.esm.js`; `jszip/dist/jszip.min.js` → `out/vendor/jszip/jszip.min.js`. Fail if a source is missing.
7. Write `out/manifest.webmanifest`: `{ "name": "Iron Gang Engineer", "short_name": "Engineer", "start_url": "/engineer/", "scope": "/engineer/", "display": "standalone", "background_color": "#111214", "theme_color": "#111214", "icons": [ the app's three icons from web/manifest.webmanifest, same paths ] }` (builder's call: an iOS home screen icon added from `/engineer` must open `/engineer` standalone, and iOS reads the page's own manifest).
8. Write `out/VERSION`, then `out/files.json` over every file now under `out` plus `/engineer/gate.js`.
9. Rewrite the `ENGINEER` line in `sw`.

- [ ] **Step 1: Install the libraries and write the failing test**

Run: `cd /Users/joshgangaware/iron-gang-training/.claude/worktrees/engineer-phone && npm install --save-dev three@0.170.0 lil-gui@0.19.2 jszip@3.10.1`

```js
// tests/engineer-sync.test.mjs
import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execSync } from "node:child_process";
import { syncEngineer } from "../scripts/sync-engineer.mjs";

const CDN = "https://cdn.jsdelivr.net/npm/";
const studioHtml = `<script type="importmap">{ "imports": { "three": "${CDN}three@0.170.0/build/three.module.js", "three/addons/": "${CDN}three@0.170.0/examples/jsm/", "lil-gui": "${CDN}lil-gui@0.19.2/dist/lil-gui.esm.js" } }</script><script src="${CDN}jszip@3.10.1/dist/jszip.min.js"></script>`;
let engine, out, sw, hash;
before(() => {
  const dir = mkdtempSync(join(tmpdir(), "igt-sync-"));
  engine = join(dir, "engine"); out = join(dir, "web", "engineer"); sw = join(dir, "web", "sw.js");
  for (const d of ["tools/anatomy-studio/lower", "tools/body-engineer", "tools/engineer"]) mkdirSync(join(engine, d), { recursive: true });
  writeFileSync(join(engine, "tools/anatomy-studio/index.html"), studioHtml);
  writeFileSync(join(engine, "tools/anatomy-studio/lower/model.js"), "export const X = 1;\n");
  writeFileSync(join(engine, "tools/anatomy-studio/core.js"), "import { OrbitControls } from 'three/addons/controls/OrbitControls.js';\n");
  writeFileSync(join(engine, "tools/body-engineer/index.html"), studioHtml);
  writeFileSync(join(engine, "tools/engineer/index.html"), studioHtml + `<link rel="manifest" href="./manifest.webmanifest"><script type="module" src="./boot.js"></script>`);
  writeFileSync(join(engine, "tools/engineer/main.js"), "import { X } from '../anatomy-studio/lower/model.js';\nimport { Y } from \"../body-engineer/review.js\";\n");
  writeFileSync(join(engine, "tools/engineer/gate.js"), "export async function pass() { return { email: null, signOut: null }; }\n");
  execSync("git init -q && git add -A && git -c user.email=t@t -c user.name=t commit -q -m init", { cwd: engine });
  hash = execSync("git rev-parse HEAD", { cwd: engine }).toString().trim();
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "stale.js"), "old"); writeFileSync(join(out, "gate.js"), "built by the app");
  writeFileSync(sw, 'const SHELL = "igt-shell-v10";\nconst ENGINEER = "igt-engineer-0000000";\n');
});

describe("sync-engineer", () => {
  it("copies the three folders, drops stale files, keeps the app's gate", async () => {
    const r = await syncEngineer({ engine, out, sw, vendorFrom: "node_modules" });
    assert.equal(r.commit, hash);
    assert.ok(existsSync(join(out, "anatomy-studio/lower/model.js")) && existsSync(join(out, "body-engineer/index.html")) && existsSync(join(out, "index.html")));
    assert.ok(!existsSync(join(out, "stale.js")));
    assert.equal(readFileSync(join(out, "gate.js"), "utf8"), "built by the app");
  });
  it("rewrites the CDN imports and vendors the libraries", () => {
    for (const f of ["index.html", "anatomy-studio/index.html", "body-engineer/index.html", "anatomy-studio/core.js"]) assert.ok(!readFileSync(join(out, f), "utf8").includes("cdn.jsdelivr.net"), f);
    const map = JSON.parse(readFileSync(join(out, "index.html"), "utf8").match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports;
    assert.deepEqual(map, { three: "/engineer/vendor/three/build/three.module.js", "three/addons/": "/engineer/vendor/three/examples/jsm/", "lil-gui": "/engineer/vendor/lil-gui/lil-gui.esm.js" });
    assert.ok(readFileSync(join(out, "body-engineer/index.html"), "utf8").includes('src="/engineer/vendor/jszip/jszip.min.js"'));
    for (const f of ["vendor/three/build/three.module.js", "vendor/three/examples/jsm/controls/OrbitControls.js", "vendor/lil-gui/lil-gui.esm.js", "vendor/jszip/jszip.min.js"]) assert.ok(existsSync(join(out, f)), f);
    assert.ok(readFileSync(join(out, "vendor/three/build/three.module.js")).length > 100000);
  });
  it("points the page's Studio imports at the copy beside it", () => {
    const main = readFileSync(join(out, "main.js"), "utf8");
    assert.ok(main.includes("'./anatomy-studio/lower/model.js'") && main.includes('"./body-engineer/review.js"') && !main.includes("../"));
  });
  it("writes VERSION, files.json, the manifest, and the worker's cache name", () => {
    assert.equal(readFileSync(join(out, "VERSION"), "utf8"), hash + "\n");
    const files = JSON.parse(readFileSync(join(out, "files.json"), "utf8"));
    assert.deepEqual(files, [...files].sort());
    for (const f of ["/engineer/index.html", "/engineer/VERSION", "/engineer/manifest.webmanifest", "/engineer/gate.js", "/engineer/vendor/three/build/three.module.js", "/engineer/anatomy-studio/lower/model.js"]) assert.ok(files.includes(f), f);
    assert.ok(!files.includes("/engineer/files.json") && !files.some(f => f.includes("stale")));
    const m = JSON.parse(readFileSync(join(out, "manifest.webmanifest"), "utf8"));
    assert.equal(m.start_url, "/engineer/"); assert.equal(m.scope, "/engineer/"); assert.equal(m.display, "standalone"); assert.equal(m.icons.length, 3);
    assert.match(readFileSync(sw, "utf8"), new RegExp(`^const ENGINEER = "igt-engineer-${hash.slice(0, 7)}";$`, "m"));
    assert.match(readFileSync(sw, "utf8"), /^const SHELL = "igt-shell-v10";$/m);
  });
  it("refuses a copy that still reaches a CDN", async () => {
    writeFileSync(join(engine, "tools/engineer/odd.js"), `import x from '${CDN}other@1/x.js';\n`);
    execSync("git add -A && git -c user.email=t@t -c user.name=t commit -q -m odd", { cwd: engine });
    await assert.rejects(syncEngineer({ engine, out, sw, vendorFrom: "node_modules" }), /odd\.js/);
  });
});
```

- [ ] **Step 2: Run it, expect failure**

Run: `cd /Users/joshgangaware/iron-gang-training/.claude/worktrees/engineer-phone && node --test tests/engineer-sync.test.mjs`
Expected: FAIL, cannot find `scripts/sync-engineer.mjs`.

- [ ] **Step 3: Write `scripts/sync-engineer.mjs`** (ESM, `node:fs`, `node:path`, `node:child_process`; the CLI runs when `import.meta.url` matches `process.argv[1]`). The manifest's icons come from `web/manifest.webmanifest` next to `out`'s parent when that file exists, else the three literal entries the app uses today.

- [ ] **Step 4: Run the test**

Expected: 5 pass.

- [ ] **Step 5: Commit**

```bash
git add .gitignore package.json package-lock.json scripts/sync-engineer.mjs tests/engineer-sync.test.mjs
git commit -m "Add the script that copies the Engineer page from a named engine commit" -m "Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

### Task 5: Serving: the redirect, the worker's engineer cache, the manifest shortcut (training app)

**Files:**
- Modify: `firebase.json`, `web/sw.js`, `web/manifest.webmanifest`
- Test: `tests/engineer-sw.test.mjs`

**Interfaces:**
- Consumes: Task 4's `files.json`, its `const ENGINEER = "igt-engineer-…";` line and its `.gitignore` entry.
- Produces: `firebase.json` `hosting.redirects` gains `{ "source": "/engineer", "destination": "/engineer/", "type": 301 }` (create the `redirects` array if there is none); `hosting.headers` gains `{ "source": "/engineer/**", "headers": [{ "key": "Cache-Control", "value": "no-cache" }] }`; no rewrite is added (the directory index serves `/engineer/`, and existing files win over the `**` rewrite). `web/manifest.webmanifest` gains `"shortcuts": [{ "name": "Engineer", "url": "/engineer/", "icons": [{ "src": "/icon-192.png", "sizes": "192x192", "type": "image/png" }] }]`. `web/sw.js`: `SHELL` becomes `"igt-shell-v10"` (append to its comment: `v10: the Engineer page under /engineer`; main is already at v9), a second constant `const ENGINEER = "igt-engineer-0000000";` on its own line, and:
  - install: besides the shell, open `ENGINEER`, fetch `/engineer/files.json` with `{ cache: "no-cache" }` and, for each listed path, `fetch` it and `put` it, one at a time under `Promise.allSettled` (a missing file never blocks the install); a failed `files.json` fetch leaves the engineer cache empty and the install still completes.
  - activate: delete every cache that starts with `igt-shell-` other than `SHELL` and every cache that starts with `igt-engineer-` other than `ENGINEER`.
  - fetch, same origin GET only, checked before the shell's navigate branch: a navigate request for exactly `/engineer` gets `Response.redirect("/engineer/", 301)`; a request whose pathname starts with `/engineer/` is answered from `ENGINEER`: a navigate request gets the cached `/engineer/index.html`, else the network copy of `/engineer/index.html` (stored when `ok`); any other such request gets its cache match, else the network response, stored in `ENGINEER` when `ok`. These requests never touch `SHELL`, and the shell's branches never see them. Everything else behaves as today.

- [ ] **Step 1: Write the failing test**

```js
// tests/engineer-sw.test.mjs
import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const ORIGIN = "https://app.irongangfit.com";
const href = (r) => (typeof r === "string" ? new URL(r, ORIGIN).href : r.url);
const path = (r) => new URL(href(r)).pathname;
const page = (r) => ({ ok: true, body: "net:" + path(r), headers: { get: () => (path(r).endsWith(".js") ? "text/javascript" : "text/html") }, clone() { return this; } });

function worker(files) {
  const stores = new Map();
  const cache = (name) => { if (!stores.has(name)) stores.set(name, new Map()); const m = stores.get(name);
    return { put: async (r, res) => { m.set(href(r), res); }, match: async (r) => m.get(href(r)), addAll: async (list) => { for (const p of list) m.set(href(p), page(p)); } }; };
  const fetched = [];
  const sandbox = {
    self: { listeners: {}, addEventListener(t, f) { this.listeners[t] = f; }, skipWaiting: async () => {}, clients: { claim: async () => {} }, registration: {} },
    caches: { open: async (n) => cache(n), keys: async () => [...stores.keys()], delete: async (n) => stores.delete(n),
      match: async (r) => { for (const m of stores.values()) if (m.has(href(r))) return m.get(href(r)); } },
    location: { origin: ORIGIN }, URL, Response: class { static error() { return { error: true }; } static redirect(url, status) { return { redirect: url, status }; } },
    fetch: async (r) => { fetched.push(href(r)); if (path(r) === "/engineer/files.json") return { ok: true, json: async () => files }; return page(r); },
  };
  vm.runInNewContext(readFileSync(new URL("../web/sw.js", import.meta.url), "utf8"), sandbox);
  const run = async (type, event) => { const waited = []; await sandbox.self.listeners[type]({ ...event, waitUntil: (p) => waited.push(p), respondWith: (p) => { event.response = p; } }); await Promise.all(waited); return event.response; };
  const req = (p, mode = "no-cors") => ({ method: "GET", url: ORIGIN + p, mode });
  const store = (prefix) => stores.get([...stores.keys()].find((n) => n.startsWith(prefix)));
  return { run, req, stores, store, fetched, sandbox };
}
const FILES = ["/engineer/index.html", "/engineer/boot.js", "/engineer/anatomy-studio/lower/model.js", "/engineer/gate.js"];

describe("the worker's engineer cache", () => {
  let w;
  before(async () => { w = worker(FILES); await w.run("install", {}); });
  it("precaches the listed files in their own cache, apart from the shell", () => {
    assert.ok(w.store("igt-engineer-") && w.store("igt-shell-"));
    for (const f of FILES) assert.ok(w.store("igt-engineer-").has(ORIGIN + f), f);
    assert.ok(!w.store("igt-shell-").has(ORIGIN + "/engineer/index.html"));
  });
  it("redirects /engineer to /engineer/ even offline", async () => {
    w.sandbox.fetch = async () => { throw new Error("offline"); };
    const res = await w.run("fetch", { request: w.req("/engineer", "navigate") });
    assert.deepEqual(res, { redirect: "/engineer/", status: 301 });
    w.sandbox.fetch = worker([]).sandbox.fetch;
  });
  it("answers /engineer/ and /engineer/anything with the page, not the app shell", async () => {
    for (const p of ["/engineer/", "/engineer/story"]) {
      const res = await w.run("fetch", { request: w.req(p, "navigate") });
      assert.equal(res.body, "net:/engineer/index.html", p);
    }
  });
  it("still answers the app's routes from the shell", async () => {
    const res = await w.run("fetch", { request: w.req("/back", "navigate") });
    assert.equal(res.body, "net:/");
  });
  it("serves a module from the cache without the network, and stores a new one", async () => {
    const before = w.fetched.length;
    const res = await w.run("fetch", { request: w.req("/engineer/anatomy-studio/lower/model.js") });
    assert.equal(res.body, "net:/engineer/anatomy-studio/lower/model.js"); assert.equal(w.fetched.length, before);
    const fresh = await w.run("fetch", { request: w.req("/engineer/new.js") });
    assert.equal(fresh.body, "net:/engineer/new.js");
    assert.ok(w.store("igt-engineer-").has(ORIGIN + "/engineer/new.js"));
    assert.ok(![...w.store("igt-shell-").keys()].some((k) => k.includes("/engineer/")));
  });
  it("a missing listed file does not block the install", async () => {
    const w2 = worker(FILES);
    const plain = w2.sandbox.fetch;
    w2.sandbox.fetch = async (r) => { if (path(r).endsWith("gate.js")) throw new Error("404"); return plain(r); };
    await w2.run("install", {});
    assert.ok(w2.store("igt-engineer-").has(ORIGIN + "/engineer/index.html"));
    assert.ok(!w2.store("igt-engineer-").has(ORIGIN + "/engineer/gate.js"));
  });
  it("activate drops old engineer caches and keeps the current one", async () => {
    w.stores.set("igt-engineer-old0000", new Map()); w.stores.set("igt-shell-v8", new Map());
    await w.run("activate", {});
    assert.ok(!w.stores.has("igt-engineer-old0000") && !w.stores.has("igt-shell-v8"));
    assert.ok(w.store("igt-engineer-"));
  });
});

describe("hosting and manifest", () => {
  const fb = JSON.parse(readFileSync(new URL("../firebase.json", import.meta.url), "utf8"));
  it("redirects /engineer to /engineer/, adds no rewrite, no-cache under /engineer", () => {
    assert.ok(fb.hosting.redirects.some((r) => r.source === "/engineer" && r.destination === "/engineer/" && r.type === 301));
    assert.ok(!fb.hosting.rewrites.some((r) => /engineer/.test(r.regex || r.source || "")));
    assert.ok(fb.hosting.headers.some((h) => h.source === "/engineer/**" && h.headers.some((x) => x.key === "Cache-Control" && x.value === "no-cache")));
  });
  it("the app manifest has an Engineer shortcut; the worker names both caches; the gate build is ignored", () => {
    const m = JSON.parse(readFileSync(new URL("../web/manifest.webmanifest", import.meta.url), "utf8"));
    assert.deepEqual(m.shortcuts.map((s) => [s.name, s.url]), [["Engineer", "/engineer/"]]);
    const sw = readFileSync(new URL("../web/sw.js", import.meta.url), "utf8");
    assert.match(sw, /^const SHELL = "igt-shell-v10";/m); assert.match(sw, /^const ENGINEER = "igt-engineer-[0-9a-f]{7}";$/m);
    assert.match(readFileSync(new URL("../.gitignore", import.meta.url), "utf8"), /^web\/engineer\/gate\.js$/m);
  });
});
```

- [ ] **Step 2: Run it, expect failure**

Run: `cd /Users/joshgangaware/iron-gang-training/.claude/worktrees/engineer-phone && node --test tests/engineer-sw.test.mjs`
Expected: FAIL (no engineer cache, no redirect, no shortcut).

- [ ] **Step 3: Implement** the `firebase.json`, `web/sw.js` and `web/manifest.webmanifest` changes above. Keep the shell's existing behaviour byte for byte apart from the version comment and the new branches. If the sandbox misses a global the worker uses, add the global to the sandbox in the test rather than bending the worker to the test.

- [ ] **Step 4: Run the test**

Expected: 9 pass.

- [ ] **Step 5: Commit**

```bash
git add firebase.json web/sw.js web/manifest.webmanifest tests/engineer-sw.test.mjs
git commit -m "Serve the Engineer page under /engineer/ with its own offline cache" -m "Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

### Task 6: The coach gate (training app)

**Files:**
- Create: `web/src/engineer/decide.js`, `web/src/engineer/gate.js`
- Modify: `web/src/adapter.js` (one block before `install(user, member)`), `package.json` (the `build` script gains ` && esbuild web/src/engineer/gate.js --bundle --format=esm --minify --target=es2020 --outfile=web/engineer/gate.js` after the adapter's esbuild step)
- Test: `tests/engineer-gate.test.mjs`

**Interfaces:**
- Consumes: `firebaseConfig`, `localConfig`, `isLocal` from `web/src/config.js`; the adapter's `homeScreen` detection (copy the one line expression) and Firestore long polling options; Task 3's `pass()` shape.
- Produces, `decide.js` (pure): `export const NEXT_KEY = "igt-next"`, `export const COACH_KEY = "igt-engineer-coach"`, `export function isEngineerPath(p) -> boolean` (true only for `/engineer`, `/engineer/...`, `/engineer#...`, `/engineer?...`; false for `//`, `/engineerx`, `/`, anything with a scheme), `export function decide({ user, role, cachedUid, error }) -> "pass" | "signin" | "home"`: no user → `"signin"`; `role === "coach"` → `"pass"`; a string role that is not coach → `"home"`; `role` undefined with `error` and `cachedUid === user.uid` → `"pass"`; otherwise → `"home"`.
- Produces, `gate.js` (browser): `export async function pass()`: initialise Firebase as the adapter does (`isLocal ? localConfig : firebaseConfig`, `getAuth`, `initializeFirestore` with the long polling options when `homeScreen`); await the first `onAuthStateChanged`; when there is a user, `getDoc(doc(db, "users/" + uid))` inside try/catch giving `role` or `error`; `cachedUid = localStorage.getItem(COACH_KEY)`; `decide(...)`: `"signin"` → `sessionStorage.setItem(NEXT_KEY, location.pathname + location.hash)` (that is `/engineer/` plus any hash); `location.replace("/"); return null`; `"home"` → `localStorage.removeItem(COACH_KEY); location.replace("/"); return null`; `"pass"` → `localStorage.setItem(COACH_KEY, user.uid); return { email: user.email, signOut: () => signOut(auth).then(() => { localStorage.removeItem(COACH_KEY); location.replace("/"); }) }`. Nothing else: the Studio loads only after this resolves with a value.
- `adapter.js`, right before `install(user, member);` in `start()`: `const next = sessionStorage.getItem(NEXT_KEY); if (next) { sessionStorage.removeItem(NEXT_KEY); if (member.role === "coach" && isEngineerPath(next)) { location.replace(next); return; } }` (import both from `./engineer/decide.js`).

- [ ] **Step 1: Write the failing test**

```js
// tests/engineer-gate.test.mjs
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { decide, isEngineerPath, NEXT_KEY, COACH_KEY } from "../web/src/engineer/decide.js";

describe("the coach gate's decision", () => {
  const u = { uid: "abc" };
  it("signed out goes to sign in; coach passes; anyone else goes home", () => {
    assert.equal(decide({ user: null }), "signin");
    assert.equal(decide({ user: u, role: "coach" }), "pass");
    assert.equal(decide({ user: u, role: "client" }), "home");
    assert.equal(decide({ user: u, role: "lead" }), "home");
    assert.equal(decide({ user: u, role: undefined }), "home");
  });
  it("offline: only a remembered coach passes", () => {
    assert.equal(decide({ user: u, error: new Error("offline"), cachedUid: "abc" }), "pass");
    assert.equal(decide({ user: u, error: new Error("offline"), cachedUid: "zzz" }), "home");
    assert.equal(decide({ user: u, error: new Error("offline") }), "home");
    assert.equal(decide({ user: u, role: "client", cachedUid: "abc" }), "home");
  });
  it("the return path is only ever the engineer page", () => {
    for (const p of ["/engineer", "/engineer/", "/engineer#%7B%7D", "/engineer?x=1"]) assert.equal(isEngineerPath(p), true, p);
    for (const p of ["/", "/engineerx", "//evil.example/engineer", "https://evil.example/engineer", "/back", "", null]) assert.equal(isEngineerPath(p), false, String(p));
    assert.equal(NEXT_KEY, "igt-next"); assert.equal(COACH_KEY, "igt-engineer-coach");
  });
});
```

- [ ] **Step 2: Run it, expect failure** (`node --test tests/engineer-gate.test.mjs`).

- [ ] **Step 3: Write `decide.js`, `gate.js`, the adapter block and the build step.** Then run `npm run build` once (needs `iron-gang-training.html` at the repo root, as the app's build does) and check the bundle: `test -s web/engineer/gate.js && grep -c "export{" web/engineer/gate.js` prints 1, and `git status --short web/engineer/gate.js` shows nothing (ignored).

- [ ] **Step 4: Run the gate test and every engineer test**

Run: `node --test tests/engineer-*.test.mjs`
Expected: all pass (5 + 9 + 3 = 17).

- [ ] **Step 5: Commit**

```bash
git add web/src/engineer/decide.js web/src/engineer/gate.js web/src/adapter.js package.json tests/engineer-gate.test.mjs
git commit -m "Gate the Engineer page behind the coach sign in, with a way back" -m "Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

### Task 7: Sync the real page, build, and check it in the emulator (training app)

**Files:**
- Create (by the sync): `web/engineer/**` (committed), `web/sw.js` (its `ENGINEER` line)
- Modify: `README.md` of the app (a short "Engineer page" section: what `/engineer` is, how to sync a new engine commit, that the copy is committed, that `npm run build` writes the gate)

**Interfaces:**
- Consumes: Task 3's engine commit (the head of `feature/engineer-phone-part-2` after Task 3), Tasks 4 to 6.

- [ ] **Step 1: Sync and build**

Run: `cd /Users/joshgangaware/iron-gang-training/.claude/worktrees/engineer-phone && node scripts/sync-engineer.mjs /Users/joshgangaware/Documents/reel-studio-engine/.worktrees/week-6 feature/engineer-phone-part-2 && npm run build && node --test tests/engineer-*.test.mjs`
Expected: the sync prints the commit and a file count above 60; the build succeeds; 17 tests pass; `cat web/engineer/VERSION` equals `git -C /Users/joshgangaware/Documents/reel-studio-engine/.worktrees/week-6 rev-parse feature/engineer-phone-part-2`; `grep -rl "cdn.jsdelivr.net" web/engineer | wc -l` prints 0; `git status --short` lists `web/engineer/` files and `web/sw.js` and no `gate.js`.

- [ ] **Step 2: Client name scan** before committing: `git diff --cached` after `git add` must not contain any client first name (the controller knows the list; the implementer greps for the pattern the controller supplies in the dispatch). Expected: 0 hits.

- [ ] **Step 3: Commit the copy**

```bash
git add web/engineer web/sw.js README.md
git commit -m "Sync the Engineer page from engine <first 7 of the hash> and document it" -m "Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

- [ ] **Step 4: Emulator check (the controller runs it, in the browser pane)**

Start the app's own local stack: `export PATH=/opt/homebrew/opt/openjdk@21/bin:$PATH` then `npm run dev` in the background (it builds, then starts the emulators with the demo project), then `COACH_EMAIL=<an address of Josh's choosing, never a client's> npm run seed:local`. The seed prints where to request a sign in link (`http://127.0.0.1:5050`) and where the link appears (`http://127.0.0.1:4000/auth`). In the browser pane at 375 by 812:
1. `http://127.0.0.1:5050/engineer` → redirected to `/engineer/` → signed out, lands on `/` (the sign in screen). Request the link for the seeded coach, open it from the emulator's auth page → the app returns to `/engineer/` by itself and shows the figure. Console: no errors; network: every module and `three.module.js` from `127.0.0.1:5050/engineer/...`, nothing from `cdn.jsdelivr.net`.
2. Chips, the Knees caving story through step 5, Compare, Adjust, Share: as in Task 3's check. Screenshot step 3 and the Compare view.
3. Resize to 375 by 600: the canvas is at least 240 px tall and the chip row is visible without scrolling (Review Focus 5).
4. Sign out from the page → `/` sign in screen; `/engineer/` again → `/`.
5. A non coach: if the seed's import created a client account (check `http://127.0.0.1:4000/auth`), sign in as it and open `/engineer/` → lands on `/`; otherwise say in the report that this check was not run.
Record what was seen in the report. Stop the emulator.

- [ ] **Step 5: Nothing to commit** unless the check found a fix; a fix goes to the task that owns the file, re-synced here if it is engine side (then `web/engineer` and `VERSION` change again: commit "Re-sync the Engineer page from engine <hash7>").

---

## Self-review notes (written with the spec open)

- Spec coverage: `tools/engineer/` page, portrait, bottom sheet, chips, story cards, compare at the same depth, Adjust with pelvis tilt and femur rotation (the Studio's own folders), Upper and Full reachable with no stories, offline through the worker, Share as the Studio permalink → Tasks 1 to 3 and 5. Sync script with vendored libraries, rewrites and `VERSION`, committed copy → Task 4 and 7. Hosting (a redirect in place of the spec's rewrite, see Global Constraints), worker exception with its own cache, shell version bump (v9 to v10) → Task 5. Gate on `users/{uid}.role`, sign in and back, nothing loads before the gate → Tasks 3 (boot order) and 6. Manifest shortcut → Task 5. The read line in client units → Task 2. "Bars are what the position asks, grey is what the muscle can give" → Task 2's labels.
- Builder's calls recorded for the coach to check: `/engineer` redirects to `/engineer/` instead of the spec's rewrite, because the page's module URLs are relative (see Global Constraints); the page gets its own `manifest.webmanifest` so an iOS home screen icon opens `/engineer` standalone (iOS ignores shortcuts); the gate remembers a coach's uid so the page opens with no network; a missing precache file never blocks the worker's install; the worker's engineer cache is named by the engine commit, so a new sync is a new cache; the Beside row is the Compare control's pattern list; labels on the phone are pattern names, never "YOUR SETTINGS".
- Not in this plan: Part 3 (camera, pose, review, sessions, the Python split), stories for other patterns, a deploy.
