# Body Engineer: side reads and the level guard

Date: 2026-12-13. Follows the footage robustness design (2026-12-12), whose build left four open points for Josh;
this is his answer to them (ruled 2026-12-13: "write it up"). Branch `feature/body-engineer-lesson` (PR #9) or
its successor; the main checkout and `main` are never touched.

## Intent

The footage robustness build made the front view read against the feet and the side view read against its
standing frame. Four things were left honest but rough, and all four turn up on Josh's own clean tripod clips or
on the degraded copies made from them:

1. A side phone that moves is warned but its two standing-relative distances (hip drop, heel lift) are kept, so a
   degraded side copy carries wrong numbers next to a warning (heel lift of minus 6 cm on the zoomed copy).
2. The side "moved" detector counts the toe landmark sinking about 1 inch at the bottom of every rep as the phone
   moving, so the clean side clip warns "moved about 2 inches" when nothing moved.
3. The side heel lift is read on both feet. The far foot hides behind the near leg and the pose model guesses it,
   so the far heel swings from 1 inch up to 0.7 inches down from rep to rep while the near heel sits within
   0.4 cm of standing.
4. A front view levels itself from the toe line, and a foot ahead of the other tilts that line just like a rolled
   phone (2 inches of stagger reads as about 2.4 degrees); the dead zone is a step at 3 degrees. A side view
   reads no roll at all, so a tilted side phone gets no warning.

These are read-quality fixes to the engine. No new reads, no new patterns, no client-facing change.

## Goals

- The side moved warning fires only when the phone (or the feet) moved between standing moments, and when it
  fires the reads it would corrupt are dropped, not shown.
- Josh's clean side clip reviews with no warnings.
- The side heel lift reads the foot the camera can see, and only that one.
- A front view does not level itself from a staggered stance; it says so instead.
- A tilted side phone is named in a warning, in whole degrees, with no correction (Josh's ruling of 2026-12-13
  stands: no side correction).
- The front five fixtures keep every read, warning, rep and suggestion byte for byte; their footage block gains
  one key (`staggered`, section 4) and nothing else. The side five are regenerated and the README records what
  moved. Every side headline stays "Rib cage flares back" on the clean clip.

## Non-goals

- Correcting a side view's roll, scale or drift. Side reads stay against the standing frame.
- A per-frame side anchor that survives the sinking toe (a different landmark, a floor fit). Not now.
- Changing any threshold of the previous design (dead zone 3.0, moved 1.0 in / 0.10, clamp, window, coverage).
- The front stance stagger as a read of its own ("you stand staggered"). It is a filming note only.
- The headline tie on the front clip (0.455 vs 0.454) and the twist reads under tilt. Open, separate.

## Anti-goals

- A number shown next to a warning that says the number is wrong. Drop it or do not warn.
- Levelling a front view from the body. The floor is the feet; the hips and shoulders are what we are reading
  and must not become the reference. They may veto the feet, never replace them.
- A side warning that reads "could be off by N degrees" with N a guess. The lean quoted is the lean seen.
- Any read that moves on the front fixtures. If one does, the build stops and comes back to Josh.
- Dashes as punctuation, or "measured", "inferred", "confirmed" in anything a client sees.

## Constraints (binding)

- Units: inches and whole degrees in warnings; metres and centimetres inside the engine.
- No dashes as punctuation in warnings or page copy.
- Every threshold below is a module constant and Josh's call; the builder uses these values until he changes them.
- Fixtures are regenerated from the session pose caches, never hand edited. Footage, MP4s, `fit.json` and
  `*.pose.json` are never committed. The Dropbox folder is read only.
- Both suites stay green. Pose `VERSION` stays 4; review doc `schema` stays 3 (the `footage` block gains keys,
  loses none).
- Commits end with `Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>`. Nothing is pushed by a task.

## How it works today

`frame.FootFrame` samples every pose frame for the feet. Front: toe span, toe line roll, toe midpoint anchor,
all smoothed by a 0.5 s median; the standing roll (median over the standing window) is applied to every frame
when at or past `DEAD_ZONE_DEG` 3.0. Side: span is heel to toe of each seen side, roll is 0.0, anchor is the toe
midpoint of the seen sides; `per_frame` is False, so reads use the standing scale and standing anchor and the span
and anchor feed `drift()` only. `drift(t0, t1)` returns the anchor's largest move in inches, the largest span
ratio change and (front) the largest roll change over [t0, t1].

`footage.check` takes `drift` over the set (first rep start to last rep end) and warns `MOVED` (front) or
`MOVED_SIDE` (side) when the anchor moved over `MOVED_IN` 1.0 in or the span changed over `MOVED_SCALE` 0.10.
Nothing is dropped on either. Tilt warnings come from `frame.standing_roll`, front only.

In the goblet card, `_heel_lift` is `per_side` and in a side view reads each heel's rise against its standing y
at the standing scale; `_hip_drop` reads the hip midpoint's y against standing. `R.Missing` from a read makes
that rep's value None, and `summarise` copes with None. `Ctx.overlap` (side view) lets a midpoint take
whichever of a left/right pair is seen.

Measured on Josh's clips for this design (scratch pose caches, 2026-12-13):

| Clip | Whole set anchor move | Anchor move between standing moments (median per gap) | Near side ankle to hip lean, standing |
| --- | --- | --- | --- |
| side clean | 1.83 in | 0.67 in | 0.9 deg |
| side roll5 | 2.22 in | 0.24 in | 5.8 deg |
| side far | 2.30 in | 0.26 in | 0.4 deg |
| side zoomin | 5.24 in | 2.42 in (span change 0.099) | 1.1 deg |

Front clean standing lines: toes minus 1.6 deg, hips minus 1.8, shoulders plus 1.0 (the shoulders sit 2.5 deg off
the toes on a level phone). Front roll5: toes 3.1, hips 3.7, shoulders 5.9. Toe to ankle height, left minus
right, is 0.25 in on both: a forward foot lowers its toe and its ankle almost equally in perspective, so that
difference cannot see a stagger; the hip and shoulder lines can, because a stagger leaves them level.

How a stagger tilts the toe line: a foot `d` closer to a phone that looks down at the floor from height `h` at
distance `D` sits lower in the image by about `d * h / D`. A phone at hip height, 3 feet up and 10 feet back, gives
0.3 in of image drop per inch of stagger (`LOOK_DOWN = 0.3`); over Josh's 17 in stance a 2 in stagger tilts the
toe line about 2 degrees, a 3 in stagger about 3. The synthetic squat stands 11.9 in wide (feet at plus and minus
0.085 of the height), so there 4 in of stagger is about 5.8 degrees and 1 in about 1.4.

Side synth (`tests/body/synth.py`): the camera on the client's left (`side="left"`, the default) puts the left
ankle at z minus 0.084 and the right at plus 0.084, camera yaw plus 87; `side="right"` mirrors both. Josh's
side clip: right ankle z minus 0.36, left plus 0.73, yaw minus 82. Smaller z is the near side in both. Synth reps
are 3.0 s raised cosines with 0.8 s of standing between them (`find_reps` gaps 4.6 to 5.4 s and so on).

Side heel visibility over the clean clip: right (near) heel 0.92 mean, left (far) heel 0.65; camera yaw minus
82 degrees (camera on the client's right).

## Approaches considered

**Side moved detector.** (a) Measure drift only across standing moments: the standing window and the gaps
between reps, where the toes are planted; compare the median anchor and median span of each gap against
standing. (b) Raise the side threshold to 2.5 in. (c) Anchor the side on the ankle instead of the toe.
Chosen: (a). It measures the thing we mean (did the camera or the feet move between reps) and keeps the 1.0 in
threshold Josh set. (b) hides a real 2 in move. (c) is a per-frame side anchor, ruled out above.

**Side distances under a moved warning.** (a) Drop hip drop and heel lift (the standing-relative reads) when the
side moved warning fires; keep the angles and the same-frame distances. (b) Rescale from the toe span. (c) Keep
as is. Chosen: (a); it is what the front view already does past its clamp. (b) is what Josh ruled out (the toe
sinks). (c) is the anti-goal.

**Side heel.** (a) Read the near foot only, picked once per set from landmark visibility over the standing
window. (b) Median across reps with a floor. (c) Both. Chosen: (a). On Josh's clip the near heel is within
0.6 cm of standing on every rep, so (b) buys nothing once the far foot is out; it can come back if a near heel
turns out to wobble too. The existing fault threshold stays `THRESHOLDS["heel_lift"]` 1.0 cm.

**Front stagger.** (a) Level from the median of the toe, hip and shoulder lines. (b) Keep the toes as the level
source; when the toe line is past the dead zone and disagrees with both the hip line and the shoulder line by
more than a tolerance, do not correct and warn. (c) Detect stagger from toe to ankle height. Chosen: (b). (a)
makes the body the reference (anti-goal) and would move the front fixtures. (c) cannot see it (table above).
The dead zone becomes a ramp from 2.0 to 3.0 degrees: nothing changes at or past 3.0, so the fixtures hold.

**Side tilt.** (a) Warn from the near side's ankle to hip line while standing, no correction. (b) Correct from
it. (c) Leave it. Chosen: (a); (b) breaks Josh's no side correction ruling and would read a client's standing
lean as a phone tilt. The ankle to hip line is the most vertical standing line on his clips (0.4 to 1.1 deg;
hip to shoulder is 4.7 to 5.0).

## Design

### 1. The near side (side view)

`FootFrame` gains `near_side`: `"l"` or `"r"` for a side view, None for a front view or when the feet frame is
off. Picked once per set: the side whose heel, foot index and ankle have the higher mean visibility over the
standing window (frames where the landmark is present; a landmark absent from a frame counts 0). The standing
window is the fit's stillest second (`fit.standing_window`), so a stepping foot is already outside it. Tie, a
visibility difference under `NEAR_VIS_MARGIN = 0.02`: the side whose ankle has the smaller median z over the
window (the pose model's depth, nearer is smaller; it agrees with the camera estimate's yaw sign on Josh's clip
and on both synths); no z on either: `"r"`.

`Ctx` exposes it as `c.near` (from `c.frame.near_side`). Used by heel lift (2) and the lean (5).

### 2. Side heel lift reads the near foot

`_heel_lift(c, lm, s)` in a side view (`not c.frame.per_frame`): when `s != c.near`, raise `R.Missing("far heel")`
so the far side's value is None in every rep and its summary mean, worst and trend are None. The near side reads
as today (heel y against standing heel y, standing scale). The front view path is unchanged. The far side's
`Missing` is not a tracking loss: `_one`'s coverage rule still applies to the near side only.

Expected on the clean side fixture: `heel_lift.right` unchanged (mean 0.12 cm, worst 0.59), `heel_lift.left`
all None. `suggest` takes the max over the sides seen, so the suggestion scores do not move.

### 3. The side moved detector and the dropped reads

New in `footage.py`:

    moved(frame, data, found_reps) -> {"fired": bool, "anchor_in": float, "scale": float}

Front view: as today (`frame.drift` over the set; fired when `anchor_in > MOVED_IN` or `scale > MOVED_SCALE`).

Side view with 2 or more reps: the standing moments are the gaps between reps,
`(found_reps[i]["end"], found_reps[i + 1]["start"])`, measured against the standing window (the reference; its own
median is the standing anchor by construction); nothing after the last rep (the client walks off). For each moment
take the median smoothed anchor and the median smoothed span over its frames (`frame._anchor`, `frame._span`; a
moment with no readable value is skipped); `anchor_in` is the largest median anchor distance from `standing_anchor`
in inches, `scale` the largest `abs(median span / standing_span - 1)`. Fired on the same thresholds. Side view with
fewer than 2 reps: as the front (whole set), since there are no gaps.

A standing moment counts when it holds at least `MOMENT_MIN_FRAMES = 3` frames with a readable anchor (0.2 s at
15 fps; the synth gaps hold 12, Josh's clips about 25). When no moment counts (every gap too short), the side
falls back to the whole set as the front does; the sinking toe can then warn again, which the fallback accepts
rather than fail silent.

`check` uses `moved` for the warning and for `anchor_drift_in` and `scale_drift` in the footage block, so the side
block's numbers are the ones the warning fired on. The side copy becomes:

    MOVED_SIDE = ("The phone (or the feet) moved during the set by about {n} {inches}. The hip drop and heel lift "
                  "reads are dropped; angles are kept.")

(`moved_text(n, view)` as today: "inch" when n is 1.)

In the card, `SIDE_STANDING_RELATIVE = {"hip_drop", "heel_lift"}`: the two side reads taken against the standing
position. `_one` returns value None (and worst None) for them when the set's side moved check fired; the check
runs once per set and is kept in `c.cache["moved"]` (`footage.moved(c.frame, c.data, c.found_reps)["fired"]`,
side view only; a front view never drops on moved because its reads are rescaled). `footage` does not import the
cards, so the card may import `footage`.

Every consumer of the two reads already tolerates None (`_vals` skips None; the studio `uDepthMax` falls back to
0.85 with no hip drop; the pattern rules score a missing read as no evidence), and the builder adds one end to end
test (reads, `summarise`, `suggest`, `lesson.build`) on a drifted side synth to pin that.

Expected on the fixtures: side clean, roll5 and far lose their moved warning (0.67, 0.24, 0.26 in) and keep every
read; side zoomin keeps a moved warning (2.4 in) and its `hip_drop` and `heel_lift` become None in every rep, so
its ranking and studio numbers may move (recorded in the README; zoomin is warning only and no fixture test pins
its ranking); side feetcut is unchanged (feet frame off, drift zero). Clean side headline stays "Rib cage flares
back".

### 4. The front level guard and the ramp

`FootFrame` (front view, feet frame on) also measures, over the standing window, the hip line angle
(`lHip` to `rHip`, as `_raw` folds the toe line) and the shoulder line angle, each a median over the window's
frames where both landmarks are seen: `standing_hip_roll`, `standing_shoulder_roll` (None when unreadable).

`STAGGER_DEG = 2.0`. The guard: when a correction would apply (`abs(standing_roll) >= RAMP_FROM_DEG`, below) and both
`abs(standing_roll - standing_hip_roll) > STAGGER_DEG` and `abs(standing_roll - standing_shoulder_roll) > STAGGER_DEG`
(with both lines readable), the feet are not trusted for level: `corrected` is False, `roll_at` is 0.0 for every t,
and `staggered` is True. Either line unreadable: no guard, the feet are trusted as today. A side view: `staggered`
False always.

Why both lines: a phone roll tilts toes, hips and shoulders together (roll5: 3.1, 3.7, 5.9); a stagger tilts the
toes alone; a hiked hip tilts the hips alone, and Josh's shoulders sit 2.5 degrees off his toes on a level phone,
so one line disagreeing is a body, two is the floor.

The ramp: `RAMP_FROM_DEG = 2.0`. `roll_at` returns `standing_roll * min(1, (abs(standing_roll) - RAMP_FROM_DEG) /
(DEAD_ZONE_DEG - RAMP_FROM_DEG))` when `RAMP_FROM_DEG <= abs(standing_roll) < DEAD_ZONE_DEG`, the full
`standing_roll` at or past `DEAD_ZONE_DEG` (as today), 0.0 under `RAMP_FROM_DEG`. `corrected` is True from
`RAMP_FROM_DEG`. The front fixtures' standing rolls are minus 1.6, minus 1.8, minus 1.7, 3.1 and 0.0, so none
changes. The tilt warnings keep their thresholds (`TILT_DEG` 3.0): a ramped 2.5 degree roll is corrected a
little and not warned, which is the point of a ramp.

New warning, after the tilt warnings in the table order:

    STAGGERED = ("One foot is ahead of the other while standing, so the phone's level could not be read from the "
                 "feet. Angles are not corrected. Line the toes up before the set.")

Fires when `frame.staggered`; the tilt warnings do not fire with it (nothing was corrected). The footage block
gains `"staggered": bool` (every view; False on a side view) and `roll_deg` keeps reporting the toe line's standing
roll as read, since that is what the image shows.

Addendum 2026-12-16 (the clips Josh filmed that day, brief and results in
`docs/superpowers/plans/2026-12-15-body-engineer-stagger-vs-oblique-clips.md`): the veto also fires on a level phone
that is not square to the client, because the toes sit about three feet below the lens and the near toe projects
lower than the far one (the oblique clip read a 25 degree toe line with the hips at 2, and the guard blamed the
stance). A foot a toe length ahead moves the toe line by a few degrees at most, so the toe line's size says which it
is: `OFF_SQUARE_DEG = 8.0`; a vetoed toe line past it is `off_square`, under it `staggered`. Both apply no roll.

    OFF_SQUARE = ("The phone is off to one side, not straight in front, so the phone's level could not be read from "
                  "the feet. Angles are not corrected. Film straight on next time.")

Fires when `frame.off_square`, in place of STAGGERED and the tilt warnings. The footage block gains
`"off_square": bool` (False on a side view and on every fixture). The camera yaw estimate was the weaker test: the
two square clips read 16 to 19 degrees by it and the oblique one 31.

### 5. The side tilt warning

`FootFrame` (side view, feet frame on) measures `standing_lean`: the near side's ankle to hip line's angle off the
image vertical over the standing window, degrees, median over the frames where both are seen, signed with the
hip to the image right of the ankle positive; None when unreadable or when there is no near side. Front view:
None.

`SIDE_LEAN_DEG = 4.0`. `check` warns, for a side view, when `abs(standing_lean) > SIDE_LEAN_DEG`:

    SIDE_TILTED = ("The phone may be tilted about {n} degrees (or the body leans while standing). A side view's angles "
                   "are not corrected; level the phone next time.")

with n the whole degrees of `abs(standing_lean)`. Placed where the front tilt warnings go in the table order. The
footage block's `roll_deg` stays 0 for a side view; it gains `"lean_deg": int | None`.

Josh's clips: 0.4 to 1.1 degrees clean, 5.8 on the 5 degree roll copy, so the roll5 side fixture gains this
warning ("about 6 degrees") and the other four do not.

### 6. Fixtures and tests

Front five: identical to HEAD except the new `footage.staggered` key (asserted by diffing with that key removed
before and after regeneration; any other difference stops the build). Side five: regenerated from the scratch pose caches; the README gains "What moved on the side fixtures
(near foot, standing moments)" with the per-read moves and the warning changes.

`tests/body/test_review.py`: side zoomin stays warning-only; the fixture test asserts `hip_drop` and `heel_lift`
are None on it and present on side clean, roll5, far; the side roll5 fixture carries `SIDE_TILTED`; no side
fixture carries the front tilt copy (`test_side_fixtures_never_warn_tilt` checks for `TILTED`'s own opening, "Phone
tilted about", which `SIDE_TILTED`, "The phone may be tilted", does not contain); the clean side footage block has
no warnings. The front diff: each front fixture, with `footage.staggered` removed, is byte-identical to the
committed file.

Synth and degrade tests (pose-level, `tests/body/degrade.py` and `synth.py`):

- A side synth with the toes sunk at every bottom (`degrade.sink_toes`) and nothing else: `moved` does not fire.
  The same with a 1.5 in drift across the whole clip (`degrade.drift`): fires, and `hip_drop` and `heel_lift` are
  None in every rep while `trunk_angle` is not.
- A side synth with the far heel perturbed (new `degrade.wobble(data, names, cm, seed, px_per_m, size)`: a
  per-frame uniform random image y offset within plus or minus `cm` on the named landmarks): the far side reads
  None, the near side's heel lift is within 0.3 cm of the clean read. `near_side` is `"l"` on `synth.squat("side")`
  and `"r"` with `side="right"`; a far heel with visibility 0.3 in every frame makes the other side near.
- A front synth with one foot staggered (new `degrade.stagger(data, side, inches, px_per_m, size, look_down=0.3)`:
  lowers that foot's heel, foot index and ankle in image y by `inches * look_down` inches at `px_per_m`, hips and
  shoulders untouched; the geometry is in "How it works today") at 4 inches: `staggered` True, `corrected` False,
  `STAGGERED` in the warnings, no `TILTED`. At 1 inch: nothing (under the ramp). The same synth rolled 5 degrees
  with no stagger: corrected as today, `staggered` False. Rolled 5 degrees with one hip 3 degrees high (new
  `degrade.offset(data, names, cm, px_per_m, size)`, a constant image y offset on named landmarks; 3 degrees over the
  synth's 0.115 of height hip landmark spacing is about 1.1 cm): corrected (one line disagreeing is not a guard).
- Ramp: rolls of 1.9, 2.5 and 3.0 degrees give `roll_at` 0.0, 1.25 and 3.0 (within 0.05).
- Side lean: a side synth rolled 5 degrees warns `SIDE_TILTED` with "about 5 degrees"; clean does not.
- `test_warnings_use_no_dashes` covers the new constants (it iterates the module's string constants).

## What is left to the builder

- Where `near_side` and `standing_lean` are computed inside `FootFrame.__init__` (one pass over the standing
  window's frames is enough).
- The exact shape of `degrade.wobble` and `degrade.stagger` beyond the signatures above.
- Whether `moved` for the side's standing moments reads `frame._anchor` directly or through a small accessor.
- Test file placement (`test_frame.py`, `test_footage.py`, `test_reads.py`, `test_review.py`).

## Out of scope, next

- The front headline tie (0.455 vs 0.454) and the depth-based twist reads under tilt.
- A side anchor that survives the sinking toe (ankle, or a floor fit), if a client's side footage drifts within a
  rep.
- A filming guide in the client app ("stand still, toes on one line, phone level").
