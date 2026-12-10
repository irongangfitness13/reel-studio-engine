# Human Body Engineer Phase 1 (goblet squat end to end) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Review a client's goblet squat video (front or side) from the command line and in a browser page: skeleton
and tagged readouts on the video, a suggested pattern, an Anatomy Studio Ideal fitted to the client's body and camera
that arrives after the clean reps, and exports for the client (review MP4) and for reels (alpha frames).

**Architecture:** The Python engine does the heavy work (`reel_engine/body/`): track, fit the client's body, find
reps, compute the card's reads, suggest a pattern, write `fit.json` + `review.json`, and render a review MP4. A static
browser page (`tools/body-engineer/`) loads the video and those files, draws the skeleton, and renders the Studio's
whole-body figure as the Ideal (fitted, camera-matched, phase-locked, aligned over the client's pelvis). Anatomy
Studio gains fit-to-client lengths, an external force, and a Goblet position. Exercise cards are data modules the
engine and the page both read from.

**Tech Stack:** Python 3.10+ (the engine's venv at `~/.local/share/reel-engine/venv`, mediapipe 1.2.3, Pillow,
numpy, ffmpeg via imageio-ffmpeg); static ES-module page with Three.js 0.170.0, lil-gui 0.19.2, JSZip 3.10.1 from
jsDelivr (same importmap as Anatomy Studio); Node 22 `node --test` for the JS model tests (three installed at
`~/.cache/reel-engine-dev/node`); Python `unittest` for the engine.

**Spec:** `docs/superpowers/specs/2026-12-09-body-engineer-design.md` and
`docs/superpowers/specs/2026-12-09-body-engineer-exercise-cards.md` (card 1, goblet squat, is this phase). Read both
first; the plan argues from them.

## Global Constraints

- Repository: `/Users/joshgangaware/Documents/reel-studio-engine`. Branch `feature/body-engineer-phase1`, created from
  `origin/feature/anatomy-week-6-hip-abduction-single-leg` (the newest weekly branch, version 1.11.0). PR targets that
  branch. Never push to `main`, never merge.
- Version **1.12.0** in both `pyproject.toml` and `reel_engine/__init__.py` (they must match). If a weekly PR has taken
  1.12.0 by the time the PR opens, take the next free minor. CHANGELOG entry and README updates ship with the PR.
- `/Users/joshgangaware/Documents/reel-studio` (the web app) is not touched.
- Anatomy Studio with the default fit calculates **exactly** as 1.11.0: `tests/anatomy/*.test.mjs` fixtures must pass
  unchanged. Only new hash keys; existing keys keep their meaning.
- Studio loads stay relative (0..1.2); Ideal reads ≤ .35 in the Goblet position at `uLoad` ≤ 0.3, every phase.
- Every read carries a tag from `{"measured", "inferred", "eye"}`. Inferred and eye reads are never drawn as bare numbers
  (page and MP4 show the tag beside them). No wording that diagnoses: "a sign to look at", never a condition.
- World axes as the Studio: +x subject's left, +y up, +z forward, metres, degrees.
- Pose data stays MediaPipe at 15 samples/s on 640 px frames; the cache stays `~/.cache/reel-engine/pose-*.json`.
- No build step for the page; serve with `python3 -m http.server 8792 --bind 127.0.0.1 --directory tools/body-engineer`
  (the page imports `../anatomy-studio/...`, so serve the parent `tools/` folder: see Task 14).
- Commits end with `Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>`.
- Review MP4: H.264, 30 fps, no audio, the source video's orientation. Layout `over` keeps the source size;
  layout `beside` (the default for landscape sources) adds the Ideal pane to the right at the source height.
- Test footage: unit tests use synthetic pose data (Task 2). Real footage (two goblet squat sets, front and side, phone
  at hip height, whole body in frame) comes from the coach and is used only in the browser check (Task 18) and the
  optional `REEL_ENGINE_E2E=1` test; its path comes from `BODY_ENGINEER_FOOTAGE`.

## Review Focus

1. **A video where the person walks in, sets up, squats, and walks out.** Reps are found only in the squatting
   stretch; the fit uses the standing frames just before rep 1, not the walk. → Task 4 test `test_fit_uses_standing_frames_before_rep_one`.
2. **Footage filmed from 40 degrees when the card asked for front.** The review still runs, `camera.warnings` names
   the mismatch, and the page shows the warning before any number. → Task 4 test `test_view_check_warns_off_axis`,
   Task 7 test `test_review_json_carries_camera_warnings`.
3. **A 3-rep set with clean reps 3.** No live overlay rep exists; the schedule replays the set with the overlay. → Task 8
   test `test_schedule_short_set_replays`, Task 14 test `shortSetReplays`.
4. **A client with a known ankle restriction.** Setting "ankle blocked" on the page changes the Ideal (shins stay more
   upright, more trunk lean) without reporting it as a fault. → Task 16 test `restrictionMovesIdealNotDifferences`.
5. **A side view from the subject's right instead of their left.** The camera estimate carries the signed yaw and the
   Ideal is rendered from that side, not mirrored. → Task 4 test `test_side_view_detects_which_side`, Task 15 test
   `cameraFromFitRightSide`.

---

## File Structure

```
reel_engine/body/__init__.py           package marker, SCHEMA_VERSION = 1
reel_engine/body/cards/__init__.py     CARDS registry, get_card(id)
reel_engine/body/cards/goblet_squat.py card 1: views, film text, reads (functions), patterns + rules, studio mapping
reel_engine/body/geometry.py           landmark helpers: angle_deg, px_dist, midpoint, head_top (shared by fit/reads)
reel_engine/body/fit.py                estimate_fit, estimate_camera, view_check
reel_engine/body/suggest.py            rank patterns from a summary, studio settings, depth mapping
reel_engine/body/schedule.py           overlay_schedule (clean reps / replay / live)
reel_engine/body/review.py             run_review: session folder, fit.json, <stem>.review.json
reel_engine/body/draw.py               skeleton + key reads onto RGBA frames (Pillow)
reel_engine/body/render.py             render_review: layers + ffmpeg -> review MP4; compose overlay zip
reel_engine/reps.py                    MODIFY: signals, phase_at (hip default unchanged)
reel_engine/pose.py                    MODIFY: KEEP + hands, VERSION 3
reel_engine/cli.py                     MODIFY: `review` subcommand

tests/body/__init__.py
tests/body/synth.py                    synthetic pose sequences (front/side squat with faults)
tests/body/test_cards.py  test_reps.py  test_fit.py  test_reads.py  test_suggest.py  test_schedule.py
tests/body/test_review.py  test_render.py

tools/anatomy-studio/core/fit.js       STANDARD fit, applyFit(fit), fitFromJson(json)
tools/anatomy-studio/core/force.js     external force: {point, dir, frac}; combinedCom
tools/anatomy-studio/core/stage.js     createStage(el, {width, height}) + MAT/capsule/sphere (moved from scene.js)
tools/anatomy-studio/core/scene.js     MODIFY: singletons from createStage(#view); re-exports MAT/capsule/sphere
tools/anatomy-studio/lower/model.js    MODIFY: `let` lengths + setLowerLengths; p.external in solve
tools/anatomy-studio/upper/skeleton.js MODIFY: UA lengths settable via setArmLengths
tools/anatomy-studio/upper/model.js    MODIFY: Goblet position (solveGoblet), uLoad, uDepthMax
tools/anatomy-studio/upper/rig.js      MODIFY: draws the goblet load at the hands
tools/anatomy-studio/upper/region.js   MODIFY: Goblet in positions, GUI, cams, compare gap, story
tests/anatomy/fit.test.mjs  force.test.mjs  goblet.test.mjs (+ upper-region additions)

tools/body-engineer/index.html         layout: video pane, 3D pane, panel, timeline; importmap
tools/body-engineer/main.js            wiring: load files, state, frame loop, exports, window.__engineer
tools/body-engineer/review.js          read fit.json/review.json (validate SCHEMA_VERSION), video drop
tools/body-engineer/skeleton.js        draw skeleton + joint reads on a 2D canvas (pure draw(ctx, lm, reads, opts))
tools/body-engineer/schedule.js        overlaySchedule (JS port, same cases as Python)
tools/body-engineer/phase.js           phaseAt(rep, t) (JS port)
tools/body-engineer/camera.js          cameraFromFit (pure: three only, no stage)
tools/body-engineer/ideal.js           Ideal figure: stage, UpperRig, applyFit, update(phase), overlay alignment
tools/body-engineer/align.js           similarity(aFrom, bFrom, aTo, bTo) for overlay alignment
tools/body-engineer/diff.js            differences(thresholds, clientReads, idealReads)
tools/body-engineer/panel.js           readouts with tags, pattern + sliders, restrictions, warnings
tools/body-engineer/export.js          overlay frames zip (+ manifest.json), Studio alpha frames
tools/body-engineer/README.md
tests/anatomy/engineer-*.test.mjs      schedule, phase, align, diff, cameraFromFit
```

---

### Task 1: Branch, version, card registry and the goblet squat card header

**Files:**
- Modify: `pyproject.toml` (version), `reel_engine/__init__.py` (version), `CHANGELOG.md` (new `## 1.12.0 (unreleased)` section)
- Create: `reel_engine/body/__init__.py`, `reel_engine/body/cards/__init__.py`, `reel_engine/body/cards/goblet_squat.py`
- Test: `tests/body/__init__.py`, `tests/body/test_cards.py`

**Interfaces:**
- Produces: `reel_engine.body.SCHEMA_VERSION = 1`; `reel_engine.body.cards.get_card(card_id: str) -> Card`;
  `CARDS: dict[str, Card]`. `Card` is a module with: `ID = "goblet-squat"`, `NAME = "Goblet squat"`,
  `VIEWS: dict[str, View]` with keys `"front"`, `"side"`; `View = {"film": str, "reads": list[ReadSpec], "rep_signal": str}`;
  `ReadSpec = {"id": str, "label": str, "unit": str, "tag": "measured"|"inferred"|"eye", "per_side": bool}`;
  `PATTERNS: list[str]` = `["Ideal", "Knees caving", "Knees shoved out", "Weight on the toes", "Weak glute medius"]`
  (the Studio's Lower preset names, in that order); `LOAD = {"kind": "goblet", "entry": "kg"}`; `STUDIO = {"uPosition": "Goblet"}`.
  Read functions (`reads_front`, `reads_side`) and `RULES` come in Tasks 5 and 6.

- [ ] **Step 1: Create the branch and bump the version**

```bash
cd /Users/joshgangaware/Documents/reel-studio-engine
git fetch origin
git checkout -b feature/body-engineer-phase1 origin/feature/anatomy-week-6-hip-abduction-single-leg
sed -i '' 's/^version = "1.11.0"/version = "1.12.0"/' pyproject.toml
sed -i '' 's/__version__ = "1.11.0"/__version__ = "1.12.0"/' reel_engine/__init__.py
```
Add to the top of `CHANGELOG.md` (under `# Changelog`): `## 1.12.0 (unreleased)` with one line: "Human Body Engineer phase 1 (goblet squat): see tools/body-engineer/README.md." (expanded in Task 17).

- [ ] **Step 2: Write the failing tests**

```python
# tests/body/test_cards.py
import unittest
from reel_engine.body import SCHEMA_VERSION
from reel_engine.body.cards import CARDS, get_card

class CardTests(unittest.TestCase):
    def test_schema_version(self):
        self.assertEqual(SCHEMA_VERSION, 1)

    def test_goblet_card_views(self):
        card = get_card("goblet-squat")
        self.assertEqual(card.NAME, "Goblet squat")
        self.assertEqual(set(card.VIEWS), {"front", "side"})
        for v in card.VIEWS.values():
            self.assertIn("phone at hip height", v["film"])
            self.assertEqual(v["rep_signal"], "hip_height")
            self.assertTrue(v["reads"])
            for r in v["reads"]:
                self.assertIn(r["tag"], ("measured", "inferred", "eye"))
                self.assertTrue(r["id"] and r["label"] and "unit" in r)

    def test_goblet_read_ids(self):
        card = get_card("goblet-squat")
        front = {r["id"] for r in card.VIEWS["front"]["reads"]}
        side = {r["id"] for r in card.VIEWS["side"]["reads"]}
        self.assertEqual(front, {"knee_vs_toe_line", "pelvis_drop", "lateral_shift", "stance_half", "toe_out",
                                 "pronation", "load_drift"})
        self.assertEqual(side, {"hip_drop", "hip_below_knee", "trunk_angle", "shin_angle", "trunk_minus_shin",
                                "load_over_midfoot", "heel_lift", "knee_travel", "bottom_tuck"})
        tags = {r["id"]: r["tag"] for v in card.VIEWS.values() for r in v["reads"]}
        self.assertEqual(tags["pronation"], "inferred"); self.assertEqual(tags["knee_travel"], "inferred")
        self.assertEqual(tags["bottom_tuck"], "inferred"); self.assertEqual(tags["knee_vs_toe_line"], "measured")
        per_side = {r["id"] for v in card.VIEWS.values() for r in v["reads"] if r["per_side"]}
        self.assertEqual(per_side, {"knee_vs_toe_line", "pronation", "heel_lift"})

    def test_patterns_are_the_studio_lower_presets(self):
        self.assertEqual(get_card("goblet-squat").PATTERNS,
                         ["Ideal", "Knees caving", "Knees shoved out", "Weight on the toes", "Weak glute medius"])
        self.assertEqual(get_card("goblet-squat").STUDIO["uPosition"], "Goblet")

    def test_unknown_card(self):
        with self.assertRaises(KeyError):
            get_card("leg-press")
        self.assertEqual(list(CARDS), ["goblet-squat"])
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `cd /Users/joshgangaware/Documents/reel-studio-engine && python3 -m unittest tests.body.test_cards -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'reel_engine.body'`

- [ ] **Step 4: Implement the package and the card header**

`reel_engine/body/__init__.py`: `SCHEMA_VERSION = 1`. `reel_engine/body/cards/__init__.py`: import the goblet module,
`CARDS = {m.ID: m for m in (goblet_squat,)}`, `get_card(card_id)` returning `CARDS[card_id]` (KeyError with the known ids
in the message). `goblet_squat.py`: the constants above. Film text, verbatim from the card and the design:
- front: "Film from the front, phone at hip height, whole body in frame including the feet. Wear something that shows
  the knees. One set."
- side: "Film from the side, phone at hip height, whole body in frame including the feet. Either side is fine. One set."
Units: cm for `knee_vs_toe_line`, `lateral_shift`, `load_drift`, `hip_below_knee`, `load_over_midfoot`, `heel_lift`,
`knee_travel`; deg for `pelvis_drop`, `toe_out`, `trunk_angle`, `shin_angle`, `trunk_minus_shin`; m for `stance_half`,
`hip_drop`; "" (0..1) for `pronation`, `bottom_tuck`.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `python3 -m unittest tests.body.test_cards -v`
Expected: PASS (5 tests)

- [ ] **Step 6: Commit**

```bash
git add pyproject.toml reel_engine/__init__.py CHANGELOG.md reel_engine/body tests/body
git commit -m "Body Engineer: package, card registry and the goblet squat card header (1.12.0)"
```

---

### Task 2: Hand landmarks in the tracker, and synthetic pose data for tests

**Files:**
- Modify: `reel_engine/pose.py:17-21` (KEEP, VERSION)
- Create: `tests/body/synth.py`
- Test: `tests/body/test_synth.py`

**Interfaces:**
- Produces: `pose.KEEP` gains `lPinky: 17, rPinky: 18, lIndex: 19, rIndex: 20, lThumb: 21, rThumb: 22`; `pose.VERSION = 3`.
- Produces (tests only): `synth.squat(view, reps=5, fps=15, height_m=1.78, px_per_m=600, size=(1080, 1920),
  knee_cm=0.0, trunk_deg=None, heel_cm=0.0, lead_in_s=2.0, walk_in=False, yaw_deg=0, side="left") -> data`
  where `data` has the `pose.analyze` shape (`{"fps", "start", "frames": [ {name: (x, y, v)} | None ]}`), normalised
  coordinates. The body is standard proportions scaled to `height_m`: thigh 0.245 H, shank 0.246 H, ankle 0.039 H,
  shoulder-to-hip 0.30 H, shoulder width 0.245 H, hip width 0.17 H, upper arm 0.186 H, forearm 0.146 H. Reps are a raised
  cosine on hip height with a hip drop of 0.40 H x depth (`depth=0.85` default), 3 s each, after `lead_in_s` of standing.
  Front view: `knee_cm` moves both knees that many cm outside (+) or inside (-) the big-toe line at the bottom, scaled by
  phase; the big-toe line is the foot-index x shifted `TOE_LINE_SHIFT = 0.15` foot lengths toward the body midline, with
  a 3D foot of `FOOT_LEN = 0.152` × height (module constants; `reel_engine.body` reads share the definition). Side view: `trunk_deg` sets the trunk angle from vertical at the bottom (default: the Studio-like 8 + 38·depth),
  `heel_cm` lifts the heel at the bottom; `side="left"` puts the camera on the subject's left, so the subject faces
  image-left (nose x < shoulder x); `side="right"` is the mirror (a camera on the subject's left sees them facing
  image-left; the Studio camera at +x does the same). `yaw_deg` turns the body (0 = facing camera; foreshortens widths by cos). `walk_in`
  prefixes 1.5 s of the figure translating in from the frame edge. Also `synth.standing_frame(view, ...)`.
  The hands follow the wrists at the chest (goblet) for both views.

- [ ] **Step 1: Write the failing tests**

```python
# tests/body/test_synth.py
import unittest
from reel_engine import pose
from tests.body import synth

class SynthTests(unittest.TestCase):
    def test_keep_has_hands_and_version_3(self):
        for k in ("lPinky", "rPinky", "lIndex", "rIndex", "lThumb", "rThumb"):
            self.assertIn(k, pose.KEEP)
        self.assertEqual(pose.VERSION, 3)

    def test_front_squat_shape(self):
        d = synth.squat("front", reps=5)
        self.assertEqual(d["fps"], 15)
        self.assertEqual(len(d["frames"]), 15 * (2 + 5 * 3))
        fr = d["frames"][0]
        self.assertEqual(set(fr), set(pose.KEEP))
        self.assertLess(fr["lShoulder"][1], fr["lHip"][1] < fr["lKnee"][1] < fr["lAnkle"][1])
        lm = pose.at(d, 2.0 + 1.5)           # bottom of rep 1
        self.assertGreater(lm["lHip"][1], fr["lHip"][1] + 0.1)

    def test_knee_offset_and_heel_lift(self):
        caving = synth.squat("front", knee_cm=-3)
        ideal = synth.squat("front")
        b = pose.at(caving, 3.5); i = pose.at(ideal, 3.5)
        self.assertNotAlmostEqual(b["lKnee"][0], i["lKnee"][0])
        lifted = synth.squat("side", heel_cm=2.5)
        self.assertLess(pose.at(lifted, 3.5)["lHeel"][1], pose.at(lifted, 0.5)["lHeel"][1])

    def test_side_left_faces_image_left(self):
        # a camera on the subject's left sees them facing image-left
        left = pose.at(synth.squat("side", side="left"), 0.5)
        right = pose.at(synth.squat("side", side="right"), 0.5)
        self.assertLess(left["nose"][0], left["lShoulder"][0])
        self.assertGreater(right["nose"][0], right["lShoulder"][0])
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `python3 -m unittest tests.body.test_synth -v`
Expected: FAIL (`lPinky` not in KEEP; `tests.body.synth` missing)

- [ ] **Step 3: Implement**

`pose.py`: extend `KEEP` with the six hand indices; `VERSION = 3` (the docstring already says to bump when KEEP
changes). `tests/body/synth.py`: build a 3D stick figure in metres (hip joint at origin, +z toward the camera for the
front view), pose it per frame (two-bone IK for the knee as `core/math.js ik2` does, trunk lean from the pelvis), rotate
by `yaw_deg` (and 90° for side views, mirrored for `side="right"`), project with a camera at hip height 3 m away
(orthographic is enough), convert to normalised coordinates with `px_per_m` and `size`, visibility 1.0.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `python3 -m unittest tests.body.test_synth -v`
Expected: PASS (4 tests)

- [ ] **Step 5: Commit**

```bash
git add reel_engine/pose.py tests/body/synth.py tests/body/test_synth.py
git commit -m "Pose: keep the hand landmarks (VERSION 3); synthetic squat pose data for tests"
```

---

### Task 3: Rep detection by signal, and rep phase

**Files:**
- Modify: `reel_engine/reps.py` (`_series`, `find_reps`; add `SIGNALS`, `phase_at`)
- Test: `tests/body/test_reps.py`

**Interfaces:**
- Consumes: `synth.squat` (Task 2).
- Produces: `reps.SIGNALS: dict[str, Callable[[frame], tuple[float, float] | None]]` with `"hip_height"`,
  `"wrist_height"`, `"knee_angle"`, `"elbow_angle"`, `"shoulder_hip_distance"`, `"wrist_x"` (each returns `(value,
  visibility)` with value increasing toward the rep's turn point: hip y grows downward already; angles are returned
  negated so "bottom" = largest value; wrist_x is the lead wrist's x). `reps.find_reps(data, a=None, b=None,
  signal="hip_height")`: unchanged output for the default. `reps.phase_at(rep: dict, t: float) -> float`: 0 at
  `rep["start"]`, 1 from `rep["hold"][0]` to `rep["hold"][1]`, back to 0 at `rep["end"]`, linear in time between, 0
  outside the rep.

- [ ] **Step 1: Write the failing tests**

```python
# tests/body/test_reps.py
import unittest
from reel_engine import reps
from tests.body import synth

class RepTests(unittest.TestCase):
    def test_default_signal_finds_every_rep(self):
        d = synth.squat("front", reps=5)
        found = reps.find_reps(d)
        self.assertEqual([r["index"] for r in found], [1, 2, 3, 4, 5])
        for k, r in enumerate(found):
            self.assertAlmostEqual(r["bottom"], 2.0 + 3 * k + 1.5, delta=0.25)
            self.assertGreaterEqual(r["confidence"], 0.5)

    def test_explicit_hip_signal_matches_default(self):
        d = synth.squat("side", reps=4)
        self.assertEqual(reps.find_reps(d), reps.find_reps(d, signal="hip_height"))

    def test_other_signals_exist_and_run(self):
        d = synth.squat("side", reps=3)
        for name in ("wrist_height", "knee_angle", "elbow_angle", "shoulder_hip_distance", "wrist_x"):
            self.assertIn(name, reps.SIGNALS)
            reps.find_reps(d, signal=name)          # no exception; may find 0 reps on a squat
        self.assertEqual(len(reps.find_reps(d, signal="knee_angle")), 3)

    def test_unknown_signal(self):
        with self.assertRaises(ValueError):
            reps.find_reps(synth.squat("front"), signal="bar_height")

    def test_phase_at(self):
        r = reps.find_reps(synth.squat("front", reps=1))[0]
        self.assertEqual(reps.phase_at(r, r["start"] - 1), 0.0)
        self.assertEqual(reps.phase_at(r, r["start"]), 0.0)
        self.assertAlmostEqual(reps.phase_at(r, (r["start"] + r["hold"][0]) / 2), 0.5, delta=0.02)
        self.assertEqual(reps.phase_at(r, r["hold"][0]), 1.0)
        self.assertEqual(reps.phase_at(r, r["hold"][1]), 1.0)
        self.assertEqual(reps.phase_at(r, r["end"]), 0.0)
        self.assertEqual(reps.phase_at(r, r["end"] + 1), 0.0)
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `python3 -m unittest tests.body.test_reps -v`
Expected: FAIL (`find_reps() got an unexpected keyword argument 'signal'`)

- [ ] **Step 3: Implement**

`_series(data, signal)` takes the signal function instead of hard-coding the hips; `find_reps` looks the name up in
`SIGNALS` (ValueError listing the names). `knee_angle` is the mean of the two hip-knee-ankle angles (negated);
`elbow_angle` the mean shoulder-elbow-wrist angle (negated); `shoulder_hip_distance` the negated distance between the
shoulder and hip midpoints; `wrist_x` the x of whichever wrist is more visible. The amplitude floor `amp < 0.02` stays
for heights and distances; for angles use 15 degrees. `phase_at` as specified.

- [ ] **Step 4: Run the tests, including the existing suite, to verify they pass**

Run: `python3 -m unittest tests.body.test_reps -v && python3 -m unittest discover tests`
Expected: PASS; existing tests unchanged.

- [ ] **Step 5: Commit**

```bash
git add reel_engine/reps.py tests/body/test_reps.py
git commit -m "Reps: detection by named signal, phase_at; hip height stays the default"
```

---

### Task 4: Fit the client's body and camera

**Files:**
- Create: `reel_engine/body/geometry.py`, `reel_engine/body/fit.py`
- Test: `tests/body/test_fit.py`

**Interfaces:**
- Consumes: `reps.find_reps`, `pose.at`, `pose.HEAD_ABOVE_EARS`, `synth`.
- Produces: `geometry.angle_deg(a, b, c) -> float` (angle at b), `geometry.px(q, w, h) -> (x, y)`,
  `geometry.midpoint(a, b)`, `geometry.head_top_y(lm, aspect)` (as `pose.body_box` estimates it);
  `fit.standing_window(data, found_reps) -> (t0, t1)`: the last 1.0 s before `found_reps[0]["start"]` (or the first
  1.0 s of the data when there are no reps) in which the hip height varies by less than 1 % of the frame;
  `fit.estimate_camera(data, window, size) -> {"view": "front"|"side"|"oblique", "yaw_deg": float, "warnings": [str]}`
  where yaw is signed (0 facing the camera, +90 camera on the subject's left, -90 on their right; decided from which way
  the nose sits relative to the shoulder midpoint in a side view: nose x < shoulder-mid x means the subject faces
  image-left, so the camera is on their left, +yaw), `view` is `"front"` when |yaw| < 25, `"side"` when
  |yaw| > 65, else `"oblique"`;
  `fit.estimate_fit(data, size, height_m=1.78, weight_kg=None, window=None, camera=None) -> dict` with keys
  `px_per_m`, `segments_m` (`thigh`, `shank`, `torso`, `upper_arm`, `forearm`), `stance_half_m`, `toe_out_deg` (front only;
  `None` from the side), `height_m`, `weight_kg`, `camera`;
  `fit.view_check(camera, expected_view) -> list[str]`: `[]` when `camera["view"] == expected_view`, else one warning
  naming both ("Filmed at about 40°; the card asked for the front. Numbers from this view are less reliable.");
  `fit.merge_fits(fits: list[dict]) -> dict` for a session: segments from the view with the smaller |yaw| deviation from
  its ideal (side for lengths, front for stance and toe-out), recorded under `sources`.
  Scale: `px_per_m = (foot_y - head_top_y) / height_m` using the heel/foot landmarks and the ear-based head top, in
  pixels. Yaw: `acos(clamp(shoulder_width_px / (0.245 * height_m * px_per_m)))`, signed as above.

- [ ] **Step 1: Write the failing tests**

```python
# tests/body/test_fit.py
import unittest
from reel_engine import reps
from reel_engine.body import fit
from tests.body import synth

SIZE = (1080, 1920)

class FitTests(unittest.TestCase):
    def test_front_scale_and_segments(self):
        d = synth.squat("front", height_m=1.70, px_per_m=600)
        f = fit.estimate_fit(d, SIZE, height_m=1.70, weight_kg=72)
        self.assertAlmostEqual(f["px_per_m"], 600, delta=600 * 0.03)
        self.assertAlmostEqual(f["segments_m"]["thigh"], 0.245 * 1.70, delta=0.02)
        self.assertAlmostEqual(f["segments_m"]["torso"], 0.30 * 1.70, delta=0.02)
        self.assertAlmostEqual(f["stance_half_m"], 0.17 * 1.70 / 2, delta=0.02)
        self.assertEqual(f["camera"]["view"], "front")
        self.assertLess(abs(f["camera"]["yaw_deg"]), 10)
        self.assertEqual(f["weight_kg"], 72)

    def test_side_view_detects_which_side(self):
        left = fit.estimate_camera(synth.squat("side", side="left"), (0.5, 1.5), SIZE)
        right = fit.estimate_camera(synth.squat("side", side="right"), (0.5, 1.5), SIZE)
        self.assertEqual(left["view"], "side"); self.assertEqual(right["view"], "side")
        self.assertGreater(left["yaw_deg"], 65); self.assertLess(right["yaw_deg"], -65)
        self.assertIsNone(fit.estimate_fit(synth.squat("side"), SIZE)["toe_out_deg"])

    def test_view_check_warns_off_axis(self):
        cam = fit.estimate_camera(synth.squat("front", yaw_deg=40), (0.5, 1.5), SIZE)
        self.assertEqual(cam["view"], "oblique")
        w = fit.view_check(cam, "front")
        self.assertEqual(len(w), 1); self.assertIn("front", w[0]); self.assertIn("°", w[0])
        self.assertEqual(fit.view_check(fit.estimate_camera(synth.squat("front"), (0.5, 1.5), SIZE), "front"), [])

    def test_fit_uses_standing_frames_before_rep_one(self):
        d = synth.squat("front", walk_in=True, lead_in_s=2.0)
        found = reps.find_reps(d)
        t0, t1 = fit.standing_window(d, found)
        self.assertGreaterEqual(t0, 1.5)                 # after the walk-in
        self.assertLessEqual(t1, found[0]["start"] + 1e-6)
        self.assertAlmostEqual(t1 - t0, 1.0, delta=0.1)
        f = fit.estimate_fit(d, SIZE, window=(t0, t1))
        self.assertAlmostEqual(f["px_per_m"], 600, delta=600 * 0.03)

    def test_merge_prefers_side_for_lengths_and_front_for_stance(self):
        front = fit.estimate_fit(synth.squat("front"), SIZE)
        side = fit.estimate_fit(synth.squat("side"), SIZE)
        m = fit.merge_fits([front, side])
        self.assertEqual(m["sources"]["thigh"], "side")
        self.assertEqual(m["sources"]["stance_half_m"], "front")
        self.assertEqual(m["segments_m"]["thigh"], side["segments_m"]["thigh"])
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `python3 -m unittest tests.body.test_fit -v`
Expected: FAIL (`reel_engine.body.fit` missing)

- [ ] **Step 3: Implement `geometry.py` and `fit.py`**

Segment lengths are medians over the window of the pixel distances between joint landmarks (both sides averaged),
divided by `px_per_m`. In a side view the front-view-only reads (`stance_half_m`, `toe_out_deg`) are `None`; in a front
view `toe_out_deg` is the angle of heel→foot-index against straight ahead (toward the camera), per foot, averaged.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `python3 -m unittest tests.body.test_fit -v`
Expected: PASS (5 tests)

- [ ] **Step 5: Commit**

```bash
git add reel_engine/body/geometry.py reel_engine/body/fit.py tests/body/test_fit.py
git commit -m "Body Engineer: fit the client's scale, segments, stance and camera from standing frames"
```

---

### Task 5: Goblet squat reads (front and side)

**Files:**
- Modify: `reel_engine/body/cards/goblet_squat.py` (add `reads_front`, `reads_side`, `summarise`)
- Test: `tests/body/test_reads.py`

**Interfaces:**
- Consumes: `fit` dict (Task 4), `reps` list and `reps.phase_at` (Task 3), `pose.at`, `pose.smoothed`, `geometry`.
- Produces: `reads_front(data, fit, found_reps, size) -> list[RepReads]` and `reads_side(...)`, one entry per rep:
  `RepReads = {read_id: Read}` with `Read = {"value": float|None, "unit": str, "tag": str, "at": "bottom"|"set"}` and,
  for `per_side` reads, `{"left": Read, "right": Read}`. Values are taken at the rep's bottom (`rep["hold"][0]`,
  averaged over the hold) unless noted. `summarise(per_rep) -> {read_id: {"mean", "worst", "trend", "unit", "tag"}}`
  (`worst` = the value furthest from 0 for signed reads, the max for unsigned; `trend` = last-rep value minus first-rep
  value). Definitions (cm are converted with `fit["px_per_m"]`):
  - `knee_vs_toe_line` (cm, signed, per side): knee x minus the big-toe line x at the bottom; the big-toe line is the
    foot-index landmark shifted 0.15 foot lengths toward the body's midline, with foot length = 0.152 ×
    `fit["height_m"]` (the 2D foot is foreshortened in a front view; same constants as `tests/body/synth.py`);
    positive = the knee is further from the midline than the line (outside), negative = inside. Mirror-safe by
    definition.
  - `pelvis_drop` (deg): the hip line's tilt from horizontal at the bottom, positive when the subject's left hip is lower.
  - `lateral_shift` (cm): hip midpoint x minus ankle midpoint x at the bottom, positive toward the subject's left.
  - `stance_half`, `toe_out`: from the fit (`"at": "set"`).
  - `pronation` (0..1, inferred, per side): ankle x moving toward the midline relative to the knee-foot line from
    standing to bottom, scaled so 2 cm = 1.
  - `load_drift` (cm): wrist midpoint x minus hip midpoint x at the bottom (signed as lateral_shift).
  - `hip_drop` (m): standing hip height minus bottom hip height; `hip_below_knee` (cm): knee y minus hip y at the
    bottom (positive = hip below the knee).
  - `trunk_angle`, `shin_angle` (deg from vertical, positive leaning toward the toes), `trunk_minus_shin`.
  - `load_over_midfoot` (cm): wrist midpoint x minus the mid-foot x (heel→foot-index midpoint), positive toward the
    toes.
  - `heel_lift` (cm, per side): heel y at standing minus heel y at the bottom (positive = lifted).
  - `knee_travel` (cm, inferred): knee x minus ankle x at the bottom toward the toes.
  - `bottom_tuck` (0..1, inferred): the increase in the shoulder-hip-knee angle's rate of change over the last 15 % of
    the descent against the middle of the descent, scaled so 20°/s = 1, clamped.

- [ ] **Step 1: Write the failing tests**

```python
# tests/body/test_reads.py
import unittest
from reel_engine import reps
from reel_engine.body import fit
from reel_engine.body.cards import get_card
from tests.body import synth

SIZE = (1080, 1920)
card = get_card("goblet-squat")

def front(**kw):
    d = synth.squat("front", **kw); f = fit.estimate_fit(d, SIZE); r = reps.find_reps(d)
    return card.reads_front(d, f, r, SIZE), r

def side(**kw):
    d = synth.squat("side", **kw); f = fit.estimate_fit(d, SIZE); r = reps.find_reps(d)
    return card.reads_side(d, f, r, SIZE), r

class ReadTests(unittest.TestCase):
    def test_front_ideal_reads_near_zero(self):
        per_rep, r = front()
        self.assertEqual(len(per_rep), len(r))
        k = per_rep[0]["knee_vs_toe_line"]
        self.assertAlmostEqual(k["left"]["value"], 0, delta=1.0); self.assertEqual(k["left"]["unit"], "cm")
        self.assertEqual(k["left"]["tag"], "measured")
        self.assertAlmostEqual(per_rep[0]["pelvis_drop"]["value"], 0, delta=1.0)
        self.assertAlmostEqual(per_rep[0]["lateral_shift"]["value"], 0, delta=1.0)

    def test_knee_cave_is_negative_and_sized(self):
        per_rep, _ = front(knee_cm=-3)
        for side_ in ("left", "right"):
            self.assertAlmostEqual(per_rep[1]["knee_vs_toe_line"][side_]["value"], -3, delta=0.8)
        per_rep, _ = front(knee_cm=+4)
        self.assertAlmostEqual(per_rep[1]["knee_vs_toe_line"]["left"]["value"], 4, delta=0.8)

    def test_side_reads(self):
        per_rep, _ = side(trunk_deg=40, heel_cm=2.5)
        b = per_rep[0]
        self.assertAlmostEqual(b["trunk_angle"]["value"], 40, delta=4)
        self.assertAlmostEqual(b["heel_lift"]["left"]["value"], 2.5, delta=0.8)
        self.assertGreater(b["hip_drop"]["value"], 0.3)
        self.assertEqual(b["hip_drop"]["unit"], "m")
        self.assertEqual(b["knee_travel"]["tag"], "inferred"); self.assertEqual(b["bottom_tuck"]["tag"], "inferred")
        self.assertIsNone(per_rep[0].get("knee_vs_toe_line"))

    def test_summary(self):
        per_rep, _ = front(knee_cm=-3)
        s = card.summarise(per_rep)
        self.assertAlmostEqual(s["knee_vs_toe_line"]["left"]["mean"], -3, delta=0.8)
        self.assertLessEqual(s["knee_vs_toe_line"]["left"]["worst"], s["knee_vs_toe_line"]["left"]["mean"] + 1e-9)
        self.assertEqual(s["pelvis_drop"]["tag"], "measured")
        self.assertIn("trend", s["pelvis_drop"])
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `python3 -m unittest tests.body.test_reads -v`
Expected: FAIL (`module has no attribute 'reads_front'`)

- [ ] **Step 3: Implement the read functions and `summarise`**

Standing values come from `fit.standing_window`'s midpoint; bottom values average `pose.at` over the hold. Keep each
read a small function keyed in a dict so the `ReadSpec` list and the functions share ids (a test in Step 1 already
checks the ids exist in the specs; add an assertion that every spec id has a function).

- [ ] **Step 4: Run the tests to verify they pass**

Run: `python3 -m unittest tests.body.test_reads tests.body.test_cards -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add reel_engine/body/cards/goblet_squat.py tests/body/test_reads.py
git commit -m "Body Engineer: goblet squat reads for the front and side views"
```

---

### Task 6: Suggest a pattern and the Studio settings

**Files:**
- Create: `reel_engine/body/suggest.py`
- Modify: `reel_engine/body/cards/goblet_squat.py` (add `RULES`, `THRESHOLDS`, `studio_settings`)
- Test: `tests/body/test_suggest.py`

**Interfaces:**
- Consumes: `summarise` output (Task 5), `fit` (Task 4).
- Produces: `card.THRESHOLDS = {"knee_vs_toe_line": 1.5, "trunk_angle": 5.0, "load_over_midfoot": 4.0, "heel_lift": 1.0,
  "pelvis_drop": 4.0, "lateral_shift": 4.0}` (the difference bands, same units as the reads).
  `card.RULES: list[(pattern, fn(summary) -> score 0..1)]` with: Knees caving: worst `knee_vs_toe_line` (either side)
  ≤ -1.5 cm, score = min(1, -worst / 5); Knees shoved out: worst ≥ +3 cm, score = min(1, worst / 8); Weight on the
  toes: `heel_lift` worst ≥ 1.0 cm or `load_over_midfoot` mean ≥ 6 cm, score = max of the two scaled (3 cm, 12 cm);
  Weak glute medius: `pelvis_drop` worst ≥ 4° or `lateral_shift` worst ≥ 4 cm, scaled (10°, 10 cm). Ideal scores
  `1 - max(other scores)`. Reads absent from the view score 0 for the rules that need them.
  `suggest.rank(card, summary) -> list[tuple[str, float]]` sorted by score, Ideal first on ties;
  `suggest.suggest(card, summary, fit, load_kg=None) -> {"pattern", "ranked", "studio"}`;
  `card.studio_settings(pattern, summary, fit, load_kg) -> dict` with `uPosition: "Goblet"`, `preset: pattern`,
  `stance: fit["stance_half_m"] or 0.12`, `toeOut: fit["toe_out_deg"] or 15`,
  `knee: clamp(mean knee_vs_toe_line (both sides) / 5, -1, 1)` when the front reads exist, else the preset's value,
  `uDepthMax: clamp(hip_drop_m / (0.47 * leg_scale), 0, 1)` where `leg_scale = (thigh + shank) / (0.491 * 1.78)`,
  default 0.85 when `hip_drop` is absent, `uLoad: load_kg / weight_kg` (0 when either is missing, capped at 0.6), and
  `lean`: the measured `trunk_angle` mean minus `8 + 38 * uDepthMax` when the side reads exist, clamped to [-15, 25],
  else 0. Every other Lower slider takes the preset's value (`Knees caving` etc., the Studio's `PRESETS`; copy those
  five dicts into the card as `STUDIO_PRESETS` so Python does not read JS).

- [ ] **Step 1: Write the failing tests**

```python
# tests/body/test_suggest.py
import unittest
from reel_engine import reps
from reel_engine.body import fit, suggest
from reel_engine.body.cards import get_card
from tests.body import synth

SIZE = (1080, 1920)
card = get_card("goblet-squat")

def summary(view, **kw):
    d = synth.squat(view, **kw); f = fit.estimate_fit(d, SIZE); r = reps.find_reps(d)
    per_rep = (card.reads_front if view == "front" else card.reads_side)(d, f, r, SIZE)
    return card.summarise(per_rep), f

class SuggestTests(unittest.TestCase):
    def test_ideal(self):
        s, f = summary("front")
        out = suggest.suggest(card, s, f, load_kg=16)
        self.assertEqual(out["pattern"], "Ideal")
        self.assertEqual(out["ranked"][0][0], "Ideal")
        self.assertEqual(out["studio"]["uPosition"], "Goblet")
        self.assertAlmostEqual(out["studio"]["knee"], 0, delta=0.2)

    def test_caving(self):
        s, f = summary("front", knee_cm=-4)
        out = suggest.suggest(card, s, f)
        self.assertEqual(out["pattern"], "Knees caving")
        self.assertLess(out["studio"]["knee"], -0.5)
        self.assertEqual(out["studio"]["uLoad"], 0)

    def test_weight_on_toes_from_side(self):
        s, f = summary("side", heel_cm=2.5, trunk_deg=55)
        out = suggest.suggest(card, s, f, load_kg=20)
        self.assertEqual(out["pattern"], "Weight on the toes")
        self.assertGreater(out["studio"]["lean"], 5)
        self.assertGreater(out["studio"]["uDepthMax"], 0.5)
        self.assertEqual(out["studio"]["uLoad"], 0)      # no weight_kg in this fit

    def test_load_fraction(self):
        s, f = summary("front")
        f["weight_kg"] = 80
        self.assertAlmostEqual(suggest.suggest(card, s, f, load_kg=16)["studio"]["uLoad"], 0.2)
        self.assertEqual(suggest.suggest(card, s, f, load_kg=80)["studio"]["uLoad"], 0.6)

    def test_thresholds(self):
        self.assertEqual(card.THRESHOLDS["knee_vs_toe_line"], 1.5)
        self.assertEqual(card.THRESHOLDS["trunk_angle"], 5.0)
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `python3 -m unittest tests.body.test_suggest -v`
Expected: FAIL (`reel_engine.body.suggest` missing)

- [ ] **Step 3: Implement**

`suggest.rank` applies `card.RULES`; `suggest.suggest` picks the top and calls `card.studio_settings`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `python3 -m unittest tests.body.test_suggest -v`
Expected: PASS (5 tests)

- [ ] **Step 5: Commit**

```bash
git add reel_engine/body/suggest.py reel_engine/body/cards/goblet_squat.py tests/body/test_suggest.py
git commit -m "Body Engineer: pattern suggestion and Studio settings for the goblet squat"
```

---

### Task 7: Session, review.json and the `review` command

**Files:**
- Create: `reel_engine/body/review.py`
- Modify: `reel_engine/cli.py` (docstring, `cmd_review`, parser)
- Test: `tests/body/test_review.py`

**Interfaces:**
- Consumes: `render.Job.source_pose(src)` (the pose cache), `fit.*`, `reps.find_reps`, card reads, `suggest.suggest`,
  `schedule.overlay_schedule` (Task 8; until then `review.py` imports it lazily and the test for `schedule` is in Task 8:
  write `schedule.py`'s signature stub here if needed, implementation in Task 8).
- Produces: `review.run_review(videos: list[Path], exercise: str, view: str, session: Path, height_m=1.78,
  weight_kg=None, load_kg=None, clean_reps=3, pose_source=None, log=print) -> {"fit": Path, "reviews": list[Path]}`.
  `view` is `"front"`, `"side"` or `"auto"` (auto takes the camera estimate's view; `"oblique"` then warns).
  `pose_source(path) -> data` defaults to a `Job` built as `cmd_reps` does. Writes `session/fit.json` (schema below)
  and `session/<stem>.review.json`. A later run on the same session re-reads the existing `fit.json` and merges
  (`fit.merge_fits`) so a front video and a side video share one fit.
  `fit.json`: `{"schema": 1, "height_m", "weight_kg", "segments_m", "stance_half_m", "toe_out_deg", "sources",
  "px_per_m": {stem: value}, "videos": [stem, ...]}`.
  `<stem>.review.json`: `{"schema": 1, "video": name, "exercise", "view", "fps", "duration", "camera": {"view",
  "yaw_deg", "warnings"}, "load": {"kg", "kind"}, "clean_reps", "reps": [...find_reps...], "reads": {"per_rep": [...],
  "summary": {...}}, "suggestion": {"pattern", "ranked", "studio"}, "schedule": {...}, "thresholds": card.THRESHOLDS,
  "warnings": [str]}` (`warnings` includes the camera warnings and "Fewer than 2 reps found" when so).
  `<stem>.pose.json`: the pose data the engine used (the `pose.analyze` shape), so the page can draw the skeleton
  without a server.
  CLI: `reel-engine review VIDEO [VIDEO ...] --exercise goblet-squat [--view front|side|auto] --session DIR
  [--height 1.78] [--weight KG] [--load KG] [--clean-reps 3] [--render] [--compose OVERLAY.zip -o OUT.mp4]
  [--layout over|beside] [--assets DIR] [--cache DIR]`; `--render`/`--compose` call Task 8's `render_review`
  (`--layout` defaults to `beside` for landscape sources, `over` for portrait).

- [ ] **Step 1: Write the failing tests**

```python
# tests/body/test_review.py
import json, tempfile, unittest
from pathlib import Path
from reel_engine.body import review
from reel_engine import cli
from tests.body import synth

class ReviewTests(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp()); self.session = self.tmp / "client-a"
        self.front = self.tmp / "front.mov"; self.side = self.tmp / "side.mov"
        self.front.write_bytes(b""); self.side.write_bytes(b"")
        self.data = {"front.mov": synth.squat("front", knee_cm=-3), "side.mov": synth.squat("side")}
        self.src = lambda p: self.data[Path(p).name]

    def test_writes_fit_and_review(self):
        out = review.run_review([self.front], "goblet-squat", "front", self.session, height_m=1.75, weight_kg=80,
                                load_kg=16, pose_source=self.src, log=lambda *a: None)
        fit = json.loads(out["fit"].read_text()); rv = json.loads(out["reviews"][0].read_text())
        self.assertEqual(fit["schema"], 1); self.assertEqual(fit["height_m"], 1.75); self.assertEqual(fit["videos"], ["front"])
        self.assertEqual(rv["video"], "front.mov"); self.assertEqual(rv["view"], "front"); self.assertEqual(rv["clean_reps"], 3)
        self.assertEqual(rv["suggestion"]["pattern"], "Knees caving")
        self.assertEqual(len(rv["reps"]), 5); self.assertEqual(len(rv["reads"]["per_rep"]), 5)
        self.assertEqual(rv["load"], {"kg": 16, "kind": "goblet"})
        self.assertAlmostEqual(rv["suggestion"]["studio"]["uLoad"], 0.2)
        self.assertIn("skeleton_in", rv["schedule"])
        self.assertEqual(rv["thresholds"]["knee_vs_toe_line"], 1.5)
        pose_file = json.loads((self.session / "front.pose.json").read_text())
        self.assertEqual(pose_file["fps"], 15); self.assertEqual(len(pose_file["frames"]), len(self.data["front.mov"]["frames"]))

    def test_second_video_merges_the_fit(self):
        review.run_review([self.front], "goblet-squat", "front", self.session, pose_source=self.src, log=lambda *a: None)
        review.run_review([self.side], "goblet-squat", "auto", self.session, pose_source=self.src, log=lambda *a: None)
        fit = json.loads((self.session / "fit.json").read_text())
        self.assertEqual(fit["videos"], ["front", "side"]); self.assertEqual(fit["sources"]["thigh"], "side")
        rv = json.loads((self.session / "side.review.json").read_text())
        self.assertEqual(rv["view"], "side")

    def test_review_json_carries_camera_warnings(self):
        self.data["front.mov"] = synth.squat("front", yaw_deg=40)
        out = review.run_review([self.front], "goblet-squat", "front", self.session, pose_source=self.src, log=lambda *a: None)
        rv = json.loads(out["reviews"][0].read_text())
        self.assertTrue(rv["camera"]["warnings"]); self.assertTrue(any("front" in w for w in rv["warnings"]))

    def test_cli_parses_review(self):
        called = {}
        cli_run = review.run_review
        try:
            review.run_review = lambda *a, **k: called.update(k) or {"fit": None, "reviews": []}
            cli.main(["review", str(self.front), "--exercise", "goblet-squat", "--session", str(self.session),
                      "--weight", "80", "--load", "16", "--clean-reps", "4"])
        finally:
            review.run_review = cli_run
        self.assertEqual(called["weight_kg"], 80.0); self.assertEqual(called["load_kg"], 16.0); self.assertEqual(called["clean_reps"], 4)
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `python3 -m unittest tests.body.test_review -v`
Expected: FAIL (`reel_engine.body.review` missing)

- [ ] **Step 3: Implement `review.py` and the CLI**

`cmd_review` builds the `Job` as `cmd_reps` does for the pose source, calls `review.run_review` through the module
(so the test can replace it), then `render.render_review` for `--render`/`--compose`, printing the written paths. Add the one-line usage to the module docstring.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `python3 -m unittest tests.body.test_review -v`
Expected: PASS (4 tests)

- [ ] **Step 5: Commit**

```bash
git add reel_engine/body/review.py reel_engine/cli.py tests/body/test_review.py
git commit -m "Body Engineer: review sessions (fit.json, review.json) and the reel-engine review command"
```

---

### Task 8: Overlay schedule and the review MP4 (milestone C)

**Files:**
- Create: `reel_engine/body/schedule.py`, `reel_engine/body/draw.py`, `reel_engine/body/render.py`
- Test: `tests/body/test_schedule.py`, `tests/body/test_render.py`

**Interfaces:**
- Consumes: `review.json`/`fit.json` (Task 7), `pose.at`, `render.Job.write_layer` style ffconcat sequences
  (`reel_engine/render.py:2060`), `media.ffmpeg()`, `media.probe`.
- Produces: `schedule.overlay_schedule(reps: list[dict], clean_reps: int, duration: float, mode="auto") -> dict`:
  `{"skeleton_in": float|None, "ideal_in": float|None, "replay": {"from": float, "to": float}|None, "mode": "live"|"replay"}`.
  Rules: `n = len(reps)`. `mode="auto"`: `n >= clean_reps + 3` → live: `skeleton_in = reps[clean_reps]["start"]`,
  `ideal_in = skeleton_in + 1.0`, `replay = None`; otherwise replay: `skeleton_in = ideal_in = None`,
  `replay = {"from": max(0, reps[0]["start"] - 0.5), "to": min(duration, reps[-1]["end"] + 0.5)}` (the output plays the
  raw video to `replay["to"]`, then the `from..to` stretch again with skeleton and Ideal from its first frame).
  `mode="live"` forces live when `n > clean_reps` (else replay); `mode="replay"` forces replay. `n == 0` → both None,
  mode `"live"`.
  `draw.skeleton(img, lm, px_per_m, reads_now: dict, opts) -> bool`: bones (shoulders, hips, hip-knee-ankle, ankle-foot,
  shoulder-elbow-wrist), joints as dots, the big-toe line per foot, and the card's key reads as short labels next to
  their joint (`knee_vs_toe_line` at each knee, `trunk_angle` at the shoulder midpoint, `heel_lift` at each heel);
  tag shown for anything not `measured` (e.g. "pronation 0.4 (inferred)"). Colours: accent `#D4B896`, reference white,
  punch `#A82323` for a read outside its threshold. `opts = {"alpha": 0..1 for fade-in, "font": path}`.
  `render.render_review(session: Path, video: Path, out: Path, overlay_zip: Path|None = None, layout: str|None =
  None, log=print) -> Path`: reads `<stem>.review.json`, builds a skeleton PNG layer at the pose fps from
  `schedule["skeleton_in"]` (0.5 s fade), composites the page's overlay frames (zip: `manifest.json` `{"fps": 30,
  "start": seconds, "layout": "over"|"beside", "frames": [names]}` plus PNGs: at the video's size for `over`, at the
  video's height and the pane's width for `beside`) from `ideal_in` (or from the replay's first frame), concatenates the
  replay stretch when `schedule["replay"]`, encodes H.264 30 fps, no audio. `layout` None takes the manifest's, else
  `render.default_layout(w, h)`: `beside` for landscape sources and `over` for portrait; `beside` pads the canvas to the
  right by the pane width.

- [ ] **Step 1: Write the failing tests**

```python
# tests/body/test_schedule.py
import unittest
from reel_engine.body import schedule

def reps(n, start=2.0, each=3.0):
    return [{"index": i + 1, "start": start + i * each, "hold": [start + i * each + 1.4, start + i * each + 1.6],
             "end": start + (i + 1) * each} for i in range(n)]

class ScheduleTests(unittest.TestCase):
    def test_schedule_short_set_replays(self):
        s = schedule.overlay_schedule(reps(3), 3, duration=12.0)
        self.assertEqual(s["mode"], "replay"); self.assertIsNone(s["skeleton_in"])
        self.assertEqual(s["replay"], {"from": 1.5, "to": 11.5})

    def test_five_reps_still_replays(self):
        self.assertEqual(schedule.overlay_schedule(reps(5), 3, 20.0)["mode"], "replay")

    def test_six_reps_goes_live_from_rep_four(self):
        s = schedule.overlay_schedule(reps(6), 3, 20.0)
        self.assertEqual(s["mode"], "live"); self.assertEqual(s["skeleton_in"], 11.0); self.assertEqual(s["ideal_in"], 12.0)
        self.assertIsNone(s["replay"])

    def test_forced_modes_and_empty(self):
        self.assertEqual(schedule.overlay_schedule(reps(4), 3, 20.0, mode="live")["skeleton_in"], 11.0)
        self.assertEqual(schedule.overlay_schedule(reps(8), 3, 30.0, mode="replay")["mode"], "replay")
        self.assertEqual(schedule.overlay_schedule(reps(3), 3, 12.0, mode="live")["mode"], "replay")
        self.assertEqual(schedule.overlay_schedule([], 3, 5.0), {"skeleton_in": None, "ideal_in": None, "replay": None, "mode": "live"})
```

```python
# tests/body/test_render.py
import io, json, os, tempfile, unittest, zipfile
from pathlib import Path
from PIL import Image
from reel_engine import pose
from reel_engine.body import draw, render
from tests.body import synth

class DrawTests(unittest.TestCase):
    def test_skeleton_paints_and_tags_inferred(self):
        d = synth.squat("front", knee_cm=-3)
        img = Image.new("RGBA", (540, 960), (0, 0, 0, 0))
        reads_now = {"knee_vs_toe_line": {"left": {"value": -3.2, "unit": "cm", "tag": "measured"},
                                          "right": {"value": -2.8, "unit": "cm", "tag": "measured"}},
                     "pronation": {"left": {"value": 0.4, "unit": "", "tag": "inferred"}}}
        drew = draw.skeleton(img, pose.at(d, 3.5), 300, reads_now, {"alpha": 1.0, "thresholds": {"knee_vs_toe_line": 1.5}})
        self.assertTrue(drew)
        self.assertGreater(sum(1 for p in img.getdata() if p[3] > 0), 2000)
        self.assertTrue(draw.label_text("pronation", 0.4, "", "inferred").endswith("(inferred)"))
        self.assertEqual(draw.label_text("knee_vs_toe_line", -3.2, "cm", "measured"), "-3.2 cm")

    def test_overlay_manifest_is_read(self):
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.writestr("manifest.json", json.dumps({"fps": 30, "start": 11.0, "layout": "over", "frames": ["f0.png"]}))
            im = io.BytesIO(); Image.new("RGBA", (8, 8), (255, 0, 0, 128)).save(im, "PNG"); z.writestr("f0.png", im.getvalue())
        tmp = Path(tempfile.mkdtemp()); zp = tmp / "o.zip"; zp.write_bytes(buf.getvalue())
        frames = render.read_overlay(zp, tmp / "ov")
        self.assertEqual([round(f["start"], 3) for f in frames], [11.0]); self.assertTrue(frames[0]["png"].exists())
        self.assertEqual(render.default_layout(1920, 1080), "beside"); self.assertEqual(render.default_layout(1080, 1920), "over")

@unittest.skipUnless(os.environ.get("REEL_ENGINE_E2E") and os.environ.get("BODY_ENGINEER_FOOTAGE"), "needs footage")
class RenderE2E(unittest.TestCase):
    def test_render_review_writes_mp4(self):
        from reel_engine.body import review
        from reel_engine.render import Job
        src = Path(os.environ["BODY_ENGINEER_FOOTAGE"]) / "goblet-front.mov"
        session = Path(tempfile.mkdtemp())
        job = Job({}, src, os.devnull, Path("assets"), log=lambda *a: None)
        review.run_review([src], "goblet-squat", "front", session, pose_source=lambda p: job.source_pose(p), log=lambda *a: None)
        out = render.render_review(session, src, session / "review.mp4", log=lambda *a: None)
        self.assertTrue(out.exists() and out.stat().st_size > 10000)
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `python3 -m unittest tests.body.test_schedule tests.body.test_render -v`
Expected: FAIL (modules missing)

- [ ] **Step 3: Implement `schedule.py`, `draw.py`, `render.py`**

Fonts: reuse `reel_engine/text.py`'s `_font` as `pose.py` does. The replay is two ffmpeg inputs of the same file
(`-ss`/`-t` for the stretch) joined with the `concat` filter; layers go on with `overlay` from ffconcat sequences
exactly as `render.py` does for pose lines (copy the `write_layer` approach, do not import `Job`).

- [ ] **Step 4: Run the tests to verify they pass**

Run: `python3 -m unittest tests.body.test_schedule tests.body.test_render -v`
Expected: PASS (6 tests; E2E skipped without footage)

- [ ] **Step 5: Commit**

```bash
git add reel_engine/body/schedule.py reel_engine/body/draw.py reel_engine/body/render.py tests/body/test_schedule.py tests/body/test_render.py
git commit -m "Body Engineer: overlay schedule, skeleton drawing and the review MP4 (reel-engine review --render)"
```

---

### Task 9: Anatomy Studio fit-to-client lengths

**Files:**
- Create: `tools/anatomy-studio/core/fit.js`
- Modify: `tools/anatomy-studio/lower/model.js:14` (`L1, L2, ANKLE_H, HIP_HALF` → `let` + `setLowerLengths`),
  `tools/anatomy-studio/upper/skeleton.js:72-79` (`UA` fields settable via `setArmLengths`)
- Test: `tests/anatomy/fit.test.mjs`

**Interfaces:**
- Produces: `core/fit.js`: `STANDARD = { height: 1.78, thigh: 0.245 * 1.78, shank: 0.246 * 1.78, ankle: 0.039 * 1.78,
  hipHalf: 0.085, torso: 0.30 * 1.78, upperArm: 0.186 * 1.78, forearm: 0.146 * 1.78, hand: 0.108 * 1.78 }`;
  `fitFromJson(fitJson) -> fit` (reads `height_m`, `segments_m`, falls back to STANDARD scaled by height for anything
  missing; `hipHalf = stance-independent 0.085 * height / 1.78`); `applyFit(fit)` calls `setLowerLengths({ L1: thigh, L2:
  shank, ANKLE_H: ankle, HIP_HALF: hipHalf })` and `setArmLengths({ upperArm, forearm, hand, grip: 0.45 * hand })`;
  `resetFit()` = `applyFit(STANDARD)`; `currentFit()`.
  `lower/model.js`: `export let L1, L2, ANKLE_H, HIP_HALF` (initial values unchanged) and
  `export function setLowerLengths({ L1, L2, ANKLE_H, HIP_HALF })`. `upper/skeleton.js`: `UA` stays an exported object;
  `export function setArmLengths({ upperArm, forearm, hand, grip })` assigns into it. Importers that read `L1` etc. get
  the live binding (ES module `let` exports); any module that copied a length into its own `const` at load time must be
  changed to read it at call time (grep `L1\b|L2\b|ANKLE_H|HIP_HALF|UA\.` in `lower/`, `upper/`, `full/`).

- [ ] **Step 1: Write the failing test**

```js
// tests/anatomy/fit.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { roundAll } from './serialize.mjs';
import { STANDARD, fitFromJson, applyFit, resetFit, currentFit } from '../../tools/anatomy-studio/core/fit.js';
import * as lower from '../../tools/anatomy-studio/lower/model.js';
import { UA } from '../../tools/anatomy-studio/upper/skeleton.js';
import { solveUpper, U_DEFAULTS } from '../../tools/anatomy-studio/upper/model.js';

const viaJson = v => JSON.parse(JSON.stringify(roundAll(v)));
const fixture = JSON.parse(readFileSync(new URL('./fixtures/lower-solve-1.10.json', import.meta.url), 'utf8'));

test('standard fit is the 1.11 body and leaves every fixture case unchanged', () => {
  assert.equal(STANDARD.thigh, 0.245 * 1.78);
  applyFit(STANDARD);
  for (const { params, S } of fixture.cases) assert.deepEqual(viaJson(lower.solve(params)), S);
});

test('a taller client lengthens the legs and arms, and reset restores', () => {
  const tall = fitFromJson({ height_m: 1.96, segments_m: { thigh: 0.50, shank: 0.49, torso: 0.60, upper_arm: 0.37, forearm: 0.29 } });
  applyFit(tall);
  assert.equal(lower.L1, 0.50); assert.equal(lower.L2, 0.49); assert.equal(UA.upperArm, 0.37);
  assert.ok(Math.abs(lower.HIP_HALF - 0.085 * 1.96 / 1.78) < 1e-9);
  const S = lower.solve({ ...lower.DEFAULTS, ...lower.PRESETS.Ideal, depth: 0.65 });
  const standing = lower.solve({ ...lower.DEFAULTS, ...lower.PRESETS.Ideal, depth: 0 });
  assert.ok(standing.pelvis.y > 1.0, 'a 1.96 m body stands with its hips above 1 m');
  for (const v of Object.values(S.loads)) assert.ok(Number.isFinite(v));
  const US = solveUpper({ ...U_DEFAULTS, uPhase: 0.5 });
  for (const v of Object.values(US.angles)) assert.ok(Number.isFinite(v));
  resetFit();
  assert.equal(lower.L1, 0.245 * 1.78); assert.deepEqual(currentFit(), STANDARD);
  for (const { params, S: S0 } of fixture.cases) assert.deepEqual(viaJson(lower.solve(params)), S0);
});

test('missing segments fall back to the standard body scaled by height', () => {
  const f = fitFromJson({ height_m: 1.60 });
  assert.ok(Math.abs(f.thigh - 0.245 * 1.60) < 1e-9); assert.ok(Math.abs(f.forearm - 0.146 * 1.60) < 1e-9);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd /Users/joshgangaware/Documents/reel-studio-engine && node --import ./tests/anatomy/register.mjs --test tests/anatomy/fit.test.mjs`
Expected: FAIL (`core/fit.js` not found)

- [ ] **Step 3: Implement `core/fit.js` and the `let` exports**

- [ ] **Step 4: Run the whole Studio suite to prove the standard body is unchanged**

Run: `node --import ./tests/anatomy/register.mjs --test tests/anatomy/*.test.mjs`
Expected: PASS, every existing test included.

- [ ] **Step 5: Commit**

```bash
git add tools/anatomy-studio/core/fit.js tools/anatomy-studio/lower/model.js tools/anatomy-studio/upper/skeleton.js tests/anatomy/fit.test.mjs
git commit -m "Anatomy Studio: fit-to-client segment lengths (standard body unchanged)"
```

---

### Task 10: External force in the lower solve

**Files:**
- Create: `tools/anatomy-studio/core/force.js`
- Modify: `tools/anatomy-studio/lower/model.js` (`solve`: optional `p.external`)
- Test: `tests/anatomy/force.test.mjs`

**Interfaces:**
- Produces: `core/force.js`: `externalForce({ point, dir = V(0, -1, 0), frac }) -> { point, dir, frac }` (point in world
  metres, `frac` = load as a fraction of body weight, dir unit); `combinedCom(bodyCom, forces) -> Vector3` =
  `(bodyCom + Σ frac_i · point_i) / (1 + Σ frac_i)` for gravity-aligned forces (dir ≈ (0,-1,0)); non-vertical forces
  come in phase 3 and throw `RangeError('only gravity-aligned forces in this version')` for now.
  `lower/model.js solve(p)`: when `p.external` is `{ alongTrunk: m, forward: m, frac }` (a held load, `frac` ≥ 0),
  the load point is `lumbarBase + trunkDir · alongTrunk + trunkForward · forward` and the pelvis balance uses
  `combinedCom`; the output gains `S.external = { point, frac }` and `S.com` stays the body COM, with `S.comTotal` the
  combined one. `frac` 0 or `p.external` absent: output identical to today (fixtures).

- [ ] **Step 1: Write the failing test**

```js
// tests/anatomy/force.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { roundAll } from './serialize.mjs';
import { V } from '../../tools/anatomy-studio/core/math.js';
import { externalForce, combinedCom } from '../../tools/anatomy-studio/core/force.js';
import { solve, DEFAULTS, PRESETS } from '../../tools/anatomy-studio/lower/model.js';

const viaJson = v => JSON.parse(JSON.stringify(roundAll(v)));
const fixture = JSON.parse(readFileSync(new URL('./fixtures/lower-solve-1.10.json', import.meta.url), 'utf8'));
const ideal = extra => solve({ ...DEFAULTS, ...PRESETS.Ideal, depth: 0.65, ...extra });

test('combinedCom', () => {
  const c = combinedCom(V(0, 1, 0), [externalForce({ point: V(0, 1.2, 0.2), frac: 0.25 })]);
  assert.ok(Math.abs(c.z - 0.04) < 1e-9 && Math.abs(c.y - 1.04) < 1e-9);
  assert.throws(() => combinedCom(V(), [externalForce({ point: V(), dir: V(1, 0, 0), frac: 0.2 })]), RangeError);
});

test('no external load: fixtures unchanged, frac 0 identical', () => {
  for (const { params, S } of fixture.cases) {
    assert.deepEqual(viaJson(solve(params)), S);
    const S0 = solve({ ...params, external: { alongTrunk: 0.3, forward: 0.12, frac: 0 } });
    assert.deepEqual(viaJson({ ...S0, external: undefined, comTotal: undefined }), S);
  }
});

test('a goblet load in front moves the body back over the foot and loads the knee less, hips more or equal', () => {
  const plain = ideal(), loaded = ideal({ external: { alongTrunk: 0.30, forward: 0.12, frac: 0.25 } });
  assert.ok(loaded.pelvis.z < plain.pelvis.z - 0.005, 'pelvis sits further back');
  assert.ok(Math.abs(loaded.comTotal.z - plain.com.z) < 0.02, 'the combined mass still balances over the foot');
  assert.equal(loaded.external.frac, 0.25);
  assert.ok(loaded.external.point.z > loaded.pelvis.z, 'the load is in front of the pelvis');
  for (const v of Object.values(loaded.loads)) assert.ok(Number.isFinite(v) && v >= 0);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --import ./tests/anatomy/register.mjs --test tests/anatomy/force.test.mjs`
Expected: FAIL (`core/force.js` not found)

- [ ] **Step 3: Implement**

In `solve`, the pelvis z is placed so the balanced COM sits over `copT`; with a load, balance `combinedCom` instead,
iterating twice (the load point depends on the trunk, which depends on the pelvis).

- [ ] **Step 4: Run the Studio suite**

Run: `node --import ./tests/anatomy/register.mjs --test tests/anatomy/*.test.mjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add tools/anatomy-studio/core/force.js tools/anatomy-studio/lower/model.js tests/anatomy/force.test.mjs
git commit -m "Anatomy Studio: external (held) load in the lower solve"
```

---

### Task 11: The Goblet position in the Upper model

**Files:**
- Modify: `tools/anatomy-studio/upper/model.js` (`U_POSITIONS`, `U_DEFAULTS`, `U_PRESET_POSITIONS`, `solveGoblet`, `SOLVERS`)
- Test: `tests/anatomy/goblet.test.mjs`

**Interfaces:**
- Consumes: `solveLower` with `external` (Task 10), `LOWER_PRESETS`, `barHoldSide`-style arm placement
  (`reachWith`, `armToTarget`), `thorax`, `fit` lengths (Task 9).
- Produces: `U_POSITIONS = ['Bar hold', 'Overhead', 'Push-up', 'Goblet']`; `U_DEFAULTS` gains `uLoad: 0.2` (fraction of
  body weight, 0..0.6) and `uDepthMax: 0.85` (0..1); `U_PRESET_POSITIONS`: `'Ideal'` and `'Pinned shoulder blades'`
  include `'Goblet'` (the Goblet's own patterns are the Lower presets, applied to `P.preset` and the Lower slider keys).
  `solveGoblet(p)`: `lowerParams = { ...LOWER_DEFAULTS, ...pick(p, LOWER_SLIDERS), exercise: 'Squat', depth:
  uDepthMax · phase, external: { alongTrunk: 0.30, forward: 0.12, frac: uLoad } }` with `LOWER_SLIDERS = ['stance',
  'toeOut', 'pronation', 'gluteMed', 'knee', 'heel', 'big', 'little', 'lean']` (each taken from `p` when present, else
  the Lower default); rib cage on the trunk as the bar hold; the hands hold the load: both palms target the load point
  (`held = { centre: external point, radius: 0.09 }`), elbows pointing down and slightly forward (pole rib-cage local
  `(0.2, -1, 0.3)`), ER needed read back as the bar hold does, no deficit mechanics in this version; blades free unless
  pinned (`k = 1 - uBlade` retracts/depresses as the bar hold). Returns the bar-hold shape with `held` instead of `bar`,
  `position: 'Goblet'`, `angles` as the bar hold (`hipFlex`, `kneeFlex`, `dorsi`, `comFwd`, `pelvicTilt`, `trunkLean` =
  the trunk's angle from vertical in degrees, `elbowFlex`), `loads` (the lower solve has per-leg loads only, `lower.legs[i].loads = { quad, hipExt, hipAbd, valgus,
  varus, ankle }`; `legs[0]` is the left leg, the one the readout reports): `knee: loadLevel(legs[0].loads.quad·(1 +
  0.6·uLoad))`, `hips: loadLevel(legs[0].loads.hipExt·(1 + 0.8·uLoad))`, `innerKnee: legs[0].loads.valgus`,
  `outerKnee: legs[0].loads.varus`, `hipAbd: legs[0].loads.hipAbd`, `ankle: legs[0].loads.ankle`,
  `lowBack: loadLevel(0.06 + 0.22·phase + 0.5·uLoad·phase + 0.012·|lean|)`, `innerElbow: loadLevel(0.08 + 0.3·uLoad)`,
  `wrist: loadLevel(0.08 + 0.25·uLoad)`, `frontShoulder: loadLevel(0.06 + 0.2·uLoad)`, `subacromial: 0.05`.

- [ ] **Step 1: Write the failing test**

```js
// tests/anatomy/goblet.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { U_POSITIONS, U_DEFAULTS, U_PRESET_POSITIONS, solveUpper } from '../../tools/anatomy-studio/upper/model.js';
import { solve as solveLower, DEFAULTS, PRESETS } from '../../tools/anatomy-studio/lower/model.js';

const goblet = extra => solveUpper({ ...U_DEFAULTS, uPosition: 'Goblet', ...extra });

test('position, defaults and pattern offer', () => {
  assert.deepEqual(U_POSITIONS, ['Bar hold', 'Overhead', 'Push-up', 'Goblet']);
  assert.equal(U_DEFAULTS.uLoad, 0.2); assert.equal(U_DEFAULTS.uDepthMax, 0.85);
  assert.ok(U_PRESET_POSITIONS.Ideal.includes('Goblet'));
  assert.ok(!U_PRESET_POSITIONS['Limited shoulder ER'].includes('Goblet'));
});

test('the goblet squats the lower body with the held load, hands on the load', () => {
  for (const uPhase of [0, 0.5, 1]) {
    const US = goblet({ uPhase, uLoad: 0.25, uDepthMax: 0.7 });
    assert.equal(US.position, 'Goblet');
    assert.ok(Math.abs(US.lowerParams.depth - 0.7 * uPhase) < 1e-9);
    assert.equal(US.lowerParams.external.frac, 0.25);
    assert.ok(US.held && US.held.radius === 0.09);
    for (const s of US.sides) assert.ok(s.hold.distanceTo(US.held.centre) < 0.12, 'hands at the load');
    for (const v of Object.values(US.angles)) assert.ok(Number.isFinite(v));
    for (const [k, v] of Object.entries(US.loads)) assert.ok(v >= 0 && v <= 1.2, `${k} ${v}`);
  }
});

test('Ideal reads low at a typical load; load raises the knee, hip, elbow and low back monotonically', () => {
  for (const uPhase of [0, 0.5, 1]) {
    const US = goblet({ uPhase, uLoad: 0.3, preset: 'Ideal' });
    for (const k of ['innerElbow', 'wrist', 'frontShoulder', 'subacromial', 'lowBack', 'innerKnee', 'outerKnee'])
      assert.ok(US.loads[k] <= 0.35, `Ideal ${k} ${US.loads[k]} at phase ${uPhase}`);
  }
  let prev = goblet({ uPhase: 1, uLoad: 0 });
  for (const uLoad of [0.2, 0.4, 0.6]) {
    const cur = goblet({ uPhase: 1, uLoad });
    for (const k of ['knee', 'hips', 'lowBack', 'innerElbow']) assert.ok(cur.loads[k] >= prev.loads[k], k);
    prev = cur;
  }
});

test('lower sliders pass through: Knees caving glows the inner knee', () => {
  const US = goblet({ uPhase: 1, ...PRESETS['Knees caving'], preset: 'Knees caving' });
  assert.ok(US.loads.innerKnee > 0.5);
  assert.ok(Math.abs(US.lowerParams.knee - PRESETS['Knees caving'].knee) < 1e-9);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --import ./tests/anatomy/register.mjs --test tests/anatomy/goblet.test.mjs`
Expected: FAIL (`U_POSITIONS` has three entries)

- [ ] **Step 3: Implement `solveGoblet`**

- [ ] **Step 4: Run the Studio suite**

Run: `node --import ./tests/anatomy/register.mjs --test tests/anatomy/*.test.mjs`
Expected: PASS (the existing `defaults and patterns` test in `upper.test.mjs` asserts `U_DEFAULTS` exactly: extend
that assertion with `uLoad: 0.2, uDepthMax: 0.85`, and `U_PRESET_POSITIONS.Ideal` now equals the four positions).

- [ ] **Step 5: Commit**

```bash
git add tools/anatomy-studio/upper/model.js tests/anatomy/goblet.test.mjs tests/anatomy/upper.test.mjs
git commit -m "Anatomy Studio: Goblet position (whole body squats a held load; Lower patterns pass through)"
```

---

### Task 12: Goblet in the Studio rig, GUI, cameras and docs

**Files:**
- Modify: `tools/anatomy-studio/upper/rig.js` (draw `US.held` as a sphere of its radius at the hands; readout rows
  for Goblet: trunk lean, hip/knee/ankle flexion, knee vs big-toe line from `US.lower`, loads), `tools/anatomy-studio/upper/region.js`
  (`PHASE_NAME['Goblet'] = 'Squat depth'`, `COMPARE_GAP['Goblet'] = 0.7`, `STORY['Goblet'] = 'Pinned shoulder blades'`, GUI:
  a `Load` folder with `uLoad` (0..0.6, step .01, "Load (× body weight)") and `uDepthMax` (0..1, "Depth reached"), and
  the Lower `Pattern` dropdown + Foot and Hip & knee folders shown for Goblet (reuse `lower/region.js buildGui`'s folder
  code by exporting its `footFolder(gui, P, touch)` and `hipKneeFolder(gui, P, touch)`), `cams`: `reach` includes the
  held load), `tools/anatomy-studio/README.md` (Goblet in Upper body), `CHANGELOG.md`.
- Test: `tests/anatomy/upper-region.test.mjs` additions.

**Interfaces:**
- Consumes: `solveGoblet` output (Task 11).
- Produces: `lower/region.js` exports `footFolder`, `hipKneeFolder`; `upper/region.js sanitize` keeps `uLoad` in
  [0, 0.6] and `uDepthMax` in [0, 1]; `exportName` for Goblet: `anatomy_goblet_<preset>_<W>x<H>.zip`.

- [ ] **Step 1: Write the failing tests** (append to `tests/anatomy/upper-region.test.mjs`, following its existing
  pattern of loading the region through the scene stub)

```js
test('Goblet: GUI folders, sanitize ranges, export name, cameras fit the load', () => {
  const P = { ...SHARED_DEFAULTS, ...lower.DEFAULTS, ...U_DEFAULTS, region: 'Upper', uPosition: 'Goblet', uLoad: 2, uDepthMax: -1 };
  upper.sanitize(P);
  assert.equal(P.uLoad, 0.6); assert.equal(P.uDepthMax, 0);
  assert.equal(upper.exportName({ ...P, uPreset: 'Ideal', preset: 'Knees caving' }, 1080, 1920), 'anatomy_goblet_knees-caving_1080x1920.zip');
  const cams = upper.cams({ ...P, uLoad: 0.3, uDepthMax: 0.85 });
  assert.ok(cams.Front && cams.Side && cams['45°']);
  const gui = fakeGui(); const { folders } = upper.buildGui(gui, { ...P, uLoad: 0.2, uDepthMax: 0.85 }, () => {}, { onPlay() {}, onPosition() {} });
  assert.ok(folders.some(f => f.title === 'Load'));
  assert.ok(folders.some(f => f.title === 'Foot') && folders.some(f => f.title === 'Hip & knee'));
});

test('Goblet rig draws the held load and the readout names the knee line', () => {
  const rig = upper.makeRig(scene);
  rig.update({ ...SHARED_DEFAULTS, ...lower.DEFAULTS, ...U_DEFAULTS, uPosition: 'Goblet', uPhase: 1, uLoad: 0.25 });
  assert.ok(rig.root.children.length > 0);
  assert.ok(rig.dyn.held, 'a held-load mesh exists');
  const el = { innerHTML: '' };
  upper.renderReadout(el, { ...SHARED_DEFAULTS, ...lower.DEFAULTS, ...U_DEFAULTS, uPosition: 'Goblet', uPhase: 1 }, rig, rig, 'Front');
  assert.match(el.innerHTML, /big-toe line/); assert.match(el.innerHTML, /Load/);
});
```
(`fakeGui` exists in that file or is a 10-line stub recording folders with `title` and `add` chains; add it if missing.)

- [ ] **Step 2: Run to verify they fail**

Run: `node --import ./tests/anatomy/register.mjs --test tests/anatomy/upper-region.test.mjs`
Expected: FAIL (no Load folder; `uLoad` not clamped)

- [ ] **Step 3: Implement the rig, region and docs changes**

README: a "Goblet" bullet under Upper body positions (what it shows, Load and Depth reached, the Lower patterns apply)
and a line under Accuracy: "A held load is a second mass in the balance; the body shifts back over the foot by the
load's share of the total."

- [ ] **Step 4: Run the Studio suite and open the Studio to look**

Run: `node --import ./tests/anatomy/register.mjs --test tests/anatomy/*.test.mjs`
Expected: PASS.
Then `python3 -m http.server 8791 --bind 127.0.0.1 --directory tools/anatomy-studio`, open Region Upper, Position
Goblet, play the rep: the load sits at the chest in both hands, the figure squats, pattern Knees caving glows the inner
knee. Take a screenshot for the PR.

- [ ] **Step 5: Commit**

```bash
git add tools/anatomy-studio tests/anatomy/upper-region.test.mjs CHANGELOG.md
git commit -m "Anatomy Studio: Goblet drawing, GUI, cameras and docs"
```

---

### Task 13: Stage factory (scene.js refactor)

**Files:**
- Create: `tools/anatomy-studio/core/stage.js`
- Modify: `tools/anatomy-studio/core/scene.js` (becomes: `export const { renderer, scene, camera, controls, ground } =
  createStage(document.getElementById('view'), { width: innerWidth, height: innerHeight, clear: 0x111214 })` and
  `export { MAT, capsule, sphere } from './stage.js'`)
- Test: existing `tests/anatomy/*.test.mjs` (the scene stub still intercepts `core/scene.js`; `stage.js` must import
  nothing DOM at module load so Node can load it when `rig.js` imports `MAT` from `scene.js`... keep `MAT`, `capsule`,
  `sphere` defined in `stage.js` with no DOM access, and the stub resolver mapping unchanged).

**Interfaces:**
- Produces: `createStage(el, { width, height, clear = 0x111214, alpha = true }) -> { renderer, scene, camera, controls,
  ground, resize(w, h) }` with the same lights, floor disc, grid, fov 32 and clear colour as today. The Studio page
  behaves exactly as before.

- [ ] **Step 1: Refactor**

- [ ] **Step 2: Run the Studio suite**

Run: `node --import ./tests/anatomy/register.mjs --test tests/anatomy/*.test.mjs`
Expected: PASS

- [ ] **Step 3: Browser check**

Open the Studio (port 8791): all three regions render, orbit works, export works. Resize the window: the view follows.

- [ ] **Step 4: Commit**

```bash
git add tools/anatomy-studio/core/stage.js tools/anatomy-studio/core/scene.js
git commit -m "Anatomy Studio: createStage factory so another page can host a figure"
```

---

### Task 14: Body Engineer page: layout, loading, skeleton, timeline and schedule

**Files:**
- Create: `tools/body-engineer/index.html`, `main.js`, `review.js`, `skeleton.js`, `schedule.js`, `phase.js`
- Test: `tests/anatomy/engineer-schedule.test.mjs`, `tests/anatomy/engineer-phase.test.mjs`

**Interfaces:**
- Consumes: `review.json`/`fit.json` schema (Task 7), the Python `overlay_schedule` cases (Task 8).
- Produces: `schedule.js overlaySchedule(reps, cleanReps, duration, mode = 'auto')` with the same results as Python;
  `phase.js phaseAt(rep, t)` same as Python `reps.phase_at`; `review.js loadReview(files: FileList | File[]) -> { video:
  File, fit, review, pose }` (accepts a `.review.json`, a `fit.json`, a `.pose.json` and one video; throws
  `Error('review.json schema 1 expected')` otherwise); `skeleton.js draw(ctx, lm, size, readsNow, opts)`: the same bones, joints, big-toe line and
  joint labels as Python `draw.skeleton` (tag shown for non-measured reads, punch colour outside thresholds).
  Page layout (`index.html`): left pane the video with a canvas over it; right pane `#view` for the Ideal (Task 15);
  bottom a timeline strip with rep markers and the clean-reps boundary; right column `#panel` (Task 16). A drop zone
  that takes the three files; `?session=` is not supported (no server). Serve with
  `python3 -m http.server 8792 --bind 127.0.0.1 --directory tools` and open `http://127.0.0.1:8792/body-engineer/`
  (the page imports `../anatomy-studio/core/*.js`).
  `window.__engineer = { S (state), load(files), seek(t), setCleanReps(n), update() }`.

- [ ] **Step 1: Write the failing tests**

```js
// tests/anatomy/engineer-schedule.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { overlaySchedule } from '../../tools/body-engineer/schedule.js';
const reps = (n, start = 2, each = 3) => Array.from({ length: n }, (_, i) => ({ index: i + 1, start: start + i * each,
  hold: [start + i * each + 1.4, start + i * each + 1.6], end: start + (i + 1) * each }));
test('shortSetReplays', () => {
  assert.deepEqual(overlaySchedule(reps(3), 3, 12), { skeleton_in: null, ideal_in: null, replay: { from: 1.5, to: 11.5 }, mode: 'replay' });
  assert.equal(overlaySchedule(reps(5), 3, 20).mode, 'replay');
});
test('sixRepsGoLive', () => {
  const s = overlaySchedule(reps(6), 3, 20);
  assert.equal(s.mode, 'live'); assert.equal(s.skeleton_in, 11); assert.equal(s.ideal_in, 12); assert.equal(s.replay, null);
  assert.equal(overlaySchedule(reps(4), 3, 20, 'live').skeleton_in, 11);
  assert.deepEqual(overlaySchedule([], 3, 5), { skeleton_in: null, ideal_in: null, replay: null, mode: 'live' });
});
```
```js
// tests/anatomy/engineer-phase.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { phaseAt } from '../../tools/body-engineer/phase.js';
const r = { start: 2, hold: [3.4, 3.6], end: 5 };
test('phaseAt', () => {
  assert.equal(phaseAt(r, 1), 0); assert.equal(phaseAt(r, 2), 0); assert.ok(Math.abs(phaseAt(r, 2.7) - 0.5) < 1e-9);
  assert.equal(phaseAt(r, 3.4), 1); assert.equal(phaseAt(r, 3.6), 1); assert.ok(Math.abs(phaseAt(r, 4.3) - 0.5) < 1e-9);
  assert.equal(phaseAt(r, 5), 0); assert.equal(phaseAt(r, 6), 0);
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `node --import ./tests/anatomy/register.mjs --test tests/anatomy/engineer-*.test.mjs`
Expected: FAIL (modules missing)

- [ ] **Step 3: Implement the page shell, loading, skeleton, timeline, schedule and phase**

Frame loop: the video element drives time; each frame interpolates landmarks from `<stem>.pose.json` (Task 7) the
way `pose.at` does (a 40-line JS port in the page's `pose.js`; `loadReview` takes the pose file as the fourth file).
The skeleton appears per the schedule (fade 0.5 s); scrubbing anywhere works.

- [ ] **Step 4: Run the tests and look at the page**

Run: `node --import ./tests/anatomy/register.mjs --test tests/anatomy/engineer-*.test.mjs`
Expected: PASS. In the browser with a session from the synthetic data (write one with `run_review` on a synth clip:
`python3 -c` using `tests/body/synth` and a 1-pixel dummy video is fine for the loader), the timeline shows the reps,
the skeleton draws on the canvas after the clean reps.

- [ ] **Step 5: Commit**

```bash
git add tools/body-engineer tests/anatomy/engineer-schedule.test.mjs tests/anatomy/engineer-phase.test.mjs
git commit -m "Body Engineer page: load a session, skeleton on the video, timeline and overlay schedule"
```

---

### Task 15: The Ideal figure: fit, camera, phase lock, depth, overlay alignment

**Files:**
- Create: `tools/body-engineer/camera.js`, `tools/body-engineer/ideal.js`, `tools/body-engineer/align.js`
- Modify: `tools/body-engineer/main.js`
- Test: `tests/anatomy/engineer-align.test.mjs`, `tests/anatomy/engineer-camera.test.mjs`

**Interfaces:**
- Consumes: `createStage` (Task 13), `UpperRig` and `solveUpper` with Goblet (Tasks 11-12), `applyFit`/`fitFromJson`
  (Task 9), `phaseAt`, `review.suggestion.studio`, `fit.json`, `review.camera`.
- Produces: `camera.js`: `cameraFromFit(camera: { yaw_deg }, fitHeight: number, dist = 3.1) -> [pos, target]` with
  `target = (0, 0.6 · fitHeight / 1.78, 0)`, `pos = target + dist · (sin(yaw), 0, cos(yaw))` lifted to `y = 0.9 ·
  fitHeight / 1.78` (yaw 0 → the Studio's Front; +90 → camera at +x, the subject's left; -90 → -x).
  `ideal.js`: `class Ideal { constructor(viewEl, fitJson, studio) ; setPattern(name) ; setStudio(partial) ; update(phase) ;
  project(point) -> {x, y} (pixels in the 3D canvas) ; pelvisPx() ; shoulderPx() ; render() ; exportFrames(opts) }`:
  builds a stage, `applyFit(fitFromJson(fitJson))`, an `UpperRig`, `P = { ...SHARED_DEFAULTS, ...lower.DEFAULTS,
  ...U_DEFAULTS, region: 'Upper', ...studio }` (Goblet, the suggested preset's sliders, `uLoad`, `uDepthMax`), camera from
  the review's camera. `update(phase)` sets `uPhase = phase` so the figure reaches the client's own depth at phase 1
  (`uDepthMax`), and places the ghost marker: a thin horizontal line in the 3D scene at the hip height the Studio's own
  Ideal (depth 0.85) would reach, visible when `uDepthMax < 0.85 - 0.05`.
  `align.js similarity(aFrom, bFrom, aTo, bTo) -> { s, theta, tx, ty }`: the similarity transform mapping segment
  aFrom→bFrom onto aTo→bTo (scale, rotation, translation); `applyTo(ctx, T)` sets the canvas transform. Overlay mode
  draws the 3D canvas onto the video canvas through the transform from (Ideal pelvis, Ideal shoulder-mid) to (client
  pelvis mid, client shoulder mid), alpha 0.55, smoothed over the last 5 frames (exponential, factor 0.4). Beside mode
  shows the 3D pane as is, with the figure scaled to the same pixels-per-metre as the client via `fitCamera`.

- [ ] **Step 1: Write the failing tests**

```js
// tests/anatomy/engineer-align.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { similarity } from '../../tools/body-engineer/align.js';
test('similarity maps the segment exactly', () => {
  const T = similarity({ x: 100, y: 500 }, { x: 100, y: 300 }, { x: 400, y: 900 }, { x: 440, y: 500 });
  const map = p => ({ x: T.s * (Math.cos(T.theta) * p.x - Math.sin(T.theta) * p.y) + T.tx,
                      y: T.s * (Math.sin(T.theta) * p.x + Math.cos(T.theta) * p.y) + T.ty });
  const a = map({ x: 100, y: 500 }), b = map({ x: 100, y: 300 });
  assert.ok(Math.abs(a.x - 400) < 1e-6 && Math.abs(a.y - 900) < 1e-6 && Math.abs(b.x - 440) < 1e-6 && Math.abs(b.y - 500) < 1e-6);
  assert.ok(Math.abs(T.s - Math.hypot(40, 400) / 200) < 1e-9);
});
```
```js
// tests/anatomy/engineer-camera.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { cameraFromFit } from '../../tools/body-engineer/camera.js';
test('cameraFromFit', () => {
  const [front, t] = cameraFromFit({ yaw_deg: 0 }, 1.78);
  assert.ok(Math.abs(front.x) < 1e-9 && front.z > 3 && Math.abs(front.y - 0.9) < 1e-9 && Math.abs(t.y - 0.6) < 1e-9);
  const [left] = cameraFromFit({ yaw_deg: 90 }, 1.78);
  assert.ok(left.x > 3 && Math.abs(left.z) < 1e-9, 'camera on the subject\'s left (+x)');
});
test('cameraFromFitRightSide', () => {
  const [right, t] = cameraFromFit({ yaw_deg: -90 }, 1.96);
  assert.ok(right.x < -3 && Math.abs(right.z) < 1e-9);
  assert.ok(Math.abs(t.y - 0.6 * 1.96 / 1.78) < 1e-9, 'target scales with the client');
});
```
`camera.js` imports only `three` and `core/math.js`, so Node can load it; `ideal.js` imports `stage.js` (and through it
`three/addons`, which the Node resolver does not map) and is checked in the browser.

- [ ] **Step 2: Run to verify they fail**

Run: `node --import ./tests/anatomy/register.mjs --test tests/anatomy/engineer-align.test.mjs tests/anatomy/engineer-camera.test.mjs`
Expected: FAIL

- [ ] **Step 3: Implement `camera.js`, `align.js`, `ideal.js`, wire overlay/beside into `main.js`**

Overlay arrives per the schedule (`ideal_in`, or the replay's first frame when scrubbing into the replay region, which the
page simulates by looping the replay stretch after the raw pass when playing).

- [ ] **Step 4: Run the tests and look**

Run: `node --import ./tests/anatomy/register.mjs --test tests/anatomy/engineer-*.test.mjs`
Expected: PASS. In the browser: the Ideal appears over the client at rep 4 (or in the replay), pelvis on pelvis, squats
to the client's depth, ghost line shows when the client is shallow; beside mode shows the same figure in the 3D pane.

- [ ] **Step 5: Commit**

```bash
git add tools/body-engineer tests/anatomy/engineer-align.test.mjs tests/anatomy/engineer-camera.test.mjs
git commit -m "Body Engineer page: fitted, camera-matched Ideal, phase-locked and aligned over the client"
```

---

### Task 16: Panel: readouts with tags, pattern and sliders, restrictions, differences, warnings

**Files:**
- Create: `tools/body-engineer/panel.js`, `tools/body-engineer/diff.js`
- Modify: `tools/body-engineer/main.js`
- Test: `tests/anatomy/engineer-diff.test.mjs`

**Interfaces:**
- Consumes: `review.reads`, `review.suggestion`, `review.warnings`, `review.thresholds` (Task 7), `Ideal` (Task 15),
  `lower/region.js footFolder/hipKneeFolder` (Task 12), the Studio's `renderUpperReadout`.
- Produces: `diff.js differences(thresholds, clientReads, idealReads) -> [{ read, side?, delta, segment }]` where
  `clientReads` are the client's reads at the current rep's bottom (per-side kept), `idealReads` the same ids read off
  the Ideal's solve: `knee_vs_toe_line` per side = `(leg.knee.x − leg.toWorld(FOOT_PTS.bigToeTip).x) · leg.ls · 100`
  cm (+ outside; `leg = US.lower.legs[i]`, `FOOT_PTS` from `lower/model.js`), `trunk_angle` = `US.angles.trunkLean`,
  `heel_lift` 0, `load_over_midfoot` = `(US.lower.external.point.z − midFootZ) · 100` with `midFootZ` as the bar hold
  computes it, returning
  one entry per read whose |client − ideal| exceeds its threshold, `segment` being the bone to light up (`'shin-left'`,
  `'shin-right'`, `'trunk'`, `'foot-left'`, `'foot-right'`); `idealReadsFrom(US) -> reads`.
  `panel.js render(el, state)` shows: warnings first (camera, few reps), the suggestion (pattern dropdown preselected,
  the five Lower patterns), the Studio's own sliders for the Goblet (Load, Depth reached, Foot, Hip & knee via the
  exported folders in a lil-gui instance), **Restrictions**: "Ankle blocked" (sets `lean` +12 and `big` −0.1, `little`
  +0.1 on the Ideal only), "Limited depth" (caps `uDepthMax` at the client's measured depth; on by default), clean reps
  (1..5), overlay / beside, replay auto/always/never, and the readouts table: one row per read, value with unit, the tag
  as a chip for non-measured reads, red when outside the threshold, per-side rows for per-side reads; below it the
  Studio readout for the current pattern (the why). Differences light the listed segments on the skeleton in the punch
  colour and on the Ideal's matching bones (emissive) when the overlay is on.

- [ ] **Step 1: Write the failing test**

```js
// tests/anatomy/engineer-diff.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { differences, idealReadsFrom } from '../../tools/body-engineer/diff.js';
import { solveUpper, U_DEFAULTS } from '../../tools/anatomy-studio/upper/model.js';
import { DEFAULTS, PRESETS } from '../../tools/anatomy-studio/lower/model.js';
const TH = { knee_vs_toe_line: 1.5, trunk_angle: 5, load_over_midfoot: 4, heel_lift: 1 };
const ideal = idealReadsFrom(solveUpper({ ...U_DEFAULTS, ...DEFAULTS, ...PRESETS.Ideal, uPosition: 'Goblet', uPhase: 1, uDepthMax: 0.7 }));
test('a caving knee and a collapsing trunk light their segments; a near miss does not', () => {
  const client = { knee_vs_toe_line: { left: { value: -4 }, right: { value: ideal.knee_vs_toe_line.left.value + 1.0 } },
                   trunk_angle: { value: ideal.trunk_angle.value + 12 }, heel_lift: { left: { value: 0.4 }, right: { value: 0.2 } } };
  const d = differences(TH, client, ideal);
  assert.deepEqual(d.map(x => x.segment).sort(), ['shin-left', 'trunk']);
  assert.ok(d.find(x => x.segment === 'shin-left').delta < -2);
});
test('restrictionMovesIdealNotDifferences', () => {
  const blocked = idealReadsFrom(solveUpper({ ...U_DEFAULTS, ...DEFAULTS, ...PRESETS.Ideal, uPosition: 'Goblet', uPhase: 1, uDepthMax: 0.7, lean: 12 }));
  assert.ok(blocked.trunk_angle.value > ideal.trunk_angle.value + 5, 'the Ideal leans more with a blocked ankle');
  const client = { trunk_angle: { value: blocked.trunk_angle.value + 1 } };
  assert.deepEqual(differences(TH, client, blocked), [], 'a client matching their own Ideal shows no difference');
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `node --import ./tests/anatomy/register.mjs --test tests/anatomy/engineer-diff.test.mjs`
Expected: FAIL

- [ ] **Step 3: Implement `diff.js`, `panel.js`, wire into `main.js`**

- [ ] **Step 4: Run the tests and look**

Run: `node --import ./tests/anatomy/register.mjs --test tests/anatomy/engineer-*.test.mjs && python3 -m unittest discover tests`
Expected: PASS. In the browser: change the pattern and the Ideal changes; tick Ankle blocked and the Ideal leans more
with no new red rows; a caving client lights the shins red.

- [ ] **Step 5: Commit**

```bash
git add tools/body-engineer tests/anatomy/engineer-diff.test.mjs
git commit -m "Body Engineer page: readouts with tags, pattern and sliders, restrictions, difference highlights"
```

---

### Task 17: Exports, README, CHANGELOG

**Files:**
- Create: `tools/body-engineer/export.js`, `tools/body-engineer/README.md`
- Modify: `tools/body-engineer/main.js`, `CHANGELOG.md`, `README.md` (engine: `review` in the command list and a short
  "Body Engineer" section pointing at the tool README), `tools/anatomy-studio/README.md` (one line: the Body Engineer page
  uses the Studio's figure; link).
- Test: browser check in Task 18; `tests/body/test_render.py` already covers the manifest reader.

**Interfaces:**
- Produces: `export.js exportOverlay(engineer, { from, to, fps = 30 }) -> zip download named
  `<stem>_overlay_<W>x<H>.zip` with `manifest.json` `{ fps, start: from, layout, frames: [...] }` and transparent PNGs
  of the Ideal (and the ghost line) only: `layout: 'over'` frames are the aligned figure at the video's size; `'beside'`
  frames are the 3D pane at the video's height and the pane's width (the page's current mode decides), for every frame
  from `from` to `to` (defaults: the schedule's `ideal_in` to the video end, or the replay stretch); `exportStudioFrames(engineer, opts)` = the Studio's
  `exportFrames` with the fitted Goblet rig over one rep to the client's depth (reel material, 9:16 by default);
  buttons in the panel: "Export overlay frames (.zip)", "Export Ideal only (alpha frames)", and the command line to run
  next shown in a copyable box:
  `reel-engine review <video> --exercise goblet-squat --session <dir> --compose <zip> -o <stem>.review.mp4`.
  README (`tools/body-engineer/README.md`): what it is, the two users, how to film (the card text), the command line
  (`review` with every flag), the page (serve, drop the four files, what each control does, the tags, replay rule), the
  exports and how they reach a reel (`alpha-clip`, `"alpha": true`), accuracy note (teaching tool, not a measurement;
  inferred reads are inferences), and the schema of `fit.json`/`review.json`.
  CHANGELOG 1.12.0: Body Engineer phase 1 (engine `review`, the page, the Goblet position, fit-to-client, external
  load, hands in `pose.KEEP` with VERSION 3), and the sentence "Every existing Anatomy Studio reading is unchanged (fixture
  tests)".

- [ ] **Step 1: Implement exports and docs**

- [ ] **Step 2: Round trip**

Export an overlay zip from the page for the synthetic session, then:
`reel-engine review <dummy.mov> --exercise goblet-squat --session <dir> --compose <zip> -o out.mp4` must fail cleanly on a
1-pixel dummy video with a message naming the video; with real footage (Task 18) it writes `out.mp4`.

- [ ] **Step 3: Run everything**

Run: `python3 -m unittest discover tests && node --import ./tests/anatomy/register.mjs --test tests/anatomy/*.test.mjs`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add tools/body-engineer CHANGELOG.md README.md tools/anatomy-studio/README.md
git commit -m "Body Engineer: overlay and Ideal exports, README, CHANGELOG (1.12.0)"
```

---

### Task 18: Browser check with real footage, fixtures, PR

**Files:**
- Create: `tests/body/fixtures/goblet-front.review.json`, `tests/body/fixtures/goblet-side.review.json` (the engine's
  output on the coach's footage, for regression: a test `test_fixture_reviews_still_validate` that loads them and checks
  the schema and that `suggestion.pattern` is one of the card's patterns).
- Test: manual steps below; the PR description records them with screenshots.

- [ ] **Step 1: Get the footage**

Ask the coach for two goblet squat sets, front and side (phone at hip height, whole body, 5+ reps), placed in a folder;
set `BODY_ENGINEER_FOOTAGE` to it. Copy nothing into the repo but the two review JSONs.

- [ ] **Step 2: Run the engine on it**

```bash
reel-engine review "$BODY_ENGINEER_FOOTAGE/goblet-front.mov" --exercise goblet-squat --view front --session /tmp/be-check --height 1.80 --weight 84 --load 16 --render
reel-engine review "$BODY_ENGINEER_FOOTAGE/goblet-side.mov" --exercise goblet-squat --view auto --session /tmp/be-check --render
```
Check: `fit.json` has `sources.thigh == "side"`, both review JSONs exist, the MP4s play, the skeleton arrives after rep 3
(or the set replays), key reads are drawn by the joints, no bare number for an inferred read.

- [ ] **Step 3: Page check**

Serve `tools`, open the page, drop `goblet-front.mov`, `fit.json`, `goblet-front.review.json`, `goblet-front.pose.json`.
Check each: warnings (none expected), suggestion matches what you see, the Ideal appears on rep 4 pelvis-on-pelvis and
squats to the client's depth, ghost line if shallow, differences light where expected, Ankle blocked changes the Ideal
only, beside mode, clean reps 1..5, replay always, export overlay zip, compose with `--compose` and play the MP4; export
Ideal-only frames and run `reel-engine alpha-clip` on them. Repeat for the side video (Ideal from the correct side).

- [ ] **Step 4: Run `REEL_ENGINE_E2E=1 python3 -m unittest tests.body.test_render`**

Expected: PASS.

- [ ] **Step 5: Commit fixtures, push, open the PR**

```bash
git add tests/body/fixtures tests/body/test_review.py
git commit -m "Body Engineer: review fixtures from real footage"
git push -u origin feature/body-engineer-phase1
gh pr create --base feature/anatomy-week-6-hip-abduction-single-leg --head feature/body-engineer-phase1 --title "Human Body Engineer phase 1: goblet squat review (1.12.0)" --body-file /tmp/be-pr.md
```
The PR body: what was built (design and cards linked), how it was checked (Steps 2-3 with screenshots), the statement
that every Anatomy Studio fixture passes unchanged, and ends with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
Do not merge.
