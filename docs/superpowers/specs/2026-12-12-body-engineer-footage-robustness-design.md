# Body Engineer: footage robustness

Date: 2026-12-12. Follows the lesson round 2 design (2026-12-11), whose "Out of scope" named this phase.
Branch `feature/body-engineer-lesson` (PR #9) or its successor; the main checkout and `main` are never touched.

## Intent

The goblet squat reads are calibrated on Josh's own footage: a phone on a tripod at hip height, squared to the
body, the whole body in frame, 4K. Clients will send footage from a hotel gym, a home, their own gym: a phone
propped on a bench or held by a friend, a few degrees off level, too far away or too close, drifting over the
set, sometimes with the feet cut off. Josh films himself and in-person clients on the tripod, so that footage
stays the easy case.

Two things have to hold on the sloppy footage:

1. The numbers stay honest. A tilted phone must not add degrees to a shin angle, a client drifting toward the
   phone must not stretch an inch read, a camera creeping over the set must not read as a heel lift.
2. Bad footage is caught in the engine, before the numbers are trusted. The review warns Josh in plain words,
   and a read whose inputs are missing is dropped rather than shown wrong. Josh decides what to tell the client.

Josh's decision: the check lives in the engine only (CLI and review page). Nothing runs on the client's phone.

## Goals

- Every read is measured against the body's own feet and standing posture, not the image's horizontal, vertical
  and pixel scale.
- A per-frame scale, so distance to the phone and zoom can change over the set.
- A footage check that produces named warnings, with numbers in inches and whole degrees, and never a quiet
  wrong number.
- Only a clip with no body in it still refuses to review. Everything else reviews with warnings.
- Tests built from degraded copies of footage whose clean answer is known.
- Josh's tripod fixtures keep their headlines. Values may move (the new heel lift formula and the per-frame
  scale will move them a little); the fixtures are regenerated and the README records what moved and why. A
  headline that flips on the clean fixtures stops the build and comes back to Josh before anything else lands.

## Non-goals

- Correcting a front view filmed 20 to 35 degrees off angle. The existing oblique warning stays.
- Pixel stabilisation of the video. Anchoring to the feet replaces it for the reads; the rendered overlay still
  plays the footage as filmed.
- MediaPipe world landmarks, depth, or a 3D body fit. Pose `VERSION` stays at 4; cached poses stay valid.
- Any client-facing check or filming guide in the training app.
- New exercise cards, new reads, new patterns.

## Anti-goals

- A warning the coach cannot act on ("low confidence"). Every warning names what went wrong in the filming
  and what it costs.
- Refusing a reviewable clip. Josh's time is the scarce thing; a review with warnings beats an error.
- Correcting a read by a guess. When the correction cannot be made (a side view's zoom or drift, say), the read
  stays as it was and the warning says so. A side view's roll is not read at all, so a tilted side phone gets no
  warning; whether it should is open for Josh (2026-12-13).
- Words like "measured", "inferred", "confirmed" on anything a client sees. Warnings are coach-only and never
  reach the lesson video or its spec.

## Constraints (binding)

- Units: inches and feet, whole degrees in any warning or page text. Metres and centimetres inside the engine.
- No dashes as punctuation in warnings or page copy.
- Thresholds and tolerances below are proposals. Josh's call; the builder uses these values until he changes them.
- Fixtures are regenerated from footage or cached poses, never hand edited. Footage, MP4s, `fit.json` and
  `*.pose.json` are never committed.
- The Dropbox folder `Josh 2026-12-10` is read only: ffmpeg writes degraded clips to a temp folder.
- Lesson labels remain per-rep bottom-hold averages.
- Tests: Python `unittest discover tests` (261 pass today), Node anatomy tests (222 pass today). Both stay green.
- Commits end with `Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>`.

## How it works today

- `fit.py`: one `px_per_m` per video from the standing window (heel to head top over the typed height); one
  camera yaw per video from shoulder and hip widths. No feet and no head in the standing window raises
  `ValueError("cannot fit: ...")`.
- `cards/goblet_squat.py`: `Ctx` carries `ppm = fit["px_per_m"]`, the bottom-hold mean `b` and the standing
  mean `s`. `_line_tilt` measures off the image horizontal, `_lean` off the image vertical. Most reads are
  same-frame differences (hip over ankle, knee over ankle, mass over midfoot) so a camera translation cancels.
  `_heel_lift` is the exception: standing heel y minus current heel y, in pixels, so a camera drift of a few
  pixels reads as a heel lift (about 19 px per inch at 1080p for a 1.88 m client). `_pelvis_lateral_tilt`,
  `_rib_tilt` and `_pelvis_tilt` are relative to standing, which cancels a constant roll only.
- `review.py`: the only warnings are the camera fallback ("Could not see the feet, head and shoulders clearly;
  assuming a front view."), the oblique note, the view mismatch and "Fewer than 2 reps found". The page's
  `panel.js` already lists `warnings` and `camera.warnings`.
- `tests/body/synth.py`: a 3D stick figure projected to pose data, used by the unit tests. Real fixtures:
  `tests/body/fixtures/goblet-{front,side}.review.json` from Josh's tripod clips.

## Approaches considered

1. **The feet become the reference** (picked). Scale per frame from the feet span, level and vertical from the
   standing feet and shank, heel lift against the same foot's toe, a footage check with named warnings, tests
   from degraded copies of clean footage. Keeps every calibrated read. Does not fix a front view far off angle;
   a client who shuffles the feet mid set looks like camera motion (and gets that warning).
2. **MediaPipe world landmarks.** Capture the metric hip-centred 3D points, bump the pose version, rebuild the
   reads on them. Scale-free, but depth from one phone is MediaPipe's noisiest output, it does nothing for a
   tilted phone, every read gets rewritten, and the new foundation and the sloppy footage would be tested at once.
3. **1 plus capturing world landmarks unused.** Rejected: a stored number no read uses is how the depth value
   ended up unused today.

## Design

### 1. The feet frame

All of this lives in the goblet card's `Ctx` (or a small helper module the card imports; builder's call), so
every read picks it up without changing its own formula.

**Foot anchor.** Per frame, `anchor(lm)`: the foot index midpoint (`mid_xy(lm, "lFoot", "rFoot")`, which on a
side view takes the seen foot). The toes, not the ankles: Josh's own fixtures show the ankles move in a squat
(a heel lift raises one ankle, pronation drifts both toward the midline) while the toes stay planted. The
anchor moving across the set is the camera moving, or the client shuffling; both get the same warning. The anchor
is applied in the front view only; the side view measures it for the footage check and reads against its standing
frame (Scale per frame, below).

**Scale per frame.** `span(lm)`:

- front view: foot index to foot index distance in pixels (the toes stay put; the ankles do not, see above);
- side view: heel to foot index of the seen foot (the near foot; whichever side has both landmarks visible,
  averaged when both do). A lifted heel foreshortens this by about 1 % (a 1.5 in lift on an 11 in foot), which
  is below the tolerances here. This span is measured for the footage check only: the side view's scale is the
  standing scale in every frame, and its hip drop and heel lift are read against the standing positions. Josh
  ruled this 2026-12-13, after the whole-branch review: on his tripod side clip the foot index landmark sinks
  about 2.5 cm in the image at the bottom of every rep and the heel to toe span wobbles 6 %, so the toe anchored
  heel lift read about 1 in of rise the footage does not show and hip drop read 2.5 to 3.9 cm low. A side phone
  that zooms or drifts gets the moved warning and no correction.

`ppm_of(lm) = fit["px_per_m"] * span(lm) / span_standing`, where `span_standing` is the median span over the
standing window frames, and `span(lm)` is the centred median of the raw span over 0.5 s around the frame (so
one frame's jitter does not move a read). Every `R.cm(px, c.ppm)` becomes `R.cm(px, c.ppm_of(lm))` with the
landmarks of the same frame; the bottom-hold mean `b` uses its own span. When the span cannot be read in a
frame (a foot hidden), `ppm_of` falls back to the nearest frame's value within 0.5 s, else the standing scale.
The span ratio is clamped to 0.6 to 1.6; outside that the standing scale is used and the camera-moved warning
fires. When the fit's scale did not come from the feet (`scale_from` "hips-head" or "hips-ankle") the feet frame
is off: the standing scale in every frame, no anchor, no roll and zero drift, so the feet-cut warning stands alone
(amended 2026-12-13: toes caught now and then at the frame edge moved the scale and fired the moved warning).

**Level and vertical.** Two body-frame angles from the standing window, both the median over its frames:

- front view `roll_deg`: tilt of the standing toe line (`lFoot` to `rFoot`) off the image horizontal, the median
  over the standing window. Both feet are on the same floor and still while standing, so this is the phone's
  roll. It is the only roll applied: every frame of the clip is rotated by the standing roll (0 inside the dead
  zone). The per-frame toe line was the first idea (a 0.5 s median, to track a phone that tilts mid set); on
  Josh's level tripod clip it swings from -4.6 to -0.4 degrees across the squat with the standing line at -1.6,
  the bottoms of the reps at -3.3 to -4.5, because the toe landmarks shift as the weight moves. A per-frame
  correction fed that swing into the bottom-of-rep reads (pelvis drop 4.6 to 8.1 degrees on a level camera) and
  made a 5 degree rolled copy of the clip disagree with the clean one by 3 degrees. Found 2026-12-13, ruled
  during the build: standing roll only. A front phone that tilts mid set is not re-levelled; the frame's
  `drift` carries the roll change, and whether to warn on it is Josh's call (no copy exists for it).
- side view `roll_deg`: 0. The side view has no level reference in the feet, so its roll is not read, not
  corrected and not warned. On Josh's tripod side clip, with the camera level (ceiling beams, rack rail and
  window verticals square in the frame), the standing heel to foot index line reads a 4 degree slope: the feet
  point part way toward the lens, and perspective tilts that line in the image. Correcting from it moved every
  side angle read by about 4 degrees and centre of mass over midfoot from 3.1 to 9.4 cm, and a real 5 degree
  tilt cancelled against the slope and read as 1. (Found on the real footage 2026-12-12. The standing shank was
  the first idea; it is not vertical, since a standing body carries its hips ahead of its ankles, about 6
  degrees of shank lean in the synthetic figure. The standing foot line was the second. Josh ruled 2026-12-13:
  no side correction.) A side view phone that is tilted is left as filmed; one that moves gets the camera-moved
  warning.

**Where the correction happens: one place.** `Ctx.xy(lm, name)` returns the landmark rotated about the foot
anchor by minus the standing roll. Every read goes through `xy` and `mid_xy`, so `_line_tilt`, `_lean`,
`_shin_angle`, `_trunk_angle` and all the distance reads are corrected at once, with no change to their
formulas. The distance reads need it as much as the angle reads: a tilt mixes height into sideways distance,
and at 8 degrees the hip to ankle height (about 35 in) leaks 4.7 in into `lateral_shift`, `com_over_midfoot`,
`knee_travel` and `load_over_midfoot`. The sign is set by the degraded synth tests, not by reasoning here.

**Dead zone.** Below 3 degrees of roll (the same value as the "phone tilted" warning) nothing is rotated. A
standing foot line or toe line is level within a couple of degrees in anyone standing normally, so a correction
that small would be as likely to add error as remove it, and the dead zone keeps the calibrated tripod values
exactly as they are. The rule the coach can hold onto: angles are corrected only when the review says so.
Reads already relative to standing (`_pelvis_lateral_tilt`, `_rib_tilt`, `_pelvis_tilt`) stay as they are.

**Heel lift.** `_heel_lift(c, lm, s)` becomes the heel's height above its own foot index, relative to standing:
`((footIndex_y − heel_y) now − (footIndex_y − heel_y) standing)` in centimetres with `ppm_of(lm)`. The toe stays
on the floor while the heel lifts, so a camera that drifts or zooms cancels. Stays `HOLD_ONLY`.

**Hip drop and pelvis tilt** (found during the build, 2026-12-12). `_hip_drop` compared the hip's image y
with its standing image y, so a camera that drifts or zooms landed straight in it; it becomes the hip's height
above the toe anchor, standing minus now, each at that frame's scale; without the toes in frame it keeps the old
hip y difference, so a feet-cropped clip still has its depth. `_pelvis_tilt`'s trunk length was a pixel
ratio of hold over standing, so a zoom pushed it past 1; each length is divided by its frame's scale first.

**Everything else** (`_lateral_shift`, `_knee_travel`, `_com_over_midfoot`, `_load_over_midfoot`,
`_hip_below_knee`, `_knee_vs_toe_line`, `_stance_half`, `_toe_out`, `_pronation`) already compares points
within one frame and only needs the per-frame scale and, for the angle reads (`_shin_angle`, `_trunk_angle`,
`_rib_bend`), the roll. `yaw_cos` is unchanged.

**Scale fallbacks in `fit.py`.** `_px_per_m` keeps heel to head top as the first choice. When the standing
window has no feet, scale from hip to head top over 0.47 of the height (torso 0.30 + ear above shoulder 0.09
+ head top above ear 0.08, the `synth.py` proportions). When it has no head, from hip to ankle over 0.491
(thigh 0.245 + shank 0.246; the ankle landmark sits 0.039 above the floor, so hip to floor would be 0.53). Each fallback adds its warning (below). `ValueError("cannot fit")`
remains only when none of the three is readable. In those fallbacks the per-frame span still works when the
feet are seen in the reps and the standing frame; when the feet are never seen, `ppm_of` returns the standing
scale and the feet reads are `Missing` as today.

### 2. The footage check

New module `reel_engine/body/footage.py`, `check(data, size, window, found_reps, view, fit) -> dict`, run in
`_review_one` after `estimate_fit` and `_resolve_view`, before the reads. It is cheap: pose analysis is the
slow part and has already happened. The result goes in the review doc as `footage` and its messages are
appended to `warnings`, so the page's panel and the CLI's log show them with no other page change.

```
"footage": {"roll_deg": 4, "body_frac": 0.62, "scale_drift": 0.11, "anchor_drift_in": 1.3,
            "lost_frac": 0.04, "standing_still": true, "scale_from": "feet|hips-head|hips-ankle",
            "warnings": ["..."]}
```

Checks and their warnings (inches and whole degrees in the text, N filled in; thresholds are the proposed
defaults, each a module constant):

| Check | Fires when | Warning |
|---|---|---|
| No body | pose found in under half the frames | still a `ValueError`: "No body found in most of the clip; film the whole body with the phone still." |
| Feet while standing | heels and foot indexes unseen in the standing window | "The feet are cut off or hidden while standing. Scale comes from the hips and head, which is less exact, and the foot and heel reads are off." |
| Head while standing | no ear or nose in the standing window | "The head is cut off while standing. Scale comes from the hips and ankles, which is less exact." |
| Too far | standing body height under 0.35 of the frame height | "Filmed from too far away: the body fills N% of the frame. Move the phone closer or zoom in; small shifts will be missed." |
| Standing moment | standing window spread over `STABLE` (0.01) | "No still standing moment before the first rep. Stand still for a second before the set; scale and posture are taken from the stillest second instead." |
| Phone tilted | front view, abs(roll_deg) 3 to 10 | "Phone tilted about N degrees; angles are corrected from the feet." |
| Phone tilted a lot | front view, abs(roll_deg) over 10 | "Phone tilted about N degrees. Angles are corrected from the feet, but level the phone next time." |
| Phone moved | anchor drift over the set above 1.0 in (at the body's scale) or scale drift above 0.10; N is the larger of the anchor move and the toe span change (|scale drift| × standing span, at the body's scale), in whole inches, so a scale only drift never reads "about 0 inches" (ruled during the build, 2026-12-12) | "The phone (or the feet) moved during the set by about N inches. Distances are rescaled frame by frame. Angles are not levelled again." (reworded 2026-12-13 after the two roll rulings: no view re-levels mid set, so the old "but a side view's angles" contrast was misleading on a front clip). Side view: "The phone (or the feet) moved during the set by about N inches. A side view is read against its standing frame, so its distances are not corrected." (2026-12-13, the side view applies no per-frame scale or anchor) |
| Tracking lost | needed landmarks (hips, knees, ankles, shoulders) under `VISIBLE` in over 0.25 of rep frames | "Tracking lost the body for N% of the set. Dark room, baggy clothes or something in front of the legs; the affected reads are dropped." |

Existing warnings (camera fallback, oblique, view mismatch, fewer than 2 reps) stay where they are.

**Dropped reads.** A `Missing` input already leaves a sample out of a read, but a read worked out from the few
frames that survived is a quiet wrong number, so two rules are added in the card, with no read to landmark
mapping needed (each read's own `Missing` raises are the signal):

- In `_one`, a rep's read is `Missing` when fewer than 0.75 of the rep's samples produced a value.
- `R.hold_mean` averages each landmark over the hold samples where it is visible (at or above `VISIBLE`) and
  marks the landmark unseen when fewer than 0.75 of them have it, so a hidden knee cannot be averaged into the
  bottom position from a few low confidence frames.

The 0.25 lost share of the "tracking lost" warning is the same number seen from the set's side. `summarise`
already copes with absent reads; the builder confirms that a read missing from every rep leaves the pattern's
evidence rather than scoring it, and adds a test if none exists.

Review doc `schema` goes 2 to 3 for the `footage` block. The page tolerates a missing block (older sessions).
The fixture validator in `tests/body/test_review.py` checks the block's shape.

### 3. Tests from degraded footage

Two layers, both with a known clean answer.

**Pose-level degradation (unit tests, deterministic).** New `tests/body/degrade.py` with transforms on data in
the `pose.analyze` shape, each returning a new data dict:

- `roll(data, deg)`: rotate every landmark about the frame centre (normalised coordinates, aspect-corrected).
- `zoom(data, start, end)`: scale about the frame centre, linearly from `start` to `end` over the clip.
- `drift(data, dx, dy)`: translate linearly from 0 to (dx, dy) in frame fractions over the clip.
- `crop_feet(data, below_y)`: visibility 0 for any landmark with y above `below_y` (feet, then ankles).
- `crop_head(data, above_y)`: the same for the head landmarks.
- `lose(data, names, frac, seed)`: visibility 0 for `frac` of frames on the named landmarks, seeded.
- `shrink(data, factor)`: scale about the feet so the body fills less of the frame.

Applied to `synth.squat(...)`: every front and side read on the degraded data lands within tolerance of the
clean read. Proposed tolerances: angles within 1 degree, distances within 1 cm (0.4 in), depth reads within
1 cm, for roll up to 8 degrees (front view only: a side view's roll is not corrected, see above), zoom 0.85 to
1.2 across the set and drift up to 3 % of the frame (front view; the side view is read against its standing
frame, so zoom and drift move its distance reads and earn the moved warning instead, 2026-12-13). The footage
check fires exactly the warnings each transform earns and none on the clean synth. Heel lift under `drift` on a
side view is not removed: the drift is warned.

The same transforms on the cached real poses (`*.pose.json` from a session, not committed) are a local check
the builder runs, not a committed test.

**Real degraded clips (fixtures).** From the two tripod clips, ffmpeg writes degraded copies to a temp folder
(the Dropbox folder is untouched): `roll5` (rotate 5 degrees, crop to the frame), `zoomin` (scale 1.0 to 1.15
over the clip), `feetcut` (crop the bottom so the feet leave the frame), `far` (pad so the body fills about
0.3 of the height). Each is reviewed with the CLI and its `*.review.json` committed to `tests/body/fixtures/`
as `goblet-front-roll5.review.json` etc. Tests: each degraded fixture's headline pattern equals the clean
fixture's, each shared read's set worst is within 2 degrees or 2 cm of the clean one, and the expected warning
is present (`feetcut` carries the feet warning and no heel read; `far` the too-far warning). The README
records the exact ffmpeg commands next to the existing regeneration recipe. The clean fixtures are regenerated
from the cached poses on the new code; the README notes what changed. The 1 degree and 1 cm tolerances apply to
the synth tests, the 2 degree and 2 cm ones to degraded real fixtures against the clean ones; the clean fixtures
have no numeric tolerance against their old values, only the headline rule above.

### 4. CLI and page

- `reel-engine review` already logs per video; it also prints each footage warning on its own line.
- The page's panel already lists warnings; no layout change. The lesson (`lesson.py`, the spec and the video)
  never reads `warnings` or `footage`; the builder adds a test that the lesson spec contains neither.

## What is left to the builder

- Whether the feet frame is methods on `Ctx` or a helper module; the signatures above are the contract.
- The sign convention of the rotation in `Ctx.xy`: set by the degraded synth tests.
- Exact ffmpeg filter strings, kept in the fixtures README.
- The shape of `footage` beyond the keys above.
- Test file layout (`test_footage.py`, `test_degrade.py`).

## Out of scope, next

- A filming guide or check in the client training app (Josh chose engine only).
- Front view yaw correction for reads other than the existing side view `yaw_cos`.
- World landmarks, 3D fit, pixel stabilisation.
