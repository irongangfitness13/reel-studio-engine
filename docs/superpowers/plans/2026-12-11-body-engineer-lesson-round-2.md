# Body Engineer lesson round 2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Land Josh's four answers on the first real lessons: a rib flare-back pattern, a second pattern on the verdict card at a near-tie, cue copy in his voice, and overlay frames keyed by stretch.

**Architecture:** The card (`goblet_squat.py`) gains a ninth pattern that scores and freezes on the backward extreme of the existing `rib_tilt` read, with direction and threshold keyed per pattern (as the knee line already is). The planner (`lesson.py`) adds an `also` line to the verdict when `suggest.rank` returns a close runner-up. The renderer (`render.py`) picks sequence frames from the stretch an output clip belongs to instead of by source time alone. Cue copy is a data change in `goblet_squat_cues.py`.

**Tech Stack:** Python 3.14 (`~/.local/share/reel-engine/venv/bin/python3.14`, run from the worktree root; the venv's installed reel_engine is stale), unittest; Node tests untouched. Branch `feature/body-engineer-lesson` (PR #9), worktree `.worktrees/week-6`.

**Spec:** `docs/superpowers/specs/2026-12-11-body-engineer-lesson-round-2-design.md` (and, where it is silent, `docs/superpowers/specs/2026-12-10-body-engineer-teaching-video-design.md`).

## Global Constraints

- Anything a client sees: inches, feet, pounds, whole degrees; metric only inside the engine (`units.fill`).
- No "measured", "inferred" or "confirmed" on the lesson video. No dash in any cue line. A freeze line carries the direction in words and takes the magnitude (`{value}`).
- The plan forbids tuning reads or thresholds to force a headline; the flare-back thresholds are Josh's: **start 6°, full 15°**.
- `rib_tilt` stays one signed read relative to standing, positive = forward; "Rib cage tips forward" is unchanged.
- The `also` line appears only when the runner-up is not Ideal and scores within **0.05** of the winner; VERDICT_S is 11 s with it, 8 s without.
- Review documents stay schema 2; fixtures `tests/body/fixtures/goblet-*.review.json` are regenerated from the cached pose JSONs, never hand-edited.
- Commits end with `Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>`. Nothing is pushed by a task.

## Review Focus

1. A set whose ribs flare back on one rep and tip forward on another: both patterns must score from their own extreme, and a freeze under the flare-back headline must never land on the forward moment (Task 2 test).
2. A rep where `rib_tilt` is None throughout: `worst_back` is None, the rule scores 0, nothing raises (Task 1 test).
3. A near-tie between two driver patterns, and a near-tie where the runner-up is Ideal: only the first gets an `also` line (Task 4 test).
4. An overlay manifest with fewer stretches than the spec has clips (an export from an older plan): `SpecError` naming both counts, not a silent blank (Task 5 test).
5. A lesson with an `also` line that runs past 60 s: the warning fires on the 11 s verdict (Task 4 test).

---

### Task 1: The card keeps both rib tilt extremes and scores "Rib cage flares back"

**Files:**
- Modify: `reel_engine/body/cards/goblet_squat.py` (PATTERNS, DRIVER, EVIDENCE, STUDIO_PRESET_OF, `_one`, `_stats`/`summarise`, RULES, THRESHOLDS area)
- Modify: `reel_engine/body/cards/goblet_squat_cues.py` (one new block)
- Test: `tests/body/test_suggest.py`, `tests/body/test_reads.py` (or wherever `_one`'s worst is already tested: `grep -n worst_t tests/body/*.py`)

**Interfaces:**
- Produces: per-rep rows and summary rows of every read in `FORWARD_WORST` carry `worst_back` and `worst_back_t` (signed minimum of the same smoothed, edge-excluded series; the hold mean when it is lower; None when the read is None). Other reads do not get the keys.
- Produces: `PATTERNS` includes `"Rib cage flares back"` after `"Rib cage tips forward"`; `DRIVER["Rib cage flares back"] == "ribs"`; `EVIDENCE["Rib cage flares back"] == ["rib_tilt"]`; `STUDIO_PRESET_OF["Rib cage flares back"] == "Ideal"`.
- Produces: `PATTERN_SIGN = {("Rib cage flares back", "rib_tilt"): -1}` and `PATTERN_THRESHOLDS = {("Rib cage flares back", "rib_tilt"): 6.0}`; `KNEE_SIGN` folds into `PATTERN_SIGN` as `("Knees caving", "knee_vs_toe_line"): -1` and `("Knees shoved out", "knee_vs_toe_line"): +1` (keep `KNEE_SIGN` as a derived alias so nothing else breaks).
- Produces: `WORST_KEY_OF = {("Rib cage flares back", "rib_tilt"): "worst_back"}`: the per-rep key a pattern reads for a read (default `"worst"`).
- Produces: rule `_rib_flares(s)` = `_sc(-min(_vals(s, "rib_tilt", "worst_back")) if any else None, 6.0, 15.0)`, registered in RULES after `_rib_tips`.
- Produces: `CUES["Rib cage flares back"]` draft block: headline, cost, two fixes, `freeze["rib_tilt"]` with `{value}`, `"draft": True`.

- [ ] **Step 1: Write the failing rule and extremes tests**

```python
# tests/body/test_suggest.py
def test_rib_flares_scores_the_backward_extreme_only(self):
    rule = dict(card.RULES)["Rib cage flares back"]
    self.assertEqual(card.PATTERN_SIGN[("Rib cage flares back", "rib_tilt")], -1)
    self.assertEqual(rule({"rib_tilt": {"mean": 10.0, "worst": 10.0, "worst_back": 2.0}}), 0.0)   # forward only
    self.assertEqual(rule({"rib_tilt": {"mean": -12.0, "worst": -5.0, "worst_back": -12.0}}), 0.8)   # 12/15
    self.assertEqual(rule({"rib_tilt": {"mean": -5.0, "worst": -5.0, "worst_back": -5.0}}), 0.0)   # under 6°
    self.assertEqual(rule({"rib_tilt": {"mean": None, "worst": None, "worst_back": None}}), 0.0)
    self.assertEqual(rule({}), 0.0)

def test_flare_back_is_a_driver_pattern_with_a_cue(self):
    self.assertEqual(card.DRIVER["Rib cage flares back"], "ribs")
    self.assertEqual(card.EVIDENCE["Rib cage flares back"], ["rib_tilt"])
    self.assertIn("{value}", card.CUES["Rib cage flares back"]["freeze"]["rib_tilt"])
    self.assertEqual(card.PATTERN_THRESHOLDS[("Rib cage flares back", "rib_tilt")], 6.0)
```

```python
# the per-rep test, beside the existing worst/worst_t test for _one (synth set: ribs tip 10° forward at 0.4 s
# into the rep and flare 14° back at the bottom; see tests/body/synth.py for how the existing test builds one)
def test_forward_worst_reads_keep_the_backward_extreme_too(self):
    row = <the rib_tilt per-rep row from the synth review>
    self.assertAlmostEqual(row["worst"], 10.0, delta=1.5)
    self.assertAlmostEqual(row["worst_back"], -14.0, delta=1.5)
    for key in ("worst_t", "worst_back_t"):
        self.assertTrue(rep_start < row[key] < rep_end)
    self.assertNotIn("worst_back", <a per-rep row of knee_vs_toe_line>)
```

- [ ] **Step 2: Run them, expect failures** — `python3.14 -m unittest tests.body.test_suggest -v` fails on KeyError "Rib cage flares back"; the per-rep test fails on KeyError "worst_back".

- [ ] **Step 3: Implement.** In `_one`, when `rid in FORWARD_WORST`, run a second pass over the same `smooth` list (same `lo..hi` window and fallback) keeping the signed minimum as `worst_back, worst_back_t`, compare the hold mean the same way, and add both keys to the returned dict. Carry them through `_stats`/`summarise` the way `worst`/`worst_t`/`worst_rep` are carried (summary `worst_back` = the lowest per-rep `worst_back`, with its `worst_back_t` and `worst_back_rep`). Add the pattern to PATTERNS, DRIVER, EVIDENCE, STUDIO_PRESET_OF, RULES; add `PATTERN_SIGN`, `PATTERN_THRESHOLDS`, `WORST_KEY_OF`; add the cue block (draft wording; Task 6 replaces it).

- [ ] **Step 4: Run the body suite** — `python3.14 -m unittest discover tests` : the two fixture tests in `tests/body/test_review.py` may now fail on the old fixtures (they are regenerated in Task 3): if `test_fixture_headlines_follow_the_drivers` or the schema/keys test fails ONLY because the fixture lacks `worst_back`, mark that failure in the report; everything else passes.

- [ ] **Step 5: Commit** — `git add reel_engine/body/cards/ tests/body/` ; message "Card: rib_tilt keeps its backward extreme; Rib cage flares back pattern (6/15)".

### Task 2: The lesson freezes and slows on the pattern's own extreme and threshold

**Files:**
- Modify: `reel_engine/body/lesson.py` (`_fault_way`, `_thresholds` use, `worst_rep`, `pick_freezes`)
- Test: `tests/body/test_lesson.py`

**Interfaces:**
- Consumes: Task 1's `PATTERN_SIGN`, `PATTERN_THRESHOLDS`, `WORST_KEY_OF`, per-rep `worst_back`/`worst_back_t`.
- Produces: `_fault_way(card, rid, pattern, w)` consults `card.PATTERN_SIGN.get((pattern, rid))` first, then `FAULT_SIGN`; `worst_rep` and `pick_freezes` read the per-rep key `card.WORST_KEY_OF.get((pattern, rid), "worst")` (and its `_t`) for the headline pattern's reads, and the threshold `card.PATTERN_THRESHOLDS.get((pattern, rid), th[rid])`; a freeze's `value` is the magnitude (`abs`).

- [ ] **Step 1: Write the failing tests**

```python
def test_flare_back_headline_freezes_on_the_backward_moment(self):
    # review built like test_worst_rep_follows_the_fault_direction: pattern "Rib cage flares back",
    # rep 2: rib_tilt worst +9 at t 5.0 (forward), worst_back -11 at t 5.6; rep 3: worst +3, worst_back -4
    plan = lesson.build(review, FIT, "x.mov", {"slow": 1, "freezes": 2})
    self.assertEqual(lesson.worst_rep(review), 1)
    f = plan["freezes"][0]
    self.assertEqual((f["read"], f["rep"], f["t"], f["value"]), ("rib_tilt", 2, 5.6, 11.0))
    self.assertIn("11°", f["text"])

def test_flare_back_uses_its_own_threshold(self):
    # same shape, worst_back -7 (over 6°, under the forward read's 8°): one freeze; worst_back -5: none
```

- [ ] **Step 2: Run, expect failures** — the freeze lands on t 5.0 / value 9 (or none).
- [ ] **Step 3: Implement** in `_fault_way`, `worst_rep`, `pick_freezes` per the Interfaces block; `_size` takes the signed value for the backward key (negate so "bigger" means worse) or simply compares magnitudes under a `PATTERN_SIGN` of −1.
- [ ] **Step 4: Run** `python3.14 -m unittest tests.body.test_lesson -v` — all pass (fixture tests aside, as Task 1).
- [ ] **Step 5: Commit** — "Lesson: freezes and the slow rep follow the pattern's own extreme and threshold".

### Task 3: Fixtures regenerated; the side set headlines the flare-back

**Files:**
- Modify: `tests/body/fixtures/goblet-front.review.json`, `tests/body/fixtures/goblet-side.review.json` (regenerated), `tests/body/test_review.py`, `tests/body/fixtures/README.md` (one line: what changed)

**Interfaces:**
- Consumes: the regeneration recipe in `tests/body/fixtures/README.md` ("re-read after a card change without the footage"): `review.run_review` with a `pose_source` returning the cached pose JSONs in `/private/tmp/claude-501/s/416395885302/scratchpad/be-fixtures/` and `width=2160, height=3840`; `fit.json` there.

- [ ] **Step 1: Regenerate both fixtures** with that recipe (a short script in the scratchpad, not committed). Confirm schema 2, `size` [2160, 3840], the same key set plus `worst_back`/`worst_back_t` on FORWARD_WORST reads only.
- [ ] **Step 2: Read the side fixture's suggestion**: `ranked[:3]`. Expected from the spec: `"Rib cage flares back"` first with a score near 0.7 (worst_back about −9 to −12°); if it is not first, STOP and report the ranked list and the per-rep `worst_back` values (DONE_WITH_CONCERNS) rather than changing any threshold.
- [ ] **Step 3: Update the fixture tests** — in `tests/body/test_review.py`, `test_fixture_headlines_follow_the_drivers` asserts side pattern `"Rib cage flares back"` and front `"Pelvis drops to one side"` (unchanged); add to the fixture-shape test that every FORWARD_WORST per-rep row carries `worst_back` and that `test_freezes_sit_inside_their_rep_in_both_fixtures` in `test_lesson.py` still passes with the side lesson now freezing (assert the side plan with default options has at least one freeze and that freeze's read is `rib_tilt`).
- [ ] **Step 4: Run the whole suite** — `python3.14 -m unittest discover tests`: 0 failures, 0 expected failures.
- [ ] **Step 5: Commit** fixtures, tests, README line — "Fixtures regenerated for the flare-back pattern; side set headlines Rib cage flares back".

### Task 4: A second pattern on the verdict card

**Files:**
- Modify: `reel_engine/body/suggest.py` (expose the runner-up), `reel_engine/body/lesson.py` (`build`, `total`, `out_time`, `plan_stage` warning), `reel_engine/body/cards/goblet_squat_cues.py` (`also` key on every fault block), `reel_engine/body/cards/goblet_squat.py` (if CUES validation lists keys)
- Test: `tests/body/test_suggest.py`, `tests/body/test_lesson.py`

**Interfaces:**
- Produces: `suggest.runner_up(ranked, within=0.05) -> str | None`: the second entry's pattern when it is not `"Ideal"` and `ranked[0][1] - ranked[1][1] <= within`, else None. `suggest()` stores it as `suggestion["also"]` (None when absent) so the review document carries it.
- Produces: `plan["verdict"]["also"]`: `{"pattern": name, "text": CUES[name]["also"]}` or None; `VERDICT_S` stays the constant 8 and a new `verdict_s(plan_or_verdict) -> 8 | 11` is used by `build`, `total`, `out_time` and `stretches`' per-stretch extra; the overlay for the `also` text is `{"type": "explanation", "text": ..., "y": 0.80, "max_h": 0.10, **span}` and the verdict freeze's `duration` is `verdict_s`.
- Produces: every fault block in CUES has an `also` line (one sentence, second person, draft).

- [ ] **Step 1: Write the failing tests**

```python
# test_suggest.py
def test_runner_up_within_five_hundredths_and_not_ideal(self):
    self.assertEqual(suggest.runner_up([("Pelvis drops to one side", 0.463), ("Knees shoved out", 0.462)]), "Knees shoved out")
    self.assertIsNone(suggest.runner_up([("Centre of mass drifts forward", 0.5), ("Ideal", 0.5)]))
    self.assertIsNone(suggest.runner_up([("Knees caving", 0.6), ("Pelvis drops to one side", 0.5)]))
    self.assertIsNone(suggest.runner_up([("Ideal", 0.9)]))

# test_lesson.py
def test_a_near_tie_adds_an_also_line_and_three_seconds(self):
    # review with suggestion pattern "Pelvis drops to one side", also "Knees shoved out"
    plan = lesson.build(review, FIT, "x.mov", {})
    self.assertEqual(plan["verdict"]["also"]["pattern"], "Knees shoved out")
    also = [o for o in plan["spec"]["overlays"] if o["text"] == plan["verdict"]["also"]["text"]][0]
    self.assertEqual((also["y"], also["max_h"]), (0.80, 0.10))
    self.assertEqual(also["end"] - also["start"], 11)
    self.assertEqual(plan["spec"]["clips"][-1]["freeze"][-1]["duration"], 11)
    self.assertAlmostEqual(lesson.total(plan), lesson.total(plan_without_also) + 3, places=2)

def test_front_fixture_carries_the_knee_also_line(self):
    plan = lesson.build(front_fixture, FIT, "x.mov", {})
    self.assertEqual(plan["verdict"]["also"]["pattern"], "Knees shoved out")   # 0.463 vs 0.462 (Task 3's fixture)

def test_plan_warns_past_60_s_with_the_also_line(self):  # the 60 s warning counts the 11 s verdict
```

- [ ] **Step 2: Run, expect failures** (AttributeError `runner_up`, KeyError `also`).
- [ ] **Step 3: Implement** per the Interfaces block. The review document's `suggestion["also"]` is what `build` reads (so the page and the plan agree); a review without the key (older document) behaves as None.
- [ ] **Step 4: Run** `python3.14 -m unittest tests.body.test_suggest tests.body.test_lesson -v` — pass. Regenerate the fixtures once more with Task 3's script so they carry `suggestion["also"]` (front: "Knees shoved out"; side: None or whatever the ranking gives) and run the whole suite.
- [ ] **Step 5: Commit** — "Verdict card: a second pattern at a near-tie (also line, 11 s verdict)".

### Task 5: Sequence frames keyed by stretch

**Files:**
- Modify: `reel_engine/render.py` (`read_sequence`, `sequence_listing`, `frame_listing`'s `pick` call, `mask_listing`'s pick signature)
- Test: `tests/test_render_sequences.py`

**Interfaces:**
- Produces: `read_sequence(path, work) -> list[list[(t, Path, step)]]`: one sorted list per manifest stretch, in manifest order (callers that flattened it update).
- Produces: `frame_listing(listing, empty, pick, compose)` calls `pick(src, clip_index)` with the segment's `sg["clip"]`; `mask_listing`'s pick accepts and ignores the second argument.
- Produces: `sequence_listing` picks from `frames[clip_index]` only; when `len(frames) != len(self.clips)` it raises `SpecError(f"sequence {k + 1}: {len(frames)} stretches for {len(self.clips)} clips")`.

- [ ] **Step 1: Write the failing test** in `SequenceLayerTests`, beside `test_sequence_rides_speed_and_freezes` (reuse its red/blue PNG set-up):

```python
def test_frames_come_from_the_output_clip_s_own_stretch(self):
    # two clips over the same source second 0..1 (clip 0 at speed, clip 1 slow x2); manifest stretch 0 = red at
    # 2 fps, stretch 1 = blue at 2 fps, both from 0.0. Render; sample a frame inside clip 0 and one inside clip 1.
    self.assertEqual(colour_at(clip_0_frame), RED)
    self.assertEqual(colour_at(clip_1_frame), BLUE)

def test_a_manifest_with_the_wrong_stretch_count_is_refused(self):
    with self.assertRaisesRegex(SpecError, "1 stretches for 2 clips"): render(...)
```

- [ ] **Step 2: Run, expect failures** (both frames red; no SpecError).
- [ ] **Step 3: Implement** per the Interfaces block; update `test_read_sequence_from_a_zip_holds_each_frame_one_step` for the nested return and `lesson.skeleton_sequence` / `compose_stage` if they read `read_sequence` directly (`grep -rn read_sequence reel_engine tests`).
- [ ] **Step 4: Run** `python3.14 -m unittest tests.test_render_sequences tests.body.test_lesson -v` — pass; then the whole suite.
- [ ] **Step 5: Commit** — "Render: sequence frames come from the output clip's own stretch".

### Task 6: Cue copy in Josh's voice

**Files:**
- Modify: `reel_engine/body/cards/goblet_squat_cues.py` (every block: headline, cost, fix, freeze lines, also)
- Test: `tests/body/test_cards.py` (or where CUES is validated)

**Interfaces:**
- Consumes: the approved copy, handed to the implementer as a file `<workspace>/cues-approved.md` (the controller drafts it with the `iron-gang-voice` skill and Josh approves it before this task is dispatched).
- Produces: CUES with the approved wording verbatim; blocks stay `"draft": True` until Josh says otherwise in the file (then `False`).

- [ ] **Step 1: Write the failing test** — `test_cues_follow_the_client_copy_rules`: for every block and every string in it: no `-`/`–`/`—`, none of "measured", "inferred", "confirmed" (case-insensitive), every `freeze` line contains `{value}` exactly once (except reads with no unit, per the first design), each `fix` has exactly two lines, `also` is one sentence ending in a full stop. Expect it to fail if any current line breaks a rule; otherwise it passes before the copy change and guards it.
- [ ] **Step 2: Apply the approved copy verbatim.**
- [ ] **Step 3: Run** the whole suite; the fixture `suggestion["cue"]` fields change: regenerate the fixtures with Task 3's script and commit them in the same commit.
- [ ] **Step 4: Commit** — "Cues: coaching copy in Josh's voice".

### Task 7: Docs, re-render, deliverables

**Files:**
- Modify: `CHANGELOG.md` (under 1.13.0: the four changes, one bullet each), `README.md` and `tools/body-engineer/README.md` (pattern list, the `also` line, the stretch-keyed frames; drop the glow-at-speed known-limit sentence)

- [ ] **Step 1: Docs** as above; run the whole suite once more.
- [ ] **Step 2: Commit** — "Docs: lesson round 2".
- [ ] **Step 3: Re-render both lessons** on this HEAD exactly as `.superpowers/sdd/2026-12-10-body-engineer-teaching-video`'s `final-render-report.md` did (the controller hands the implementer a copy of that report): review → plan → page export (headless Chrome) → compose, both in the background; probe (1080x1920, side and front within 45–60 s with the end card, front 3 s longer than before); extract the verdict frames and the side's first freeze frame and look at them (side: flare-back freeze with "°" value, headline on the ribs; front: `also` line at the bottom of the card, legible, nothing overlapping); replace ONLY the four files `goblet-side.lesson.mp4`, `goblet-front.lesson.mp4`, `goblet-side.lesson.spec.json`, `goblet-front.lesson.spec.json` in `~/Library/CloudStorage/Dropbox/Iron Gang Content Engine/9 Body Engineer/Josh 2026-12-10/`.
- [ ] **Step 4: Report** headlines, freezes, totals, probe results, frames seen. No push (the controller pushes after the final review).
