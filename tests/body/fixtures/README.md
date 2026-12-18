# Body Engineer review fixtures

Real-footage regression files, review doc schema 3, from Josh's goblet sets of 2026-12-10 (1.88 m, 86.2 kg,
11.3 kg bell; 4K tripod clips at 2160 by 3840, phone at hip height, whole body, 5 reps each; pose sampled at 15 fps,
landmark depth z from pose VERSION 4). Last regenerated 2026-12-13 under Josh's two rulings of that day: the side
view's roll is never read, corrected or warned (its foot line slopes by perspective on a level camera), and the front
view is corrected by its standing roll only, the same rotation on every frame, and only when that standing roll is
past the 3 deg dead zone (the per-frame toe line swings about 4 deg with the squat itself on a tripod clip). The two
feet-cut files were regenerated again the same day with the feet frame off when the fit's scale does not come from
the feet (see "What moved on the feet-cut fixtures" below). The five side files were regenerated once more the same
day under Josh's third ruling: the side view reads against its standing frame (see "What moved on the side fixtures
(standing frame only)" below); the five front files are byte identical. The side files and the footage block were
regenerated a fourth time the same day (see "What moved on the side fixtures (near foot, standing moments)" below);
the five front files then gained two footage keys and nothing else. All ten were regenerated once more on 2026-12-16 and
gained one footage key, `off_square` (False on every file), and nothing else: a vetoed toe line past 8 degrees is now
the camera off square, not a staggered stance (none of these clips is either).
All ten were regenerated again on 2026-12-17 from the same pose caches: the suggestion's Studio settings gained three
keys (`pelvisTilt`, `femurBias`, `cave`, 0 on every file), the clean front file's `hipDrop` is now set from its pelvis
drop read, and nothing outside `suggestion` moved (see "What moved on 2026-12-17 (Studio drivers)" below).
All ten were regenerated again on 2026-12-18 from the same pose caches and gained one top-level key, `reference`, and
nothing else (see "What moved on 2026-12-18 (reference key)" below).

## The files

| File | Clip | Headline | Footage warnings |
| --- | --- | --- | --- |
| `goblet-front.review.json` | clean tripod | Pelvis drops to one side (0.455, a coin flip with Knees shoved out at 0.454) | none |
| `goblet-side.review.json` | clean tripod | Rib cage flares back (0.992 vs 0.008) | none |
| `goblet-<view>-roll5.review.json` | rotated 5 deg | front Rib cage leans or turns (reads hold); side flips to Centre of mass drifts forward | front: tilted about 3 degrees; side: may be tilted about 6 degrees |
| `goblet-<view>-zoomin.review.json` | zoom 1.0 to 1.15 over the clip | front Rib cage leans or turns (reads hold); side warns only (headline holds) | moved during the set (side: about 3 inches, hip drop and heel lift dropped) |
| `goblet-<view>-feetcut.review.json` | bottom 31 % cropped off (2160 by 2650) | warning only | feet cut off, tracking lost (front 33 %, side 30 %) |
| `goblet-<view>-far.review.json` | scaled to 0.45 in a black frame | warning only | too far away |

Tests (`tests/body/test_review.py`, `FixtureReviewTests`):

- `test_fixture_reviews_still_validate` loads every `goblet-*.review.json` here: schema 3, every key, the card's
  patterns, and the 2160 by 3840 frame size on the two clean files.
- `test_fixture_headlines_follow_the_drivers` pins the clean headlines.
- `test_degraded_fixtures_warn_and_the_corrected_ones_hold`: every degraded fixture carries its warning. The
  two the engine corrects (`HELD`: front roll5, front zoomin) keep every read's worst within 2 deg /
  2 cm of the clean clip (size of the worst; `rib_twist` and `hip_twist` come from the pose model's depth guess and
  are left out). The headline is pinned too, but only when the clean clip's top pattern leads its second by
  `CLEAR_MARGIN` (0.1). The side view applies no correction, so side zoomin is warning only (it still keeps "Rib
  cage flares back", unpinned). The
  front clip is a coin flip (Pelvis drops to one side 0.455, Knees shoved out 0.454) with rib_lateral_tilt and
  rib_twist sitting at their 4 and 15 deg scoring starts, so its degraded labels move across three patterns tied
  within 0.1 (roll5: Rib cage leans or turns 0.554, Knees shoved out 0.553, Pelvis drops 0.443; zoomin: 0.493,
  0.492, 0.477) while every read holds (largest gaps 1.75 cm and 1.8 deg). The reads are the robust claim there.
  The other six fixtures are warning only: a cut off or distant body, a tilted side view and a side phone that zooms
  are exactly the cases whose warning tells the coach the reads are off.
- `test_side_fixtures_never_warn_tilt`: every side fixture has `footage.roll_deg` 0 and no front style "Phone tilted
  about" warning. The side roll5 clip carries the side copy instead, "The phone may be tilted about 6 degrees", and
  its headline flips (an uncorrected 5 deg tilt moves the centre of mass line); that is the ruling, not a bug.
- `test_side_zoomin_drops_the_standing_relative_reads_and_the_others_keep_them`: side zoomin has no hip drop or heel
  lift on any rep and the moved warning; the other side copies keep hip drop and the near (right) heel, never read the
  left, and do not warn moved.
- `test_clean_side_fixture_has_no_warnings_and_roll5_warns_a_side_tilt`: the clean side clip has no footage warnings;
  only roll5 warns a side tilt.
- `test_feetcut_fixture_has_no_heel_read`: with the feet out of frame the side heel read is dropped on every rep.

## What moved on the clean fixtures (schema 2 to 3)

The headlines held, with the same pattern scores as schema 2.

- Front: back on schema 2. The standing toe line reads 2 deg (`footage.roll_deg` -2), inside the dead zone, so
  nothing is rotated; per-frame scale moves the distances a little (knee line 8.60/6.46 to 8.70/6.48 cm, lateral
  shift 2.77 to 2.77, load drift 4.25 to 4.17 cm). Pelvis drop stays 4.55 deg.
- Side: per-frame scale from the heel to toe span and the heel judged against its own toe. Heel lift now reads
  every rep as a 2.5 to 5 cm rise (worst left 3.8 to 5.1 cm, right 0.6 to 3.4 cm; no heel goes below standing any
  more); com over midfoot 3.14 to 3.12 cm, pelvis tilt 30.4 to 28.6 deg, knee travel 26.9 to 27.6 cm. The angles
  (rib tilt, trunk, shin) are unchanged: the side view is never rotated.
- Schema 3 adds the `footage` block and its `warnings`. The clean side clip carries "moved during the set by about
  2 inches": the toe anchor wanders 1.9 in on a tripod (the far toe), over the 1.0 in threshold, which is Josh's and
  stays. No test asserts the clean fixtures have no warnings.

## What moved on the feet-cut fixtures (feet frame off)

With the feet cropped off, the fit takes its scale from the hips and head (`scale_from` "hips-head"), but the pose
model still reports a toe at the frame edge now and then. Those toes used to drive the feet frame: the side copy
read `scale_drift` 0.366 and "moved during the set by about 9 inches", the front copy "about 4 inches", on tripod
clips. The feet frame is now off whenever the fit's scale did not come from the feet (standing scale in every frame,
no anchor, no roll, zero drift), so both copies read `scale_drift` 0 and `anchor_drift_in` 0 and carry only the
feet-cut and tracking-lost warnings. Front: no read moved and the headline holds (Rib cage leans or turns 0.69).
Side: the headline holds (Rib cage flares back 1.0); hip drop 0.704 to 0.488 m (clean 0.53), hip below knee -30.7
to -25.8 deg, pelvis tilt 26.1 to 26.7 deg. No other fixture changed.

`tests/body/test_lesson.py` moved with the side fixture: its heel freezes are rises on every rep, so the
heel-below-standing test writes the schema 2 heels into reps 4 and 5, and the flare-back threshold test expects rep
2's heels in the other freezes. The front lesson numbers (slow rep 4, knee freeze on the left shin) are unchanged.

## What moved on the side fixtures (standing frame only)

Josh's ruling of 2026-12-13: on the tripod side clip the foot index sinks about 2.5 cm in the image at the bottom of
every rep, so the toe anchored heel lift read a 2.5 to 2.7 cm rise on both feet every rep and hip drop read low. A
side view now takes the standing scale in every frame and reads against its standing positions: hip drop is the hip
midpoint's drop from standing, heel lift the heel's rise from its standing position. The toe span and anchor are
still measured, so the moved warning fires; its side copy says the distances are not corrected. With no standing
feet reference (feet cut) there is no heel read.

Clean side clip, before and after:

| Read | Before (toe anchored, per-frame scale) | After (standing frame) |
| --- | --- | --- |
| heel lift mean, left / right | 2.743 / 2.487 cm | 0.221 / 0.123 cm |
| heel lift worst, left / right | 5.138 / 3.389 cm | 3.750 / 0.587 cm |
| hip drop mean / worst | 0.510 / 0.530 m | 0.542 / 0.549 m |

The other side distances moved a little with the 6 % span wobble no longer applied: com over midfoot worst 3.12 to
3.14 cm, hip below knee worst -4.52 to -4.33, load over midfoot worst 37.9 to 36.7 cm, knee travel worst 27.6 to
26.9 cm. Pelvis tilt moved 26.7 to 28.8 deg (mean): it is a trunk length ratio taken through the scale, not an angle
between landmarks. The angles (rib tilt, trunk, shin) and the headline (Rib cage flares back 0.992) are unchanged;
the clean warning is now the side moved copy, "about 2 inches". The heel lift still swings per rep on the left (2.5
to -1.7 cm, worst 3.75 cm on rep 1) though its mean is near zero.

Degraded side copies (hip drop mean; heel lift mean left / right): roll5 0.495 to 0.537 m, 2.43 / 2.56 to -1.55 /
-0.24 cm; zoomin 0.503 to 0.575 m, 1.73 / 2.52 to -6.07 / -5.80 cm (the zoom is warned, not removed); far 0.498 to
0.546 m, 2.01 / 2.57 to -4.26 / -0.59 cm; feetcut hip drop 0.483 unchanged and heel lift still none (only rep 2's
hip drop worst moment moved, 13.93 to 13.73 s). Every side headline holds.

On side zoomin and side far, "Centre of mass drifts forward" fell from 0.5 to 0.0 in the ranked suggestions (the heel lift that fed it is gone; on zoomin "Ideal" moves up to second), and side roll5's studio numbers moved (uDepthMax 0.984 to 1.0, lean minus 11.747 to minus 12.362); no headline flips.

`tests/body/test_lesson.py`: rep 2's heel freeze goes with the toe anchored rise, so the flare-back threshold test
picks rib_tilt alone at 7 deg back and nothing at 5 deg back.

## What moved on the side fixtures (near foot, standing moments)

Regenerated 2026-12-13 from the session pose caches under four more rulings of Josh's: the side heel is read on the
foot the camera sees (the near foot, the right one on these clips) and the far foot is never read; the side moved
warning measures drift across the standing moments only, not across the squats; when it fires, `hip_drop` and
`heel_lift` are dropped (angles are kept); and a side phone tilt is named in a warning from the standing lean
(`footage.lean_deg`, over 4 deg). The front view also gets a stagger guard (`footage.staggered`) and a 2 to 3 deg
ramp in place of the dead zone step; no front read moved.

Clean side clip, before and after:

| Read | Before | After |
| --- | --- | --- |
| heel lift mean, left / right | 0.221 / 0.123 cm | none (far foot) / 0.123 cm |
| heel lift worst, left / right | 3.750 / 0.587 cm | none / 0.587 cm |
| hip drop mean / worst | 0.542 / 0.549 m | 0.542 / 0.549 m |
| warnings | moved about 2 inches | none |
| `footage.anchor_drift_in` | 1.9 | 0.7 |
| `footage.scale_drift` | 0.06 | 0.033 |
| `footage.lean_deg` | absent | 1 |

The left heel's 3.75 cm worst was the far foot's depth guess, not a lift; the right heel never passes 0.59 cm, under
the 1 cm band. The headline holds (Rib cage flares back 0.992); in the ranked suggestions "Centre of mass drifts
forward" falls from 0.5 to 0.0 (the left heel fed it) and "Ideal" (0.008) moves to second. Nothing else in the file
moved.

Degraded side copies:

- roll5: the moved warning is gone (drift 2.3 to 0.3 in) and the side tilt warning replaces it, "The phone may be
  tilted about 6 degrees (or the body leans while standing)", with `lean_deg` 6. The left heel is none; the right
  heel (mean -0.242 cm) and hip drop (mean 0.537 m) are unchanged. The headline holds (Centre of mass drifts forward
  1.0, Rib cage flares back 0.988) and the studio numbers are unchanged.
- far: the moved warning is gone (drift 2.4 to 0.3 in), leaving only "too far away"; `lean_deg` 0. The left heel is
  none; the right heel (mean -0.591 cm) and hip drop (mean 0.546 m) are unchanged.
- zoomin: the moved warning stays but reads about 3 inches where it read about 6 (drift 5.5 to 2.6 in) and now says
  the hip drop and heel lift reads are dropped. Both heels and hip drop are none on every rep (before: hip drop mean
  0.575 m, heels -6.07 / -5.80 cm). The ranking holds (0.98 and 0.02); studio `uDepthMax` 1.0 to 0.85 and lean -15.0
  to -11.579 as the hip drop it was taken from is gone.
- feetcut: nothing moved beyond the two new footage keys (`lean_deg` null, `staggered` false).

Front, all five: `footage.staggered` false and `footage.lean_deg` null were added, and nothing else changed (checked
with a diff of each file against its pre-change copy).

`tests/body/test_lesson.py`: the clean side fixture's heel freeze goes with the left heel, so its two freezes are both
rib_tilt (reps 3 and 5) and the lesson takes a second slow rep to hold them (kinds end slow, slow; last stretch
rep 5).

## What moved on 2026-12-17 (Studio drivers)

The Studio's lower model gained pelvis tilt, a standing thigh turn-out and a `cave` amount, and the engine's copy
followed (`STUDIO_PRESETS`, `CAVE_ROWS`, `studio_settings`). Regenerated with `review.run_review` from the 2026-12-16
pose caches; first the same script on the commit before this work (5ea720b) reproduced all ten files byte for byte.
Only the `suggestion` block moved, in every file:

| File | Suggested pattern | `studio_ideal` | `studio_fault` and `studio` |
| --- | --- | --- | --- |
| `goblet-front.review.json` | Pelvis drops to one side | `pelvisTilt` 0, `femurBias` 0, `cave` 0 added | the same three added at 0; `hipDrop` 0 to 0.202 |
| `goblet-side.review.json` | Rib cage flares back | the three added at 0 | the three added at 0 |
| the eight degraded files | unchanged | the three added at 0 | the three added at 0 |

`hipDrop` on the clean front file: "Pelvis drops to one side" now sets the Studio's hip drop from the pelvis lateral
tilt read (mean of the rep means, about 2.0 deg, over 10, clamped to 0 to 1), where it used to keep the preset's 0.
No other suggestion is that pattern, so no other `hipDrop` moved. None of the ten suggests Knees caving, so no file
carries a nonzero `cave`, `pelvisTilt` or `femurBias`; Knees caving scores 0.0 in every ranking and the `ranked`
lists (order and scores) are unchanged in all ten. The headlines, reps, reads, footage blocks and warnings are byte
identical. `tests/body/test_review.py` and `tests/body/test_lesson.py` needed no change.

## What moved on 2026-12-18 (reference key)

The review doc now says which Ideal it was judged against. The engine reads the coach's reference when one ships
with the package (`reel_engine/body/reference/goblet_squat.json`) and the built-in figure otherwise; none ships yet,
so every file says the built-in figure. Regenerated with `review.run_review` from the same pose caches; first the
same script on the commit before this work (04df343) reproduced all ten files byte for byte. Each file gained the
same four lines at the end and nothing else moved:

    "reference": {"source": "built-in", "note": "Judged against the built-in figure, not the coach's reference."}

With a reference the key reads `{"exercise": "goblet-squat", "made": "<date>"}`, and depth and a fault's lean are
judged against the coach's curves, so a shipped reference will move `uDepthMax` and `lean` in the suggestion's
Studio settings; regenerate all ten then. Schema stays 3. Without a reference the numbers are unchanged: the depth
and lean fallbacks now live in `reference.hip_drop_m` and `reference.trunk_lean_deg`, and the byte identical
suggestion blocks here prove they give what the card computed before.

## The test reference

`goblet-reference.json` is the coach's goblet squat as curves over depth (eleven bins, 0 standing to 1 the coach's own
bottom): trunk lean, shin angle, hip drop in leg lengths, hip back and knee line, plus his thigh and shank lengths.
It was built on 2026-12-18 from the clean pair above (the 12/10 session, 1.88 m, 11.3 kg bell, reps 1 to 5 of both
clips) and holds numbers only: the stems `goblet-front` and `goblet-side`, the height, the load and the date.

It is a test fixture, never the shipped Ideal. The Studio's Ideal comes from model sets the coach films fresh for that
purpose; these curves exist so the tests have a real, sane reference to read. Its bottom bin reads trunk lean 29 deg,
shin 34 deg, hip drop 0.59 leg lengths, knee line +0.03. Its standing bin is the clip's standing window (16 frames
each clip, regenerated on 2026-12-18 when the builder began seeding it): trunk lean 5 deg, shin 7 deg, hips 0.02 leg
lengths ahead of the ankles, knee line -0.01.

It is regenerated, never edited. After the clean pair is reviewed (the "Regenerating" recipe below, `$S` a scratch
folder), build it from that session:

    python3.14 -m reel_engine reference --session "$S/clean" --out tests/body/fixtures/goblet-reference.json

The command refuses a session whose footage carries a warning and names it; fix the footage rather than passing
`--allow-warnings`. Read the printed report (samples per bin, spread at the bottom, skipped samples) before copying
the file: empty bins are filled from their neighbours and the report says how many.

## Regenerating

The clean pair, from the repo root (`$S` is any scratch folder, never the Dropbox one):

    F="$HOME/Library/CloudStorage/Dropbox/Iron Gang Content Engine/9 Body Engineer/Josh 2026-12-10"
    python3.14 -m reel_engine review "$F/goblet-front.mov" "$F/goblet-side.mov" --exercise goblet-squat --view auto --session "$S/clean" --height 1.88 --weight 86.2 --load 11.3 --assets assets
    cp "$S/clean/goblet-front.review.json" "$S/clean/goblet-side.review.json" tests/body/fixtures/

The degraded clips, for `V` in front and side, from `$F/goblet-$V.mov` to `$S/clips/<kind>/goblet-$V.mp4`, each with
`ffmpeg -i "$F/goblet-$V.mov" -vf "<filter>" <size> -c:v libx264 -crf 18 -pix_fmt yuv420p -an`:

| Kind | Filter | Size flag |
| --- | --- | --- |
| roll5 | `rotate=5*PI/180:ow=iw:oh=ih:c=black` | `-s 2160x3840` |
| zoomin | `zoompan=z='1+0.15*on/(N-1)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=2160x3840:fps=60`, N the clip's frame count (front 2184, side 2141) | `-s 2160x3840` |
| feetcut | `crop=iw:ih*0.69:0:0` (no pad: a black band makes the pose model invent feet in it; the standing feet sit at y 0.73 to 0.77 of the frame) | none: the clip is 2160 by 2650 |
| far | `scale=iw*0.45:ih*0.45,pad=2160:3840:(ow-iw)/2:(oh-ih)/2` (0.45 puts `footage.body_frac` near 0.22, under 0.35) | `-s 2160x3840` |

Then review each kind with the CLI line above on the two `.mp4` files (`--session "$S/<kind>"`) and copy
`goblet-<view>.review.json` to `tests/body/fixtures/goblet-<view>-<kind>.review.json`.

To re-read after a card or engine change without the footage, run `review.run_review` on the same two names
(`goblet-front.mov`/`goblet-side.mov` for clean, `.mp4` for a degraded kind) with a `pose_source` that returns the
cached `<stem>.pose.json` of that kind's session plus the clip's frame size (`width=2160, height=3840`; feetcut
2160 by 2650), which the pose file does not carry. On unchanged code it reproduces these files byte for byte.

Copy only the `*.review.json` files into this folder. Do not commit the footage, the MP4s, `fit.json` or the
`*.pose.json` files. The `.mov` clips in the Dropbox folder are read only: ffmpeg and the reviews write to scratch.
