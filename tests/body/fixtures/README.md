# Body Engineer review fixtures

Real-footage regression files, review doc schema 3, from Josh's goblet sets of 2026-12-10 (1.88 m, 86.2 kg,
11.3 kg bell; 4K tripod clips at 2160 by 3840, phone at hip height, whole body, 5 reps each; pose sampled at 15 fps,
landmark depth z from pose VERSION 4). Last regenerated 2026-12-13, after the side view's roll correction was
removed (Josh's ruling of 2026-12-13: the side foot line slopes by perspective on a level camera, so it is never
read for level, never corrected and never warns tilt).

## The files

| File | Clip | Headline | Footage warnings |
| --- | --- | --- | --- |
| `goblet-front.review.json` | clean tripod | Pelvis drops to one side | none |
| `goblet-side.review.json` | clean tripod | Rib cage flares back | moved about 2 inches |
| `goblet-<view>-roll5.review.json` | rotated 5 deg | front holds; side flips to Centre of mass drifts forward | front: tilted about 3 degrees |
| `goblet-<view>-zoomin.review.json` | zoom 1.0 to 1.15 over the clip | holds | moved during the set |
| `goblet-<view>-feetcut.review.json` | bottom 31 % cropped off (2160 by 2650) | warning only | feet cut off, moved, tracking lost |
| `goblet-<view>-far.review.json` | scaled to 0.45 in a black frame | warning only (front flips) | too far away |

Tests (`tests/body/test_review.py`, `FixtureReviewTests`):

- `test_fixture_reviews_still_validate` loads every `goblet-*.review.json` here: schema 3, every key, the card's
  patterns, and the 2160 by 3840 frame size on the two clean files.
- `test_fixture_headlines_follow_the_drivers` pins the clean headlines.
- `test_degraded_fixtures_warn_and_the_corrected_ones_hold`: every degraded fixture carries its warning. The
  three the engine corrects (`HELD`: front roll5, front zoomin, side zoomin) also keep the clean headline and every
  read's worst within 2 deg / 2 cm of the clean clip (size of the worst; `rib_twist` and `hip_twist` come from the
  pose model's depth guess and are left out). The other five are warning only: a cut off or distant body and a
  tilted side view are exactly the cases whose warning tells the coach the reads are off.
- `test_side_fixtures_never_warn_tilt`: every side fixture has `footage.roll_deg` 0 and no tilt warning. The side
  roll5 clip therefore has no warning of its own and its headline flips (an uncorrected 5 deg tilt moves the centre
  of mass line); that is the ruling, not a bug.
- `test_feetcut_fixture_has_no_heel_read`: with the feet out of frame the side heel read is dropped on every rep.

## What moved on the clean fixtures (schema 2 to 3)

The headlines held. Values moved with the footage robustness work:

- Front: the clip is levelled from the toe line (it reads about 2 deg off level standing, and the walk in and out
  frames trip the 3 deg dead zone), so the frontal plane reads shifted by about 2 deg: pelvis drop worst 4.6 to
  6.5 deg, rib lateral tilt 3.5 to 5.2 deg, lateral shift 2.8 to 5.2 cm, load drift 4.2 to 7.1 cm, the left knee
  line 8.6 to 11.1 cm and the right 6.5 to 4.1 cm. The worst pelvis rep moved from rep 4 to rep 2.
- Side: per-frame scale from the heel to toe span and the heel judged against its own toe. Heel lift now reads
  every rep as a 2.5 to 5 cm rise (worst left 3.8 to 5.1 cm, right 0.6 to 3.4 cm; no heel goes below standing any
  more); com over midfoot 3.14 to 3.12 cm, pelvis tilt 30.4 to 28.6 deg, knee travel 26.9 to 27.6 cm. The angles
  (rib tilt, trunk, shin) are unchanged: the side view is never rotated.
- Schema 3 adds the `footage` block and its `warnings`. The clean side clip carries "moved during the set by about
  2 inches": the toe anchor wanders 1.9 in on a tripod (the far toe), over the 1.0 in threshold, which is Josh's and
  stays. No test asserts the clean fixtures have no warnings.

`tests/body/test_lesson.py` moved with them: the front slow rep is rep 2, its knee freeze is the right knee (the
left knee's worst is under 0.5 s from the pelvis freeze), and the side heel freezes are rises on every rep.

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
