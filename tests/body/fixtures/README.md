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
(standing frame only)" below); the five front files are byte identical.

## The files

| File | Clip | Headline | Footage warnings |
| --- | --- | --- | --- |
| `goblet-front.review.json` | clean tripod | Pelvis drops to one side (0.455, a coin flip with Knees shoved out at 0.454) | none |
| `goblet-side.review.json` | clean tripod | Rib cage flares back (0.992 vs 0.5) | moved about 2 inches |
| `goblet-<view>-roll5.review.json` | rotated 5 deg | front Rib cage leans or turns (reads hold); side flips to Centre of mass drifts forward | front: tilted about 3 degrees; side: moved about 2 inches |
| `goblet-<view>-zoomin.review.json` | zoom 1.0 to 1.15 over the clip | front Rib cage leans or turns (reads hold); side warns only (headline holds) | moved during the set |
| `goblet-<view>-feetcut.review.json` | bottom 31 % cropped off (2160 by 2650) | warning only | feet cut off, tracking lost (front 33 %, side 30 %) |
| `goblet-<view>-far.review.json` | scaled to 0.45 in a black frame | warning only | too far away (side: and moved) |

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
- `test_side_fixtures_never_warn_tilt`: every side fixture has `footage.roll_deg` 0 and no tilt warning. The side
  roll5 clip therefore has no warning of its own and its headline flips (an uncorrected 5 deg tilt moves the centre
  of mass line); that is the ruling, not a bug.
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
