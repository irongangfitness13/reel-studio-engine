# Body Engineer footage robustness Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The goblet squat reads stay honest on phone footage that is tilted, drifting, zooming or missing the feet, and the review warns the coach in plain words about what the filming cost.

**Architecture:** A new `reel_engine/body/frame.py` holds the feet frame: per-frame scale from the toe span, the standing toe-line roll (front view only, applied to every frame; the per-frame toe line swings with the squat itself and a side view's roll is never read or corrected: both ruled 2026-12-13, see the spec), the toe midpoint as anchor, with 0.5 s medians, a 3 degree dead zone and a clamp. `Ctx.xy` in the goblet card applies it, so every read is corrected in one place; `_heel_lift` measures the heel against its own toe. `fit.py` gains two scale fallbacks. A new `reel_engine/body/footage.py` turns the frame's numbers into warnings in the review doc (schema 3). Tests come from `tests/body/degrade.py`, pose-level transforms on the synthetic squat, and from ffmpeg-degraded copies of Josh's tripod clips committed as review fixtures.

**Tech Stack:** Python 3.14 (`/Users/joshgangaware/.local/share/reel-engine/venv/bin/python3.14`, run from the worktree root; the venv's installed reel_engine is stale), unittest; ffmpeg 9 at `/opt/homebrew/bin/ffmpeg` for the real fixtures; one JS constant in `tools/body-engineer/review.js`. Branch `feature/body-engineer-lesson` (PR #9), worktree `/Users/joshgangaware/Documents/reel-studio-engine/.worktrees/week-6`. Every command below runs from that root.

**Spec:** `docs/superpowers/specs/2026-12-12-body-engineer-footage-robustness-design.md`.

## Global Constraints

- Warnings and page text: inches and feet, whole degrees. Metres and centimetres inside the engine.
- No dashes as punctuation in warnings or page copy. No "measured", "inferred", "confirmed" on anything a client sees; warnings never reach the lesson spec or video.
- Thresholds (module constants, Josh's call): dead zone **3.0 deg**; span clamp **0.6 to 1.6**; median window **0.5 s**; too far **0.35** of the frame height; phone moved **1.0 in** anchor drift or **0.10** scale drift; tracking lost **0.25** of rep frames; dropped read **0.75** coverage; standing still **STABLE = 0.01**.
- Scale fallbacks: hip to head top over **0.47** of the height; hip to ankle over **0.491** (thigh 0.245 + shank 0.246; the ankle landmark sits 0.039 above the floor, so the spec's 0.53 hip to floor is not the landmark distance).
- Tolerances: synth degraded vs clean within **1 deg / 1 cm** (roll up to 8 deg, zoom 0.85 to 1.2, drift up to 3 % of the frame); degraded real fixtures vs clean within **2 deg / 2 cm**; heel lift under drift under **0.3 cm**.
- Clean tripod fixtures keep their headlines ("Pelvis drops to one side" front, "Rib cage flares back" side). A flipped headline stops the build and goes to Josh. Values may move; the README says what moved.
- Fixtures are regenerated, never hand edited. Footage, MP4s, `fit.json`, `*.pose.json` are never committed. The Dropbox folder `~/Library/CloudStorage/Dropbox/Iron Gang Content Engine/9 Body Engineer/Josh 2026-12-10/` is read only; ffmpeg writes to a scratch folder.
- Pose `VERSION` stays 4. Review doc `schema` becomes 3; the page accepts 1, 2 and 3.
- Both suites stay green: `python3.14 -m unittest discover tests` (261 pass today) and `node --import ./tests/anatomy/register.mjs --test tests/anatomy/*.test.mjs` (222 pass).
- Commits end with `Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>`. Nothing is pushed by a task.

## Review Focus

1. A side view where the far foot flickers in and out of visibility: the span must not jump between one foot and the average of two, so `ppm_at` stays within 2 % across the clip (Task 2 test `test_side_span_steady_when_the_far_foot_flickers`).
2. A clip with no still standing second (short lead in, body swaying): the check warns, the review still produces every read (Task 6 test `test_no_still_standing_moment_warns_and_reviews`).
3. A landscape frame: rotation and span use pixel space, not normalised units, so a 1920 by 1080 clip corrects as well as a portrait one (Task 3 test `test_roll_corrects_in_landscape_too`).
4. A client who steps toward the phone by a lot (span ratio past 1.6): the reads fall back to the standing scale and the moved warning fires instead of a silently stretched number (Task 2 test `test_span_outside_the_clamp_uses_standing_scale`, Task 6 test `test_phone_moved_warning`).
5. A schema 2 review from an earlier session: `lesson.build` still plans it with no `footage` block (Task 6 test `test_schema_2_review_still_builds_a_lesson`).

---

### Task 1: Pose-level degradations for tests

**Files:**
- Create: `tests/body/degrade.py`
- Test: `tests/body/test_degrade.py`

**Interfaces:**
- Produces, all pure and returning a new data dict in the `pose.analyze` shape (`{"fps", "start", "frames": [{name: (x, y, v[, z])} | None]}`), landmarks kept with their visibility and z unless stated:
  - `roll(data, deg, size)`: rotate every landmark about the frame centre by `deg` in pixel space (x times W, y times H), positive clockwise on screen.
  - `zoom(data, start, end, size)`: scale about the frame centre by a factor that runs linearly from `start` at the first frame to `end` at the last.
  - `drift(data, dx, dy)`: translate by `(dx * p, dy * p)` in frame fractions, `p` running 0 to 1 over the frames.
  - `crop_feet(data, below_y)`: visibility 0.0 for any landmark with `y > below_y`.
  - `crop_head(data, above_y)`: visibility 0.0 for any landmark with `y < above_y`.
  - `lose(data, names, frac, seed)`: visibility 0.0 for the named landmarks on a `frac` share of frames, chosen with `random.Random(seed)`.
  - `shrink(data, factor, size)`: scale about the toe midpoint of the first frame (`lFoot`, `rFoot` mean) by `factor`.
  - `TOES = ("lFoot", "rFoot")`, `LEGS = ("lHip", "rHip", "lKnee", "rKnee", "lAnkle", "rAnkle")`.

- [ ] **Step 1: Write the failing tests**

```python
# tests/body/test_degrade.py
import math, unittest
from tests.body import synth, degrade

SIZE = (1080, 1920)

class DegradeTests(unittest.TestCase):
    def setUp(self):
        self.d = synth.squat("front")

    def test_roll_tilts_the_toe_line_by_the_angle(self):
        r = degrade.roll(self.d, 5.0, SIZE)
        f = r["frames"][0]
        (lx, ly), (rx, ry) = (f["lFoot"][0] * 1080, f["lFoot"][1] * 1920), (f["rFoot"][0] * 1080, f["rFoot"][1] * 1920)
        self.assertAlmostEqual(abs(math.degrees(math.atan2(ly - ry, lx - rx))) % 180, 5.0, delta=0.05)
        self.assertEqual(len(r["frames"]), len(self.d["frames"])); self.assertEqual(f["lFoot"][2], 1.0)

    def test_zoom_scales_the_toe_span_linearly(self):
        z = degrade.zoom(self.d, 1.0, 1.2, SIZE)
        span = lambda f: abs(f["lFoot"][0] - f["rFoot"][0])
        self.assertAlmostEqual(span(z["frames"][0]) / span(self.d["frames"][0]), 1.0, delta=1e-6)
        self.assertAlmostEqual(span(z["frames"][-1]) / span(self.d["frames"][-1]), 1.2, delta=1e-6)

    def test_drift_moves_everything_by_the_end(self):
        s = degrade.drift(self.d, 0.03, -0.02)
        self.assertAlmostEqual(s["frames"][-1]["lHip"][0] - self.d["frames"][-1]["lHip"][0], 0.03, delta=1e-9)
        self.assertAlmostEqual(s["frames"][-1]["lHip"][1] - self.d["frames"][-1]["lHip"][1], -0.02, delta=1e-9)
        self.assertEqual(s["frames"][0]["lHip"], self.d["frames"][0]["lHip"])

    def test_crop_feet_and_head_zero_visibility_only_there(self):
        c = degrade.crop_feet(self.d, 0.85)
        self.assertEqual(c["frames"][0]["lHeel"][2], 0.0); self.assertEqual(c["frames"][0]["lHip"][2], 1.0)
        h = degrade.crop_head(self.d, 0.45)
        self.assertEqual(h["frames"][0]["nose"][2], 0.0); self.assertEqual(h["frames"][0]["lHip"][2], 1.0)

    def test_lose_hits_the_share_of_frames_named(self):
        l = degrade.lose(self.d, degrade.LEGS, 0.3, seed=1)
        hit = sum(1 for f in l["frames"] if f["lKnee"][2] == 0.0)
        self.assertAlmostEqual(hit / len(l["frames"]), 0.3, delta=0.02)
        self.assertTrue(all(f["lShoulder"][2] == 1.0 for f in l["frames"]))

    def test_shrink_keeps_the_toes_put(self):
        s = degrade.shrink(self.d, 0.5, SIZE)
        toes = lambda d: ((d["frames"][0]["lFoot"][0] + d["frames"][0]["rFoot"][0]) / 2, (d["frames"][0]["lFoot"][1] + d["frames"][0]["rFoot"][1]) / 2)
        self.assertAlmostEqual(toes(s)[1], toes(self.d)[1], delta=1e-9)
        self.assertAlmostEqual((toes(s)[1] - s["frames"][0]["nose"][1]) / (toes(self.d)[1] - self.d["frames"][0]["nose"][1]), 0.5, delta=1e-6)
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `/Users/joshgangaware/.local/share/reel-engine/venv/bin/python3.14 -m unittest tests.body.test_degrade -v`
Expected: FAIL, `ModuleNotFoundError: tests.body.degrade`

- [ ] **Step 3: Implement `tests/body/degrade.py` with the seven functions and two constants above**

A `_map(data, fn)` helper that applies `fn(name, xyvz, frame_index, n_frames) -> xyvz` to every landmark of every non None frame keeps each transform to a few lines. `roll` and `zoom` go through pixel space with `size`; the others work in normalised units.

- [ ] **Step 4: Run the tests to verify they pass**

Run: the Step 2 command. Expected: 6 tests OK.

- [ ] **Step 5: Commit**

```bash
git add tests/body/degrade.py tests/body/test_degrade.py
git commit -m "Tests: pose-level degradations (roll, zoom, drift, crops, lose, shrink)

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

### Task 2: The feet frame

**Files:**
- Create: `reel_engine/body/frame.py`
- Test: `tests/body/test_frame.py`

**Interfaces:**
- Consumes: `pose.at(data, t)`, `geometry.VISIBLE`, `reads.pt`/`reads.Missing`, `fit.standing_window`, `tests/body/degrade.py` (tests only).
- Produces, module `reel_engine/body/frame.py`:
  - Constants `DEAD_ZONE_DEG = 3.0`, `WINDOW_S = 0.5`, `CLAMP = (0.6, 1.6)`, `M_TO_IN = 39.3701` (footage.py imports it).
  - `class FootFrame(data, size, view, window, px_per_m, scale_from="feet")`: `view` is `"front"` or `"side"`, `window` the standing `(t0, t1)`, `px_per_m` the standing scale, `scale_from` the fit's (every caller passes it: `fit.estimate_fit`, `review._review_one`, `Ctx`). On construction it samples every pose frame (`data["start"] + k / fps`) and stores per frame the raw span, raw roll and anchor, then the centred medians over `WINDOW_S` (a frame with no readable value takes the nearest readable median within `WINDOW_S`, else None).
    - `standing_span: float | None`, `standing_roll: float` (degrees, 0.0 when unreadable), `standing_anchor: (x, y) | None` pixels: medians over the window.
    - `corrected: bool`: front, `abs(standing_roll) >= DEAD_ZONE_DEG`; side, always False (amended 2026-12-13, twice: first the dead zone per frame, then standing roll only, because on the real tripod clip the per-frame toe line swings about 4 degrees with the squat itself; see the spec's "Level and vertical").
    - `span_at(t) -> float | None`; `ratio_at(t) -> float` (span / standing span, clamped to `CLAMP`; 1.0 when either is None); `ppm_at(t) -> float` (`px_per_m * ratio_at(t)`, or `px_per_m` when the raw ratio is outside `CLAMP`); `roll_at(t) -> float` (front: `standing_roll` when `corrected`, else 0.0, for every t; side, 0.0); `anchor_at(t) -> (x, y) | None`.
    - `xy(lm, name, t) -> (x, y)`: `reads.pt(lm, name)` scaled to pixels, rotated about `anchor_at(t)` (or the frame centre when None) by `-roll_at(t)`. `t` is `None` for the standing landmarks (standing anchor) and a float otherwise; the roll is the standing roll either way.
    - `drift(t0, t1) -> dict`: over frames in `[t0, t1]`, `{"anchor_in": max distance of the anchor from `standing_anchor` in inches at `px_per_m`, "scale": max abs(raw ratio minus 1), "roll_deg": max abs(median roll minus standing_roll)}`; zeros when unreadable.
    - No feet reference when `scale_from` is not `"feet"` (amended 2026-12-13): `ratio_at(t)` 1.0 and `ppm_at(t)` `px_per_m` for every t; `standing_span`, `standing_anchor` and `anchor_at(t)` None; `standing_roll` 0.0, `corrected` False, `roll_at(t)` 0.0; `drift` all zeros; `xy` the raw pixel position. The feet-cut warning stands alone.
  - Raw per-frame definitions: front span is the `lFoot` to `rFoot` pixel distance, front roll the toe line's angle off the image horizontal in degrees (`atan2` of the y difference over the x difference, left foot first; the sign that `xy` must undo is fixed by Task 3's roll test); side span is heel to foot index of each side whose heel and foot are seen, averaged; side roll is not read (0.0 in every frame, `standing_roll` 0.0: the side foot line slopes by perspective when the feet point toward the lens; amended 2026-12-13, see the spec); anchor is the foot index midpoint of the seen sides.

- [ ] **Step 1: Write the failing tests**

```python
# tests/body/test_frame.py
import unittest
from reel_engine.body import fit, frame
from reel_engine import reps
from tests.body import synth, degrade

SIZE = (1080, 1920)

def make(d, view):
    r = reps.find_reps(d); w = fit.standing_window(d, r); f = fit.estimate_fit(d, SIZE, window=w)
    return frame.FootFrame(d, SIZE, view, w, f["px_per_m"]), r

class FootFrameTests(unittest.TestCase):
    def test_clean_front_is_level_uncorrected_and_unit_scale(self):
        ff, r = make(synth.squat("front"), "front")
        self.assertAlmostEqual(ff.standing_roll, 0.0, delta=0.5); self.assertFalse(ff.corrected)
        t = (r[2]["hold"][0] + r[2]["hold"][1]) / 2
        self.assertAlmostEqual(ff.ratio_at(t), 1.0, delta=0.01); self.assertEqual(ff.roll_at(t), 0.0)

    def test_rolled_front_reads_the_roll_and_corrects(self):
        ff, _ = make(degrade.roll(synth.squat("front"), 6.0, SIZE), "front")
        self.assertAlmostEqual(abs(ff.standing_roll), 6.0, delta=0.3); self.assertTrue(ff.corrected)

    def test_small_roll_stays_in_the_dead_zone(self):
        ff, r = make(degrade.roll(synth.squat("front"), 2.0, SIZE), "front")
        self.assertFalse(ff.corrected); self.assertEqual(ff.roll_at(r[0]["start"]), 0.0)

    def test_zoom_moves_the_scale_with_the_toes(self):
        d = synth.squat("front"); z = degrade.zoom(d, 1.0, 1.2, SIZE)
        ff, r = make(z, "front")
        last = r[-1]["end"]
        self.assertAlmostEqual(ff.ratio_at(last), 1.2, delta=0.03)        # the standing window is already zoomed about 1.02
        self.assertAlmostEqual(ff.ppm_at(last) / ff.ppm_at(r[0]["start"]), 1.2 / ff.ratio_at(r[0]["start"]), delta=0.03)

    def test_span_outside_the_clamp_uses_standing_scale(self):
        ff, r = make(degrade.zoom(synth.squat("front"), 1.0, 1.8, SIZE), "front")
        last = r[-1]["end"]
        self.assertAlmostEqual(ff.ppm_at(last), ff.px_per_m, delta=1e-6)
        self.assertGreater(ff.drift(r[0]["start"], last)["scale"], 0.10)

    def test_side_view_never_corrects_roll(self):          # amended 2026-12-13: the side foot line is perspective, not level
        d = degrade.roll(synth.squat("side"), 5.0, SIZE)
        ff, r = make(d, "side")
        self.assertEqual(ff.standing_roll, 0.0); self.assertFalse(ff.corrected)
        t = (r[1]["hold"][0] + r[1]["hold"][1]) / 2
        self.assertEqual(ff.roll_at(t), 0.0); self.assertEqual(ff.drift(r[0]["start"], r[-1]["end"])["roll_deg"], 0.0)
        lm = d["frames"][int(round((t - d["start"]) * d["fps"]))]
        x, y = reads.pt(lm, "lHip")
        self.assertEqual(ff.xy(lm, "lHip", t), (x * SIZE[0], y * SIZE[1]))   # left as filmed

    def test_side_span_steady_when_the_far_foot_flickers(self):
        d = degrade.lose(synth.squat("side"), ("rHeel", "rFoot"), 0.4, seed=3)
        ff, r = make(d, "side")
        ts = [r[0]["start"] + k / 15 for k in range(int((r[-1]["end"] - r[0]["start"]) * 15))]
        ppms = [ff.ppm_at(t) for t in ts]
        self.assertLess(max(ppms) / min(ppms), 1.02)

    def test_drift_reports_the_anchor_move_in_inches(self):
        d = synth.squat("front"); s = degrade.drift(d, 0.03, 0.0)
        ff, r = make(s, "front")
        expected_in = 0.03 * 1080 / ff.px_per_m * 39.37
        self.assertAlmostEqual(ff.drift(r[0]["start"], r[-1]["end"])["anchor_in"], expected_in, delta=0.3)
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `/Users/joshgangaware/.local/share/reel-engine/venv/bin/python3.14 -m unittest tests.body.test_frame -v`
Expected: FAIL, `ImportError: cannot import name 'frame'`

- [ ] **Step 3: Implement `FootFrame` in `reel_engine/body/frame.py` per the Interfaces block**

Store `self.px_per_m`. Medians are over the frames whose time is within `WINDOW_S / 2` of the frame. `drift` reads the raw ratio, not the clamped one, so the moved warning can fire past the clamp.

- [ ] **Step 4: Run the tests to verify they pass**

Run: the Step 2 command. Expected: 8 tests OK.

- [ ] **Step 5: Commit**

```bash
git add reel_engine/body/frame.py tests/body/test_frame.py
git commit -m "Body: the feet frame (toe span scale, toe line roll, anchor, dead zone, drift)

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

### Task 3: Every read goes through the feet frame

**Files:**
- Modify: `reel_engine/body/cards/goblet_squat.py` (`Ctx`, `_one`, `_reads`, `reads_front`, `reads_side`, `_heel_lift`, every `c.ppm` use)
- Modify: `reel_engine/body/fit.py` (`estimate_fit`: rotate the standing landmarks before stance and toe out; add `roll_deg`)
- Test: `tests/body/test_reads.py`, `tests/body/test_fit.py`

**Interfaces:**
- Consumes: `frame.FootFrame` (Task 2).
- Produces:
  - `Ctx.__init__(self, data, fit, rep, found_reps, size, overlap=False, cache=None, frame=None)`: `frame` is a `FootFrame`; when None, `Ctx` builds one from `fit_mod.standing_window(data, found_reps)`, the view (`"side"` when `overlap` else `"front"`) and `fit["px_per_m"]`, and stores it in `cache["frame"]` so one set shares it.
  - `Ctx.t`: the time of the sample a read is looking at, set by `_one` before each `_number` call (`None` while reading the hold mean `c.b`). `Ctx.when(lm) -> float | None | "standing"`: `"standing"` when `lm is self.s`, else `self.t`.
  - `Ctx.xy(lm, name)` returns `self.frame.xy(lm, name, t)` with `t = None` for `"standing"`, the hold's midpoint time for `None`, else `self.t`.
  - `Ctx.ppm_of(lm) -> float`: `self.frame.ppm_at(...)` with the same time rule (`self.frame.px_per_m` for standing). Every `c.ppm` use in the card (`R.cm(..., c.ppm)`, `_toe_line_x`, `_hand_end`) becomes `c.ppm_of(lm)` with that function's `lm`; `Ctx.ppm` remains the standing scale for any caller outside the card (`grep -rn "\.ppm" reel_engine/body` first).
  - `_heel_lift(c, lm, s)` = `R.cm(((foot_y - heel_y) now) - ((foot_y - heel_y) standing), c.ppm_of(lm))` with `foot = c.xy(lm, s + "Foot")`, `heel = c.xy(lm, s + "Heel")`, standing from `c.s`.
  - `_hip_drop(c, lm)` = the hip midpoint's height above the toe anchor (`mid_xy(lm, "lFoot", "rFoot")` y minus hip y), standing minus now (positive as the hips drop, as before), each in cm at its own frame's `ppm_of`, divided by 100 (metres). When the toes are `Missing` in either frame it falls back to the old hip y difference (standing hip y minus hip y, at `ppm_of`), so a feet-cropped side clip keeps its depth. `_trunk_len` (used by `_pelvis_tilt`) divides each pixel length by its frame's `ppm_of` before the hold over standing ratio. (Both ruled during the build: the raw image y and the pixel ratio let a drifting or zooming camera into the read.)
  - `reads_front(data, fit, found_reps, size, frame=None)` and `reads_side(...)` pass `frame` through `_reads` into every `Ctx`.
  - `fit.estimate_fit` builds a `FootFrame` for the standing window with the camera's view (`"front"` unless `camera["view"] == "side"` or oblique with `abs(yaw) >= 45`) and rotates each standing landmark through it before the stance and toe out medians; returns `"roll_deg": round(frame.standing_roll, 1)` in the fit dict (`merge_fits` carries it from the nearest front fit, like `toe_out_deg`).

- [ ] **Step 1: Write the failing tests**

```python
# tests/body/test_reads.py (append)
from tests.body import degrade

CM_READS = {"knee_vs_toe_line", "lateral_shift", "load_drift", "com_over_midfoot", "hip_below_knee",
            "load_over_midfoot", "heel_lift", "knee_travel"}
DEG_READS = {"pelvis_lateral_tilt", "rib_lateral_tilt", "rib_twist", "hip_twist", "toe_out", "rib_tilt",
             "pelvis_tilt", "trunk_angle", "shin_angle", "trunk_minus_shin"}

def _close(tc, clean, deg, rid, key="value"):
    tol = 1.0 if rid in CM_READS | DEG_READS else (0.01 if rid in ("hip_drop", "stance_half") else 0.1)
    a, b = clean[rid], deg[rid]
    for side in (("left", "right") if "left" in a else (None,)):
        x, y = (a[side][key], b[side][key]) if side else (a[key], b[key])
        if x is None or y is None:
            tc.assertEqual(x, y, msg=f"{rid} {side} {key}")
        else:
            tc.assertAlmostEqual(x, y, delta=tol, msg=f"{rid} {side} {key}")

class FeetFrameReadTests(unittest.TestCase):
    def run_pair(self, view, transform):
        d = synth.squat(view, knee_cm=3 if view == "front" else 0, trunk_deg=40 if view == "side" else None, heel_cm=1.0)
        def reads_of(data):
            f = fit.estimate_fit(data, SIZE); r = reps.find_reps(data)
            return (card.reads_front if view == "front" else card.reads_side)(data, f, r, SIZE)
        return reads_of(d)[2], reads_of(transform(d))[2]

    def check_all(self, view, transform):
        a, b = self.run_pair(view, transform)
        for rid in a:
            _close(self, a, b, rid); _close(self, a, b, rid, "worst")

    def test_roll_8_front_within_tolerance(self):           # side view roll is not corrected (amended 2026-12-13): no side case
        self.check_all("front", lambda d: degrade.roll(d, 8.0, SIZE))

    def test_roll_corrects_in_landscape_too(self):
        size = (1920, 1080)
        d = synth.squat("front", knee_cm=3, size=size, px_per_m=400)
        f = fit.estimate_fit(d, size); r = reps.find_reps(d); a = card.reads_front(d, f, r, size)[2]
        e = degrade.roll(d, 8.0, size); g2 = fit.estimate_fit(e, size); b = card.reads_front(e, g2, reps.find_reps(e), size)[2]
        for rid in a:
            _close(self, a, b, rid)

    def test_zoom_and_drift_within_tolerance(self):
        self.check_all("front", lambda d: degrade.zoom(d, 0.85, 1.2, SIZE))
        self.check_all("side", lambda d: degrade.zoom(d, 1.0, 1.15, SIZE))
        self.check_all("front", lambda d: degrade.drift(d, 0.03, -0.03))
        self.check_all("side", lambda d: degrade.drift(d, -0.03, 0.02))

    def test_heel_lift_ignores_camera_drift(self):
        d = synth.squat("side"); s = degrade.drift(d, 0.0, 0.03)
        f = fit.estimate_fit(s, SIZE); r = reps.find_reps(s)
        per = card.reads_side(s, f, r, SIZE)
        for row in per:
            for side in ("left", "right"):
                self.assertLess(abs(row["heel_lift"][side]["value"]), 0.3)

    def test_clean_synth_reads_unchanged_by_the_frame(self):
        per, _ = side(heel_cm=2.0)
        self.assertAlmostEqual(per[1]["heel_lift"]["left"]["value"], 2.0, delta=0.6)
        per, _ = front(knee_cm=4)
        self.assertAlmostEqual(per[1]["knee_vs_toe_line"]["left"]["value"], 4.0, delta=1.0)
```

```python
# tests/body/test_fit.py (append)
def test_toe_out_and_roll_survive_a_tilted_phone(self):
    from tests.body import degrade
    d = synth.squat("front"); f0 = fit.estimate_fit(d, SIZE)
    f1 = fit.estimate_fit(degrade.roll(d, 8.0, SIZE), SIZE)
    self.assertAlmostEqual(f1["toe_out_deg"], f0["toe_out_deg"], delta=1.0)
    self.assertAlmostEqual(f1["stance_half_m"], f0["stance_half_m"], delta=0.01)
    self.assertAlmostEqual(abs(f1["roll_deg"]), 8.0, delta=0.5); self.assertAlmostEqual(f0["roll_deg"], 0.0, delta=0.5)
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `/Users/joshgangaware/.local/share/reel-engine/venv/bin/python3.14 -m unittest tests.body.test_reads tests.body.test_fit -v`
Expected: the new tests FAIL (reads off by several degrees or centimetres; `KeyError: 'roll_deg'`); the old ones pass.

- [ ] **Step 3: Implement the `Ctx` changes, `_one`'s `c.t` bookkeeping, `ppm_of` at every `c.ppm` read site, the new `_heel_lift`, and the `estimate_fit` rotation**

The rotation sign in `FootFrame.xy` is whichever makes `test_roll_8_front_within_tolerance` pass; fix it there, not in the card. `_one` sets `c.t = t` inside its sample loop and `c.t = None` before and after.

- [ ] **Step 4: Run the whole Python suite**

Run: `/Users/joshgangaware/.local/share/reel-engine/venv/bin/python3.14 -m unittest discover tests`
Expected: OK. `test_fixture_*` tests still pass against the committed (old) fixtures: they read files, not code.

- [ ] **Step 5: Commit**

```bash
git add reel_engine/body/cards/goblet_squat.py reel_engine/body/fit.py tests/body/test_reads.py tests/body/test_fit.py
git commit -m "Reads: every landmark through the feet frame; heel lift against its own toe

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

### Task 4: Dropped reads when tracking is lost

**Files:**
- Modify: `reel_engine/body/cards/goblet_squat.py` (`_one`)
- Modify: `reel_engine/body/reads.py` (`hold_mean`)
- Test: `tests/body/test_reads.py`

**Interfaces:**
- Produces: `goblet_squat.COVERAGE = 0.75`; in `_one`, for a read not in `REP_LEVEL`, when fewer than `COVERAGE` of the samples it tried (`c.samples()`, or the hold samples for `HOLD_ONLY`) produced a value, `value`, `worst`, `worst_t` (and `worst_back`, `worst_back_t`) are all None.
- Produces: `reads.hold_mean(data, rep)` averages a landmark over the hold samples where its visibility is above `geometry.VISIBLE`, and leaves the landmark out when fewer than `reads.COVERAGE = 0.75` of the hold samples have it. Visibility in the output is the mean over the samples kept.

- [ ] **Step 1: Write the failing tests**

```python
# tests/body/test_reads.py (append to FeetFrameReadTests or a new class)
def test_a_read_lost_in_half_the_frames_is_dropped(self):
    d = degrade.lose(synth.squat("front", knee_cm=3), degrade.LEGS, 0.5, seed=7)   # 0.35 left one rep at 85 % readable
    f = fit.estimate_fit(d, SIZE); r = reps.find_reps(d)
    per = card.reads_front(d, f, r, SIZE)
    self.assertTrue(all(row["knee_vs_toe_line"]["left"]["value"] is None for row in per))
    self.assertTrue(all(row["knee_vs_toe_line"]["left"]["worst"] is None for row in per))
    self.assertTrue(all(row["rib_lateral_tilt"]["value"] is not None for row in per))   # shoulders were seen

def test_a_read_lost_in_a_tenth_of_the_frames_survives(self):
    d = degrade.lose(synth.squat("front", knee_cm=3), degrade.LEGS, 0.10, seed=7)
    f = fit.estimate_fit(d, SIZE); r = reps.find_reps(d)
    per = card.reads_front(d, f, r, SIZE)
    self.assertTrue(all(row["knee_vs_toe_line"]["left"]["value"] is not None for row in per))

def test_a_read_none_on_every_rep_scores_nothing_and_raises_nothing(self):
    from reel_engine.body import suggest
    d = degrade.lose(synth.squat("front", knee_cm=3), degrade.LEGS, 0.5, seed=7)
    f = fit.estimate_fit(d, SIZE); r = reps.find_reps(d)
    summary = card.summarise(card.reads_front(d, f, r, SIZE))
    self.assertIsNone(summary["knee_vs_toe_line"]["left"]["worst"])
    ranked = dict(suggest.rank(card, summary))          # (pattern, score) pairs; read suggest.py for the exact call
    self.assertEqual(ranked["Knees caving"], 0.0); self.assertEqual(ranked["Knees shoved out"], 0.0)

def test_hold_mean_skips_unseen_samples(self):
    from reel_engine.body import reads as R
    d = synth.squat("front"); r = reps.find_reps(d)[0]
    lost = degrade.lose(d, ("lKnee",), 0.5, seed=2)
    b = R.hold_mean(lost, r)
    self.assertNotIn("lKnee", b)
    half = degrade.lose(d, ("lKnee",), 0.2, seed=2)
    self.assertGreater(R.hold_mean(half, r)["lKnee"][2], 0.9)   # pose.at smooths visibility across neighbours, so a lost neighbour pulls a kept sample a little under 1
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `/Users/joshgangaware/.local/share/reel-engine/venv/bin/python3.14 -m unittest tests.body.test_reads -v`
Expected: the first, third and fourth new tests FAIL (values present, `lKnee` present); the second may pass already.

- [ ] **Step 3: Implement the coverage rule in `_one` and the visibility filter in `hold_mean`**

- [ ] **Step 4: Run the whole Python suite**

Run: `/Users/joshgangaware/.local/share/reel-engine/venv/bin/python3.14 -m unittest discover tests`
Expected: OK.

- [ ] **Step 5: Commit**

```bash
git add reel_engine/body/cards/goblet_squat.py reel_engine/body/reads.py tests/body/test_reads.py
git commit -m "Reads: a rep's read is dropped under 75 % coverage; hold mean skips unseen samples

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

### Task 5: Scale fallbacks when the feet or the head are cut off

**Files:**
- Modify: `reel_engine/body/fit.py` (`_px_per_m`, `estimate_fit`)
- Test: `tests/body/test_fit.py`

**Interfaces:**
- Produces: `fit.HIP_TO_HEAD_TOP = 0.47`, `fit.HIP_TO_ANKLE = 0.491`; `_px_per_m(lms, size, height_m) -> (scale | None, source)` with `source` in `"feet"`, `"hips-head"`, `"hips-ankle"`: feet to head top first (as today); else the hip midpoint to the head top (both ears, one ear, or nose as today) over `HIP_TO_HEAD_TOP * height_m`; else the hip midpoint to the ankle midpoint over `HIP_TO_ANKLE * height_m`. `estimate_fit` returns `"scale_from": source` and raises `ValueError("cannot fit: the feet, head and hips are not visible in the standing window")` only when all three fail.

- [ ] **Step 1: Write the failing tests**

```python
# tests/body/test_fit.py (append)
def test_scale_from_hips_and_head_when_the_feet_are_cut(self):
    from tests.body import degrade
    d = synth.squat("front"); f0 = fit.estimate_fit(d, SIZE)
    f1 = fit.estimate_fit(degrade.crop_feet(d, 0.84), SIZE)       # heels, toes and ankles gone; knees stay
    self.assertEqual(f0["scale_from"], "feet"); self.assertEqual(f1["scale_from"], "hips-head")
    self.assertAlmostEqual(f1["px_per_m"] / f0["px_per_m"], 1.0, delta=0.05)

def test_scale_from_hips_and_ankles_when_the_head_is_cut(self):
    from tests.body import degrade
    d = synth.squat("side"); f0 = fit.estimate_fit(d, SIZE)
    f1 = fit.estimate_fit(degrade.crop_head(d, 0.43), SIZE)        # ears and nose gone (about y 0.41); shoulders (about 0.46) stay
    self.assertEqual(f1["scale_from"], "hips-ankle")
    self.assertAlmostEqual(f1["px_per_m"] / f0["px_per_m"], 1.0, delta=0.05)

def test_no_feet_no_head_no_hips_cannot_fit(self):
    from tests.body import degrade
    d = degrade.lose(synth.squat("front"), ("lHip", "rHip", "lHeel", "rHeel", "lFoot", "rFoot", "lEar", "rEar", "nose"), 1.0, seed=0)
    with self.assertRaises(ValueError) as cm:
        fit.estimate_fit(d, SIZE)
    self.assertIn("cannot fit", str(cm.exception))
```

The crop heights are for the synth figure at `GROUND = 0.92` and `px_per_m = 600` in a 1920 px frame: check `degrade.crop_feet(d, 0.84)` leaves the knees (about y 0.76) visible and `crop_head(d, 0.43)` leaves the shoulders; adjust the two numbers in the test if the synth proportions put them elsewhere.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `/Users/joshgangaware/.local/share/reel-engine/venv/bin/python3.14 -m unittest tests.body.test_fit -v`
Expected: FAIL (`ValueError: cannot fit` on the first two, `KeyError: 'scale_from'`).

- [ ] **Step 3: Implement the two fallbacks and `scale_from`**

- [ ] **Step 4: Run the whole Python suite**

Run: `/Users/joshgangaware/.local/share/reel-engine/venv/bin/python3.14 -m unittest discover tests`
Expected: OK (the existing "cannot fit" test's message, if asserted word for word, is updated to the new text).

- [ ] **Step 5: Commit**

```bash
git add reel_engine/body/fit.py tests/body/test_fit.py
git commit -m "Fit: scale from the hips and head, or hips and ankles, when the feet or head are cut off

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

### Task 6: The footage check, the review doc, the CLI and the page

**Files:**
- Create: `reel_engine/body/footage.py`
- Modify: `reel_engine/body/review.py` (`_review_one`, `run_review` logging)
- Modify: `tools/body-engineer/review.js:21` (accept schema 3)
- Modify: `tests/body/test_review.py` (`FixtureReviewTests` validator: schema 3, `footage` key)
- Test: `tests/body/test_footage.py`, `tests/body/test_review.py`, `tests/body/test_lesson.py`

**Interfaces:**
- Consumes: `frame.FootFrame` (Task 2), `fit["scale_from"]` (Task 5), `fit.STABLE`, `fit._spread`.
- Produces, module `reel_engine/body/footage.py`:
  - Constants `MIN_BODY_FRAMES = 0.5`, `TOO_FAR = 0.35`, `TILT_DEG = 3.0`, `TILT_A_LOT_DEG = 10.0`, `MOVED_IN = 1.0`, `MOVED_SCALE = 0.10`, `LOST = 0.25`, `NEEDED = ("lHip", "rHip", "lKnee", "rKnee", "lAnkle", "rAnkle", "lShoulder", "rShoulder")`.
  - `body_found(data) -> bool`: at least `MIN_BODY_FRAMES` of `data["frames"]` are not None and have a visible hip.
  - `NO_BODY = "No body found in most of the clip; film the whole body with the phone still."`
  - `check(data, size, window, found_reps, view, fit, frame) -> dict` with keys `roll_deg` (int, standing roll rounded), `body_frac` (standing height in px over the frame height, 3 places), `scale_drift`, `anchor_drift_in` (1 place), `lost_frac` (3 places), `standing_still` (bool: `fit._spread` over the window under `STABLE`), `scale_from`, `warnings` (list of str). Drift and lost fraction are over `[found_reps[0]["start"], found_reps[-1]["end"]]` (the whole clip when no reps). Each warning's text is the spec's table row with N filled in as a whole number. `body_frac` is `fit["px_per_m"] * fit["height_m"] / H` (the standing body height in pixels over the frame height).
  - `review._review_one`: raises `ValueError(footage.NO_BODY)` before `estimate_fit` when `body_found` is False; after `_resolve_view` builds `frame = FootFrame(data, size, resolved, window, f["px_per_m"])`, runs `check`, extends `warnings` with `footage["warnings"]`, passes `frame=frame` to the reads, and writes `"schema": 3` and `"footage": footage` in the review doc.
  - `review.run_review` logs each warning as `log(f"    warning: {w}")` after the per video line.
  - `tools/body-engineer/review.js`: `[1, 2, 3].includes(review.schema)` and the message "review.json schema 1, 2 or 3 expected".

- [ ] **Step 1: Write the failing tests**

```python
# tests/body/test_footage.py
import unittest
from reel_engine import reps
from reel_engine.body import fit, footage, frame
from tests.body import synth, degrade

SIZE = (1080, 1920)

def run(d, view="front"):
    r = reps.find_reps(d); w = fit.standing_window(d, r); f = fit.estimate_fit(d, SIZE, window=w)
    ff = frame.FootFrame(d, SIZE, view, w, f["px_per_m"])
    return footage.check(d, SIZE, w, r, view, f, ff)

class FootageCheckTests(unittest.TestCase):
    def test_clean_clip_has_no_warnings(self):
        c = run(synth.squat("front"))
        self.assertEqual(c["warnings"], []); self.assertTrue(c["standing_still"]); self.assertEqual(c["scale_from"], "feet")
        self.assertEqual(c["roll_deg"], 0); self.assertGreater(c["body_frac"], 0.5)

    def test_tilt_warnings(self):
        w = run(degrade.roll(synth.squat("front"), 5.0, SIZE))["warnings"]
        self.assertEqual(len(w), 1); self.assertIn("Phone tilted about 5 degrees; angles are corrected from the feet.", w)
        w = run(degrade.roll(synth.squat("front"), 12.0, SIZE))["warnings"]
        self.assertTrue(any(x.startswith("Phone tilted about 12 degrees. Angles are corrected from the feet, but level the phone next time.") for x in w))
        self.assertEqual(run(degrade.roll(synth.squat("front"), 2.0, SIZE))["warnings"], [])

    def test_phone_moved_warning(self):
        c = run(degrade.drift(synth.squat("front"), 0.06, 0.0))
        self.assertTrue(any(x.startswith("The phone (or the feet) moved during the set by about") for x in c["warnings"]))
        self.assertGreater(c["anchor_drift_in"], 1.0)
        c = run(degrade.zoom(synth.squat("front"), 1.0, 1.8, SIZE))
        self.assertGreater(c["scale_drift"], 0.10)
        self.assertTrue(any("moved during the set" in x for x in c["warnings"]))

    def test_feet_and_head_cut_warnings(self):
        w = run(degrade.crop_feet(synth.squat("front"), 0.84))["warnings"]
        self.assertTrue(any(x.startswith("The feet are cut off or hidden while standing.") for x in w))
        w = run(degrade.crop_head(synth.squat("side"), 0.43), "side")["warnings"]
        self.assertTrue(any(x.startswith("The head is cut off while standing.") for x in w))

    def test_too_far_warning(self):
        c = run(degrade.shrink(synth.squat("front"), 0.5, SIZE))
        self.assertLess(c["body_frac"], 0.35)
        self.assertTrue(any(x.startswith("Filmed from too far away: the body fills") and x.endswith("small shifts will be missed.") for x in c["warnings"]))

    def test_tracking_lost_warning(self):
        c = run(degrade.lose(synth.squat("front"), degrade.LEGS, 0.35, seed=5))
        self.assertGreater(c["lost_frac"], 0.25)
        self.assertTrue(any(x.startswith("Tracking lost the body for") and x.endswith("the affected reads are dropped.") for x in c["warnings"]))

    def test_no_still_standing_moment_warns_and_reviews(self):
        d = synth.squat("front", lead_in_s=0.3, walk_in=True)
        c = run(d)
        self.assertFalse(c["standing_still"])
        self.assertTrue(any(x.startswith("No still standing moment before the first rep.") for x in c["warnings"]))

    def test_body_found(self):
        d = synth.squat("front")
        self.assertTrue(footage.body_found(d))
        gone = dict(d, frames=[None] * (len(d["frames"]) * 2 // 3) + d["frames"][: len(d["frames"]) // 3])
        self.assertFalse(footage.body_found(gone))

    def test_warnings_use_no_dashes(self):
        for d in (degrade.roll(synth.squat("front"), 12.0, SIZE), degrade.shrink(synth.squat("front"), 0.5, SIZE)):
            for w in run(d)["warnings"]:
                self.assertNotIn("-", w); self.assertNotIn("—", w)
```

```python
# tests/body/test_review.py (append to ReviewTests; the class already writes synth data through a pose_source)
def test_review_doc_carries_footage_and_schema_3(self):
    rv = json.loads((self.session / "front.review.json").read_text())   # after the existing run_review in setUp/other test
    self.assertEqual(rv["schema"], 3); self.assertIn("footage", rv)
    for k in ("roll_deg", "body_frac", "scale_drift", "anchor_drift_in", "lost_frac", "standing_still", "scale_from", "warnings"):
        self.assertIn(k, rv["footage"])
    self.assertTrue(set(rv["footage"]["warnings"]) <= set(rv["warnings"]))

def test_no_body_refuses_with_the_footage_message(self):
    from reel_engine.body import footage
    self.data["front.mov"] = dict(self.data["front.mov"], frames=[None] * len(self.data["front.mov"]["frames"]))
    with self.assertRaises(RuntimeError) as cm:
        review.run_review([self.front], "goblet-squat", "front", self.session, pose_source=self.source, log=lambda *a: None)
    self.assertIn(footage.NO_BODY, str(cm.exception))

def test_run_review_logs_each_warning(self):
    from tests.body import degrade
    self.data["front.mov"] = degrade.roll(self.data["front.mov"], 6.0, (1080, 1920))
    lines = []
    review.run_review([self.front], "goblet-squat", "front", self.session, pose_source=self.source, log=lines.append)
    self.assertTrue(any("warning: Phone tilted about 6 degrees" in l for l in lines))
```

Adapt the three to the class's existing fixture names (`self.front`, `self.session`, `self.data`, the pose source) as `test_review.py` already builds them; read the file first.

```python
# tests/body/test_lesson.py (append)
def test_schema_2_review_still_builds_a_lesson(self):
    rv = json.loads((FIXTURES / "goblet-side.review.json").read_text()); rv["schema"] = 2; rv.pop("footage", None)
    plan = lesson.build(rv, FIT, "side.mov", OPTS)
    self.assertNotIn("footage", json.dumps(plan))

def test_lesson_spec_never_carries_warnings(self):
    rv = json.loads((FIXTURES / "goblet-side.review.json").read_text())
    rv["warnings"] = ["Phone tilted about 9 degrees; angles are corrected from the feet."]
    rv.setdefault("footage", {})["warnings"] = list(rv["warnings"])
    plan = lesson.build(rv, FIT, "side.mov", OPTS)
    dumped = json.dumps(plan)
    self.assertNotIn("Phone tilted", dumped); self.assertNotIn('"footage"', dumped); self.assertNotIn('"warnings"', dumped)
```

Use the names `test_lesson.py` already uses for the fixtures folder, the fit dict and the build options.

- [ ] **Step 2: Update the fixture validator in `tests/body/test_review.py`**

`FixtureReviewTests.KEYS` gains `"footage"`; the three `assertEqual(rv["schema"], 2)` lines accept 3 (`assertIn(rv["schema"], (2, 3))` until Task 7 regenerates the fixtures, then 3 only; Task 7 tightens it).

- [ ] **Step 3: Run the tests to verify they fail**

Run: `/Users/joshgangaware/.local/share/reel-engine/venv/bin/python3.14 -m unittest tests.body.test_footage tests.body.test_review tests.body.test_lesson -v`
Expected: `test_footage` fails on import; the new review tests fail on schema 2 and the missing key; `test_lesson_spec_never_carries_warnings` passes already (the lesson never read warnings) and stays as the guard.

- [ ] **Step 4: Implement `footage.py`, wire it into `_review_one` and `run_review`, change `review.js`**

Warning texts are copied from the spec's table exactly; N is `round()` of the value. The `heel_lift` key in `goblet_squat_cues`/lesson copy is untouched.

- [ ] **Step 5: Run both suites**

Run: `/Users/joshgangaware/.local/share/reel-engine/venv/bin/python3.14 -m unittest discover tests`
Run: `export PATH="$HOME/.cache/reel-engine-dev/node/bin:$PATH"; node --import ./tests/anatomy/register.mjs --test tests/anatomy/*.test.mjs`
Expected: both OK.

- [ ] **Step 6: Commit**

```bash
git add reel_engine/body/footage.py reel_engine/body/review.py tools/body-engineer/review.js tests/body/test_footage.py tests/body/test_review.py tests/body/test_lesson.py
git commit -m "Review: the footage check (tilt, moved, cut off, too far, tracking lost) in the doc, the log and the page

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

### Task 7: Real fixtures, clean and degraded

**Files:**
- Modify: `tests/body/fixtures/goblet-front.review.json`, `tests/body/fixtures/goblet-side.review.json` (regenerated)
- Create: `tests/body/fixtures/goblet-front-roll5.review.json`, `goblet-front-zoomin.review.json`, `goblet-front-feetcut.review.json`, `goblet-front-far.review.json`, and the same four for `goblet-side`
- Modify: `tests/body/fixtures/README.md`
- Test: `tests/body/test_review.py`

**Interfaces:**
- Consumes: the CLI `python3.14 -m reel_engine review ... --assets assets`, ffmpeg, the two clips in the Dropbox folder (read only).
- Produces: eight degraded fixtures named `goblet-<view>-<kind>.review.json`; `FixtureReviewTests.DEGRADED = ("roll5", "zoomin", "feetcut", "far")`.

**Amended 2026-12-13 (Josh's ruling after the first real-footage pass: "No side correction").** The side view's
roll is never read, corrected or warned; the spec's "Level and vertical" section says why (the side foot line
slopes by perspective on a level camera). Step 0 lands that in the engine first, in its own commit. The test in
Step 1 then asserts the warning on every degraded fixture, and the headline plus tolerance only where the engine
corrects; the three cases whose own warning text says the reads are off are warning-only.

- [ ] **Step 0: Side view: no roll correction**

Files: `reel_engine/body/frame.py`, `reel_engine/body/footage.py` (docstring only), `tests/body/test_frame.py`,
`tests/body/test_reads.py`, `tests/body/test_footage.py`.

- `FootFrame`, view `"side"`: `_raw` returns roll `0.0` for every readable frame (span and anchor as before), so
  `standing_roll` is `0.0`, `corrected` is False, `roll_at(t)` is `0.0` for every t, `drift(...)["roll_deg"]` is
  `0.0`, and `xy` rotates nothing. Update the module docstring (the side line) and the `roll_at` and `drift`
  docstrings. `fit.estimate_fit` needs no change (`roll_deg` reads `frame.standing_roll`, now 0.0 in a side fit).
- `footage.py` docstring: `roll_deg` is the front view's standing roll; a side view's is 0 and never warns.
- `tests/body/test_frame.py`: replace `test_side_roll_comes_from_the_standing_foot_line_only` with
  `test_side_view_never_corrects_roll` (Task 2, as amended above).
- `tests/body/test_reads.py`: `test_roll_8_front_and_side_within_tolerance` becomes `test_roll_8_front_within_tolerance`
  (front only, as amended in Task 3).
- `tests/body/test_footage.py`: add

```python
    def test_side_view_has_no_tilt_warning(self):           # the side foot line is perspective, not level (2026-12-13)
        c = run(degrade.roll(synth.squat("side"), 5.0, SIZE), view="side")
        self.assertEqual(c["roll_deg"], 0)
        self.assertFalse(any("Phone tilted" in w for w in c["warnings"]), c["warnings"])
```

Run: `/Users/joshgangaware/.local/share/reel-engine/venv/bin/python3.14 -m unittest tests.body.test_frame tests.body.test_reads tests.body.test_footage tests.body.test_fit tests.body.test_cards -v`
Expected: OK.

```bash
git add reel_engine/body/frame.py reel_engine/body/footage.py tests/body/test_frame.py tests/body/test_reads.py tests/body/test_footage.py
git commit -m "Side view: no roll correction; the side foot line is perspective, not level

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

- [ ] **Step 1: Write the failing tests**

```python
# tests/body/test_review.py (append to FixtureReviewTests)
DEGRADED = ("roll5", "zoomin", "feetcut", "far")
EXPECT = {"roll5": "Phone tilted about", "zoomin": "moved during the set", "feetcut": "The feet are cut off",
          "far": "Filmed from too far away"}
HELD = {("front", "roll5"), ("front", "zoomin"), ("side", "zoomin")}   # the engine corrects these: the reads must hold
DEPTH_READS = {"rib_twist", "hip_twist"}    # from the pose model's depth guess; a rotated image moves them and no 2D levelling holds them
CLEAR_MARGIN = 0.1    # the headline is pinned on a HELD copy only when the clean clip's top pattern leads its second by this much:
                      # the front clip is a coin flip (0.455 vs 0.454) with two reads sitting at their 4 and 15 degree scoring starts,
                      # so a nudge inside the read tolerance moves its label; the reads are the robust claim there (ruled 2026-12-13)

def _flat(self, summary):
    out = {}
    for rid, s in summary.items():
        for side, row in (s.items() if "left" in s else ((None, s),)):
            out[(rid, side)] = (row["worst"], row["unit"])
    return out

def test_degraded_fixtures_warn_and_the_corrected_ones_hold(self):
    for view in ("front", "side"):
        clean = json.loads((self.FIXTURES / f"goblet-{view}.review.json").read_text())
        for kind in self.DEGRADED:
            with self.subTest(view=view, kind=kind):
                rv = json.loads((self.FIXTURES / f"goblet-{view}-{kind}.review.json").read_text())
                self.assertEqual(rv["schema"], 3)
                if (view, kind) == ("side", "roll5"):       # no side roll correction (2026-12-13): the engine must not claim one
                    self.assertFalse(any("Phone tilted" in w for w in rv["warnings"]), rv["warnings"])
                else:
                    self.assertTrue(any(self.EXPECT[kind] in w for w in rv["warnings"]), rv["warnings"])
                if (view, kind) not in self.HELD:
                    continue                          # feet cut, too far and a tilted side view: the warning says the reads are off
                ranked = clean["suggestion"]["ranked"]
                if len(ranked) < 2 or ranked[0][1] - ranked[1][1] >= self.CLEAR_MARGIN:
                    self.assertEqual(rv["suggestion"]["pattern"], clean["suggestion"]["pattern"])
                a, b = self._flat(clean["reads"]["summary"]), self._flat(rv["reads"]["summary"])
                for key, (va, unit) in a.items():
                    if key[0] in self.DEPTH_READS:
                        continue
                    vb = b.get(key, (None, unit))[0]
                    if va is None or vb is None:
                        continue                      # a dropped read is allowed to be missing on the degraded clip
                    tol = {"deg": 2.0, "cm": 2.0, "m": 0.02}.get(unit, 0.2)
                    self.assertAlmostEqual(abs(vb), abs(va), delta=tol, msg=key)   # the size of the worst read; a near tie between sides may swap its sign

def test_side_fixtures_never_warn_tilt(self):
    for f in sorted(self.FIXTURES.glob("goblet-side*.review.json")):
        with self.subTest(fixture=f.name):
            rv = json.loads(f.read_text())
            self.assertEqual(rv["footage"]["roll_deg"], 0)
            self.assertFalse(any("Phone tilted" in w for w in rv["warnings"]), rv["warnings"])

def test_feetcut_fixture_has_no_heel_read(self):
    rv = json.loads((self.FIXTURES / "goblet-side-feetcut.review.json").read_text())
    for row in rv["reads"]["per_rep"]:
        for side in ("left", "right"):
            self.assertIsNone(row["heel_lift"][side]["value"])
```

Tighten the schema checks from Step 2 of Task 6 to `assertEqual(rv["schema"], 3)` and relax the `size == [2160, 3840]` assertion to the clean fixtures only (degraded clips keep the size by construction, but the test should not depend on it).

- [ ] **Step 2: Regenerate the clean fixtures**

```bash
F="$HOME/Library/CloudStorage/Dropbox/Iron Gang Content Engine/9 Body Engineer/Josh 2026-12-10"
S=/private/tmp/claude-501/s/416395885302/scratchpad/be-fixtures; mkdir -p "$S"
/Users/joshgangaware/.local/share/reel-engine/venv/bin/python3.14 -m reel_engine review "$F/goblet-front.mov" "$F/goblet-side.mov" --exercise goblet-squat --view auto --session "$S/clean" --height 1.88 --weight 86.2 --load 11.3 --assets assets
cp "$S/clean/goblet-front.review.json" "$S/clean/goblet-side.review.json" tests/body/fixtures/
```

Then: `python3.14 -m unittest tests.body.test_review -k headlines -v`. Expected: the two headlines unchanged. **If either headline changed, stop: do not tune anything, do not commit; report the old and new headline and the reads that moved, for Josh.**

- [ ] **Step 3: Make the degraded clips and review them**

For each view (`V` in front, side), from `$F/goblet-$V.mov` into `$S/$V-<kind>.mp4`, 2160 by 3840, `-c:v libx264 -crf 18 -an`:
- `roll5`: `rotate=5*PI/180:ow=iw:oh=ih:c=black`
- `zoomin`: `zoompan` from zoom 1.0 to 1.15 across the clip's frames, output size `2160x3840`, fps kept
- `feetcut`: `crop=iw:ih*0.69:0:0` with no pad (amended 2026-12-13: a black pad band makes the pose model invent feet in it, so the feet never leave; a phone framed too high has no band). The factor 0.69 was found on the first pass: the standing feet sit at y 0.73 to 0.77 of the frame. The output keeps the clip's width and the cropped height; the fixture test checks the frame size on the clean clips only.
- `far`: `scale=iw*0.45:ih*0.45,pad=2160:3840:(ow-iw)/2:(oh-ih)/2` (adjust 0.45 until `footage.body_frac` is under 0.35)

Review each with the same CLI line as Step 2, one session folder per kind (`--session "$S/$kind"`, both views in one call), and copy each `goblet-<view>.review.json` to `tests/body/fixtures/goblet-<view>-<kind>.review.json`. Record every ffmpeg line and the factors used in the README.

- [ ] **Step 4: Run the fixture tests**

Run: `/Users/joshgangaware/.local/share/reel-engine/venv/bin/python3.14 -m unittest tests.body.test_review -v`
Expected: OK. A HELD fixture outside the 2 deg / 2 cm tolerance or with a changed headline is reported with the numbers, not tuned away; the plan's cap on fix rounds applies. The clean side fixture carries the "moved about 2 inches" warning (the far toe wanders 1.9 in on a tripod; the 1.0 in threshold is Josh's and stays); no test asserts the clean fixtures have no warnings, and none is added. The regenerated clean fixtures move five tests in `tests/body/test_lesson.py`: where an assertion pins a schema 2 fixture number, update it to the new fixture's value; where an assertion encodes a rule of the lesson and still fails, report it as a regression, do not tune.

- [ ] **Step 5: Update `tests/body/fixtures/README.md`**

Add: the regeneration date and what moved on the clean fixtures (heel lift formula, hold mean coverage, per-frame scale), the eight degraded fixtures with their ffmpeg lines, which fixtures are HELD and why the other three are warning-only, that the clean front clip is a coin flip between two patterns (0.455 vs 0.454) with its degraded copies' labels moving across three patterns tied within 0.1 while every read holds, that the side roll5 headline flips (a 5 degree side tilt is not corrected, by Josh's ruling) and the clean side clip's moved warning, and that the clean clips' `.mov` files are read only.

- [ ] **Step 6: Run both suites, then commit**

Run: `/Users/joshgangaware/.local/share/reel-engine/venv/bin/python3.14 -m unittest discover tests`
Run: `export PATH="$HOME/.cache/reel-engine-dev/node/bin:$PATH"; node --import ./tests/anatomy/register.mjs --test tests/anatomy/*.test.mjs`
Expected: both OK.

```bash
git add tests/body/fixtures/*.review.json tests/body/fixtures/README.md tests/body/test_review.py tests/body/test_lesson.py
git commit -m "Fixtures: clean tripod reviews regenerated; eight degraded clips (roll, zoom, feet cut, far)

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

### Task 8: The side view reads against its standing frame (Josh's ruling, 2026-12-13)

Added after the whole-branch review. Its Critical finding: on Josh's fixed tripod side clip the foot index
landmark sinks about 2.5 cm in the image at the bottom of every rep, so the toe anchored heel lift reads a 2.5 to
2.7 cm rise on both feet every rep (schema 2: 0.1 to 0.2 cm) and hip drop reads 2.5 to 3.9 cm low; the heel rise
reaches the lesson. Josh ruled: the side view is anchored and scaled from standing only. The side toe series is
still measured so the moved warning fires on a side phone that zooms or drifts; nothing is applied. The front
view is unchanged.

**Files:**
- Modify: `reel_engine/body/frame.py` (FootFrame: `per_frame`; `ratio_at`, `ppm_at`, `anchor_at`; docstring)
- Modify: `reel_engine/body/cards/goblet_squat.py` (`_hip_drop`, `_heel_lift`)
- Modify: `reel_engine/body/footage.py` (`MOVED_SIDE`, `moved_text(n, view)`, `check`)
- Modify: `tests/body/test_frame.py`, `tests/body/test_reads.py`, `tests/body/test_footage.py`,
  `tests/body/test_review.py`, `tests/body/test_lesson.py` (fixture numbers only), `tests/body/fixtures/README.md`
- Regenerate: the ten `tests/body/fixtures/goblet-*.review.json`

**Interfaces:**
- Consumes: Task 2's `FootFrame(data, size, view, window, px_per_m, scale_from="feet")`; the card's `Ctx.frame`,
  `Ctx.xy`, `Ctx.mid_xy`, `Ctx.ppm_of`, `Ctx.s` (standing landmarks); `footage.check(...)`.
- Produces: `FootFrame.per_frame: bool`, True only for `view == "front"` with `scale_from == "feet"`. When False:
  `ratio_at(t)` is 1.0, `ppm_at(t)` is `px_per_m`, `anchor_at(t)` is `standing_anchor`, for every t. `drift()` is
  unchanged (it still reports the measured span ratio and anchor move; zeros when there is no feet reference).
  `xy` is unchanged (a side view's roll is already 0.0). `footage.moved_text(n, view)`.

- [ ] **Step 1: Failing frame test** in `tests/body/test_frame.py`

```python
def test_side_view_applies_the_standing_scale_only(self):
    d = degrade.zoom(synth.squat("side"), 1.0, 1.15, SIZE)
    f = fit.estimate_fit(d, SIZE)
    ff = frame.FootFrame(d, SIZE, "side", f["standing_window"], f["px_per_m"], f["scale_from"])
    self.assertFalse(ff.per_frame)
    for t in ff.times:
        self.assertEqual(ff.ratio_at(t), 1.0)
        self.assertEqual(ff.ppm_at(t), f["px_per_m"])
        self.assertEqual(ff.anchor_at(t), ff.standing_anchor)
    self.assertGreater(ff.drift(ff.times[0], ff.times[-1])["scale"], 0.10)   # still measured, so the warning fires
    g2 = fit.estimate_fit(synth.squat("front"), SIZE)
    self.assertTrue(frame.FootFrame(synth.squat("front"), SIZE, "front", g2["standing_window"], g2["px_per_m"], g2["scale_from"]).per_frame)
```
(Use the module's existing names for the standing window key and the frame constructor call as the other tests
in that file do; the values above are the assertions.)

- [ ] **Step 2: Run it: FAIL** (`per_frame` does not exist).

- [ ] **Step 3: `FootFrame.per_frame`** in `frame.py`: set in `__init__` as `view == "front" and scale_from == "feet"`
(False on the no-feet early return too). `ratio_at` returns 1.0 and `ppm_at` returns `self.px_per_m` when not
`per_frame`; `anchor_at` returns `self.standing_anchor` when not `per_frame`. `drift` unchanged. Docstring: the
"side:" line gains "the span and anchor are measured for drift() only; a side view's scale is the standing scale
in every frame and its reads are taken against the standing positions (Josh's ruling 2026-12-13: on his tripod
clip the foot index sinks about 2.5 cm in the image at the bottom of a rep)".

- [ ] **Step 4: Run it: PASS.**

- [ ] **Step 5: Failing read tests** in `tests/body/test_reads.py`

Replace `test_heel_lift_ignores_camera_drift` with:
```python
def test_side_drift_is_warned_not_removed(self):
    d = synth.squat("side"); s = degrade.drift(d, 0.0, 0.03)
    f = fit.estimate_fit(s, SIZE); r = reps.find_reps(s)
    ff = frame.FootFrame(s, SIZE, "side", f["standing_window"], f["px_per_m"], f["scale_from"])
    chk = footage.check(s, SIZE, f["standing_window"], r, "side", f, ff)
    self.assertTrue(any("moved during the set" in w and "side view" in w for w in chk["warnings"]), chk["warnings"])
```
In `test_zoom_and_drift_within_tolerance` delete the two `"side"` lines (the side view is not corrected; comment:
amended 2026-12-13). Add:
```python
def test_side_hip_drop_and_heel_lift_read_against_standing(self):
    d = synth.squat("side", heel_cm=2.0)
    f = fit.estimate_fit(d, SIZE); r = reps.find_reps(d)
    per = card.reads_side(d, f, r, SIZE)
    self.assertAlmostEqual(per[1]["heel_lift"]["left"]["value"], 2.0, delta=0.6)
    self.assertGreater(per[1]["hip_drop"]["value"], 0.3)      # metres; the synth squats well past a foot
```
(Keep `test_hip_drop_falls_back_to_the_hips_when_the_feet_are_cropped` and `test_clean_synth_reads_unchanged_by_the_frame`;
they must still pass.)

- [ ] **Step 6: Run them: the drift test FAILS** (no side text in the warning); the others may pass already.

- [ ] **Step 7: Card and footage**

`_hip_drop(c, lm)`: when `c.frame.per_frame`, the toe anchored height as now (with its Missing fallback); else the
hip midpoint y now minus standing, at `c.ppm_of(lm)`, divided by 100 (the existing fallback expression). Docstring
says which view takes which path and why (Josh's ruling 2026-12-13).
`_heel_lift(c, lm, s)`: when `c.frame.per_frame`, the heel's rise against its own toe as now; else the heel's rise
against its standing position: `R.cm(c.xy(c.s, s + "Heel")[1] - c.xy(lm, s + "Heel")[1], c.ppm_of(lm))`, positive
as the heel rises.
`footage.py`: add
```python
MOVED_SIDE = ("The phone (or the feet) moved during the set by about {n} {inches}. A side view is read against its "
              "standing frame, so its distances are not corrected.")
```
`moved_text(n, view)` picks `MOVED_SIDE` for `view == "side"`, else `MOVED`; `check` passes its view. Docstring at
the top of footage.py: the side moved copy.

- [ ] **Step 8: Run the frame, reads and footage modules: PASS.** Also `test_warnings_use_no_dashes` now covers
`MOVED_SIDE` (it iterates the constants) and `test_moved_by_one_inch_says_inch` still passes.

- [ ] **Step 9: Fixture test** in `tests/body/test_review.py`: `HELD = {("front", "roll5"), ("front", "zoomin")}`
with the comment "the engine corrects these: the reads must hold (the headline only with a clear clean margin);
the side view applies no correction, so side zoomin is warning only (2026-12-13)". Side zoomin's `EXPECT` text stays.

- [ ] **Step 10: Regenerate the ten fixtures** with the scratch regen.py (`--copy`). Expected: the five front
fixtures byte identical; the five side fixtures change in `hip_drop`, `heel_lift` and the other side distance
reads (the 6 % span wobble is no longer applied); the clean side heel lift returns to about 0.1 to 0.2 cm; the
clean side headline stays "Rib cage flares back" (angles are untouched); the side clean "moved about 2 inches"
warning now carries the side copy. If the clean side headline moves, STOP and report the numbers; tune nothing.
`tests/body/test_lesson.py`: update fixture numbers only (the rep 2 heel freeze goes); an assertion that encodes a
rule and still fails is a regression to report. README: the zoomin row ("side warns only"), the HELD list, and a
new section "What moved on the side fixtures (standing frame only)" with the before and after heel lift and hip
drop on the clean side clip.

- [ ] **Step 11: Full Python and Node suites: PASS.**

- [ ] **Step 12: Commit** (two commits)

```bash
git add reel_engine/body/frame.py reel_engine/body/cards/goblet_squat.py reel_engine/body/footage.py tests/body/test_frame.py tests/body/test_reads.py tests/body/test_footage.py
git commit -m "Side view: read against the standing frame; the toe span and anchor feed the moved warning only

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
git add tests/body/fixtures/*.review.json tests/body/fixtures/README.md tests/body/test_review.py tests/body/test_lesson.py
git commit -m "Fixtures: side copies regenerated against the standing frame; side zoomin is warning only

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```
