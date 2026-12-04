# Anatomy Studio Phase 2 (upper body) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an Upper region to Anatomy Studio (back squat bar hold, overhead reach, push-up) that shows limited
shoulder ER loading the elbow and wrist, and pinned shoulder blades with their compensations, without changing
anything the Lower region does.

**Architecture:** Split today's single `index.html` script into ES modules: pure model modules (Three.js math only,
testable in Node) and DOM/WebGL modules (scene, rigs, readouts, GUI). A small *region* interface lets `main.js` switch
between `lower` (Phase 1 code, moved verbatim) and `upper` (new). The bar hold calls the lower model for the legs and
pelvis and adds the thorax, shoulder girdle and arms on top.

**Tech Stack:** Static page, ES modules, Three.js 0.170.0, lil-gui 0.19.2, JSZip 3.10.1 (jsDelivr). Node 22
(`node --test`) for model tests, with three@0.170.0 installed outside the repo. Python `unittest` wrapper so the
engine's test suite runs them.

**Spec:** `docs/superpowers/specs/2026-12-03-anatomy-studio-upper-body-design.md` (read it first; the plan argues from
it).

## Global Constraints

- No build step; `tools/anatomy-studio/` is served as static files (`python3 -m http.server 8791 --bind 127.0.0.1 --directory tools/anatomy-studio`).
- Three.js 0.170.0, lil-gui 0.19.2, JSZip 3.10.1 from jsDelivr, same importmap as today.
- Anthropometry: 1.78 m adult, segment lengths as fractions of height (Phase 1's `HEIGHT`).
- World axes as Phase 1: +x subject's left, +y up, +z forward, metres.
- Settings live in the URL hash; **new keys only**. No `region` key means Lower. Switching region keeps the other
  region's keys.
- Lower region looks and calculates exactly as Phase 1 (checked by fixtures captured before the split).
- Loads are relative (0–120 %, bars capped at 100 %); *Ideal* reads low (≤ 35 %) in every position and phase.
- A visible note says it is a teaching model, not a measurement.
- Export path unchanged: transparent PNG zip → `reel-engine alpha-clip` → `"alpha": true` cutaway.
- Version 1.9.0 (`reel_engine/__init__.py`, `pyproject.toml`), CHANGELOG entry, README updates.
- Branch `feature/anatomy-upper`, PR based on `feature/anatomy-studio` (PR #3), not merged. Nothing pushed to main.
- Commits authored `irongangfitness13 <350854632+irongangfitness13@users.noreply.github.com>`, ending with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- `/Users/joshgangaware/Documents/reel-studio` (the web app) is not touched.

## Review Focus

1. **A Phase 1 link** (hash with Phase 1 keys only, or a partial one) opens Lower with exactly those values. → Task 3 test `phase1HashOpensLower`.
2. **A hash naming a preset that doesn't exist** (typo, renamed pattern) falls back to *Ideal* instead of crashing or
   giving `undefined` values. → Task 3 test `unknownPresetFallsBack`.
3. **Extreme slider combinations** (ER 0°, blade 0, lats 1, phase 0 and 1, flare 90°, narrowest and widest grip)
   give finite numbers and no anatomy violations (blade on the rib cage, elbow 0–150°). → Task 8 test `extremesStayFiniteAndAnatomical`.
4. **Switching region while the rep is playing or side by side is on** stops playback, keeps compare, re-frames the
   camera and shows only the active region's folders. → Task 10 browser check, step 6.
5. **Export of a horizontal push-up, side by side**, keeps both figures in frame (auto-fit box uses all visible rigs
   across the rep). → Task 10 browser check, step 7.

---

## File Structure

```
tools/anatomy-studio/
  index.html            page, styles, importmap, <script type="module" src="./main.js">
  main.js               wiring: state, region switch, GUI shell, frame loop, window.__studio
  core/math.js          V, clamp, DEG, rotY, orth, ik2, HEIGHT  (pure)
  core/state.js         SHARED_DEFAULTS, loadState, saveState  (pure)
  core/scene.js         renderer, scene, camera, controls, lights, ground, MAT, capsule, sphere  (DOM)
  core/export.js        fitCamera, exportFrames  (DOM)
  lower/model.js        Phase 1 PRESETS, DEFAULTS, solve, MUSCLES, muscleState, REST… moved verbatim  (pure)
  lower/rig.js          Phase 1 Rig class + readout, moved verbatim  (DOM)
  lower/region.js       the Lower region object (CAMS, GUI folders, paramsFor, exportName)
  upper/skeleton.js     thorax, clavicle, scapula, arm geometry  (pure)
  upper/model.js        U_DEFAULTS, U_PRESETS, solveUpper (bar hold, overhead, push-up)  (pure)
  upper/muscles.js      U_MUSCLES, upperMuscleState, U_REST  (pure)
  upper/rig.js          drawing, glows, readout  (DOM)
  upper/region.js       the Upper region object
  README.md             updated
tests/anatomy/
  register.mjs          resolve hook: 'three' → $ANATOMY_THREE or ~/.cache/reel-engine-dev/node/node_modules/three
  fixtures/lower-solve.json, fixtures/lower-render.json   captured from Phase 1 before the split
  lower.test.mjs, state.test.mjs, skeleton.test.mjs, upper.test.mjs, muscles.test.mjs
tests/test_anatomy_studio.py   runs `node --test` on tests/anatomy, skips if node or three is missing
```

### The region interface (used by Tasks 2, 3, 10)

```js
/** @typedef {{
 *  id: 'Lower'|'Upper', DEFAULTS: object, PRESETS: Record<string, object>,
 *  presetKey: string, compareKey: string, phaseKey: string,        // P keys for pattern, left figure, depth/phase
 *  cams: (P) => Record<string, [Vector3, Vector3]>, defaultCam: string, labelY: (P) => number,
 *  makeRig: (scene) => { root: Group, update(p): object },
 *  paramsFor: (P, which: 'A'|'B') => object,
 *  buildGui: (gui, P, touch) => GUI[],                             // its folders; main.js shows/hides them
 *  renderReadout: (el, P, rigA, rigB) => void,
 *  exportName: (P, W, H) => string,
 * }} Region */
```

---

### Task 1: Node test harness and Phase 1 baseline fixtures

**Files:**
- Create: `tests/anatomy/register.mjs`, `tests/anatomy/fixtures/lower-solve.json`, `tests/anatomy/fixtures/lower-render.json`, `tests/test_anatomy_studio.py`

**Interfaces:**
- Produces: fixtures `lower-solve.json` = `[{ params, S }]` and `lower-render.json` = `[{ hash, setup, sha256 }]`; the
  `register.mjs` hook used by every later `node --test` run.

- [ ] **Step 1: Install three for Node outside the repo**

Run: `npm install --prefix ~/.cache/reel-engine-dev/node three@0.170.0`
Expected: `~/.cache/reel-engine-dev/node/node_modules/three/build/three.module.js` exists.

- [ ] **Step 2: Write `tests/anatomy/register.mjs`**

A `module.register` resolve hook mapping the bare specifier `three` to
`$ANATOMY_THREE` or `~/.cache/reel-engine-dev/node/node_modules/three/build/three.module.js` (as a `file://` URL);
everything else resolves normally.

- [ ] **Step 3: Capture the solve fixture from the unchanged page**

Start the `anatomy-studio` preview. In the page run `__studio.solve` for every Phase 1 pattern × exercise
(`Squat`, `Single-leg squat`) × depth `[0, 0.3, 0.65, 1]`, with `{...defaults, ...PRESETS[pattern], exercise, depth}`,
plus three slider edge cases (`knee: -1`, `lean: 25`, `toeOut: 35, stance: .25`). Serialize with a replacer that
drops functions and writes vectors and quaternions as arrays rounded to 1e-9. Save to `fixtures/lower-solve.json`.

- [ ] **Step 4: Capture render hashes**

For three setups (Ideal, 45°; Foot collapse side by side, Front; Weak glute medius single-leg, Knee close-up) set the
hash, reload, call `exportFrames({ noZip: true, frames: 1, size: '536x1920 (split pane)', mode: 'Hold this pose (2 s)' })`
and store the SHA-256 of each PNG in `fixtures/lower-render.json` with its hash string and camera.

- [ ] **Step 5: Write `tests/test_anatomy_studio.py`**

`unittest` case that skips when `node` or the three module is missing, otherwise runs
`node --import ./tests/anatomy/register.mjs --test tests/anatomy/` from the repo root and asserts exit code 0
(printing node's output on failure).

- [ ] **Step 6: Run it**

Run: `~/.cache/reel-engine-dev/venv/bin/python -m unittest tests.test_anatomy_studio -v`
Expected: PASS (no `.test.mjs` files yet → node reports 0 tests, exit 0).

- [ ] **Step 7: Commit** — `git add tests/anatomy tests/test_anatomy_studio.py && git commit -m "Anatomy Studio: Node test harness and Phase 1 baseline fixtures"`

---

### Task 2: Split the page into modules (Lower moved, not rewritten)

**Files:**
- Modify: `tools/anatomy-studio/index.html` (keep `<head>`, styles, importmap, the DOM; script becomes `<script type="module" src="./main.js">`)
- Create: `core/math.js`, `core/scene.js`, `core/export.js`, `lower/model.js`, `lower/rig.js`, `lower/region.js`, `main.js`
- Test: `tests/anatomy/lower.test.mjs`

**Interfaces:**
- Produces: `core/math.js` exports `V, clamp, DEG, rotY, orth, HEIGHT` and
  `ik2(a: Vector3, c: Vector3, pole: Vector3, la: number, lb: number) -> { mid: Vector3, end: Vector3 }` (generic two-bone IK; `end` is `c` pulled within reach).
- `lower/model.js` exports `PRESETS, DEFAULTS, FOOT_PTS, L1, L2, ANKLE_H, HIP_HALF, pressureWeights, ik, solve, MUSCLES, musclePoints, muscleState, NEUTRAL, REST`. `DEFAULTS` here holds only Lower keys (see Task 3).
- `lower/rig.js` exports `class LowerRig { constructor(scene); root; dyn; footTex; S; ms; update(p) -> S }` and `renderLowerReadout(el, P, rigA, rigB)`.
- `lower/region.js` exports `lower: Region`.
- `core/export.js` exports `fitCamera(cam, box, margin)` and `exportFrames(ctx, opts) -> Promise<{frames, bytes, name} | Blob[]>` where `ctx = { P, region, update(phase|null), rigs: [rigA, rigB], ground, camera, repPhase(t) }`.

- [ ] **Step 1: Write the failing test `lower.test.mjs`**

```js
test('lower solve matches the Phase 1 fixture', () => {
  for (const { params, S } of fixture) assert.deepEqual(roundAll(solve(params)), S);
});
test('REST lengths unchanged', () => assert.deepEqual(roundAll([...REST]), fixtureRest));  // add REST to the fixture in this step if Task 1 didn't
```

- [ ] **Step 2: Run it** — `node --import ./tests/anatomy/register.mjs --test tests/anatomy/lower.test.mjs` → FAIL (module not found).

- [ ] **Step 3: Move the code**

Cut and paste, not rewrite: the bodies of `solve`, `ik`, `pressureWeights`, `musclePoints`, `muscleState`, `Rig.update`,
`renderReadout`, `fitCamera`, `exportFrames` keep every line; only imports/exports and the globals they read change
(`P`, `rigA`, `camera`, `ground`, `scene` come in as arguments or imports). `lower/model.js` imports only `three` and
`core/math.js`. `main.js` owns `P`, the frame loop, `layout()`, `setCam`, labels and `window.__studio` (same keys as today).

- [ ] **Step 4: Run the Node test** → PASS.

- [ ] **Step 5: Browser equivalence**

Reload the preview; for each entry in `lower-render.json` set its hash, reload, export one frame as in Task 1 Step 4,
compare SHA-256. Expected: all three equal. Also: no console errors, GUI folders and labels identical to before.

- [ ] **Step 6: Commit** — `"Anatomy Studio: split into modules (lower body moved unchanged)"`

---

### Task 3: Settings state and the Region switch

**Files:**
- Create: `core/state.js`; Test: `tests/anatomy/state.test.mjs`
- Modify: `main.js`, `lower/region.js`, `index.html` (nothing visible changes yet besides a *Region* control with one option)

**Interfaces:**
- `core/state.js` exports `SHARED_DEFAULTS = { region: 'Lower', playing: false, repSeconds: 3, colorBy: 'Activity', compare: false, bones: true, muscles: true, ghost: false, loads: true, ground: true, exportSize: '1080x1920 (full reel)', exportMode: 'One rep', exportFit: true }`,
  `loadState(hash: string, regions: Region[]) -> P`, `saveState(P) -> string` (the encoded hash, same encoding as today).
- `loadState` merges `SHARED_DEFAULTS`, every region's `DEFAULTS`, then the parsed hash; forces `playing = false`;
  for each region, a `presetKey` or `compareKey` value not in its `PRESETS` is reset to that region's first preset.

- [ ] **Step 1: Write the failing tests**

```js
test('shared + lower defaults equal the Phase 1 DEFAULTS', () =>
  assert.deepEqual({ ...SHARED_DEFAULTS, ...lowerDefaults }, PHASE1_DEFAULTS));   // literal copied from Phase 1 index.html
test('phase1HashOpensLower', () => {
  const P = loadState(phase1Hash, [lowerStub, upperStub]);   // phase1Hash: a real Phase 1 link, e.g. Foot collapse, compare on, Side cam keys
  assert.equal(P.region, 'Lower'); assert.equal(P.pronation, .9); assert.equal(P.compare, true);
});
test('partial hash keeps defaults for the rest', ...);   // '{"depth":0.3}' → depth .3, every other key default
test('unknownPresetFallsBack', () => {
  const P = loadState(enc({ compareTo: 'Nope', uCompareTo: 'Nope', uPreset: 'Nope' }), regions);
  assert.equal(P.compareTo, 'Ideal (tripod foot)'); assert.equal(P.uCompareTo, 'Ideal'); assert.equal(P.uPreset, 'Ideal');
});
test('other region keys survive a save/load round trip', ...);
test('bad JSON in the hash gives defaults', ...);
```
(`upperStub` = `{ DEFAULTS: { uPreset: 'Ideal', uCompareTo: 'Ideal' }, PRESETS: { Ideal: {} }, presetKey: 'uPreset', compareKey: 'uCompareTo' }` until Task 5 provides the real one.)

- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement `core/state.js`; `main.js` uses it, adds `gui.add(P, 'region', ids).name('Region')` as the first control. `setRegion(id)`: stop playback, hide the other region's folders, show this region's, rebuild cameras list, `setCam(region.defaultCam)`, mark dirty. The rep animation and export read the phase from `P[region.phaseKey]` (Lower: `depth`, unchanged).**
- [ ] **Step 4: Run Node tests** → PASS; re-run Task 2 Step 5 browser equivalence → still equal.
- [ ] **Step 5: Commit** — `"Anatomy Studio: settings state and region switch"`

---

### Task 4: Lower model hooks for the bar hold (inert by default)

**Files:**
- Modify: `lower/model.js` (one line in `solve`), `lower/rig.js` (one guard); Test: `tests/anatomy/lower.test.mjs`

**Interfaces:**
- `solve(p)` reads optional `p.antTilt` (degrees of extra anterior pelvic tilt, default 0): `tilt = 10 * d * DEG + (p.antTilt || 0) * DEG`.
- `LowerRig.update(p)` skips its faint "spine, ribcage, head and arms: context only" block when `p.noContext` is true.

- [ ] **Step 1: Failing tests** — `antTilt: 0` and absent both match the fixture exactly; `antTilt: 12` at depth .65 tips the pelvis forward (pelvis quaternion's x-rotation larger) and the solve stays finite.
- [ ] **Step 2: Run** → FAIL on the tilt test.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS; browser render hashes still equal.
- [ ] **Step 5: Commit** — `"Anatomy Studio: optional pelvic tilt and no-context flag for the bar hold"`

---

### Task 5: Upper skeleton geometry

**Files:**
- Create: `upper/skeleton.js`; Test: `tests/anatomy/skeleton.test.mjs`

**Interfaces:**
- `UA` constants (fractions of `HEIGHT`: upper arm .186, forearm .146, hand .108; rib-cage ellipsoid semi-axes ≈ `[.15, .20, .11]` m; clavicle ≈ .15 m) — values the builder's, named here.
- `thorax(base: Vector3, trunkDir: Vector3, extDeg: number) -> { origin, q, axes: Vector3 }` — `extDeg` tips the rib cage back (thoracic extension / rib flare).
- `ribDistance(T, pt: Vector3) -> number` — signed distance from the ellipsoid surface (approximate is fine, + outside).
- `scapula(T, side: 1|-1, { upRot, protraction, postTilt, elevation }) -> { q, glenoid, acromion, inferiorAngle, superiorAngle, medialTop, medialBottom, coracoid, contacts: Vector3[] }` — the blade glides on the ellipsoid: `contacts` (medial border + inferior angle) are projected onto the surface; angles in degrees, positive = upward rotation / protraction / posterior tilt / elevation.
- `clavicle(T, side, S) -> { sc: Vector3, ac: Vector3 }` (ac = scapula acromion).
- `arm(glenoid, scapQ, side, { elevation, plane, er, elbowFlex, pronation, wristExt }) -> { shoulder, elbow, wrist, hand, humerusQ, forearmQ, handQ }` — elevation measured from the blade (gleno-humeral), plane 0 = scaption, ±90 = flexion/abduction.
- `armToTarget(glenoid, scapQ, side, handTarget, elbowPole) -> { elbow, wrist, elbowFlex, er, elevation, plane }` — uses `ik2`; reports the gleno-humeral ER the pose needs.

- [ ] **Step 1: Failing tests**
  - `contacts` within 6 mm of the rib cage for upRot ∈ [0, 60], protraction ∈ [-20, 25], postTilt ∈ [-15, 25], both sides.
  - `arm` keeps bone lengths exact (1e-9) and `elbowFlex` within [0, 150] for any input (clamped).
  - Mirror symmetry: side −1 equals side 1 with x negated.
  - `armToTarget` round trip: `arm(...)` with known angles → hand; `armToTarget` to that hand with the same pole recovers `er` within 1°.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** — `"Anatomy Studio: upper skeleton geometry"`

---

### Task 6: Upper model, bar hold (with the whole body)

**Files:**
- Create: `upper/model.js`; Test: `tests/anatomy/upper.test.mjs`

**Interfaces:**
- `U_DEFAULTS = { uPosition: 'Bar hold', uPhase: .6, uPreset: 'Ideal', uCompareTo: 'Ideal', uER: 90, uBlade: 1, uLat: 0, uGrip: .40, uBar: 'High bar', uFlare: 45 }` (`uGrip` = hand distance from midline, m, range .25–.60; `uER` degrees 0–110; `uBlade` 0 pinned – 1 free; `uLat` 0–1; `uFlare` 15–90°).
- `U_PRESETS` (values to start from; positions listed in `U_PRESET_POSITIONS`):
  `Ideal {uER 90, uBlade 1, uLat 0, uFlare 45}` (all) · `Limited shoulder ER {uER 35}` (all) ·
  `Pinned shoulder blades {uBlade .15}` (all) · `Limited ER + pinned blades {uER 35, uBlade .15}` (all) ·
  `Tight lats {uLat .8}` (Overhead) · `Elbows flared {uFlare 80}` (Push-up). Each preset sets all four sliders (Ideal values for the rest).
- `solveUpper(p) -> US` with
  `US = { position, phase, T, sides: [{ side, scap, arm }], bar?, lower?: S, angles: { elevation, ghElevation, upRot, protraction, erNeed, erAvail, erDeficit, elbowFlex, wristExt, thoracicExt, lumbarExt, ribFlare, pelvicTilt, comFwd, hipFlex, kneeFlex, dorsi }, loads: { innerElbow, wrist, frontShoulder, subacromial, lowBack }, winging }` — `sides[0]` is the left (+x) side and the one the readout reports.

**Bar hold rules (directions fixed by the spec; numbers are starting values to tune):**
1. Legs and pelvis: `lower.solve({ ...lowerIdeal, exercise: 'Squat', depth: .85 * phase, antTilt, lean, heel, big, little })` where pinning `k = 1 − uBlade` adds `antTilt = 12k`, `lean += 8k`, `heel −= .18k`, `big += .10k`, `little += .08k` (COM forward of mid-foot). `comFwd` = COM z − mid-foot z; `hipFlex/kneeFlex/dorsi` copied from the left leg.
2. Thorax on the lower trunk line, `thoracicExt = ribFlare = 14k` (+ a little with ER deficit, builder's call). Bar on the back: high bar at the top of the shoulder blades, low bar 5 cm lower and further back.
3. Hands on the bar at `±uGrip`. Ideal elbow pole: down and slightly back. `armToTarget` gives `erNeed` (grows with narrower grip and low bar).
4. If `erNeed > uER`: rotate the elbow pole up and back until the deficit is half absorbed (elbows rise); the rest becomes `wristExt` (capped 70°, then the forearm leaves vertical under the bar).
5. `innerElbow = a·erDeficit + b·k + c·erDeficit·k` and `wrist` likewise, with `b` small and `c` clearly positive; `lowBack` grows with `lumbarExt + antTilt` and the extra lean.

- [ ] **Step 1: Failing tests (bar hold, phase .6 unless stated)**
```js
test('Ideal bar hold reads low at every phase', () => for phase of [0,.3,.6,1]: every load ≤ .35);
test('Limited ER loads the elbow and wrist', () => LER.innerElbow ≥ ideal + .15 && LER.wrist ≥ ideal + .15 && LER.angles.elbow rises (elbow y higher));
test('Pinned loads the elbow a little', () => pinned.innerElbow > ideal.innerElbow);
test('Limited ER + pinned reads highest on the elbow', () => both > LER > pinned);
test('Pinned starts the chain down the body', () => vs ideal: ribFlare, pelvicTilt, comFwd, lowBack all higher; hipFlex higher and dorsi lower (hips back, knees and ankles do less));
test('Narrow grip and low bar need more ER', () => erNeed(grip .30) > erNeed(grip .50); erNeed(Low bar) > erNeed(High bar));
test('Ideal bar hold legs equal Phase 1 Ideal squat at the same depth', () => deepEqual(US.lower, solve({...lowerIdeal, exercise:'Squat', depth:.85*phase})));
test('Forearm clears the bar', () => distance from bar axis to forearm segment (excluding the last 3 cm at the hand) ≥ bar radius);
```
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** — `"Anatomy Studio: upper model, back squat bar hold"`

---

### Task 7: Upper model, overhead reach

**Files:** Modify: `upper/model.js`; Test: `tests/anatomy/upper.test.mjs`

**Scope note:** the spec's optional *press or reach* switch is left out (YAGNI); the overhead position is a reach. Add it later if a reel needs the bar.

**Rules (starting values):** arms go up in flexion (in front, toward the ears), required total elevation `175·phase`.
Blade upward rotation available `60·(.2 + .8·uBlade)`; gleno-humeral available `120 − 30·uLat − .8·max(0, erNeed − uER)`
with `erNeed = 55·phase`. Share by 2:1 rhythm while both have room, then whichever is left. Shortfall: the first 10° shows
as arms short of the ears, the rest comes from the spine (40 % thoracic, 60 % lumbar extension) and `ribFlare`.
`uLat` also tips the blade forward (less posterior tilt). `subacromial` grows with gleno-humeral elevation reached × (rhythm
shortfall of upward rotation + ER deficit); `lowBack` with lumbar extension. The lower body is a static standing pelvis
and trunk (no legs needed beyond the pelvis; builder's choice to show faint legs).

- [ ] **Step 1: Failing tests (phase 1 unless stated)**
  - Ideal: total elevation ≥ 170°, spine extension ≤ 3°, every load ≤ .35, at phases 0, .5, 1.
  - Phase .5 Ideal: upRot ≈ ghElevation / 2 (±5°).
  - Pinned: upRot lower, ghElevation share higher, `subacromial ≥ ideal + .2`, (`lumbarExt + thoracicExt`) > ideal + 5°.
  - Tight lats: elevation reached lower or spine extension higher than Ideal; `lowBack ≥ ideal + .15`.
  - Limited ER: `subacromial` higher than Ideal.
- [ ] **Step 2–4:** run → FAIL, implement, run → PASS.
- [ ] **Step 5: Commit** — `"Anatomy Studio: upper model, overhead reach"`

---

### Task 8: Upper model, push-up

**Files:** Modify: `upper/model.js`; Test: `tests/anatomy/upper.test.mjs`

**Rules (starting values):** a straight body line from the feet to the shoulders, hands on the floor under the shoulders
at `phase 0` (arms straight) down to the chest 5 cm off the floor at `phase 1`. Elbow flare = angle of the upper arm away
from the trunk seen from above (`uFlare`). Blade: ideal protraction at the top `+15°`, retraction `−15°` at the bottom;
pinned caps protraction at `−15·k` all the way (so the top fault is biggest) and posterior→anterior tilt range at
`(1 − k)` of normal. `winging = k·(1 − phase)` (inner border lifts off the ribs, drawn as an offset, still above the rib
surface). Humeral-head drift forward at the bottom `∝ k·phase` (small). `frontShoulder` grows with that drift, flare and
depth; `subacromial` with flare.

- [ ] **Step 1: Failing tests**
  - Ideal: every load ≤ .35 at phases 0, .5, 1; protraction at top ≥ 10°.
  - Pinned at top (phase 0): protraction ≤ 0, `winging` > .5; at the bottom `frontShoulder` > ideal by ≥ .05 **and** less than (Elbows flared − Ideal) at the bottom.
  - Elbows flared: `frontShoulder` and `subacromial` ≥ ideal + .15 at the bottom.
  - **extremesStayFiniteAndAnatomical:** for every position × phase ∈ {0, 1} × uER ∈ {0, 110} × uBlade ∈ {0, 1} × uLat ∈ {0, 1} × uFlare ∈ {15, 90} × uGrip ∈ {.25, .6}: every number in `US.angles` and `US.loads` finite, blade contacts within 6 mm of the rib cage (except the winging offset), elbowFlex ∈ [0, 150].
- [ ] **Step 2–4:** run → FAIL, implement, run → PASS.
- [ ] **Step 5: Commit** — `"Anatomy Studio: upper model, push-up"`

---

### Task 9: Upper muscles

**Files:** Create: `upper/muscles.js`; Test: `tests/anatomy/muscles.test.mjs`

**Interfaces:**
- `U_MUSCLES: { id, name, r, pts: [frame, lat, y, z][] }[]` with frames `T` thorax, `S` scapula, `C` clavicle,
  `H` humerus, `F` forearm, `Pv` pelvis (for the lat). Ids: `uTrap, mTrap, lTrap, rhomb, serr, pecMin, pecMaj, lat, dAnt, dMid, dPost, infra (+ teres minor), subscap, biceps, triceps, flexPron`.
- `upperMuscleState(p, US) -> { m, side, pts, len, act, weak }[]`; `U_REST` = lengths in the arms-at-the-sides standing pose (Map keyed `id + side`).

**Activity rules (spec):** effort from what the position asks plus distance from comfortable length.
Pinned (`k > .35`): `rhomb`, `mTrap` act ≥ .7; overhead and push-up top: `serr`, `lTrap` `weak: true` (grey, under-working).
Limited ER bar hold: `flexPron` and `subscap` act rise with `innerElbow`. Tight lats overhead: `lat` lengthened and act up.

- [ ] **Step 1: Failing tests** — the five rules above, each as an assertion against Ideal; every `act` in [0, 1]; ids unique; 16 muscles.
- [ ] **Step 2–4:** run → FAIL, implement, run → PASS.
- [ ] **Step 5: Commit** — `"Anatomy Studio: upper-body muscles"`

---

### Task 10: Upper rig, readout, GUI, cameras, compare and export

**Files:** Create: `upper/rig.js`, `upper/region.js`; Modify: `main.js`, `index.html` (styles only if needed)

**Interfaces:**
- `class UpperRig { constructor(scene); root; update(p) -> US }` — uses `LowerRig` internally for the bar hold's legs
  (`noContext: true`) and draws: rib cage (opaque enough to read), spine, clavicles, scapulae, humeri, forearms with
  pronation shown, simple gripping hands, the bar (bar hold) or floor contact (push-up), muscles as tubes coloured by
  `colorBy`, glows at inner elbow / wrist / front of shoulder / under the acromion / lower back (Phase 1 halo style).
- `upper: Region` — GUI folders: *Position* (position, phase slider + *Play the rep*, rep length, pattern), *Shoulder*
  (ER available, blade freedom, lat / pec minor stiffness), *Position options* (grip and high/low bar for bar hold, elbow
  flare for push-up; hidden when not relevant). Shared *View*, *Compare*, *Export* stay in `main.js`.
  Pattern dropdown lists only the patterns for the current position. Cameras: Front, Side, 45°, Back,
  *Shoulder blades (behind)*, *Elbow close-up*, plus per-position targets (push-up cameras aim low).
  `exportName` = `anatomy_<position>_<pattern>_<W>x<H>.zip`.
- Readout (plain words, Phase 1 layout): joint angles from `US.angles` (bar hold adds pelvic tilt, centre of mass ahead
  of mid-foot in cm, hip / knee / ankle bend), the five load bars (hot = joint stress), the biggest muscle length
  changes with *under-working* tags, the colour legend and the teaching-model note.

- [ ] **Step 1: Implement the rig and region; register `upper` in `main.js`; `window.__studio` gains `solveUpper`.**
- [ ] **Step 2: Browser check, positions** — for each position × {Ideal, its patterns}: no console errors, readout numbers match `solveUpper` for the same `P`, screenshot at Front, Side and Shoulder blades (behind).
- [ ] **Step 3: Coach's-eye check against the anti-goals** — blades on the ribs, elbows never hyper-extending, forearms not through the bar, humerus rotation plausible; fix and re-test any that fail.
- [ ] **Step 4: Play the rep** in each position: smooth, no jumps at phase 0/1.
- [ ] **Step 5: Side by side** — Ideal left, Limited ER + pinned right, labels above both, in every position.
- [ ] **Step 6: Region switch** (Review Focus 4) — while playing and with compare on: playback stops, compare stays, only the active region's folders show, camera re-frames; switching back restores the Lower set-up exactly (lower keys unchanged in the hash) and the Lower render hashes still match the fixture.
- [ ] **Step 7: Export** (Review Focus 5) — push-up side by side, 1080x1920 and 536x1920, one rep: every frame's non-transparent bounding box stays inside the image; run `reel-engine alpha-clip` on the zip and check the clip has alpha.
- [ ] **Step 8: Run all tests** — `python -m unittest discover tests` (venv) → all pass.
- [ ] **Step 9: Commit** — `"Anatomy Studio: Upper region (bar hold, overhead, push-up)"`

---

### Task 11: Docs, version 1.9.0, PR

**Files:** Modify: `tools/anatomy-studio/README.md`, `README.md`, `CHANGELOG.md`, `reel_engine/__init__.py`, `pyproject.toml`

- [ ] **Step 1:** Tools README: title "Anatomy Studio", *Region* switch, Upper section (positions, sliders, patterns, what each shows, the bar-hold chain), new cameras, `__studio.solveUpper`, how to run the model tests (`npm install --prefix ~/.cache/reel-engine-dev/node three@0.170.0`, then the unittest command). Remove "Next: upper body".
- [ ] **Step 2:** Engine README "3D anatomy" paragraph mentions the upper body; Changes line → 1.9.0. CHANGELOG 1.9.0 entry. Version 1.9.0 in both files.
- [ ] **Step 3:** Full test suite and `~/.cache/reel-engine-dev/cmp.sh` (engine output unchanged for the 10 specs) → all pass / all "same".
- [ ] **Step 4: Commit** — `"Anatomy Studio upper body (1.9.0)"`
- [ ] **Step 5:** Push `feature/anatomy-upper`, open the PR with base `feature/anatomy-studio`, body ending with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`. Do not merge.
