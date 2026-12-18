# The Ideal from the coach's own squat: design (2026-12-18)

The Ideal figure the Studio, Body Engineer and the phone Engineer draw is today a hand-set figure: its trunk lean,
pelvis path and depth are formulas a builder chose so the sliders looked plausible. On the first phone test (12/17) the
coach saw it squat a different squat from the one he teaches, on both clips. This design replaces those formulas with
curves measured from the coach's own filmed goblet squat. Companions: `2026-12-09-body-engineer-design.md`,
`2026-12-09-body-engineer-exercise-cards.md`, `2026-12-17-engineer-phone-design.md`.

## Intent

The Ideal is the coach's squat, fitted to the client's proportions, stance, depth and load. When the coach plays the
Ideal beside a client, the figure moves the way he moves and the way he coaches: knees first, trunk upright over the
shins, hips sitting down between the heels. Every fault pattern stays what it is today: a named departure from the
Ideal, so Compare and the Knees caving story keep their meaning, now against the right baseline.

Why now: the figure is the centre of the teaching tool. A figure that squats wrong teaches wrong, and the coach
cannot use it on the floor until it squats his squat.

## Goals

- A **reference**: curves over squat depth measured from the coach's model sets (one front clip, one side clip),
  stored as numbers only, that drive the Ideal's motion for the goblet squat in the Studio, Body Engineer and the
  phone Engineer.
- A **command** that builds the reference from a reviewed session on the Mac, so a new pair of model sets replaces
  the reference in one step, and the coach can re-film whenever his standard changes.
- The engine's own numbers follow the reference: the client's depth and trunk lean are measured against the coach's
  curves, not the old constants.
- A check that closes the loop: the coach's model sets, reviewed by the engine, read **Ideal**. If they do not, the
  thresholds disagree with the coach and that is surfaced, not hidden.

## Non-goals

- Deadlift, pulldown and the other cards. The same shape serves them later; the goblet squat is the one card that
  reads today.
- Grading reps (tempo, range, positions). Parked separately; the reference gives it a baseline later.
- Building the reference on the phone. The phone keeps sessions but has no file export; the Mac command is the path.
- Changing the fault presets, the cave chain, the stories, or the Studio's upper body.
- Single-leg squat and Single-leg stance. They keep today's formulas until the coach films those.

## Anti-goals

- The coach's video or landmarks in the public engine repo. The reference is a few dozen numbers per curve; the
  clips and `pose.json` stay in Dropbox and the session folder, never committed. The reference file names no person.
- A figure that is the coach's exact body. The curves are normalised to segment lengths and applied to the client's
  fit, stance, toe-out, depth and load. The client never sees "the coach's" anything.
- Smoothing the coach into someone else. The curves are the median of his reps, lightly smoothed. No averaging with
  the old formulas.
- A silent fallback. When the reference is missing the figure uses today's formulas and says so in the Studio's
  readout and the review's footage notes, so nobody mistakes the old figure for his.

## Constraints

- Repos and units as in the companions: the engine (public) owns the pages, the model and the Python review; the app
  syncs `tools/engineer`, `tools/body-engineer` and `tools/anatomy-studio` by commit. Client-facing output stays in
  inches, feet, pounds and whole degrees; metric only inside the engine. No dashes in client copy.
- The app's sync copies the three tools folders as they are; the pages never fetch JSON at runtime. The reference
  therefore ships as a **JS module** (`tools/anatomy-studio/lower/reference.js`) and a **JSON twin**
  (`reel_engine/body/reference/goblet_squat.json`), both written by the command, with a test that the two match
  number for number (as `test_cards.py` already checks `PRESETS` against the JS).
- "Both at 0 give the figure as before, to the digit": with no reference the solver is byte-identical to today, so the
  existing JS solve fixtures hold. New fixtures cover the reference path.
- The coach's standing rules: knee over the big toe is correct; big-toe ball and inside heel; rib cage, pelvis and
  centre of mass first. The reference is measured; the rules decide what a reading means (see Open rulings).
- Fixtures are regenerated, never hand-edited; footage never committed.

## Approaches considered

1. **Curves into the existing Studio figure (chosen).** Measure trunk lean, hip drop, shin angle, knee path and the
   front-view knee line from the coach's clips as curves over depth; the Studio solver reads them in place of its
   formulas and keeps everything else (IK, sliders, patterns, loads, the Goblet upper body). Smallest change, every
   downstream feature keeps working, and the reference is a small file of numbers.
2. **Replay the coach's skeleton.** Store his tracked landmarks per phase and retarget them to the client. Truer to
   his exact motion, but it puts a person's landmarks in a public repo, loses the solver's loads and pattern offsets,
   and the retargeting is a project of its own. Rejected.
3. **Hand-tune the formulas to his numbers.** Read his angles off the clips and edit the constants by hand. Fast once,
   wrong on the next re-film, and no check that the figure matches him. Rejected.

## The design

### 1. Filming the model sets

The coach films as a client does, by the card's instructions: tripod at hip height, whole body in frame including the
feet, one set per view, front then side, a plain background. Builder's protocol (the coach's calls are in Open
rulings): five reps, his usual goblet load, his standard depth, his normal tempo with a deliberate one-second pause at
the bottom (the rep finder keys on the hold). The clips go to the Mac by AirDrop into Dropbox under
`9 Body Engineer/Josh model <date>/` (read only to the engine), and are reviewed as the 12/10 session was:

```bash
reel-engine review goblet-front.mov goblet-side.mov --exercise goblet-squat --session "$S" --height 1.88 --load 11.3
```

### 2. `reel-engine reference`

```bash
reel-engine reference --session DIR --exercise goblet-squat [--reps 1-5] [--write]
```

Reads the session's `fit.json`, both `<stem>.review.json` and `<stem>.pose.json`. For each clean rep of each clip it
walks every pose sample inside the rep, computes the rep's depth at that sample from the clip's own hip levels
(`(hip_y - standing_y) / (deepest_y - standing_y)`, the same `depthPhase` the pages use), and the reads below through
the card's own functions (`Ctx` and the `_trunk_angle`, `_shin_angle`, `_knee_travel`, `_hip_drop`,
`_knee_vs_toe_line` functions in `goblet_squat.py`), so the reference and the review measure the same thing the same
way. Samples are binned by depth into eleven bins (0.0 to 1.0 by 0.1), descent and ascent pooled, and each bin takes
the median over all reps. Bins with fewer than three samples are filled by linear interpolation from their neighbours.
A rep whose review footage block carries a warning is left out and listed.

Curves (side clip, normalised so they fit any body):

| Curve | From | Normalised by |
|---|---|---|
| `trunk_lean_deg` | `_trunk_angle` | none (degrees from vertical, toward the toes) |
| `shin_deg` | `_shin_angle` | none |
| `hip_drop` | `_hip_drop` | leg length (thigh + shank) from `fit.json` |
| `hip_back` | hip-mid x behind ankle-mid x, positive behind the ankle | leg length (report only, a check on the geometry, not applied) |

Curves (front clip): `knee_line` per side (`_knee_vs_toe_line`, normalised by height; positive is outside the big-toe
line, negative inside, the read's own sign), averaged across sides into one curve with the left-right difference kept
as `knee_line_asym` for the report only. `stance_half` and `toe_out` are
recorded for the report but not applied: those stay the client's.

The command prints a report (per curve: the eleven values, the spread across reps at the bottom, how many samples per
bin, which reps were used) and, with `--write`, writes:

- `reel_engine/body/reference/goblet_squat.json`: `schema`, `exercise`, `made` (date), `source` (the two stems and
  the session's height and load, no names), `bins`, the curves, `coach_bottom` (the depth 1.0 hip drop in leg
  lengths, which is what "the coach's depth" means from then on), and `legs` (thigh and shank as fractions of height,
  for the shin-to-pelvis geometry).
- `tools/anatomy-studio/lower/reference.js`: `export const GOBLET_REFERENCE = {...}` with one curve per line, plain
  number literals, generated, headed "written by reel-engine reference, do not edit".

Without `--write` it only reports, so the coach can look at a model set before it becomes the Ideal.

### 3. The solver reads the curves

`tools/anatomy-studio/lower/model.js solve(p)` gains `p.reference` (the `GOBLET_REFERENCE` object or null). The
Studio's Lower and Upper regions and Body Engineer pass it for `exercise: 'Squat'` (so the Goblet and the plain
squat), never for the single-leg exercises. With `p.reference` null nothing changes.

With a reference, depth means **the coach's bottom is 1.0**: `uDepthMax` is the client's bottom as a fraction of the
coach's (section 4), and the solver's `d = uDepthMax * phase` is read straight off the curves. A client who stops short
reads them part way down; a client who goes deeper reads past 1.0 by linear extension of the last two bins, capped at
1.25. (Today `uDepthMax` is a fraction of the Studio's fixed 0.47 m drop; that meaning goes away with the reference.)
Then:

- `hipY = ANKLE_H + L1 + L2 - 0.012 - hip_drop(dc) * (L1 + L2)` replaces `d * 0.47`. This also fixes today's flaw
  that the fixed 0.47 m leaves a tall client's hip well above the knee at "full depth".
- `lean = trunk_lean_deg(dc) + p.lean + LEAN_BLOCKED * kOut * d` replaces `8 + 38 * d + ...`. The fault presets' `lean`
  stays an offset.
- The pelvis's fore-aft place comes from the shin alone: the knee sits at `ankle + L2 * (sin shin(d), cos shin(d))`
  in the sagittal plane, and the pelvis z is the point at `hipY` a thigh length behind that knee (the hip is always
  behind the knee in a squat; `hip_back` in the report is the check that the measured hip agrees). Hip drop, shin and
  thigh length fix the pelvis, so nothing else is matched. The centre-of-mass balance loop is skipped for the reference
  path (the coach's set was balanced in life; the loads readout still computes `comFwd` from the figure as before). The
  knee's sideways place keeps today's rule (the big-toe line plus the `knee`, pronation and glute med sliders) with
  `knee_line(d) * client_height` added to it in metres as the Ideal's own offset, positive outward, so the Ideal's knee
  tracks where the coach's knee tracks and the fault sliders move it from there.
- The reference applies to the Studio's `Squat` exercise whether or not a load is held (the Lower region's plain squat
  and the Goblet position both solve it); the held load changes only the loads readout, as today.
- Pelvis tilt keeps `10 * d` plus the sliders: the review's `pelvis_tilt` read is an unsigned hint and not fit to drive
  the figure. Noted as a later improvement once the side pelvis read is signed.

`tests/anatomy/lower.test.mjs` and the solve fixtures keep passing unchanged (reference off). A new
`reference.test.mjs` checks, with a **test reference** (see section 7): reference off is byte-identical to today; with
the reference, the figure at the coach's own fit and depth reproduces his bottom numbers within 1 degree of trunk and
shin and 1 cm of hip height; the extension past 1.0 is linear and capped; each fault preset still moves the figure off
the Ideal in the same direction as before.

### 4. The engine follows the reference

`goblet_squat.py studio_settings` uses the reference where it used constants: `uDepthMax = hip_drop_mean /
(coach_bottom * leg)` instead of `/ (0.47 * leg)`, and a fault pattern's `lean = trunk_mean - trunk_lean_deg(uDepthMax)`
instead of `- (8 + 38 * uDepthMax)`. `tests/body/synth.py` builds its synthetic trunk from the same curve. The review
JSON gains `reference: {exercise, made}` so a page can say which Ideal it was judged against; a review with no
reference gets a footage note "Judged against the built-in figure, not the coach's reference."

The ghost line (`STUDIO_DEPTH`, today the depth fraction 0.85) means "the coach's bottom" when a reference exists: it is
drawn at depth 1.0 and shown when the client's `uDepthMax` is under 1.0 by the existing tolerance.

### 5. The loop closes

`tests/body/test_reference.py`: the reference JSON matches the JS module; the curves are monotone where they should be
(hip drop non-decreasing, shin non-decreasing) and within sane bounds; and, run against the model session's own
reviews regenerated with the reference in place, both clips' `suggestion.pattern` is `Ideal`. That last test is the
one that tells the coach when a threshold disagrees with his squat. It is skipped when the session is not on the
machine (CI has no footage), and the README records its last pass by hand, with the date. **A failure stops the
reference from shipping**: the builder brings the coach the numbers (which read, by how much, against which
threshold) and the coach rules; moving a threshold is his decision and is not part of this work.

### 6. What the coach sees

Nothing new to tap. The Ideal in the Studio, in Body Engineer and on the phone squats the coach's squat at the
client's depth. The Studio's readout panel shows "Ideal: coach reference, <date>" or "Ideal: built-in figure" so the
source is never in doubt. The Studio's `Ideal` preset values are unchanged (they are slider offsets, all zero but foot
pressure).

### 7. What ships first, before the model sets exist

The first change carries the command, the solver path, the engine's reference-aware settings and the tests, with
**no shipped reference**: the Studio and the phone keep the built-in figure and say so. The tests use a reference built
by the command from the coach's 12/10 session (numbers only, under `tests/body/fixtures/`, made and regenerated like
the review fixtures, never shipped as the Ideal: the coach chose fresh model sets for that). When the model sets are
filmed and reviewed, the command writes the real reference in a second, small change, and the loop-closing check runs
for the first time.

## Open rulings (the coach's)

1. **The model sets' load and depth.** Builder's default: his usual goblet bell and his standard coaching depth. He
   names the bell weight and whether "standard depth" is hip crease at the knee or his full comfortable depth.
2. **Rule against footage on the knee line.** Today "Ideal" means knee over the big-toe line. If his model set's knees
   read a little outside the line (the 12/10 set read 3.2 and 1.8 inches outside under the current threshold of
   1.5 cm, 0.6 inch), which wins: the Ideal follows the footage and the threshold is widened to fit him, or the
   footage is re-filmed until it reads over the line? Builder's recommendation: footage wins and the threshold moves,
   because the threshold was a builder's number too; but it is his rule to make.

## Left to the builder

- The exact binning and smoothing (eleven bins, median, linear fill) and the report's layout.
- The sagittal geometry's edge cases (a shin angle the thigh cannot reach at that hip height: clamp to the reachable
  pose and report it).
- Where `p.reference` is threaded through the Studio's regions and Body Engineer's panel.
- Fixture regeneration order and the README notes.
