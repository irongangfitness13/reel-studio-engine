# Body Engineer Teaching Video Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** From one reviewed goblet-squat set, `reel-engine lesson` produces a 45 to 60 s 9:16 teaching video: the
client's own reps clean, then with the Ideal, then slowed, freezing on the worst moments with one line of text each,
a verdict card and the brand end card; the analysis is re-centred on the rib cage, the pelvis and the centre of mass.

**Architecture:** Three layers, each testable alone. (1) The page (`tools/body-engineer`) fixes the Ideal: built from
an Ideal-preset settings block, depth following the client's hips frame by frame, holding through dropouts, outlined,
glowing on flagged segments; it exports Ideal frames for exactly the stretches a plan names. (2) The goblet card
(`reel_engine/body/cards/goblet_squat.py`) reads the three drivers over the whole rep with the worst sample's time,
ranks driver patterns first and carries a cue block per pattern; a units module turns metric reads into inches, feet
and pounds. (3) `reel_engine/body/lesson.py` turns a review into a plan (which reps go where, slow reps, freezes,
title and verdict) and into a reel spec; the reel render (`reel_engine/render.py`) gains an image-sequence layer keyed
by source time, a mask-based background dim and a blurred letterbox; `reel-engine lesson` runs the two stages.

**Tech Stack:** Python 3.14 in the engine's venv (`/Users/joshgangaware/.local/share/reel-engine/venv/bin/python3.14`;
mediapipe 1.2.3, Pillow, numpy, ffmpeg via imageio-ffmpeg), `unittest`; the static ES-module page with Three.js
0.170.0; Node 22 `node --test` for the page's pure modules (`export PATH="$HOME/.cache/reel-engine-dev/node/bin:$PATH"`).

**Spec:** `docs/superpowers/specs/2026-12-10-body-engineer-teaching-video-design.md`. Its parent
`docs/superpowers/specs/2026-12-09-body-engineer-design.md` and the cards spec
`docs/superpowers/specs/2026-12-09-body-engineer-exercise-cards.md` explain the phase-1 code this builds on. Read the
teaching-video spec first; the plan argues from it.

## Global Constraints

- Repository `/Users/joshgangaware/Documents/reel-studio-engine`; work in the worktree
  `/Users/joshgangaware/Documents/reel-studio-engine/.worktrees/week-6` on a new branch **`feature/body-engineer-lesson`**
  created from `feature/body-engineer-footage-check` (PR #8's branch: it carries the real-footage fixtures and this
  design). The PR targets `feature/body-engineer-footage-check` while PR #8 is open, else
  `feature/anatomy-week-6-hip-abduction-single-leg`. Never push to `main`, never merge; the coach merges.
- Version **1.13.0** in both `pyproject.toml` and `reel_engine/__init__.py` (they must match); a new `## 1.13.0
  (unreleased)` CHANGELOG section; README and `tools/body-engineer/README.md` updated in the last task.
- Anatomy Studio with the default fit calculates exactly as before: every existing `tests/anatomy/*.test.mjs` passes
  unchanged. Phase 1's `reel-engine review --render / --compose` keeps working on new reviews.
- Review JSON **schema 2** (`reel_engine/body/__init__.py SCHEMA_VERSION = 2`): reads gain `worst` and `worst_t`,
  `pelvis_drop` is renamed `pelvis_lateral_tilt`, `suggestion` gains `studio_ideal`, `studio_fault`, `presets` and
  `cue`, the review gains `hip_levels`. The page loads schema 1 and 2; `reel-engine lesson` refuses schema 1.
- Reads stay metric in the JSON (`cm`, `m`, `deg`, `kg`). Everything a client sees is formatted by
  `reel_engine/body/units.py`: inches to the nearest half inch, feet and inches from 36 in, whole degrees, whole
  pounds. The lesson video carries **no** "measured", "inferred" or "eye" words anywhere (skeleton labels, freeze
  lines, verdict); the tags stay in the JSON and the page.
- Trunk points on the hip-mid → shoulder-mid line as fractions up from the hips: rib-cage bottom **0.55**, pelvis top
  **0.20**, belly button (centre of mass) **0.375**.
- Thresholds (card units): `com_over_midfoot` **5.08 cm** (2 in), `rib_tilt` **8°**, `pelvis_tilt` **10°**,
  `rib_lateral_tilt` **4°**, `pelvis_lateral_tilt` **4°**, `rib_twist` **15°**, `hip_twist` **15°**; the phase-1
  thresholds stay (`knee_vs_toe_line` 1.5, `trunk_angle` 5, `load_over_midfoot` 4, `heel_lift` 1, `lateral_shift` 4).
- Lesson numbers: title **2 s**; clean reps the first **2** (first **3** when the set has 6 or more); **3** at speed
  with the overlay, continuing from rep 1 when the set runs out; slow reps at **0.5×**: the worst rep for the headline
  driver, plus the last rep when the set has 6 or more (`--slow 1|2` overrides the count); freezes **3 s** each,
  **2** by default, `--freezes N` any number, only inside the slow stretch; verdict card **8 s**; each rep clip runs
  from `start − 0.4` to `end + 0.4` s; no dead-time cut (the trims remove the rests; a dead-time cut would eat the
  bottom hold). A set with fewer than 2 reps is refused.
- Frame rates: Ideal and skeleton frames at **30 per source second** on at-speed stretches and **60** on slow
  stretches; output 30 fps. Dropout hold **0.5 s**. Outline **2 px**. Background outside the person mask darkened to
  **45 %**, saturation **0.3**, mask feathered **6 px**, masks at **15 per source second** from PoseLandmarker's
  `output_segmentation_masks`. Overlay opacity stays 0.55.
- Pose data stays MediaPipe at 15 samples per second on 640 px frames and the cache stays
  `~/.cache/reel-engine/pose-*.json`; `pose.VERSION` becomes **4** because the frames gain `z`.
- Cue copy (headline, cost, two fix cues, freeze lines) is drafted with the `iron-gang-voice` skill in the coach's
  voice, carries `"draft": True` in the card, and names a driver first; it never names a knee or a foot as the cause.
- Node tests only import pure modules (no DOM, no WebGL): `review.js`, `phase.js`, `align.js`, `outline.js`,
  `schedule.js`, `zip.js`, `camera.js`, `diff.js`. Run them with
  `node --import ./tests/anatomy/register.mjs --test tests/anatomy/*.test.mjs`. Python: `python3.14 -m unittest
  discover tests` from the worktree root (the venv's python).
- The page is served with `python3 -m http.server 8792 --bind 127.0.0.1 --directory tools/body-engineer`; no build step.

## Review Focus

- A set where no read is past threshold (the Ideal pattern wins): the lesson still builds with no freezes and the
  Ideal's verdict copy, and the slow rep is the last rep (Task 12).
- A 2-rep set wraps the at-speed reps round to rep 1 and still shows 6; a 1-rep set is refused with a message, not a
  traceback (Task 12).
- The slow rep's driver read is `None` (a landmark hidden): the freeze picker skips it and never raises (Task 12).
- An overlay zip exported from another plan (different stretches): compose refuses by `plan_id` instead of laying
  frames at the wrong times (Task 16).
- A phase-1 session reopened: the page builds the Ideal from the old `suggestion.studio` when `studio_ideal` is
  missing (Task 1); `reel-engine lesson --plan` on a schema-1 review refuses and names the review command (Task 16).

---

## Phase 1: the Ideal, fixed and legible

### Task 1: Ideal / fault split

**Files:**
- Modify: `reel_engine/body/suggest.py` (`suggest`), `reel_engine/body/cards/goblet_squat.py` (`studio_settings` docstring only)
- Modify: `tools/body-engineer/review.js`, `tools/body-engineer/main.js`, `tools/body-engineer/panel.js`, `tools/body-engineer/export.js`
- Test: `tests/body/test_suggest.py`, `tests/anatomy/engineer-review.test.mjs` (new)

**Interfaces:**
- Consumes: `card.studio_settings(pattern, summary, fit, load_kg)` (unchanged).
- Produces: `suggest.suggest(card, summary, fit, load_kg=None) -> {"pattern", "ranked", "studio_ideal", "studio_fault", "studio"}`
  where `studio_ideal = card.studio_settings("Ideal", …)`, `studio_fault = card.studio_settings(pattern, …)` and
  `studio` is the same dict as `studio_fault` (the phase-1 name, kept for old zips; the docstring says so).
  `review.js`: `export function pickStudio(suggestion, show = 'ideal')` → `studio_ideal` for `'ideal'` and
  `studio_fault` for `'fault'`, falling back to `suggestion.studio` when the key is missing, `null` when there is no
  suggestion. Page state `S.show` ('ideal' | 'fault'); `window.__engineer.setShow(show)`; the overlay manifest gains
  `"show"`.

- [ ] **Step 1: Write the failing tests**

```python
# tests/body/test_suggest.py, in SuggestTests
def test_ideal_and_fault_settings_are_split(self):
    s, f = summary("front", knee_cm=-4)
    out = suggest.suggest(card, s, f, load_kg=16)
    self.assertEqual(out["pattern"], "Knees caving")
    self.assertEqual(out["studio_ideal"]["preset"], "Ideal")
    self.assertEqual(out["studio_ideal"]["knee"], card.STUDIO_PRESETS["Ideal"]["knee"])
    self.assertEqual(out["studio_fault"]["preset"], "Knees caving")
    self.assertLess(out["studio_fault"]["knee"], -0.5)
    self.assertEqual(out["studio_ideal"]["uDepthMax"], out["studio_fault"]["uDepthMax"])   # the client's depth either way
    self.assertEqual(out["studio"], out["studio_fault"])
```

```js
// tests/anatomy/engineer-review.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { pickStudio } from '../../tools/body-engineer/review.js';
test('pickStudio: ideal by default, fault on request, legacy studio when unsplit', () => {
  const sug = { pattern: 'Knees caving', studio_ideal: { preset: 'Ideal' }, studio_fault: { preset: 'Knees caving' }, studio: { preset: 'Knees caving' } };
  assert.equal(pickStudio(sug).preset, 'Ideal');
  assert.equal(pickStudio(sug, 'fault').preset, 'Knees caving');
  assert.equal(pickStudio({ pattern: 'Knees caving', studio: { preset: 'Knees caving' } }).preset, 'Knees caving');
  assert.equal(pickStudio(null), null);
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `python3.14 -m unittest tests.body.test_suggest -v` and the Node command. Expected: KeyError `studio_ideal`; Node: `pickStudio` is not exported.

- [ ] **Step 3: Implement**

`suggest.suggest` builds both blocks. `review.js pickStudio` as above. `main.js`: `S.show = 'ideal'`; the Ideal is
constructed from `pickStudio(review.suggestion, S.show)`; `setShow(show)` rebuilds the Ideal's settings via
`ideal.setStudio(pickStudio(...))` and `ideal.P.preset` accordingly, then `update()`. `panel.js`: a `<select id="p-show">`
labelled "Show" with options Ideal / Their pattern next to the pattern list; the pattern dropdown's own selection stays
as it is (the coach's manual override). `export.js manifestSchedule` adds `show: S.show`.

- [ ] **Step 4: Run the tests to verify they pass**

Both commands. Expected: PASS; the whole Python suite still passes (the fixture test only checks keys).

- [ ] **Step 5: Commit**

```bash
git add reel_engine/body/suggest.py tools/body-engineer/review.js tools/body-engineer/main.js tools/body-engineer/panel.js tools/body-engineer/export.js tests/body/test_suggest.py tests/anatomy/engineer-review.test.mjs
git commit -m "Body Engineer: the Ideal is built from the Ideal preset; the client's pattern is a switch"
```

### Task 2: depth follows the client's hips

**Files:**
- Modify: `reel_engine/body/review.py` (`_review_one`), `reel_engine/reps.py` (new helper), `tools/body-engineer/phase.js`, `tools/body-engineer/main.js`, `tools/body-engineer/export.js`
- Test: `tests/body/test_review.py`, `tests/anatomy/engineer-phase.test.mjs`

**Interfaces:**
- Consumes: `fit.standing_window(data, found)`, `pose.at(data, t)`.
- Produces: `reps.hip_levels(data, found_reps, window) -> {"standing_y": float, "deepest_y": float}` (normalised
  image y of the hip midpoint: the median over the standing window, and the maximum y at any rep's `lowest`); the
  review gains `"hip_levels"`. `phase.js`: `export function depthPhase(lm, levels)` → `clamp((hipY − standing_y) /
  (deepest_y − standing_y), 0, 1)` from `lm` (poseAt output, hip midpoint y) and `levels`; `null` when a hip is
  unseen or `deepest_y <= standing_y`. `main.js phaseNow(t)` and `export.js phaseAtT(t)` use `depthPhase` and fall
  back to `phaseAt(rep, t)` when it returns `null`.

- [ ] **Step 1: Write the failing tests**

```python
# tests/body/test_review.py, in ReviewTests (synthetic front set via the existing helpers)
def test_hip_levels_are_written(self):
    d = synth.squat("front")
    out = review.run_review([self.front], "goblet-squat", "front", self.session, pose_source=lambda p: d, log=lambda *a: None)
    rv = json.loads(out["reviews"][0].read_text()); lv = rv["hip_levels"]
    self.assertLess(lv["standing_y"], lv["deepest_y"])
    self.assertAlmostEqual(lv["deepest_y"] - lv["standing_y"], 0.40 * 0.85 * 1.78 * 600 / 1920, delta=0.01)   # synth drop in frame units
```

```js
// tests/anatomy/engineer-phase.test.mjs
import { depthPhase } from '../../tools/body-engineer/phase.js';
test('depthPhase follows the hips and stands between reps', () => {
  const lv = { standing_y: 0.50, deepest_y: 0.70 };
  const lm = (y) => ({ lHip: [0.4, y, 1], rHip: [0.6, y, 1] });
  assert.equal(depthPhase(lm(0.50), lv), 0); assert.equal(depthPhase(lm(0.60), lv), 0.5); assert.equal(depthPhase(lm(0.70), lv), 1);
  assert.equal(depthPhase(lm(0.45), lv), 0); assert.equal(depthPhase(lm(0.80), lv), 1);
  assert.equal(depthPhase({ lHip: [0.4, 0.6, 0.1], rHip: [0.6, 0.6, 1] }, lv), null);
  assert.equal(depthPhase(lm(0.6), { standing_y: 0.5, deepest_y: 0.5 }), null);
});
```

- [ ] **Step 2: Run them to verify they fail** (KeyError `hip_levels`; `depthPhase` not exported)

- [ ] **Step 3: Implement** `reps.hip_levels`, write `doc["hip_levels"]` in `_review_one`, `depthPhase`, and switch the page and the export to it (visibility below `0.5` counts as unseen, as `skeleton.js`).

- [ ] **Step 4: Run the tests** (both suites pass)

- [ ] **Step 5: Commit** `git commit -m "Body Engineer: the Ideal's depth follows the client's hips frame by frame"`

### Task 3: the dropout hold

**Files:**
- Modify: `tools/body-engineer/align.js`, `tools/body-engineer/main.js` (`drawIdealOverlay`), `tools/body-engineer/export.js`
- Test: `tests/anatomy/engineer-align.test.mjs`

**Interfaces:**
- Produces: `export function holdTransform(state, tf, t, maxGap = 0.5)` in `align.js`: `state` is `{ tf, t }` or
  `null`; when `tf` is a transform it returns `{ tf, t }`; when `tf` is `null` and `state` exists with
  `t − state.t <= maxGap` it returns `state` (the hold); otherwise `null`. Callers draw `state.tf` when the result is
  non-null.

- [ ] **Step 1: Write the failing test**

```js
test('holdTransform holds the last transform through a gap under 0.5 s', () => {
  const T = { s: 1, theta: 0, tx: 0, ty: 0 };
  let st = holdTransform(null, T, 10.0);
  assert.deepEqual(st, { tf: T, t: 10.0 });
  assert.deepEqual(holdTransform(st, null, 10.4), st);           // dropout, held
  assert.equal(holdTransform(st, null, 10.6), null);              // gone too long
  assert.equal(holdTransform(null, null, 1), null);
});
```

- [ ] **Step 2: Run it to verify it fails**

- [ ] **Step 3: Implement** `holdTransform`; in `main.js` keep `S.hold` across frames (reset on a seek) and in `export.js` a local `hold` across the loop; both draw the held transform instead of skipping the frame.

- [ ] **Step 4: Run the Node tests**

- [ ] **Step 5: Commit** `git commit -m "Body Engineer: the Ideal holds through a dropped landmark for half a second"`

### Task 4: outline and glow

**Files:**
- Create: `tools/body-engineer/outline.js`
- Modify: `tools/body-engineer/export.js`, `tools/body-engineer/main.js`, `tools/body-engineer/panel.js`
- Test: `tests/anatomy/engineer-outline.test.mjs` (new)

**Interfaces:**
- Produces: `export function outlineAlpha(data, width, height, px = 2, rgb = [0, 0, 0]) -> Uint8ClampedArray` in
  `outline.js`: pure; for every transparent pixel within `px` (Chebyshev distance) of a pixel with alpha > 0 it writes
  `rgb` with alpha 255·k where k is the nearest covered pixel's alpha/255; covered pixels are untouched. The export
  applies it to each frame's ImageData before encoding. `panel.js` gains a checkbox `#p-glow` ("Glow at speed",
  default off) bound to `S.glowAtSpeed`; the page lights `S.lit` (the difference highlight) only when
  `S.glowAtSpeed` is on; the lesson export (Task 15) ignores this and follows the plan.

- [ ] **Step 1: Write the failing test**

```js
import { outlineAlpha } from '../../tools/body-engineer/outline.js';
test('outlineAlpha draws a 2 px dark rim round the alpha and leaves the figure alone', () => {
  const W = 9, H = 9, d = new Uint8ClampedArray(W * H * 4);
  const at = (x, y) => (y * W + x) * 4;
  d.set([200, 100, 50, 255], at(4, 4));
  const o = outlineAlpha(d, W, H, 2);
  assert.deepEqual([...o.slice(at(4, 4), at(4, 4) + 4)], [200, 100, 50, 255]);
  assert.equal(o[at(2, 4) + 3], 255); assert.equal(o[at(6, 6) + 3], 255); assert.equal(o[at(2, 4)], 0);
  assert.equal(o[at(1, 4) + 3], 0); assert.equal(o[at(4, 1) + 3], 0);
});
```

- [ ] **Step 2: Run it to verify it fails**

- [ ] **Step 3: Implement** `outlineAlpha`; call it in `exportOverlay` on the output canvas (getImageData → outline → putImageData) before `toBlob`; the glow checkbox.

- [ ] **Step 4: Run the Node tests; serve the page and export one overlay zip from the side fixture session to see the rim** (the coach's session folder is `~/Library/CloudStorage/Dropbox/Iron Gang Content Engine/9 Body Engineer/Josh 2026-12-10/`).

- [ ] **Step 5: Commit** `git commit -m "Body Engineer: the exported Ideal has a 2 px outline; glow at speed is a switch"`

## Phase 2: the card, re-centred on the drivers

### Task 5: reads judged over the whole rep, with `worst_t`

**Files:**
- Modify: `reel_engine/body/cards/goblet_squat.py` (`Ctx`, read functions, `_one`, `_reads`, `_stats`, `summarise`), `reel_engine/body/__init__.py`, `tools/body-engineer/review.js` (accept schema 1 and 2)
- Test: `tests/body/test_reads.py`, `tests/body/test_cards.py`

**Interfaces:**
- Produces: every read function takes the landmark sample it reads: `fn(c, lm)` or `fn(c, lm, s)` for per-side reads
  (`lm` is a `pose.at` dict); `Ctx.samples()` yields `(t, lm)` for every pose sample with `rep["start"] <= t <=
  rep["end"]`; `Ctx.b` (hold mean) and `Ctx.s` (standing) stay. A per-rep read becomes
  `{"value", "worst", "worst_t", "unit", "tag", "at"}`: `value` is the read at the hold mean (as today), `worst` the
  sample value furthest from 0 over the rep (the maximum for `UNSIGNED` reads) and `worst_t` its time. Reads in
  `REP_LEVEL = {"stance_half", "toe_out", "bottom_tuck"}` ignore `lm`, take `worst = value` and `worst_t = None` for
  the set reads and `rep["hold"][0]` for `bottom_tuck`. The summary's stats gain `worst_t` (the time of the rep
  whose `worst` was picked) and `worst_rep` (that rep's 1-based index). `SCHEMA_VERSION = 2`; `doc["schema"] = 2`.

- [ ] **Step 1: Write the failing tests**

```python
# tests/body/test_reads.py
def test_reads_carry_the_worst_sample_and_its_time(self):
    per_rep, r = front(knee_cm=-3)
    k = per_rep[1]["knee_vs_toe_line"]["left"]
    self.assertIn("worst_t", k); self.assertLessEqual(r[1]["start"], k["worst_t"]); self.assertLessEqual(k["worst_t"], r[1]["end"])
    self.assertLessEqual(abs(k["value"]), abs(k["worst"]) + 1e-9)
    self.assertIsNone(per_rep[1]["stance_half"]["worst_t"])
    s = card.summarise(per_rep)
    self.assertEqual(s["knee_vs_toe_line"]["left"]["worst_rep"], per_rep.index(max(per_rep, key=lambda row: abs(row["knee_vs_toe_line"]["left"]["worst"]))) + 1)
    self.assertIsNotNone(s["knee_vs_toe_line"]["left"]["worst_t"])

# tests/body/test_cards.py
def test_schema_version(self):
    self.assertEqual(SCHEMA_VERSION, 2)
```

- [ ] **Step 2: Run them to verify they fail**

- [ ] **Step 3: Implement** the refactor: `Ctx.samples()` from `R.hold_times`-style stepping at `data["fps"]`; `_one` evaluates `fn(c, c.b, *args)` for `value` and loops the samples for `worst`; a `Missing` on a sample skips that sample; `_stats` tracks the rep index of the chosen `worst`. Keep `value` identical to today's numbers (the existing read tests pin them). `review.js`: `review.schema` must be 1 or 2.

- [ ] **Step 4: Run the Python suite and the Node tests** (all pass; `test_fixture_reviews_still_validate` still passes on the schema-1 fixtures until Task 11 regenerates them, so make its schema check accept 1 or 2 for now).

- [ ] **Step 5: Commit** `git commit -m "Goblet squat card: every read is judged over the whole rep with the worst sample's time"`

### Task 6: landmark depth and the synthetic knobs

**Files:**
- Modify: `reel_engine/pose.py` (`analyze`, `at`, `VERSION`), `tests/body/synth.py`
- Test: `tests/body/test_synth.py` (new)

**Interfaces:**
- Produces: pose frames store `(x, y, visibility, z)` with `z` MediaPipe's landmark `z` (negative toward the camera,
  in image-width units); `pose.at` returns 4-tuples when the frames carry `z` and 3-tuples otherwise; `VERSION = 4`.
  `synth._frame` writes `z = -zr * px_per_m / W` (nearer the camera = smaller). `synth.squat` gains knobs, all scaled
  by the rep phase so they are 0 standing and full at the bottom: `rib_deg` (the ear and nose turn forward about the
  shoulder midpoint by this many degrees), `tuck_cm` (the hip landmarks slide up the trunk line by this much, so the
  projected trunk shortens), `com_cm` (hips and everything above move toward the toes by this much; the feet stay),
  `twist_deg` (shoulders, ears, nose and arms turn about the vertical through the hip midpoint; positive = the
  subject's left shoulder forward), `hip_twist_deg` (hips, legs and feet turn the same way; positive = left knee
  forward). `standing_frame` accepts the same knobs at phase 0 (no effect).

- [ ] **Step 1: Write the failing tests**

```python
# tests/body/test_synth.py
import math, unittest
from reel_engine import pose
from tests.body import synth

class SynthTests(unittest.TestCase):
    def test_frames_carry_depth(self):
        d = synth.squat("front")
        lm = pose.at(d, 3.5)
        self.assertEqual(len(lm["lKnee"]), 4)
        self.assertLess(lm["lKnee"][3], lm["lHip"][3])            # at the bottom the knees are nearer the camera than the hips
    def test_twist_turns_the_shoulders_not_the_hips(self):
        d = synth.squat("front", twist_deg=20); lm = pose.at(d, 3.5)
        dz = (lm["lShoulder"][3] - lm["rShoulder"][3]); dx = lm["lShoulder"][0] - lm["rShoulder"][0]
        self.assertAlmostEqual(math.degrees(math.atan2(-dz, dx)), 20, delta=2)
        self.assertAlmostEqual(lm["lHip"][3], lm["rHip"][3], delta=1e-3)
    def test_com_shift_moves_the_hips_toward_the_toes(self):
        a = pose.at(synth.squat("side"), 3.5); b = pose.at(synth.squat("side", com_cm=8), 3.5)
        self.assertAlmostEqual((b["lHip"][0] - a["lHip"][0]) * 1080 / 600 * 100, -8, delta=1.0)   # side="left": toes point to image -x
        self.assertAlmostEqual(b["lFoot"][0], a["lFoot"][0], delta=1e-6)
```

- [ ] **Step 2: Run them to verify they fail**

- [ ] **Step 3: Implement** `z` in `analyze` (`p[i_].z`) and `at` (interpolate the 4th component when present), `VERSION = 4`, and the synth knobs in `_body` / `_frame` (rotations about the vertical axis in the body frame before the camera turn).

- [ ] **Step 4: Run the whole Python suite** (existing synth-based numbers must not move: the knobs default to 0).

- [ ] **Step 5: Commit** `git commit -m "Pose frames carry landmark depth; the synthetic squat gains rib, tuck, centre-of-mass and twist knobs"`

### Task 7: side-view driver reads

**Files:**
- Modify: `reel_engine/body/cards/goblet_squat.py` (`VIEWS["side"]`, constants, `SIDE_READS`, `THRESHOLDS`)
- Test: `tests/body/test_reads.py`

**Interfaces:**
- Produces: constants `RIB_BOTTOM = 0.55`, `PELVIS_TOP = 0.20`, `BELLY = 0.375`; `trunk_point(c, lm, frac) -> (x, y)`
  image pixels on the hip-mid → shoulder-mid line. Reads (ids, units, tags): `com_over_midfoot` (cm, measured): belly
  button x minus the midfoot x (the mean of the ankle midpoint and the foot-index midpoint), times `toward_toes`;
  `rib_tilt` (deg, measured): the angle from vertical of shoulder-mid → ear-mid minus that of hip-mid → shoulder-mid,
  both signed toward the toes; `pelvis_tilt` (deg, inferred): `degrees(acos(min(1, L / L_standing)))` where `L` is the
  hip-mid → shoulder-mid pixel length in the sample and `L_standing` in `c.s`. `load_over_midfoot` stays. The
  `VIEWS["side"]["reads"]` list order: `com_over_midfoot`, `rib_tilt`, `pelvis_tilt`, then the existing nine.

- [ ] **Step 1: Write the failing tests**

```python
def test_side_driver_reads(self):
    base, _ = side()
    shifted, _ = side(com_cm=8)
    self.assertAlmostEqual(shifted[1]["com_over_midfoot"]["value"] - base[1]["com_over_midfoot"]["value"], 8, delta=1.5)
    self.assertAlmostEqual(base[1]["rib_tilt"]["value"], 0, delta=3)
    tipped, _ = side(rib_deg=15)
    self.assertAlmostEqual(tipped[1]["rib_tilt"]["value"], 15, delta=3)
    self.assertLess(base[1]["pelvis_tilt"]["value"], 8)
    tucked, _ = side(tuck_cm=3)
    self.assertAlmostEqual(tucked[1]["pelvis_tilt"]["value"], math.degrees(math.acos(1 - 0.03 / (0.30 * 1.78))), delta=4)
    self.assertEqual(tucked[1]["pelvis_tilt"]["tag"], "inferred")
    for rid in ("com_over_midfoot", "rib_tilt", "pelvis_tilt"):
        self.assertIsNotNone(tucked[1][rid]["worst_t"])
```

- [ ] **Step 2: Run to verify it fails** (KeyError `com_over_midfoot`)

- [ ] **Step 3: Implement** the three reads and `trunk_point`; add their thresholds (`5.08`, `8.0`, `10.0`); update `test_cards.test_goblet_read_ids` for the new side ids and tags (`pelvis_tilt` inferred).

- [ ] **Step 4: Run the suite**

- [ ] **Step 5: Commit** `git commit -m "Goblet squat card: side view reads the centre of mass, the rib tilt and the pelvis tilt"`

### Task 8: front-view driver reads

**Files:**
- Modify: `reel_engine/body/cards/goblet_squat.py` (`VIEWS["front"]`, `FRONT_READS`, `THRESHOLDS`, rules that read `pelvis_drop`), `tools/body-engineer/diff.js`, `tools/body-engineer/skeleton.js` and `reel_engine/body/draw.py` (only if they name `pelvis_drop`)
- Test: `tests/body/test_reads.py`, `tests/body/test_cards.py`

**Interfaces:**
- Produces: `pelvis_lateral_tilt` (deg, measured) replaces `pelvis_drop`: the hip line's angle off level in the
  sample minus the same in `c.s` (left lower = positive, as today); `rib_lateral_tilt` (deg, measured): the same for
  the shoulder line; `rib_twist` (deg, inferred): `yaw(shoulders) − yaw(hips)` in the sample minus the same in
  `c.s`, with `yaw(a, b) = degrees(atan2(−(z_l − z_r), x_l − x_r))` on image x and the frame's `z` (positive = the
  subject's left point nearer the camera); `hip_twist` (deg, inferred): `yaw(knees)` in the sample minus `yaw(knees)`
  in `c.s` (feet when a knee is unseen). Camera roll and yaw cancel because every read is relative to standing. All
  four raise `Missing` when the frame has no `z` (3-tuples). Front read order: `pelvis_lateral_tilt`,
  `rib_lateral_tilt`, `rib_twist`, `hip_twist`, then `knee_vs_toe_line`, `lateral_shift`, `stance_half`, `toe_out`,
  `pronation`, `load_drift`. Thresholds `4.0, 4.0, 15.0, 15.0`; the `pelvis_drop` threshold is removed.

- [ ] **Step 1: Write the failing tests**

```python
def test_front_driver_reads(self):
    base, _ = front()
    for rid in ("pelvis_lateral_tilt", "rib_lateral_tilt", "rib_twist", "hip_twist"):
        self.assertAlmostEqual(base[1][rid]["value"], 0, delta=2, msg=rid)
    self.assertNotIn("pelvis_drop", base[1])
    t, _ = front(twist_deg=20)
    self.assertAlmostEqual(t[1]["rib_twist"]["value"], 20, delta=3); self.assertAlmostEqual(t[1]["hip_twist"]["value"], 0, delta=3)
    h, _ = front(hip_twist_deg=20)
    self.assertAlmostEqual(h[1]["hip_twist"]["value"], 20, delta=3); self.assertAlmostEqual(h[1]["rib_twist"]["value"], -20, delta=3)
    y, _ = front(yaw_deg=18, hip_twist_deg=0)
    self.assertAlmostEqual(y[1]["hip_twist"]["value"], 0, delta=3)        # the camera's yaw cancels against standing
    self.assertEqual(t[1]["rib_twist"]["tag"], "inferred")
```

- [ ] **Step 2: Run to verify it fails**

- [ ] **Step 3: Implement**; rename every `pelvis_drop` in the engine and the page (`grep -rn pelvis_drop reel_engine tools/body-engineer tests`); update `test_cards.test_goblet_read_ids`.

- [ ] **Step 4: Run the Python suite and the Node tests**

- [ ] **Step 5: Commit** `git commit -m "Goblet squat card: front view reads the lateral tilt and the twist of the ribs and the pelvis"`

### Task 9: the units formatter

**Files:**
- Create: `reel_engine/body/units.py`
- Test: `tests/body/test_units.py` (new)

**Interfaces:**
- Produces: `format_value(value, unit) -> str`: `cm` → inches to the nearest half inch, `"11.5 in"`, `"1 in"`,
  `"-1.5 in"`, `"0 in"`; `m` → inches under 36 in (`"21.5 in"`), else feet and whole inches (`"6 ft 2 in"`);
  `deg` → whole degrees `"30°"`; `kg` → whole pounds `"25 lb"`; `""` (a 0..1 read) → `""`. Half-inch steps print
  without a trailing `.0`. `fill(template, value, unit) -> str` replaces `{value}` with `format_value(...)`; when the
  unit is `""` the `{value}` and one adjacent space are removed so the sentence still reads.

- [ ] **Step 1: Write the failing test**

```python
import unittest
from reel_engine.body import units
class UnitTests(unittest.TestCase):
    def test_metric_in_us_out(self):
        f = units.format_value
        self.assertEqual(f(28.851, "cm"), "11.5 in"); self.assertEqual(f(2.54, "cm"), "1 in"); self.assertEqual(f(-3.931, "cm"), "-1.5 in"); self.assertEqual(f(0.2, "cm"), "0 in")
        self.assertEqual(f(0.545, "m"), "21.5 in"); self.assertEqual(f(1.88, "m"), "6 ft 2 in")
        self.assertEqual(f(29.587, "deg"), "30°"); self.assertEqual(f(-7.838, "deg"), "-8°")
        self.assertEqual(f(11.3, "kg"), "25 lb"); self.assertEqual(f(86.2, "kg"), "190 lb")
        self.assertEqual(f(0.4, ""), "")
    def test_fill(self):
        self.assertEqual(units.fill("Centre of mass is {value} ahead of midfoot.", 28.851, "cm"), "Centre of mass is 11.5 in ahead of midfoot.")
        self.assertEqual(units.fill("The arches drop {value} on the way down.", 0.4, ""), "The arches drop on the way down.")
```

- [ ] **Step 2: Run to verify it fails** (ModuleNotFoundError)

- [ ] **Step 3: Implement** `units.py` (1 in = 2.54 cm, 1 kg = 2.20462 lb).

- [ ] **Step 4: Run the test**

- [ ] **Step 5: Commit** `git commit -m "Body Engineer: a units formatter for everything a client sees (inches, feet, pounds, whole degrees)"`

### Task 10: patterns, rules, ranking and cue blocks

**Files:**
- Modify: `reel_engine/body/cards/goblet_squat.py` (`PATTERNS`, `RULES`, new tables, `studio_settings`), `reel_engine/body/suggest.py` (`rank`, `suggest`), `tools/body-engineer/ideal.js` (`setPattern`), `tools/body-engineer/panel.js`
- Test: `tests/body/test_suggest.py`, `tests/body/test_cards.py`

**Interfaces:**
- Produces, in the card:
  - `PATTERNS = ["Ideal", "Centre of mass drifts forward", "Rib cage tips forward", "Pelvis tucks at the bottom",
    "Pelvis drops to one side", "Rib cage leans or turns", "Knees caving", "Knees shoved out"]`.
  - `DRIVER = {pattern: "com" | "ribs" | "pelvis" | None}` (None for Ideal and the two knee patterns).
  - `EVIDENCE = {pattern: [read ids]}`, first id = the primary read: COM → `com_over_midfoot, heel_lift, shin_angle`;
    Rib tips → `rib_tilt, trunk_minus_shin`; Pelvis tucks → `pelvis_tilt, bottom_tuck`; Pelvis drops →
    `pelvis_lateral_tilt, lateral_shift, knee_vs_toe_line`; Rib leans → `rib_lateral_tilt, rib_twist, load_drift`;
    caving / shoved → `knee_vs_toe_line`; Ideal → `[]`.
  - `STUDIO_PRESET_OF = {pattern: Studio preset name}`: COM → "Weight on the toes", Pelvis drops → "Weak glute
    medius", caving / shoved → themselves, every other pattern → "Ideal". `studio_settings` looks the preset up
    through it; the measured `knee` and `lean` apply to any fault pattern as today.
  - `RULES` (pattern, fn(summary) → 0..1) using `_scaled(x, start, full)` on `worst` values: COM
    `max(_scaled(com, 5.08, 15.24), 0.5 * _on_toes(s))`; Rib tips `_scaled(|rib_tilt|, 8, 20)`; Pelvis tucks
    `max(_scaled(pelvis_tilt, 10, 25), bottom_tuck worst)`; Pelvis drops `max(_scaled(|pelvis_lateral_tilt|, 4, 10),
    _scaled(|lateral_shift|, 4, 10))`; Rib leans `max(_scaled(|rib_lateral_tilt|, 4, 10), _scaled(|rib_twist|, 15,
    30))`; caving and shoved as today.
  - `DRIVER_READS = {"com_over_midfoot", "rib_tilt", "pelvis_tilt", "rib_lateral_tilt", "pelvis_lateral_tilt",
    "rib_twist", "hip_twist"}`; `FREEZE_ALONE = DRIVER_READS - {"pelvis_tilt"}`;
    `SEGMENT_OF = {every driver read: "trunk", "knee_vs_toe_line": "shin-{side}", "heel_lift": "foot-{side}",
    "shin_angle": "shin-left", "trunk_angle": "trunk", "load_over_midfoot": "trunk"}`.
  - `CUES = {pattern: {"headline": str, "cost": str, "fix": [str, str], "freeze": {read id: template with
    "{value}"}, "draft": True}}` for every pattern; the COM freeze line for `com_over_midfoot` is the spec's:
    `"Centre of mass is {value} ahead of midfoot. Knees and low back carry what the hips should."`; the Ideal's
    `cost` is `""` and its `freeze` is `{}`. `freeze_line(read_id) -> str | None` searches every pattern's `freeze`
    dict (the headline pattern's first).
- In `suggest.py`: `rank(card, summary)`: scores as today, then when any pattern with a driver scores above 0, each
  driverless fault pattern's score is capped at `max driver score − 0.001`; Ideal = 1 − the uncapped maximum.
  `suggest(...)` adds `"presets": card.STUDIO_PRESET_OF` and `"cue": card.CUES[pattern]` (without `"draft"`) to its
  result.
- Page: `ideal.setPattern(name, presets)` takes the Studio preset through `presets[name]` (the review's) with
  `PRESETS[name]` as the fallback; the panel passes `S.review.suggestion.presets`.

- [ ] **Step 1: Write the failing tests**

```python
# tests/body/test_suggest.py
def test_com_drift_outranks_the_knees(self):
    s, f = summary("side", com_cm=12, heel_cm=2.5)
    out = suggest.suggest(card, s, f, load_kg=16)
    self.assertEqual(out["pattern"], "Centre of mass drifts forward")
    self.assertEqual(out["studio_fault"]["preset"], "Centre of mass drifts forward")
    self.assertEqual(out["presets"]["Centre of mass drifts forward"], "Weight on the toes")
    self.assertIn("{value}", out["cue"]["freeze"]["com_over_midfoot"]); self.assertNotIn("draft", out["cue"])
def test_knee_pattern_ranks_under_a_flagged_driver(self):
    s, f = summary("front", knee_cm=+6, twist_deg=25)
    ranked = dict(suggest.rank(card, s))
    self.assertGreater(ranked["Rib cage leans or turns"], ranked["Knees shoved out"])
    self.assertEqual(suggest.rank(card, summary("front", knee_cm=+6)[0])[0][0], "Knees shoved out")   # no driver flagged: the knees lead
# tests/body/test_cards.py (replaces test_patterns_are_the_studio_lower_presets)
def test_patterns_name_a_driver_and_carry_cues(self):
    c = get_card("goblet-squat")
    self.assertEqual(c.PATTERNS[:2], ["Ideal", "Centre of mass drifts forward"]); self.assertEqual(len(c.PATTERNS), 8)
    for p in c.PATTERNS:
        self.assertIn(p, c.CUES); self.assertEqual(len(c.CUES[p]["fix"]), 2); self.assertTrue(c.CUES[p]["draft"])
        self.assertIn(c.STUDIO_PRESET_OF[p], c.STUDIO_PRESETS)
        for word in ("measured", "inferred", "eye"):
            self.assertNotIn(word, json.dumps(c.CUES[p]).lower())
    self.assertEqual(c.DRIVER["Knees caving"], None); self.assertEqual(c.DRIVER["Rib cage tips forward"], "ribs")
    self.assertEqual(c.freeze_line("com_over_midfoot"), "Centre of mass is {value} ahead of midfoot. Knees and low back carry what the hips should.")
```

- [ ] **Step 2: Run them to verify they fail**

- [ ] **Step 3: Implement the tables, rules and ranking**; invoke the `iron-gang-voice` skill and draft every cue block (headline names the driver; `cost` says where the load goes; two short cues; one freeze line per evidence read in `DRIVER_READS` plus `knee_vs_toe_line` and `heel_lift`), all `"draft": True`. Update `ideal.setPattern` and the panel.

- [ ] **Step 4: Run the Python suite and the Node tests**

- [ ] **Step 5: Commit** `git commit -m "Goblet squat card: patterns name a driver, rank above the knees, and carry draft cue blocks in the coach's voice"`

### Task 11: plain skeleton labels, highlight, and the fixtures regenerated

**Files:**
- Modify: `reel_engine/body/draw.py` (`skeleton`, `label_text`), `tests/body/fixtures/goblet-front.review.json`, `tests/body/fixtures/goblet-side.review.json`, `tests/body/fixtures/README.md`
- Test: `tests/body/test_render.py` (`DrawTests`), `tests/body/test_review.py` (`FixtureReviewTests`)

**Interfaces:**
- Produces: `draw.skeleton(img, lm, px_per_m, reads_now, opts)` gains `opts["plain"]` (labels through
  `units.format_value`, no tag words, no read-id prefix) and `opts["highlight"]` (a list of segment names as
  `skeleton.js`: `shin-left`, `foot-right`, `trunk`; those bones are drawn in `PUNCH`). `label_text(read_id, value,
  unit, tag, plain=False)`.

- [ ] **Step 1: Write the failing tests**

```python
# tests/body/test_render.py DrawTests
def test_plain_labels_are_us_units_without_tags(self):
    self.assertEqual(draw.label_text("knee_vs_toe_line", -3.2, "cm", "measured", plain=True), "-1.5 in")
    self.assertEqual(draw.label_text("pronation", 0.4, "", "inferred", plain=True), "")
    d = synth.squat("front", knee_cm=-3); img = Image.new("RGBA", (540, 960), (0, 0, 0, 0))
    reads_now = {"knee_vs_toe_line": {"left": {"value": -3.2, "unit": "cm", "tag": "measured"}, "right": {"value": -2.8, "unit": "cm", "tag": "measured"}}}
    self.assertTrue(draw.skeleton(img, pose.at(d, 3.5), 300, reads_now, {"plain": True, "highlight": ["shin-left"]}))
    self.assertIn((168, 35, 35, 255), set(img.getdata()))          # PUNCH #A82323 on the lit shin
# tests/body/test_review.py FixtureReviewTests
def test_fixture_headlines_follow_the_drivers(self):
    side = json.loads((self.FIXTURES / "goblet-side.review.json").read_text())
    front = json.loads((self.FIXTURES / "goblet-front.review.json").read_text())
    self.assertEqual(side["schema"], 2); self.assertEqual(front["schema"], 2)
    self.assertEqual(side["suggestion"]["pattern"], "Centre of mass drifts forward")
    self.assertIn(front["suggestion"]["pattern"], ("Pelvis drops to one side", "Rib cage leans or turns"))
    for rv in (side, front):
        rid = goblet_squat.EVIDENCE[rv["suggestion"]["pattern"]][0]
        s = rv["reads"]["summary"][rid]; s = s["left"] if "left" in s else s
        rep = rv["reps"][s["worst_rep"] - 1]
        self.assertTrue(rep["start"] <= s["worst_t"] <= rep["end"])
        self.assertIn("hip_levels", rv); self.assertIn("studio_ideal", rv["suggestion"])
```

- [ ] **Step 2: Run them to verify they fail**

- [ ] **Step 3: Implement `plain` and `highlight`; regenerate the fixtures** from the coach's footage with the engine (height typed, as the fixtures README records):

```bash
F="$HOME/Library/CloudStorage/Dropbox/Iron Gang Content Engine/9 Body Engineer/Josh 2026-12-10"
python3.14 -m reel_engine review "$F/goblet-front.mov" "$F/goblet-side.mov" --exercise goblet-squat --view auto --session /tmp/be-fixtures --height 1.88 --weight 86.2 --load 11.3 --assets ../../assets
cp /tmp/be-fixtures/goblet-front.review.json /tmp/be-fixtures/goblet-side.review.json tests/body/fixtures/
```

If the front fixture's headline is a knee pattern (no driver read past threshold on the coach's own set), do **not**
tune thresholds to force it: report it (DONE_WITH_CONCERNS) with the front summary's driver values, and leave the
assertion as written for the coach to decide. Update the fixtures README (schema 2, the command, the date).

- [ ] **Step 4: Run the Python suite** (the fixture test now exercises schema 2; `test_fixture_reviews_still_validate` asserts schema 2)

- [ ] **Step 5: Commit** `git commit -m "Body Engineer: plain US-unit skeleton labels, lit segments, and the fixtures re-read on the driver card"`

## Phase 3: the lesson

### Task 12: the lesson plan and the reel spec builder

**Files:**
- Create: `reel_engine/body/lesson.py`
- Modify: `reel_engine/body/review.py` (`fit_doc` gains `height_typed`)
- Test: `tests/body/test_lesson.py` (new), `tests/body/test_review.py`

**Interfaces:**
- Consumes: the review JSON (schema 2), `fit.json`, the card (`CUES`, `EVIDENCE`, `DRIVER_READS`, `FREEZE_ALONE`,
  `SEGMENT_OF`, `THRESHOLDS`, `freeze_line`), `units.fill`.
- Produces (all pure, no ffmpeg, no files):
  - `rep_plan(n, slow=None) -> {"clean": [i…], "speed": [i…], "slow": [i…]}` with 0-based indices and `worst`
    resolved by the caller: `clean = [0, 1]` for `n <= 5` else `[0, 1, 2]`; `speed = [(len(clean) + k) % n for k in
    range(3)]`; `slow` is a placeholder list `["worst"]`, plus `n − 1` when `n >= 6`; `slow=1` or `2` overrides the
    count (with 2, the second rep is `n − 1`, or `n − 2` when the worst is the last rep). `ValueError` when `n < 2`.
  - `worst_rep(review) -> int` (0-based): the rep whose per-rep read for the headline pattern's primary read has the
    largest `|worst|` (`None` values skipped); the last rep when the pattern is Ideal or every value is `None`.
  - `pick_freezes(review, slow_reps, n=2) -> [{"rep", "t", "read", "side", "value", "unit", "text", "segments"}]`:
    candidates are every read in `DRIVER_READS` whose per-rep `worst` in a slow rep exceeds its threshold (per side for
    per-side reads), ranked by `|worst| / threshold`; a read not in `FREEZE_ALONE` is dropped when it would be the only
    freeze; two freezes keep `>= 0.5` s apart (the lower-ranked one is skipped); `text` is `units.fill(freeze_line(read),
    worst, unit)`; `segments` from `SEGMENT_OF` with `{side}` filled.
  - `stretches(review, plan_ids, worst) -> [{"kind": "clean" | "speed" | "slow", "rep": 1-based, "in", "out",
    "speed": 1.0 | 0.5, "fps": 30 | 60, "overlay": bool, "glow": [segments]}]` in play order; `in = start − 0.4`
    clamped at 0, `out = end + 0.4` clamped at the review duration; `overlay` False on clean stretches; `glow` is
    the union of the freezes' segments on slow stretches, `[]` elsewhere.
  - `out_time(stretches, freezes, i, t) -> float`: output seconds of source time `t` in stretch `i`: the sum of
    earlier stretches' output lengths (`(out − in) / speed` plus 3 s per freeze in them, plus 2 s for the title freeze
    in stretch 0 and 8 s for the verdict freeze in the last) plus `(t − in_i) / speed_i` plus 3 s per freeze in stretch
    `i` at a source time before `t`.
  - `build(review, fit, video_path, opts) -> plan` where `opts = {"name": str | None, "slow": None | 1 | 2,
    "freezes": 2, "show": "ideal" | "fault", "size": "1080x1920"}` and the plan is
    `{"schema": 1, "id": sha1 of json(stretches)[:12], "video", "view", "pattern", "show", "stretches", "freezes",
    "title", "verdict": {"headline", "cost", "fix"}, "spec": reel spec}`. The reel spec: `{"size", "brand":
    "brand/iron-gang", "captions": false, "endcard": true, "clips": [...], "overlays": [...], "sequences": [],
    "dim": null}`; one clip per stretch `{"source": video_path, "in", "out", "muted": true, "speed": 0.5 on slow
    stretches, "fit": "blur" when the review size is landscape, "freeze": [...]}`; the first clip's freezes start with
    `{"at": in, "duration": 2}` (the title), the last clip's end with `{"at": out − 1/30, "duration": 8}` (the
    verdict), and each freeze from `pick_freezes` is `{"at": t, "duration": 3}` on its stretch's clip. Overlays
    (output seconds): the title `{"type": "title", "text": "<Name> · Goblet squat · <Side|Front> view" (no name →
    "Goblet squat · … view"), "start": 0, "end": 2, "anim": "cut"}`; each freeze line `{"type": "headline",
    "text", "start": out_time of the freeze, "end": +3, "anim": "fade", "y": clamp(min(ear_y, shoulder_y) at t −
    0.10, 0.06, 0.45)}` (normalised y of the head/shoulders from the pose at `t`); the verdict at its freeze's output
    start `v`: `{"type": "title", "text": headline, "start": v, "end": v + 8}`, `{"type": "headline", "text":
    cost, "y": 0.40, …}`, `{"type": "explanation", "text": fix[0], "y": 0.56, …}`, `{"type": "explanation",
    "text": fix[1], "y": 0.66, …}` (the cost overlay is skipped when `cost` is `""`). `total(plan) -> float`: the
    output length before the end card.
  - `review.py`: `fit_doc["height_typed"]` is True when `height_m` was given on this run or a previous `fit.json`
    said True.

- [ ] **Step 1: Write the failing tests**

```python
# tests/body/test_lesson.py
import json, unittest, copy
from pathlib import Path
from reel_engine.body import lesson
FIX = Path(__file__).parent / "fixtures"
side = lambda: json.loads((FIX / "goblet-side.review.json").read_text())
front = lambda: json.loads((FIX / "goblet-front.review.json").read_text())
FIT = {"height_m": 1.88, "weight_kg": 86.2, "height_typed": True, "px_per_m": {"goblet-side": 600, "goblet-front": 600}}

class RepPlanTests(unittest.TestCase):
    def test_six_or_eight_reps_always(self):
        self.assertEqual(lesson.rep_plan(3), {"clean": [0, 1], "speed": [2, 0, 1], "slow": ["worst"]})
        self.assertEqual(lesson.rep_plan(5), {"clean": [0, 1], "speed": [2, 3, 4], "slow": ["worst"]})
        self.assertEqual(lesson.rep_plan(6), {"clean": [0, 1, 2], "speed": [3, 4, 5], "slow": ["worst", 5]})
        self.assertEqual(lesson.rep_plan(8)["speed"], [3, 4, 5]); self.assertEqual(lesson.rep_plan(8)["slow"], ["worst", 7])
        self.assertEqual(lesson.rep_plan(2), {"clean": [0, 1], "speed": [0, 1, 0], "slow": ["worst"]})
        self.assertEqual(lesson.rep_plan(5, slow=2)["slow"], ["worst", 4]); self.assertEqual(lesson.rep_plan(8, slow=1)["slow"], ["worst"])
        with self.assertRaises(ValueError): lesson.rep_plan(1)

class BuildTests(unittest.TestCase):
    def test_side_fixture_builds_a_45_to_60_s_lesson(self):
        p = lesson.build(side(), FIT, "goblet-side.mov", {"name": "Josh", "slow": None, "freezes": 2, "show": "ideal", "size": "1080x1920"})
        kinds = [s["kind"] for s in p["stretches"]]
        self.assertEqual(kinds, ["clean", "clean", "speed", "speed", "speed", "slow"])
        self.assertEqual([s["speed"] for s in p["stretches"]][-1], 0.5); self.assertEqual(p["stretches"][-1]["fps"], 60)
        self.assertFalse(p["stretches"][0]["overlay"]); self.assertTrue(p["stretches"][2]["overlay"])
        self.assertIn(len(p["freezes"]), (1, 2))             # 2 when the fixture flags a second driver read in the slow rep
        slow = p["stretches"][-1]
        for f in p["freezes"]:
            self.assertTrue(slow["in"] <= f["t"] <= slow["out"]); self.assertNotIn("inferred", f["text"]); self.assertNotIn("measured", f["text"])
            if f["unit"] == "cm": self.assertIn(" in", f["text"])
        self.assertEqual(p["spec"]["clips"][0]["freeze"][0], {"at": p["stretches"][0]["in"], "duration": 2})
        self.assertEqual(p["spec"]["clips"][-1]["freeze"][-1]["duration"], 8)
        self.assertTrue(all(c["muted"] for c in p["spec"]["clips"])); self.assertIs(p["spec"]["captions"], False)
        title = [o for o in p["spec"]["overlays"] if o["type"] == "title"][0]
        self.assertEqual(title["text"], "Josh · Goblet squat · Side view"); self.assertEqual((title["start"], title["end"]), (0, 2))
        verdict = [o for o in p["spec"]["overlays"] if abs(o["end"] - o["start"] - 8) < 1e-6]
        self.assertEqual(len(verdict), 4); self.assertEqual(p["verdict"]["headline"], verdict[0]["text"])   # 3 when the pattern's cost is ""
        self.assertTrue(43.5 <= lesson.total(p) <= 58.5)          # 45 to 60 s with the 1.5 s end card
        self.assertEqual(len(p["id"]), 12)
    def test_freezes_option_and_no_name(self):
        p = lesson.build(side(), FIT, "goblet-side.mov", {"name": None, "slow": None, "freezes": 1, "show": "ideal", "size": "1080x1920"})
        self.assertEqual(len(p["freezes"]), 1); self.assertEqual(p["title"], "Goblet squat · Side view")
    def test_clean_set_has_no_freezes_and_an_ideal_verdict(self):
        rv = side(); rv["suggestion"]["pattern"] = "Ideal"
        for row in rv["reads"]["per_rep"]:
            for r in row.values():
                for x in ([r["left"], r["right"]] if "left" in r else [r]): x["worst"] = 0.0
        p = lesson.build(rv, FIT, "goblet-side.mov", {"name": None, "slow": None, "freezes": 2, "show": "ideal", "size": "1080x1920"})
        self.assertEqual(p["freezes"], []); self.assertEqual(p["stretches"][-1]["rep"], 5); self.assertEqual(p["verdict"]["cost"], "")
    def test_none_reads_are_skipped(self):
        rv = side()
        for row in rv["reads"]["per_rep"]: row["com_over_midfoot"]["worst"] = None; row["com_over_midfoot"]["value"] = None
        p = lesson.build(rv, FIT, "goblet-side.mov", {"name": None, "slow": None, "freezes": 2, "show": "ideal", "size": "1080x1920"})
        self.assertTrue(all(f["read"] != "com_over_midfoot" for f in p["freezes"]))
    def test_pelvis_tilt_never_freezes_alone(self):
        rv = side()
        for row in rv["reads"]["per_rep"]:
            for rid, r in row.items():
                if rid in ("com_over_midfoot", "rib_tilt"): r["worst"] = 0.0
            row["pelvis_tilt"]["worst"] = 30.0
        p = lesson.build(rv, FIT, "goblet-side.mov", {"name": None, "slow": None, "freezes": 2, "show": "ideal", "size": "1080x1920"})
        self.assertEqual(p["freezes"], [])
    def test_out_time_arithmetic(self):
        st = [{"in": 0, "out": 4, "speed": 1.0}, {"in": 10, "out": 14, "speed": 0.5}]
        fz = [{"stretch": 1, "t": 12.0}]
        self.assertAlmostEqual(lesson.out_time(st, fz, 0, 1.0), 2 + 1.0)                 # after the 2 s title freeze
        self.assertAlmostEqual(lesson.out_time(st, fz, 1, 11.0), 2 + 4 + 2.0)             # slow: 1 s of source is 2 s out
        self.assertAlmostEqual(lesson.out_time(st, fz, 1, 13.0), 2 + 4 + 6.0 + 3)         # past the freeze at 12 s
# tests/body/test_review.py, in ReviewTests
def test_height_typed_is_recorded(self):
    d = synth.squat("front")
    run = lambda **kw: review.run_review([self.front], "goblet-squat", "front", self.session, pose_source=lambda p: d, log=lambda *a: None, **kw)
    typed = lambda: json.loads((self.session / "fit.json").read_text())["height_typed"]
    run(); self.assertFalse(typed())
    run(height_m=1.88); self.assertTrue(typed())
    run(); self.assertTrue(typed())                              # a later run without --height keeps the typed height
```

- [ ] **Step 2: Run them to verify they fail**

- [ ] **Step 3: Implement `lesson.py` and `height_typed`.** `pick_freezes` reads `rv["reads"]["per_rep"][rep][rid]`
  (`["left"]`/`["right"]` for per-side reads) and `rv["thresholds"]`. The freeze's `stretch` index is kept on each
  freeze dict for `out_time`. `build` fills the verdict from `card.CUES[pattern]`.

- [ ] **Step 4: Run the Python suite**

- [ ] **Step 5: Commit** `git commit -m "Lesson: the plan (which reps go where, slow reps, freezes, title, verdict) and the reel spec it becomes"`

### Task 13: the image-sequence layer and the blurred letterbox

**Files:**
- Modify: `reel_engine/render.py` (`Job.run`'s graph where `add_layers` runs; `frame_rect`; wherever `frame_rect`'s filter is consumed: `grep -n 'frame_rect(' reel_engine/render.py`)
- Test: `tests/test_render_sequences.py` (new; next to the existing render tests)

**Interfaces:**
- Produces: spec key `"sequences": [{"frames": "<zip or folder holding manifest.json>", "z": "under" | "over"}]`.
  The manifest is `{"kind": "lesson-overlay" | "skeleton", "stretches": [{"from": src_seconds, "fps": 30 | 60,
  "frames": ["....png", …]}]}` (frame i at `from + i / fps`); `read_sequence(path, work) -> [(t, Path)]` sorted by
  `t` (extracting a zip into `work`). For every output frame k (30 fps) the layer shows the sequence frame whose `t`
  is nearest the frame's source time (the segment's clip, `seg["a"]` for a freeze, `seg["a"] + seg_src(…)` for play)
  when within half that stretch's frame step, else blank; the PNGs are in the source's pixel space and are scaled
  and offset by the clip's `frame_rect`. "under" layers lie below the text overlays, "over" above (the existing
  `add_layers` z names). `frame_rect` accepts `"fit": "blur"`: the same rect as `"fit"`, over the source scaled to
  fill, blurred (`gblur=sigma=40`) and darkened to 50 %.

- [ ] **Step 1: Write the failing test**

```python
# tests/test_render_sequences.py
class SequenceLayerTests(unittest.TestCase):
    def setUp(self):   # a 1 s 1080x1920 grey clip from lavfi, a sequence folder with a red PNG at t=0.0 and a blue PNG at t=0.5 (fps 2), a 200 px square at (440, 860)
        ...
    def test_sequence_rides_speed_and_freezes(self):
        spec = {"size": "1080x1920", "captions": False, "endcard": False,
                "clips": [{"source": str(self.clip), "in": 0, "out": 1, "speed": 0.5, "muted": True, "freeze": [{"at": 0.5, "duration": 1}]}],
                "sequences": [{"frames": str(self.seq), "z": "under"}]}
        out = self.render(spec)                                   # Job(spec, None, out, assets).run()
        self.assertAlmostEqual(media.probe(out)["duration"], 3.0, delta=0.1)
        self.assertEqual(self.dominant(out, 0.25), "red")         # out 0.25 s -> src 0.125 -> frame at 0.0
        self.assertEqual(self.dominant(out, 1.5), "blue")         # inside the freeze at src 0.5
        self.assertEqual(self.dominant(out, 2.9), "blue")         # src 0.95 -> nearest frame 0.5
    def test_blur_letterbox_centres_a_landscape_source(self):
        spec = {"size": "1080x1920", "captions": False, "endcard": False, "clips": [{"source": str(self.landscape), "in": 0, "out": 1, "fit": "blur", "muted": True}]}
        out = self.render(spec); px = self.pixel(out, 0.5, 540, 960); bar = self.pixel(out, 0.5, 540, 100)
        self.assertGreater(px[0], 150); self.assertLess(bar[0], px[0] * 0.6)
```

`dominant(out, t)` extracts the frame at `t` with ffmpeg and names the strongest channel in the 200 px square;
`pixel` reads one pixel. The grey clip is `color=c=0x808080:s=1080x1920:d=1`, the landscape one
`color=c=0xC04040:s=1920x1080:d=1`.

- [ ] **Step 2: Run it to verify it fails** (SpecError / unknown key, or no sequence shown)

- [ ] **Step 3: Implement** `read_sequence`, `Job.sequence_listing(work, k, seq)` (an ffconcat of per-output-frame PNGs with `duration 1/FPS`, blank where none; reuse `write_layer`'s blank-PNG approach), the graph inputs via `add_layers`, and `"fit": "blur"` (a labelled sub-graph; the consumer of `frame_rect`'s filter must emit it as its own statements when it contains `;`). `effects_report` lists the sequences on a dry run.

- [ ] **Step 4: Run the new test and the whole Python suite**

- [ ] **Step 5: Commit** `git commit -m "Render: image-sequence layers placed by source time ride through trims, freezes and slow motion; a blurred letterbox"`

### Task 14: person masks and the background dim

**Files:**
- Create: `reel_engine/body/masks.py`
- Modify: `reel_engine/render.py` (the graph between the clip concat and the layers), `reel_engine/pose.py` (a `segmentation` option on `analyze` is **not** added; masks has its own landmarker call)
- Test: `tests/body/test_masks.py` (new), `tests/test_render_sequences.py`

**Interfaces:**
- Produces: `masks.track(video, model_path, ranges, out_zip, fps=15, width=640) -> Path`: runs PoseLandmarker with
  `output_segmentation_masks=True` over each `[a, b]` in `ranges` (merged when they overlap), writes one 8-bit `L`
  PNG per sample (`m{index:05d}.png`, 255 = person) and `manifest.json` `{"fps": 15, "samples": [{"t", "png"}]}`
  into `out_zip`, merging with the zip's existing samples when it exists (a sample already present is not re-tracked).
  `masks.load(zip_path, work) -> [(t, Path)]`. `masks.cache_path(job, video) -> Path` =
  `job.cache_file("masks", video, "v1").with_suffix(".zip")`.
- Render spec key `"dim": {"masks": "<zip>", "level": 0.45, "saturation": 0.3, "feather": 6}`: after the clips'
  concat the frame is split; one branch is `hue=s={saturation},lutrgb=r=val*{level}:g=val*{level}:b=val*{level}`;
  a mask stream (ffconcat of grey PNGs per output frame, the nearest sample by source time within `1/15` s, else a
  white frame; each resized into the clip's `frame_rect` on a white W×H canvas so outside the source nothing dims;
  blurred with `ImageFilter.GaussianBlur(feather / 2)`) merges them with `[dim][orig][mask]maskedmerge`. Text overlays
  and layers go on after the dim.

- [ ] **Step 1: Write the failing tests**

```python
# tests/body/test_masks.py
@unittest.skipUnless(os.environ.get("BODY_ENGINEER_FOOTAGE") and Path("assets/models/pose_landmarker_full.task").exists(), "needs footage and the pose model")
class MaskTrackTests(unittest.TestCase):     # a synthetic clip holds no person, so this runs on the coach's footage only
    def test_masks_cover_the_person_and_merge(self):
        src = Path(os.environ["BODY_ENGINEER_FOOTAGE"]) / "goblet-side.mov"; model = Path("assets/models/pose_landmarker_full.task"); tmp = Path(tempfile.mkdtemp())
        z = masks.track(src, model, [(7.0, 7.5)], tmp / "m.zip"); s1 = masks.load(z, tmp / "a")
        self.assertIn(len(s1), (7, 8)); self.assertAlmostEqual(s1[0][0], 7.0, delta=1e-6)      # 15 per second over 0.5 s
        im = Image.open(s1[0][1]); self.assertEqual(im.mode, "L"); self.assertEqual(im.size[0], 640)
        self.assertGreater(sum(1 for px in im.getdata() if px > 128), 2000)
        masks.track(src, model, [(7.0, 7.5), (8.0, 8.2)], z); s2 = masks.load(z, tmp / "b")
        self.assertEqual([t for t, _ in s2 if t < 7.9], [t for t, _ in s1]); self.assertTrue(any(t >= 8.0 for t, _ in s2))
# tests/test_render_sequences.py
def test_dim_darkens_outside_the_mask_only(self):   # mask: white left half, black right half, one sample at t=0 (fps 15 manifest)
    spec = {..., "clips": [{"source": str(self.clip), "in": 0, "out": 1, "muted": True}], "dim": {"masks": str(self.mask_zip), "level": 0.45, "saturation": 0.3, "feather": 6}}
    out = self.render(spec)
    left, right = self.pixel(out, 0.5, 200, 960), self.pixel(out, 0.5, 880, 960)
    self.assertAlmostEqual(left[0], 128, delta=6); self.assertAlmostEqual(right[0], 128 * 0.45, delta=8)
```

- [ ] **Step 2: Run them to verify they fail**

- [ ] **Step 3: Implement** `masks.py` (`vision.PoseLandmarkerOptions(..., output_segmentation_masks=True)`, `r.segmentation_masks[0].numpy_view()` → `Image.fromarray((m * 255).astype("uint8"))`), the mask listing (same per-output-frame mapping as Task 13) and the `maskedmerge` graph.

- [ ] **Step 4: Run both tests and the Python suite**

- [ ] **Step 5: Commit** `git commit -m "Render: a person-mask background dim; the Body Engineer tracks masks over the stretches a lesson uses"`

### Task 15: the page exports the plan's stretches

**Files:**
- Modify: `tools/body-engineer/review.js` (`loadReview` accepts `<stem>.lesson.json`), `tools/body-engineer/export.js` (`exportLesson`), `tools/body-engineer/panel.js` (button), `tools/body-engineer/main.js`
- Test: `tests/anatomy/engineer-review.test.mjs`, `tests/anatomy/engineer-export.test.mjs` (new, the pure frame-time helper)

**Interfaces:**
- Consumes: the plan JSON of Task 12.
- Produces: `loadReview(files)` returns `plan` (the `<stem>.lesson.json` whose `video` matches, else `null`; a plan for
  another video is an Error naming it). `export.js`: `export function stretchTimes(stretch) -> number[]`: `in + i /
  fps` for `i` in `0 … ceil((out − in) * fps) − 1`. `exportLesson(engineer, { download = true } = {})`: for every
  stretch with `overlay` true, `ideal.highlight(stretch.glow)`, frames at `stretchTimes` with the depth phase, the
  hold and the outline (Tasks 2 to 4), named `s{index:02}_{frame:04}.png`; manifest `{"kind": "lesson-overlay",
  "plan_id": plan.id, "show": S.show, "stretches": [{"from": in, "fps", "frames": [...]}]}`; zip name
  `<stem>_lesson_overlay.zip`; returns `{ name, blob, frames }`. The panel shows "Export lesson frames" only when a
  plan is loaded, and the command line shown becomes `reel-engine lesson <video> --session <session-folder> --overlay
  <stem>_lesson_overlay.zip`.

- [ ] **Step 1: Write the failing tests**

```js
// engineer-export.test.mjs
import { stretchTimes } from '../../tools/body-engineer/export.js';
test('stretchTimes: 30 per source second at speed, 60 slow', () => {
  assert.equal(stretchTimes({ in: 10, out: 12, fps: 30 }).length, 60);
  const slow = stretchTimes({ in: 10, out: 11.5, fps: 60 });
  assert.equal(slow.length, 90); assert.ok(Math.abs(slow[1] - 10 - 1 / 60) < 1e-9);
});
// engineer-review.test.mjs: loadReview with a File-like {name, text()} set including a lesson.json for another video rejects by name;
// with the matching one, result.plan.id equals the file's id.
```

(`export.js` imports browser-only modules at top level; move `stretchTimes` into `phase.js` if importing `export.js` under Node fails, and test it from there.)

- [ ] **Step 2: Run to verify they fail**

- [ ] **Step 3: Implement**; serve the page, drop the side session plus a plan written by Task 12's `build` (via a short script or the Task 16 command once it exists) and export once to see the frame count and the glow.

- [ ] **Step 4: Run the Node tests**

- [ ] **Step 5: Commit** `git commit -m "Body Engineer page: exports the Ideal for exactly the stretches a lesson plan names, at the plan's frame rates, glowing where it says"`

### Task 16: `reel-engine lesson`

**Files:**
- Modify: `reel_engine/cli.py` (`cmd_lesson`, the `lesson` sub-parser), `reel_engine/body/lesson.py` (`plan_stage`, `compose_stage`, `skeleton_sequence`)
- Test: `tests/body/test_lesson.py`

**Interfaces:**
- CLI: `reel-engine lesson VIDEO --session DIR (--plan | [--overlay ZIP]) [--name NAME] [--slow 1|2] [--freezes N]
  [--show ideal|fault] [-o OUT.mp4] [--assets DIR] [--cache DIR]`.
- `lesson.plan_stage(video, session, opts, job) -> {"plan": Path, "masks": Path}`: reads `<stem>.review.json`,
  `<stem>.pose.json` and `fit.json` from the session (missing → `FileNotFoundError` "review the video first:
  reel-engine review …"); refuses `review["schema"] < 2` with "this review is from an older version: run reel-engine
  review again"; refuses `fit.json` without `height_typed` True with "no typed height in fit.json: run reel-engine
  review … --height M first"; builds the plan, tracks masks over the stretches' `[in, out]` ranges into
  `masks.cache_path(job, video)`, sets `plan["spec"]["dim"]` to that zip with the Global Constraints' numbers, writes
  `<stem>.lesson.json`.
- `lesson.skeleton_sequence(work, review, data, fit_info, plan) -> Path`: a folder with a `"skeleton"` manifest
  (Task 13's format) of `draw.skeleton` PNGs (`plain=True`, `highlight` = the stretch's `glow`, thresholds) at each
  stretch's `fps`, for every stretch (clean ones too).
- `lesson.compose_stage(video, session, overlay_zip, out, job) -> Path`: reads the plan; with an overlay zip checks
  `manifest["plan_id"] == plan["id"]` (else `ValueError` "overlay zip is for another plan (…): export again from the
  page with this plan"); adds `{"frames": overlay, "z": "under"}` then the skeleton folder `{"z": "under"}` to
  `spec["sequences"]`; writes `<stem>.lesson.spec.json` beside the output; runs `Job(spec, None, out, assets,
  spec_dir=session, cache=job.cache)`; returns `out` (`<session>/<stem>.lesson.mp4` by default). Without
  `--overlay` it composes skeleton-only and logs that the Ideal is missing.

- [ ] **Step 1: Write the failing tests**

```python
class StageTests(unittest.TestCase):
    # session_from_fixture(stem, height_typed, schema=2): a temp folder holding the fixture review with "schema" set, a
    # <stem>.pose.json from synth.squat("side"), and a plain fit.json {"height_m": 1.88, "weight_kg": 86.2, "height_typed": …,
    # "px_per_m": {stem: 600}}. plan_stage validates and builds before it touches the video or the model, so these tests need
    # no video; the foreign-overlay test patches lesson.masks.track to write nothing. overlay_zip(plan_id) writes a zip with
    # only a manifest {"kind": "lesson-overlay", "plan_id": plan_id, "show": "ideal", "stretches": []}.
    def test_plan_refuses_an_untyped_height_and_an_old_review(self):
        session = self.session_from_fixture("goblet-side", height_typed=False)
        with self.assertRaisesRegex(ValueError, "--height"): lesson.plan_stage(self.video, session, self.opts, self.job)
        session = self.session_from_fixture("goblet-side", height_typed=True, schema=1)
        with self.assertRaisesRegex(ValueError, "older version"): lesson.plan_stage(self.video, session, self.opts, self.job)
    def test_compose_refuses_a_foreign_overlay(self):
        session = self.session_from_fixture("goblet-side", height_typed=True)
        with mock.patch.object(lesson.masks, "track", lambda *a, **k: a[3]): lesson.plan_stage(self.video, session, self.opts, self.job)
        zip_path = self.overlay_zip(plan_id="000000000000")
        with self.assertRaisesRegex(ValueError, "another plan"): lesson.compose_stage(self.video, session, zip_path, None, self.job)

@unittest.skipUnless(os.environ.get("REEL_ENGINE_E2E") and os.environ.get("BODY_ENGINEER_FOOTAGE"), "needs footage")
class LessonE2E(unittest.TestCase):
    def test_side_lesson_renders(self):
        # review goblet-side.mov with --height 1.88 --weight 86.2 --load 11.3 into a temp session, plan_stage, compose_stage without an overlay
        info = media.probe(out)
        self.assertEqual((info["width"], info["height"]), (1080, 1920))
        self.assertAlmostEqual(info["duration"], lesson.total(plan) + endcard_s, delta=0.6)
        self.assertTrue(45 <= info["duration"] <= 60)
```

- [ ] **Step 2: Run them to verify they fail**

- [ ] **Step 3: Implement** the two stages, the skeleton sequence and `cmd_lesson` (prints a JSON summary like `cmd_review`: the plan path and the page step after `--plan`; the video, spec and duration after compose).

- [ ] **Step 4: Run the suite, then the E2E** with
  `REEL_ENGINE_E2E=1 BODY_ENGINEER_FOOTAGE="$HOME/Library/CloudStorage/Dropbox/Iron Gang Content Engine/9 Body Engineer/Josh 2026-12-10" python3.14 -m unittest tests.body.test_lesson.LessonE2E`,
  then the full two-stage run on the coach's session folder for both views (plan → page export → compose) and copy
  the two MP4s and the two spec files into that Dropbox folder.

- [ ] **Step 5: Commit** `git commit -m "reel-engine lesson: plan a teaching video from a review, then compose it with the page's Ideal frames"`

### Task 17: version, changelog, READMEs

**Files:**
- Modify: `pyproject.toml`, `reel_engine/__init__.py`, `CHANGELOG.md`, `README.md` (the command list), `tools/body-engineer/README.md`, `tests/body/fixtures/README.md` (if Task 11 left anything)

- [ ] **Step 1: Bump to 1.13.0** in both files; add the CHANGELOG section covering: `reel-engine lesson` (two stages, options, outputs), the card on the drivers (new reads, renamed `pelvis_drop`, patterns, cue blocks marked draft, `worst_t`, schema 2), the page (Ideal from the Ideal preset with a Show switch, depth follow, hold, outline, glow, lesson export), the render (`sequences`, `dim`, `fit: "blur"`), pose `z` (`VERSION 4`, caches redo once), US units on client-facing output.

- [ ] **Step 2: README updates**: the Body Engineer README's command-line table gains the `lesson` command and its two stages, the page section the Show switch, the glow checkbox and "Export lesson frames"; the files section lists `<stem>.lesson.json`, `<stem>.lesson.spec.json`, `<stem>.lesson.mp4`, `<stem>_lesson_overlay.zip`, the masks zip.

- [ ] **Step 3: Run everything**: `python3.14 -m unittest discover tests` and the Node tests; both green.

- [ ] **Step 4: Commit and open the PR** against `feature/body-engineer-footage-check` (or the week-6 branch if PR #8 has merged), body: what the lesson does, the two commands to run it, the cue copy is draft for the coach's approval, the two sample videos in the Dropbox folder.

```bash
git add -A && git commit -m "Body Engineer 1.13.0: the teaching video (reel-engine lesson), the card on the drivers, the Ideal fixed"
git push -u origin feature/body-engineer-lesson
```
