# Body Engineer side reads and level guard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The side view's moved warning fires only on a real move and drops the two reads it would corrupt, the side heel is read on the foot the camera sees, a staggered front stance no longer levels the frame, and a tilted side phone is named in a warning.

**Architecture:** `reel_engine/body/frame.py`'s `FootFrame` learns four standing facts: the near side and the standing lean (side view), the hip and shoulder line rolls and the stagger guard (front view), plus a 2 to 3 degree ramp in place of the dead zone step. `reel_engine/body/footage.py` gains `moved()`, which for a side view measures drift across standing moments only, and two warnings (`STAGGERED`, `SIDE_TILTED`). The goblet card reads the side heel on the near foot and blanks `hip_drop` and `heel_lift` when the side moved check fired. Pose-level degradations (`tests/body/degrade.py`) grow `wobble`, `offset` and `stagger`. The five side fixtures are regenerated from the session pose caches; the five front fixtures change by one footage key.

**Tech Stack:** Python 3.14 (`/Users/joshgangaware/.local/share/reel-engine/venv/bin/python3.14`, run from the worktree root; the venv's installed reel_engine is stale), unittest. Branch `feature/body-engineer-lesson` (PR #9), worktree `/Users/joshgangaware/Documents/reel-studio-engine/.worktrees/week-6`. Every command below runs from that root. `PY` below means that interpreter.

**Spec:** `docs/superpowers/specs/2026-12-13-body-engineer-side-reads-and-level-guard-design.md`.

## Global Constraints

- Warnings and page text: inches and whole degrees. Metres and centimetres inside the engine.
- No dashes as punctuation in warnings or page copy. No "measured", "inferred", "confirmed" on anything a client sees; warnings never reach the lesson spec or video.
- New thresholds (module constants, Josh's call): `NEAR_VIS_MARGIN = 0.02`, `MOMENT_MIN_FRAMES = 3`, `STAGGER_DEG = 2.0`, `RAMP_FROM_DEG = 2.0`, `SIDE_LEAN_DEG = 4.0`. Unchanged: `DEAD_ZONE_DEG` 3.0, `MOVED_IN` 1.0, `MOVED_SCALE` 0.10, `CLAMP`, `WINDOW_S`, `COVERAGE`, `THRESHOLDS["heel_lift"]` 1.0 cm, `TILT_DEG` 3.0.
- Josh's rulings stand: a side view is never rotated, rescaled or re-anchored; the front view is levelled from the toe line only (the hips and shoulders may veto it, never replace it).
- Front fixtures: identical to HEAD except the new `footage.staggered` key. Any other change stops the build and goes to Josh. Side fixtures are regenerated; the clean side headline stays "Rib cage flares back".
- Fixtures are regenerated, never hand edited. Footage, MP4s, `fit.json`, `*.pose.json` are never committed. The Dropbox folder `~/Library/CloudStorage/Dropbox/Iron Gang Content Engine/9 Body Engineer/Josh 2026-12-10/` is read only.
- Pose `VERSION` stays 4. Review doc `schema` stays 3 (the footage block gains `staggered` and `lean_deg`, loses nothing).
- Both suites stay green: `PY -m unittest discover tests` (321 pass, 17 skipped today) and `export PATH="$HOME/.cache/reel-engine-dev/node/bin:$PATH"; node --import ./tests/anatomy/register.mjs --test tests/anatomy/*.test.mjs` (222 pass; untouched by this plan, run once in Task 6).
- Commits end with `Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>`. Nothing is pushed by a task.

## Review Focus

1. A side clip whose reps run back to back (no standing moment holds 3 frames): `moved` falls back to the whole set and still fires on a real drift (Task 3 test `test_side_moved_falls_back_to_the_whole_set_without_standing_moments`).
2. A side clip where the far foot's visibility matches the near foot's (a wide pose model guess): the near side is picked by depth, and the mirrored synth picks the other side (Task 1 test `test_near_side_ties_go_to_the_smaller_depth`).
3. A front clip with a phone roll and a hiked hip together: one body line disagreeing must not switch the correction off (Task 4 test `test_a_hiked_hip_alone_does_not_trip_the_guard`).
4. A side clip with no reps: `moved` and the lean still run without an exception (Task 3 test `test_side_moved_with_no_reps_reads_the_whole_clip`, Task 5 test `test_side_lean_with_no_reps`).
5. A review doc with `hip_drop` and `heel_lift` None in every rep still produces a suggestion and a lesson plan (Task 3 test `test_a_moved_side_set_still_suggests_and_plans_a_lesson`).

---

### Task 1: The near side and the standing lean (side view) on `FootFrame`

**Files:**
- Modify: `reel_engine/body/frame.py`
- Test: `tests/body/test_frame.py`

**Interfaces:**
- Consumes: `FootFrame(data, size, view, window, px_per_m, scale_from)` as it stands; `frame._seen(lm, name)`; `pose.at(data, t)`.
- Produces: `FootFrame.near_side: "l" | "r" | None` (side view with the feet frame on; None for a front view or when `scale_from != "feet"`). `FootFrame.standing_lean: float | None` degrees: the near side's ankle to hip line off the image vertical over the standing window, median over the frames where both are seen, positive when the hip sits to the image right of the ankle; None for a front view, no near side, or nothing readable. `frame.NEAR_VIS_MARGIN = 0.02`.

- [ ] **Step 1: Write the failing tests** (append to `tests/body/test_frame.py`, class `FootFrameTests`)

```python
    def test_near_side_is_the_side_facing_the_camera(self):
        ff, _ = make(synth.squat("side"), "side")                      # camera on the client's left
        self.assertEqual(ff.near_side, "l")
        ff, _ = make(synth.squat("side", side="right"), "side")
        self.assertEqual(ff.near_side, "r")
        ff, _ = make(synth.squat("front"), "front")
        self.assertIsNone(ff.near_side); self.assertIsNone(ff.standing_lean)

    def test_near_side_follows_visibility_before_depth(self):
        # the left (depth-near) foot dimmed to 0.3 in every frame: the right foot is the one the camera sees
        d = synth.squat("side")
        for fr in d["frames"]:
            if fr:
                for name in ("lHeel", "lFoot", "lAnkle"):
                    fr[name] = (fr[name][0], fr[name][1], 0.3) + tuple(fr[name][3:])
        ff, _ = make(d, "side")
        self.assertEqual(ff.near_side, "r")

    def test_near_side_ties_go_to_the_smaller_depth(self):
        # equal visibility (the synth's 1.0 everywhere): depth decides, and the mirrored synth flips it
        ff, _ = make(synth.squat("side"), "side"); self.assertEqual(ff.near_side, "l")
        ff, _ = make(synth.squat("side", side="right"), "side"); self.assertEqual(ff.near_side, "r")

    def test_standing_lean_is_level_clean_and_reads_a_roll(self):
        ff, _ = make(synth.squat("side"), "side")
        self.assertAlmostEqual(ff.standing_lean, 0.0, delta=1.0)
        ff, _ = make(degrade.roll(synth.squat("side"), 5.0, SIZE), "side")
        self.assertAlmostEqual(abs(ff.standing_lean), 5.0, delta=0.5)

    def test_no_feet_reference_has_no_near_side_or_lean(self):
        d = synth.squat("side"); e = degrade.crop_feet(d, 0.84)
        ff, _ = make(e, "side")
        self.assertIsNone(ff.near_side); self.assertIsNone(ff.standing_lean)
```

- [ ] **Step 2: Run them to see them fail**

Run: `PY -m unittest tests.body.test_frame -k near_side -k standing_lean -k no_feet_reference_has 2>&1 | tail -5`
Expected: FAIL / ERROR with `AttributeError: 'FootFrame' object has no attribute 'near_side'`.

- [ ] **Step 3: Implement**

In `FootFrame.__init__`, after the standing anchor is known (and in the `scale_from != "feet"` early return set both to None): for a side view, over the frames inside `window`, take for each side `s` in `"lr"` the mean visibility of `s + "Heel"`, `s + "Foot"`, `s + "Ankle"` (a landmark absent from a frame counts 0.0; a frame that is None counts 0.0 for all three). `near_side` is the higher; when the two differ by under `NEAR_VIS_MARGIN`, the side whose `s + "Ankle"` has the smaller median z over the same frames (the 4th element where present); when neither side has a z, `"r"`. Then `standing_lean`: over the same frames, for `near_side`, where both `s + "Ankle"` and `s + "Hip"` are `_seen`, `math.degrees(math.atan2((hip.x - ankle.x) * W, -(hip.y - ankle.y) * H))`; the median, else None. A front view sets both None. Update the module docstring's `side:` entry with one sentence each.

- [ ] **Step 4: Run the tests to see them pass**

Run: `PY -m unittest tests.body.test_frame 2>&1 | tail -3`
Expected: `OK`.

- [ ] **Step 5: Commit**

```bash
git add reel_engine/body/frame.py tests/body/test_frame.py
git commit -m "Feet frame: the side view's near side (visibility, then depth) and its standing lean

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

### Task 2: The side heel lift reads the near foot

**Files:**
- Modify: `reel_engine/body/cards/goblet_squat.py`, `tests/body/degrade.py`
- Test: `tests/body/test_reads.py`, `tests/body/test_degrade.py`

**Interfaces:**
- Consumes: `FootFrame.near_side` (Task 1); `Ctx` (`c.frame`, `c.overlap`); `R.Missing`.
- Produces: `Ctx.near` property, `c.frame.near_side`. `degrade.wobble(data, names, cm, seed, px_per_m, size)`: a new data dict where each named landmark's image y is offset by a uniform random amount in [-cm, cm] (centimetres at `px_per_m`, converted to frame fractions with `size[1]`), a fresh draw per frame and landmark from `random.Random(seed)`. In a side view `_heel_lift` raises `R.Missing("far heel")` for the side that is not `c.near`.

- [ ] **Step 1: Write the failing degrade test** (append to the class in `tests/body/test_degrade.py`)

```python
    def test_wobble_moves_only_the_named_landmarks_within_the_band(self):
        d = synth.squat("side"); w = degrade.wobble(d, ("lHeel",), 2.0, 7, 600, SIZE)
        band = 2.0 / 100.0 * 600 / SIZE[1]
        moved = 0
        for a, b in zip(d["frames"], w["frames"]):
            if not a:
                continue
            self.assertEqual(a["rHeel"], b["rHeel"]); self.assertEqual(a["lFoot"], b["lFoot"])
            self.assertLessEqual(abs(b["lHeel"][1] - a["lHeel"][1]), band + 1e-9)
            moved += b["lHeel"][1] != a["lHeel"][1]
        self.assertGreater(moved, len(d["frames"]) // 2)
```

(Use the module's existing `SIZE` and imports; add them if the file lacks them.)

- [ ] **Step 2: Write the failing read tests** (in `tests/body/test_reads.py`, class `FeetFrameReadTests`)

```python
    def test_side_heel_lift_reads_the_near_foot_only(self):
        d = synth.squat("side", heel_cm=2.0)
        f = fit.estimate_fit(d, SIZE); r = reps.find_reps(d)
        per = card.reads_side(d, f, r, SIZE)
        for row in per:
            self.assertAlmostEqual(row["heel_lift"]["left"]["value"], 2.0, delta=0.6)
            self.assertIsNone(row["heel_lift"]["right"]["value"]); self.assertIsNone(row["heel_lift"]["right"]["worst"])
        d = synth.squat("side", heel_cm=2.0, side="right")
        per = card.reads_side(d, fit.estimate_fit(d, SIZE), reps.find_reps(d), SIZE)
        self.assertIsNone(per[1]["heel_lift"]["left"]["value"])
        self.assertAlmostEqual(per[1]["heel_lift"]["right"]["value"], 2.0, delta=0.6)

    def test_a_wobbling_far_heel_does_not_reach_the_read(self):
        d = synth.squat("side", heel_cm=1.0)
        w = degrade.wobble(d, ("rHeel",), 3.0, 3, 600, SIZE)          # the far heel jumps up to 3 cm per frame
        f = fit.estimate_fit(d, SIZE); r = reps.find_reps(d)
        a, b = card.reads_side(d, f, r, SIZE), card.reads_side(w, f, r, SIZE)
        for x, y in zip(a, b):
            self.assertIsNone(y["heel_lift"]["right"]["value"])
            self.assertAlmostEqual(x["heel_lift"]["left"]["value"], y["heel_lift"]["left"]["value"], delta=0.3)
        s = card.summarise(b)
        self.assertIsNone(s["heel_lift"]["right"]["mean"]); self.assertIsNone(s["heel_lift"]["right"]["worst"])
```

Then amend `SignTests.test_side_heel_lift_ignores_a_toe_that_sinks_at_the_bottom`: it asserts both sides not None; make it assert the left (near) side only (`for s in ("left",)`) and add `self.assertIsNone(b["heel_lift"]["right"]["value"])`. Check `test_side_reads_survive_a_hidden_far_leg` and `test_side_reads` for a right-heel assertion and change the same way; leave `test_side_heel_lift_needs_a_standing_feet_reference` (both None) alone.

- [ ] **Step 3: Run them to see them fail**

Run: `PY -m unittest tests.body.test_degrade tests.body.test_reads 2>&1 | tail -5`
Expected: FAIL (`AttributeError: module 'tests.body.degrade' has no attribute 'wobble'`; the right heel reads a number).

- [ ] **Step 4: Implement**

`degrade.wobble` as the interface says (pattern: `_map` with a `random.Random(seed)` drawn inside `fn` for `k in names`). In the card: `Ctx.near` property returning `self.frame.near_side`; in `_heel_lift`'s side branch (`not c.frame.per_frame`), before the `standing_anchor` check, `if c.overlap and s != c.near: raise R.Missing("far heel")`. Update `_heel_lift`'s docstring (one sentence: the side view reads the near foot, the far heel hides behind the near leg and the pose model guesses it).

- [ ] **Step 5: Run the tests to see them pass**

Run: `PY -m unittest tests.body.test_degrade tests.body.test_reads 2>&1 | tail -3`
Expected: `OK`.

- [ ] **Step 6: Commit**

```bash
git add reel_engine/body/cards/goblet_squat.py tests/body/degrade.py tests/body/test_reads.py tests/body/test_degrade.py
git commit -m "Side heel lift reads the near foot only; degrade.wobble

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

### Task 3: The side moved detector and the dropped reads

**Files:**
- Modify: `reel_engine/body/footage.py`, `reel_engine/body/cards/goblet_squat.py`
- Test: `tests/body/test_footage.py`, `tests/body/test_reads.py`

**Interfaces:**
- Consumes: `FootFrame._anchor`, `_span`, `times`, `standing_anchor`, `standing_span`, `px_per_m`, `drift(t0, t1)`; `footage._set_span(data, found_reps)`; `frame.M_TO_IN`.
- Produces: `footage.moved(frame, data, found_reps) -> {"fired": bool, "anchor_in": float, "scale": float}`; `footage.MOMENT_MIN_FRAMES = 3`; `footage.MOVED_SIDE` reworded; `footage.check` reports `anchor_drift_in` and `scale_drift` from `moved`. Card: `SIDE_STANDING_RELATIVE = {"hip_drop", "heel_lift"}`; `Ctx.moved` (bool, cached per set in `c.cache["moved"]`, side view only, from `footage_mod.moved(...)["fired"]`); `_one` returns value, worst (and `worst_t`) None for those reads when `c.moved`.

- [ ] **Step 1: Write the failing footage tests** (in `tests/body/test_footage.py`)

```python
    def test_side_moved_ignores_a_toe_that_sinks_at_the_bottom(self):
        d = synth.squat("side"); r = reps.find_reps(d)
        s = degrade.sink_toes(d, [x["hold"] for x in r], 2.5, 600, SIZE)
        c = run(s, view="side")
        self.assertFalse(any("moved during the set" in w for w in c["warnings"]), c["warnings"])
        self.assertLess(c["anchor_drift_in"], 1.0)

    def test_side_moved_fires_on_a_drift_between_standing_moments(self):
        s = degrade.drift(synth.squat("side"), 0.0, 0.03)
        c = run(s, view="side")
        self.assertTrue(any(w.startswith("The phone (or the feet) moved during the set by about") and
                            "hip drop and heel lift reads are dropped" in w for w in c["warnings"]), c["warnings"])
        self.assertGreater(c["anchor_drift_in"], 1.0)

    def test_side_moved_falls_back_to_the_whole_set_without_standing_moments(self):
        d = synth.squat("side"); r = reps.find_reps(d); w = fit.standing_window(d, r); f = fit.estimate_fit(d, SIZE, window=w)
        ff = frame.FootFrame(d, SIZE, "side", w, f["px_per_m"], f["scale_from"])
        # reps that touch: every gap is empty, so the detector reads the whole set, where the toes sit still
        touching = [dict(x, end=r[i + 1]["start"]) if i + 1 < len(r) else x for i, x in enumerate(r)]
        m = footage.moved(ff, d, touching)
        self.assertFalse(m["fired"])
        s = degrade.drift(d, 0.0, 0.03)
        ff2 = frame.FootFrame(s, SIZE, "side", w, f["px_per_m"], f["scale_from"])
        self.assertTrue(footage.moved(ff2, s, touching)["fired"])

    def test_side_moved_with_no_reps_reads_the_whole_clip(self):
        d = synth.squat("side", reps=0); w = fit.standing_window(d, []); f = fit.estimate_fit(d, SIZE, window=w)
        ff = frame.FootFrame(d, SIZE, "side", w, f["px_per_m"], f["scale_from"])
        self.assertFalse(footage.moved(ff, d, [])["fired"])

    def test_front_moved_is_unchanged(self):
        d = degrade.drift(synth.squat("front"), 0.06, 0.0); r = reps.find_reps(d); w = fit.standing_window(d, r); f = fit.estimate_fit(d, SIZE, window=w)
        ff = frame.FootFrame(d, SIZE, "front", w, f["px_per_m"], f["scale_from"])
        m = footage.moved(ff, d, r); t0, t1 = footage._set_span(d, r); drift = ff.drift(t0, t1)
        self.assertTrue(m["fired"]); self.assertEqual(m["anchor_in"], drift["anchor_in"]); self.assertEqual(m["scale"], drift["scale"])
```

Amend `test_side_moved_copy_quotes_inches` to the new copy: `"The phone (or the feet) moved during the set by about 1 inch. The hip drop and heel lift reads are dropped; angles are kept."` (and keep the `"2 inches"` check). `synth.squat("side", reps=0)` is a 2 s standing clip (30 frames, no reps found).

- [ ] **Step 2: Write the failing read tests** (in `tests/body/test_reads.py`, class `FeetFrameReadTests`)

Replace `test_side_drift_is_warned_not_removed` with:

```python
    def test_side_drift_drops_the_standing_relative_reads_and_keeps_the_angles(self):
        d = synth.squat("side", heel_cm=2.0); s = degrade.drift(d, 0.0, 0.03)
        f = fit.estimate_fit(s, SIZE); r = reps.find_reps(s)
        per = card.reads_side(s, f, r, SIZE)
        for row in per:
            self.assertIsNone(row["hip_drop"]["value"]); self.assertIsNone(row["hip_drop"]["worst"])
            for side in ("left", "right"):
                self.assertIsNone(row["heel_lift"][side]["value"])
            self.assertIsNotNone(row["trunk_angle"]["value"]); self.assertIsNotNone(row["rib_tilt"]["value"])
        clean = card.reads_side(d, fit.estimate_fit(d, SIZE), reps.find_reps(d), SIZE)
        self.assertIsNotNone(clean[1]["hip_drop"]["value"])      # the same set with no drift keeps them

    def test_a_moved_side_set_still_suggests_and_plans_a_lesson(self):
        import json, tempfile
        from pathlib import Path
        from reel_engine.body import review, lesson
        s = degrade.drift(synth.squat("side", heel_cm=2.0), 0.0, 0.03)
        tmp = Path(tempfile.mkdtemp()); clip = tmp / "side.mov"; clip.write_bytes(b"")
        review.run_review([clip], "goblet-squat", "side", tmp / "s", pose_source=lambda p: s, log=lambda *a: None)
        rv = json.loads((tmp / "s" / "side.review.json").read_text())
        self.assertTrue(any("hip drop and heel lift reads are dropped" in w for w in rv["warnings"]), rv["warnings"])
        self.assertTrue(all(row["hip_drop"]["value"] is None for row in rv["reads"]["per_rep"]))
        self.assertIn("pattern", rv["suggestion"])
        fitd = {"height_m": 1.78, "weight_kg": None, "height_typed": False, "px_per_m": {"side": 600}}
        p = lesson.build(rv, fitd, "side.mov", {"name": None, "slow": None, "freezes": 2, "show": "ideal", "size": "1080x1920"})
        self.assertIn("freezes", p)
```

(`lesson.build`'s `fit` argument: copy the shape `tests/body/test_lesson.py` uses in its `FIT`; if `build` rejects a missing key, add it as that file does.)

- [ ] **Step 3: Run them to see them fail**

Run: `PY -m unittest tests.body.test_footage tests.body.test_reads 2>&1 | tail -5`
Expected: FAIL (`AttributeError: module ... has no attribute 'moved'`; the clean side synth with sunk toes warns moved; the drifted set keeps `hip_drop`).

- [ ] **Step 4: Implement `footage.moved`**

```python
def moved(frame, data, found_reps):
    """Did the phone (or the feet) move: {"fired", "anchor_in", "scale"} (spec section 3). Front view: frame.drift over
    the set. Side view with 2 or more reps: the standing moments (the standing window and each gap between reps,
    nothing after the last rep); each moment's median smoothed anchor and span, against standing, over the moments
    holding at least MOMENT_MIN_FRAMES readable anchors; no such moment, or fewer than 2 reps: the whole set."""
```

Standing moments: the gaps `[(found_reps[i]["end"], found_reps[i + 1]["start"]) for i in range(len(found_reps) - 1)]`; the standing window is the reference they are measured against, not a moment of its own (its median is the standing anchor by construction). For each, `ks = [k for k, t in enumerate(frame.times) if t0 - 1e-9 <= t <= t1 + 1e-9 and frame._anchor[k] is not None]`; skip when `len(ks) < MOMENT_MIN_FRAMES`; `anchor_in = max(anchor_in, dist(median anchor, standing_anchor) / px_per_m * M_TO_IN)` (medians per coordinate, as `frame._median_xy`); with the spans of those `ks` that are not None, `scale = max(scale, abs(median span / standing_span - 1))` when `standing_span`. Fired when `anchor_in > MOVED_IN or scale > MOVED_SCALE`. When no gap holds `MOMENT_MIN_FRAMES` readable anchors (fewer than 2 reps, or reps that touch), fall back to `frame.drift` over the set as the front does. When the frame has no standing anchor (feet frame off) everything is 0.0 and not fired. `check` calls `moved` in place of `frame.drift` for the warning, `anchor_drift_in` and `scale_drift` (the `span_in` quote keeps using `m["scale"]`). Reword `MOVED_SIDE` as the spec says.

- [ ] **Step 5: Implement the drop in the card**

Import `footage as footage_mod` beside `fit_mod`. `SIDE_STANDING_RELATIVE = {"hip_drop", "heel_lift"}` next to `HOLD_ONLY` with a one line comment. `Ctx.moved` property: `if "moved" not in self.cache: self.cache["moved"] = bool(self.overlap and footage_mod.moved(self.frame, self.data, self.found_reps)["fired"])`. In `_one`, at the top: `if rid in SIDE_STANDING_RELATIVE and c.moved: return {"value": None, "worst": None, "worst_t": None, "unit": spec["unit"], "tag": spec["tag"], "at": "bottom"}` (hold the same keys the normal path returns for these two reads; neither is in `FORWARD_WORST`).

- [ ] **Step 6: Run the tests to see them pass, then the whole suite**

Run: `PY -m unittest tests.body.test_footage tests.body.test_reads 2>&1 | tail -3`, then `PY -m unittest discover tests 2>&1 | grep -E "^(Ran |OK|FAILED)"`
Expected: `OK` both. The fixture tests in `test_review.py` are not touched until Task 6 and still pass here (the fixtures on disk still carry the old copy and the old reads; they are only read).

- [ ] **Step 7: Commit**

```bash
git add reel_engine/body/footage.py reel_engine/body/cards/goblet_squat.py tests/body/test_footage.py tests/body/test_reads.py
git commit -m "Side moved: measured across standing moments; hip drop and heel lift dropped when it fires

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

### Task 4: The front level guard and the ramp

**Files:**
- Modify: `reel_engine/body/frame.py`, `reel_engine/body/footage.py`, `tests/body/degrade.py`
- Test: `tests/body/test_frame.py`, `tests/body/test_footage.py`, `tests/body/test_degrade.py`

**Interfaces:**
- Consumes: `FootFrame.standing_roll`, `corrected`, `roll_at`, `xy`; `frame._fold`; `footage.check`.
- Produces: `frame.RAMP_FROM_DEG = 2.0`, `frame.STAGGER_DEG = 2.0`; `FootFrame.standing_hip_roll`, `standing_shoulder_roll` (degrees or None; front view only), `FootFrame.staggered: bool`, `FootFrame.applied_roll() -> float` (the degrees `roll_at` and `xy` undo: 0.0 under `RAMP_FROM_DEG` or when staggered, the full standing roll at or past `DEAD_ZONE_DEG`, a linear ramp between). `corrected` is True when `applied_roll() != 0.0`. `footage.STAGGERED` warning; `check` returns `"staggered": bool`. `degrade.stagger(data, side, inches, px_per_m, size, look_down=0.3)` and `degrade.offset(data, names, cm, px_per_m, size)`.

- [ ] **Step 1: Write the failing degrade tests** (append to `tests/body/test_degrade.py`)

```python
    def test_offset_moves_the_named_landmarks_down_by_cm(self):
        d = synth.squat("front"); o = degrade.offset(d, ("lHip",), 1.1, 600, SIZE)
        dy = 1.1 / 100.0 * 600 / SIZE[1]
        for a, b in zip(d["frames"], o["frames"]):
            if a:
                self.assertAlmostEqual(b["lHip"][1] - a["lHip"][1], dy, places=9); self.assertEqual(a["rHip"], b["rHip"])

    def test_stagger_lowers_one_foot_and_nothing_else(self):
        d = synth.squat("front"); s = degrade.stagger(d, "l", 4.0, 600, SIZE)
        dy = 4.0 * 0.3 / 39.3701 * 600 / SIZE[1]
        for a, b in zip(d["frames"], s["frames"]):
            if a:
                for name in ("lHeel", "lFoot", "lAnkle"):
                    self.assertAlmostEqual(b[name][1] - a[name][1], dy, places=9)
                for name in ("rFoot", "lHip", "lShoulder", "lKnee"):
                    self.assertEqual(a[name], b[name])
```

- [ ] **Step 2: Write the failing frame tests** (append to `tests/body/test_frame.py`, class `FootFrameTests`)

```python
    def test_ramp_between_two_and_three_degrees(self):
        for deg, want in ((1.9, 0.0), (2.5, 1.25), (3.0, 3.0), (6.0, 6.0)):
            ff, r = make(degrade.roll(synth.squat("front"), deg, SIZE), "front")
            self.assertAlmostEqual(abs(ff.applied_roll()), want, delta=0.3, msg=deg)
            self.assertEqual(ff.corrected, want > 0, msg=deg)
            self.assertEqual(ff.roll_at(r[0]["start"]), ff.applied_roll())

    def test_a_staggered_stance_is_not_levelled(self):
        ff, _ = make(degrade.stagger(synth.squat("front"), "l", 4.0, 600, SIZE), "front")
        self.assertGreater(abs(ff.standing_roll), frame.DEAD_ZONE_DEG)      # the toe line alone says tilted
        self.assertTrue(ff.staggered); self.assertFalse(ff.corrected); self.assertEqual(ff.applied_roll(), 0.0)
        self.assertAlmostEqual(ff.standing_hip_roll, 0.0, delta=0.5); self.assertAlmostEqual(ff.standing_shoulder_roll, 0.0, delta=0.5)
        ff, _ = make(degrade.stagger(synth.squat("front"), "l", 1.0, 600, SIZE), "front")
        self.assertFalse(ff.staggered); self.assertFalse(ff.corrected)      # under the ramp: nothing

    def test_a_rolled_phone_still_corrects_with_the_guard_in_place(self):
        ff, _ = make(degrade.roll(synth.squat("front"), 5.0, SIZE), "front")
        self.assertFalse(ff.staggered); self.assertTrue(ff.corrected)
        self.assertAlmostEqual(abs(ff.standing_hip_roll), 5.0, delta=0.5); self.assertAlmostEqual(abs(ff.standing_shoulder_roll), 5.0, delta=0.5)

    def test_a_hiked_hip_alone_does_not_trip_the_guard(self):
        d = degrade.offset(degrade.roll(synth.squat("front"), 5.0, SIZE), ("lHip",), 1.1, 600, SIZE)   # about 3 deg of hip line
        ff, _ = make(d, "front")
        self.assertFalse(ff.staggered); self.assertTrue(ff.corrected)

    def test_side_view_is_never_staggered(self):
        ff, _ = make(degrade.stagger(synth.squat("side"), "l", 4.0, 600, SIZE), "side")
        self.assertFalse(ff.staggered); self.assertIsNone(ff.standing_hip_roll)
```

- [ ] **Step 3: Write the failing footage tests** (in `tests/body/test_footage.py`)

```python
    def test_staggered_stance_warns_and_is_not_corrected(self):
        c = run(degrade.stagger(synth.squat("front"), "l", 4.0, 600, SIZE))
        self.assertTrue(c["staggered"])
        self.assertIn(footage.STAGGERED, c["warnings"])
        self.assertFalse(any(w.startswith("Phone tilted") for w in c["warnings"]), c["warnings"])
        self.assertGreater(abs(c["roll_deg"]), 3)                        # the toe line as read, still reported
        self.assertFalse(run(synth.squat("front"))["staggered"])
```

Add `"staggered"` to the key list in `tests/body/test_review.py::test_review_doc_carries_footage_and_schema_3` (the front review carries it False).

- [ ] **Step 4: Run them to see them fail**

Run: `PY -m unittest tests.body.test_degrade tests.body.test_frame tests.body.test_footage tests.body.test_review 2>&1 | tail -5`
Expected: FAIL / ERROR (`no attribute 'stagger'`, `'offset'`, `'applied_roll'`, `'staggered'`).

- [ ] **Step 5: Implement the degradations**

`offset`: `_map` adding `cm / 100 * px_per_m / size[1]` to the y of landmarks in `names`. `stagger`: `offset` on `(side + "Heel", side + "Foot", side + "Ankle")` with `cm = inches * look_down * 2.54`.

- [ ] **Step 6: Implement the guard and the ramp in `frame.py`**

Constants `RAMP_FROM_DEG = 2.0` and `STAGGER_DEG = 2.0` beside `DEAD_ZONE_DEG`, each with a one line comment. In `__init__` for a front view with the feet frame on: over the standing window's frames, the hip line angle (`_fold(degrees(atan2(lHip.y - rHip.y, lHip.x - rHip.x)))` in pixels, both `_seen`) and the shoulder line angle, medians, else None (`standing_hip_roll`, `standing_shoulder_roll`; None for a side view or feet frame off). `staggered = view == "front" and abs(standing_roll) >= RAMP_FROM_DEG and standing_hip_roll is not None and standing_shoulder_roll is not None and abs(standing_roll - standing_hip_roll) > STAGGER_DEG and abs(standing_roll - standing_shoulder_roll) > STAGGER_DEG`. `applied_roll()` as the interface says (the module's angle folding means `standing_roll` and the body lines are all in (-90, 90], so plain differences are right for the angles in play). `corrected = view == "front" and applied_roll() != 0.0`. `roll_at` returns `applied_roll()`; `xy` rotates by `applied_roll()` in place of `standing_roll if corrected`. `drift()` keeps comparing the per-frame toe line against `standing_roll` (unchanged). Module docstring: replace the dead zone sentence with the ramp and add the guard in two sentences.

- [ ] **Step 7: Implement the warning in `footage.py`**

```python
STAGGERED = ("One foot is ahead of the other while standing, so the phone's level could not be read from the "
             "feet. Angles are not corrected. Line the toes up before the set.")
```

In `check`: `if frame.staggered: warnings.append(STAGGERED)` in place of the two tilt checks (`elif` chain: staggered first, then tilted a lot, then tilted); return `"staggered": bool(frame.staggered)`. Module docstring: one line for `staggered`.

- [ ] **Step 8: Run the tests to see them pass, then the whole suite**

Run: `PY -m unittest tests.body.test_degrade tests.body.test_frame tests.body.test_footage tests.body.test_review 2>&1 | tail -3`, then `PY -m unittest discover tests 2>&1 | grep -E "^(Ran |OK|FAILED)"`
Expected: `OK`. `test_warnings_use_no_dashes` covers `STAGGERED` on its own (it iterates the module's constants; it also asserts at least 9 templates, still true).

- [ ] **Step 9: Commit**

```bash
git add reel_engine/body/frame.py reel_engine/body/footage.py tests/body/degrade.py tests/body/test_frame.py tests/body/test_footage.py tests/body/test_degrade.py tests/body/test_review.py
git commit -m "Front level guard: a toe line the hips and shoulders both disagree with is not applied; dead zone becomes a 2 to 3 degree ramp

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

### Task 5: The side tilt warning

**Files:**
- Modify: `reel_engine/body/footage.py`
- Test: `tests/body/test_footage.py`

**Interfaces:**
- Consumes: `FootFrame.standing_lean` (Task 1).
- Produces: `footage.SIDE_LEAN_DEG = 4.0`, `footage.SIDE_TILTED`; `check` returns `"lean_deg": int | None` (whole degrees of the signed lean; None when unreadable or a front view) and warns `SIDE_TILTED` for a side view when `abs(standing_lean) > SIDE_LEAN_DEG`.

- [ ] **Step 1: Write the failing tests** (in `tests/body/test_footage.py`)

```python
    def test_side_tilt_warns_from_the_standing_lean(self):
        c = run(degrade.roll(synth.squat("side"), 5.0, SIZE), view="side")
        self.assertEqual(c["roll_deg"], 0)
        self.assertEqual(abs(c["lean_deg"]), 5)
        self.assertIn(footage.SIDE_TILTED.format(n=5), c["warnings"])
        self.assertFalse(any(w.startswith("Phone tilted") for w in c["warnings"]), c["warnings"])
        clean = run(synth.squat("side"), view="side")
        self.assertFalse(any("tilted" in w for w in clean["warnings"]), clean["warnings"]); self.assertEqual(clean["lean_deg"], 0)
        self.assertIsNone(run(synth.squat("front"))["lean_deg"])

    def test_side_lean_with_no_reps(self):
        d = synth.squat("side", reps=0); w = fit.standing_window(d, []); f = fit.estimate_fit(d, SIZE, window=w)
        ff = frame.FootFrame(d, SIZE, "side", w, f["px_per_m"], f["scale_from"])
        c = footage.check(d, SIZE, w, [], "side", f, ff)
        self.assertIn("lean_deg", c)
```

Amend `test_side_view_has_no_tilt_warning` (a 5 degree side roll): keep its `roll_deg == 0` and "no front tilt copy" asserts and add `self.assertTrue(any(w.startswith("The phone may be tilted") for w in c["warnings"]))`. Add `"lean_deg"` to the key list in `tests/body/test_review.py::test_review_doc_carries_footage_and_schema_3`.

- [ ] **Step 2: Run them to see them fail**

Run: `PY -m unittest tests.body.test_footage tests.body.test_review 2>&1 | tail -5`
Expected: FAIL (`KeyError: 'lean_deg'`, `no attribute 'SIDE_TILTED'`).

- [ ] **Step 3: Implement**

```python
SIDE_LEAN_DEG = 4.0          # side view: the near side's standing ankle to hip line past this many degrees off vertical
SIDE_TILTED = ("The phone may be tilted about {n} degrees (or the body leans while standing). A side view's angles "
               "are not corrected; level the phone next time.")
```

In `check`: `lean = frame.standing_lean`; for `view == "side"` and `lean is not None and abs(lean) > SIDE_LEAN_DEG`, append `SIDE_TILTED.format(n=round(abs(lean)))` where the front tilt warnings sit in the order; return `"lean_deg": None if lean is None else int(round(lean))`. Module docstring: one line for `lean_deg`.

- [ ] **Step 4: Run the tests to see them pass**

Run: `PY -m unittest tests.body.test_footage tests.body.test_review 2>&1 | tail -3`
Expected: `OK`.

- [ ] **Step 5: Commit**

```bash
git add reel_engine/body/footage.py tests/body/test_footage.py tests/body/test_review.py
git commit -m "Side tilt warning from the near side's standing lean, no correction

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

### Task 6: Fixtures regenerated, fixture tests and README

**Files:**
- Modify: `tests/body/fixtures/goblet-side*.review.json` (five), `tests/body/fixtures/goblet-front*.review.json` (five: the `footage.staggered` key only), `tests/body/fixtures/README.md`
- Test: `tests/body/test_review.py`, `tests/body/test_lesson.py`

**Interfaces:**
- Consumes: Tasks 1 to 5. The session pose caches at `/private/tmp/claude-501/s/416395885302/scratchpad/be-fixtures/<kind>/goblet-<view>.pose.json` (kinds `clean`, `roll5`, `zoomin`, `feetcut`, `far`) and the scratch script `/private/tmp/claude-501/s/416395885302/scratchpad/be-fixtures/regen.py` (`PY regen.py <outdir> --copy` from the worktree root re-reviews all ten and copies the review files into `tests/body/fixtures/`). Should the scratch folder be gone, stop and report BLOCKED: the fixtures need the footage (README "Regenerating").
- Produces: regenerated fixtures and the README section "What moved on the side fixtures (near foot, standing moments)".

- [ ] **Step 1: Snapshot the front fixtures for the diff**

```bash
mkdir -p /private/tmp/claude-501/s/416395885302/scratchpad/be-fixtures/t9-before && cp tests/body/fixtures/*.review.json /private/tmp/claude-501/s/416395885302/scratchpad/be-fixtures/t9-before/
```

- [ ] **Step 2: Write the failing fixture tests** (in `tests/body/test_review.py`, class with `FIXTURES`)

```python
    def test_side_zoomin_drops_the_standing_relative_reads_and_the_others_keep_them(self):
        for kind, kept in (("zoomin", False), ("roll5", True), ("far", True), ("", True)):
            name = f"goblet-side-{kind}.review.json" if kind else "goblet-side.review.json"
            rv = json.loads((self.FIXTURES / name).read_text())
            with self.subTest(fixture=name):
                for row in rv["reads"]["per_rep"]:
                    self.assertEqual(row["hip_drop"]["value"] is not None, kept)
                    self.assertEqual(row["heel_lift"]["right"]["value"] is not None, kept)   # the near foot (camera on Josh's right)
                    self.assertIsNone(row["heel_lift"]["left"]["value"])                    # the far foot is never read
                self.assertEqual(any("moved during the set" in w for w in rv["warnings"]), not kept, rv["warnings"])

    def test_clean_side_fixture_has_no_warnings_and_roll5_warns_a_side_tilt(self):
        clean = json.loads((self.FIXTURES / "goblet-side.review.json").read_text())
        self.assertEqual(clean["footage"]["warnings"], [])
        roll5 = json.loads((self.FIXTURES / "goblet-side-roll5.review.json").read_text())
        self.assertTrue(any(w.startswith("The phone may be tilted about") for w in roll5["warnings"]), roll5["warnings"])
        for kind in ("", "-zoomin", "-far", "-feetcut"):
            rv = json.loads((self.FIXTURES / f"goblet-side{kind}.review.json").read_text())
            self.assertFalse(any("may be tilted" in w for w in rv["warnings"]), (kind, rv["warnings"]))
```

Amend `test_side_fixtures_never_warn_tilt` to check `w.startswith("Phone tilted about")` (the front copy) rather than `"Phone tilted" in w`, with a comment that the side copy is "The phone may be tilted". In `EXPECT`, `"zoomin": "moved during the set"` still matches the new side copy. `test_degraded_fixtures_warn_and_the_corrected_ones_hold` keeps its `("side", "roll5")` branch (no front tilt copy) and its HELD set.

- [ ] **Step 3: Run them to see them fail**

Run: `PY -m unittest tests.body.test_review 2>&1 | tail -5`
Expected: FAIL (the clean side fixture on disk still warns moved and reads the left heel).

- [ ] **Step 4: Regenerate**

```bash
PY /private/tmp/claude-501/s/416395885302/scratchpad/be-fixtures/regen.py /private/tmp/claude-501/s/416395885302/scratchpad/be-fixtures/regen-t9 --copy
```

Then the front diff, which must print nothing:

```bash
for v in "" -roll5 -zoomin -feetcut -far; do f=goblet-front$v.review.json; diff <(PY -c "import json,sys;d=json.load(open(sys.argv[1]));d['footage'].pop('staggered',None);d['footage'].pop('lean_deg',None);print(json.dumps(d,sort_keys=True))" /private/tmp/claude-501/s/416395885302/scratchpad/be-fixtures/t9-before/$f) <(PY -c "import json,sys;d=json.load(open(sys.argv[1]));d['footage'].pop('staggered',None);d['footage'].pop('lean_deg',None);print(json.dumps(d,sort_keys=True))" tests/body/fixtures/$f) && echo "same $f"; done
```

Expected: five `same` lines. Any other output: stop, record the diff in the ledger and report BLOCKED (a front read moved). Then confirm the side headlines: `PY -c "import json;[print(k, json.load(open(f'tests/body/fixtures/goblet-side{k}.review.json'))['suggestion']['pattern']) for k in ('', '-roll5', '-zoomin', '-far', '-feetcut')]"`; the clean one must print `Rib cage flares back`.

- [ ] **Step 5: Run the fixture and lesson tests**

Run: `PY -m unittest tests.body.test_review tests.body.test_lesson 2>&1 | tail -8`
Expected: `test_review` OK. `test_lesson` may fail where it pins the clean side fixture's freezes (`["rib_tilt", "heel_lift"]`: the left heel's 3.75 cm worst is gone and the right heel's 0.59 cm is under the 1 cm band, so the heel freeze likely goes); update those expectations to what the regenerated fixture gives, with a comment naming this change, and nothing else in that file. Record each changed expectation in the ledger.

- [ ] **Step 6: Write the README section and update its header**

Append to `tests/body/fixtures/README.md` a section `## What moved on the side fixtures (near foot, standing moments)` stating: the date; the four rulings this plan implements (one line each); a table of the clean side clip before and after for `heel_lift` left and right (mean, worst), `hip_drop`, the warnings list, `footage.anchor_drift_in` and `lean_deg`; one line per degraded side copy (roll5 gains the side tilt warning "about 6 degrees" and loses moved; far loses moved; zoomin keeps moved and drops `hip_drop` and `heel_lift`, with its ranking and studio `uDepthMax` as they come out; feetcut unchanged beyond the two new keys); and the front five: `footage.staggered` false added, nothing else. Add one sentence to the header paragraph pointing at the section. Numbers come from diffing `t9-before/` against the new files (`PY` one liners); no number is typed from memory.

- [ ] **Step 7: Run both suites**

Run: `PY -m unittest discover tests 2>&1 | grep -E "^(Ran |OK|FAILED)"` and `export PATH="$HOME/.cache/reel-engine-dev/node/bin:$PATH"; node --import ./tests/anatomy/register.mjs --test tests/anatomy/*.test.mjs 2>&1 | grep -E "^# (pass|fail)"`
Expected: Python `OK` (more than 321 tests), Node `# pass 222`, `# fail 0`.

- [ ] **Step 8: Commit**

```bash
git add tests/body/fixtures tests/body/test_review.py tests/body/test_lesson.py
git commit -m "Fixtures: side copies regenerated (near foot, standing-moment drift, side tilt warning); front copies gain footage.staggered only

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```
