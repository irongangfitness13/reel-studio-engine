# Two front clips to settle the stagger guard

**Question (parked on PR #9):** the front view's STAGGERED guard fires when the standing toe line slopes 2 degrees
or more and both the hip line and the shoulder line disagree with it by more than 2 degrees. A client standing with
one foot ahead of the other does that. A level phone that is off square does it too, because the toes sit about
3 feet below the phone: the near toe projects lower in the picture than the far one, while the hips, at phone
height, stay flat. The warning then blames the stance for the camera. No real clip of either case exists yet.

## What the geometry predicts

Pinhole camera, phone level at hip height, Josh's stance (toes 16.7 inches apart, from fit.json).

Tripod clip as filmed on 2026-12-10 (about 18 feet away, body half the frame):

| Camera off square | Toe line | Hip line | STAGGERED fires |
| --- | --- | --- | --- |
| 10 degrees | 1.9 degrees | 0 | no |
| 15 degrees | 2.8 degrees | 0 | yes |
| 30 degrees | 6.1 degrees | 0 | yes |
| square, one foot 2 inches ahead | 1.3 degrees | 0 | no |

Closer, body three quarters of the frame (about 6 feet, the hotel gym framing):

| Camera off square | Toe line | Hip line | STAGGERED fires |
| --- | --- | --- | --- |
| 5 degrees | 2.7 degrees | 0 | yes |
| 10 degrees | 5.5 degrees | 0 | yes |
| square, one foot 2 inches ahead | 3.8 degrees | 0 | yes |

So at the tripod distance the guard catches an oblique camera more readily than a real stagger, and the engine
already has the number that tells them apart: `camera.yaw_deg`, estimated from the hip and shoulder widths. The
clean front clip of 2026-12-10 reads 18.7 degrees off square by that estimate with a toe line of 2 degrees, right at
the guard's edge. A camera under 35 degrees is still called "front" with no oblique warning, so at 30 degrees the
only warning that can fire is STAGGERED. That makes 30 degrees the sharpest test.

## The clips

Same setup as 2026-12-10: tripod, phone level at hip height, whole body with the floor in frame, 5 goblet squats
with the 25 lb bell, stand still for a full second before the first rep. Both are front views.

1. **Staggered.** Camera square to you, as on the clean clip. Put the right foot a toe length (about 3 inches)
   ahead of the left, toes pointing the same way as usual, and hold that stance for the whole set.
   File: `goblet-front-staggered.mov`.
2. **Oblique.** Toes lined up as on the clean clip. Move the tripod about a third of the way round toward your
   side, about 30 degrees, same distance, phone still level at hip height, re-centre yourself.
   File: `goblet-front-oblique.mov`.
3. **Optional, close stagger.** The stance from clip 1, phone on a shelf or handheld, body filling about three
   quarters of the frame. This is the case the robustness spec was written for.
   File: `goblet-front-staggered-close.mov`.

Drop them in a new folder next to `Josh 2026-12-10` in the Body Engineer Dropbox folder, named by the day filmed,
for example `Josh 2026-12-15`.

## Running them

From the week-6 worktree, with the folder name filled in:

```bash
cd /Users/joshgangaware/Documents/reel-studio-engine/.worktrees/week-6
D="$HOME/Library/CloudStorage/Dropbox/Iron Gang Content Engine/9 Body Engineer/Josh 2026-12-15"
~/.local/share/reel-engine/venv/bin/python3.14 -m reel_engine review \
  "$D/goblet-front-staggered.mov" "$D/goblet-front-oblique.mov" \
  --exercise goblet-squat --session /private/tmp/claude-501/s/416395885302/scratchpad/be-session-stagger \
  --height 1.88 --weight 86.2 --load 11.3
```

Read `camera.yaw_deg`, `footage.roll_deg`, `footage.staggered` and `footage.warnings` in each `*.review.json`.

## What each outcome means

| Clip | Expected | If so | If not |
| --- | --- | --- | --- |
| Staggered | yaw near 0, toe line 1 to 3 degrees, staggered true | The guard catches a real stance | Toe line under 2 degrees: a 3 inch stagger at 18 feet is inside the ramp and nothing is corrected anyway, so the miss is harmless there. Toe line 2 or more with staggered false: the hips or shoulders agreed with the toes, look at why |
| Oblique | yaw about 30, toe line about 6 degrees, staggered true | The guard blames the stance for the camera. Fix: when the yaw estimate is past about 10 degrees, do not call it staggered; warn that the phone is off square and apply no roll | Staggered false and roll corrected about 6 degrees: worse, the reads are rotated by a tilt that is not there. Same fix |
| Close stagger | staggered true | Threshold is right where it matters | Lower the threshold or read the stagger from the toe depths |

The fix is Josh's call after the clips; nothing changes in the engine until then.

## Results (filmed 2026-12-16, three 4K clips at 60 fps in the 2026-12-10 session folder, timestamp names)

Reviewed from scratch copies with the session fit (1.88 m, 86.2 kg, 11.3 kg). Angles in whole degrees, image
clockwise positive.

| Clip | Camera yaw | Toe line | Hip line | Shoulder line | Staggered | Roll applied | Other warnings |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 06.14.55, square camera, right foot ahead | 16 | -1 | 3 | 4 | no | 0 | none |
| 06.15.34, toes lined up, camera about 30 degrees round | 31 | -25 | 2 | 8 | yes | 0 | not still, moved 2 in |
| 06.17.01, close, foot ahead | 0 | 2 | 3 | 5 | no | 0 | feet out of frame while standing: tracking lost 54 %, body larger than the frame, moved 3 in |

- **Square camera, staggered stance:** the toe line stayed inside the ramp, so nothing was corrected and nothing
  warned. The stagger on the clip is small, about an inch or two by the standing frame, and the geometry table
  predicted 1.3 degrees for 2 inches at this distance. Harmless, as the brief said, because no roll is applied either way.
- **Oblique camera:** the prediction held, and then some. The toe line read 25 degrees with the hips flat, so the guard
  fired and blamed the stance. The guard did its real job, no 25 degree roll was applied to the reads, but the words are
  wrong: the client would be told to line their toes up when the phone is the problem.
- **Close clip:** cannot settle anything. The feet leave the frame once the set starts, so the standing window has no
  usable toe line and the reads are mostly dropped. Refilm with the feet in frame if the close case still matters.
- Each clip counted 3 reps; the contact sheets show 4 or 5 squats on the first two. Looked at the same day: the
  count is right (see "Rep count on the 2026-12-16 clips" below).

### Recommendation (Josh's call)

Cap the stagger reading by what a stance can do. A foot a toe length ahead moves the toe line by at most about 4
degrees at the close framing and under 2 at the tripod distance. When the standing toe line is past about 8 degrees
and the hips are flat, call it the camera, not the feet: warn "The phone is off square by about N degrees; angles are
not corrected. Film straight on next time" and apply no roll, exactly as now. Between 2 and 8 degrees keep the staggered
copy. The camera yaw estimate is a weaker discriminator: both square clips read 16 to 19 degrees by it and the oblique
clip 31, so a threshold there would sit at about 25 and rest on three clips.

### Built 2026-12-16 (Josh: "Build the cap")

`frame.OFF_SQUARE_DEG = 8.0`: a vetoed toe line past it sets `off_square` (the camera), under it `staggered` (the
feet); both apply no roll. `footage.OFF_SQUARE` warns in place of STAGGERED and the tilt warnings; the footage block
gains `off_square`. Rerun on the clips: the oblique one now reads off square with the toe line still reported at
25 degrees; the square one is unchanged. Fixtures regenerated from the cached poses, one key added and nothing else.

## Rep count on the 2026-12-16 clips (looked at 2026-12-16)

The question: `find_reps` counted 3 reps on each clip while the contact sheets, one frame every 3.9 s, showed 4 or 5
squats on the first two. Checked from the cached poses of the session above (15 fps) and from the clips themselves
at one frame a second.

**The count is right. Each clip holds exactly three goblet squats.** Nothing is merged, dropped at the start or end,
or cut by the standing window (the window is picked after the reps are found and removes none).

Hip midpoint height on the smoothed trace (normalised image y, larger is lower in the frame), the 10th and 90th
percentile levels the finder uses, and the runs it found above the halfway line:

| Clip | Standing | Deep | Halfway | Runs above halfway (s) | Reps kept |
| --- | --- | --- | --- | --- | --- |
| 06.14.55 (31.5 s) | 0.519 | 0.651 | 0.585 | 0.0 to 1.1, 10.5 to 13.1, 16.1 to 19.2, 22.7 to 26.2, 30.7 to 31.5 | 9.9 to 13.5, 15.3 to 19.5, 21.8 to 26.6 |
| 06.15.34 (27.6 s) | 0.531 | 0.654 | 0.593 | 0.0 to 0.7, 5.5 to 8.5, 11.6 to 14.7, 17.9 to 21.6, 26.7 to 27.5 | 4.9 to 8.8, 11.0 to 15.1, 17.2 to 21.9 |
| 06.17.01 (19.9 s) | 0.599 | 0.843 | 0.721 | 3.3 to 5.3, 7.8 to 10.3, 13.0 to 16.4 | 2.7 to 5.6, 7.2 to 10.7, 12.3 to 16.7 |

Between the kept reps the hips sit flat at standing height with the whole body in view (06.14.55: 1.4 to 9.8 s at
0.52 to 0.54, 13.5 to 15.4, 19.6 to 21.9, 26.6 to 30.3), so there is no squat the finder could have missed. The
one frame a second sheets agree: three bottoms per clip, at 11 to 13 s, 17 to 19 s and 24 to 26 s on the first clip,
at 6 to 8, 12 to 14 and 19 to 21 on the second.

Where the extra "squats" came from:

- **The clip edges are the walk to and from the phone.** The first and last runs on the two front clips are Josh
  close to the lens tapping record and walking back (0 to 1 s) and walking up to stop it (the last second). Close
  to the camera the hip landmarks sit low in the frame: 0.719 at 0.0 s on the first clip, deeper than any rep bottom
  (0.655), with the body half out of frame (visibility under 0.5 at the very edge). The finder sees them as runs
  above the halfway line but drops them on purpose: a run that touches the clip edge has no standing level on that
  side, so its prominence is 0, its confidence 0, and the artifact filter (confidence under 0.2) removes it. Clip
  06.15.34's opening run gets 0.02 the same way. That is the "someone walking in or out of frame" case the filter
  was written for, working as written.
- **A 3.9 s sampling cannot resolve these reps.** A rep here lasts 3.6 to 4.8 s with about 2 s standing between, so
  consecutive sheet frames land on the same rep at different depths (12 s at the bottom of rep 1, 15.75 s mid
  descent of rep 2, 19.7 s at the end of rep 2's ascent, 23.6 s mid descent of rep 3). Counting bent-knee frames on
  the sheet reads as 4 or 5. A one frame a second sheet, or the hip trace, is the thing to count from.

The ten tripod fixtures still count five: `find_reps` on every cached pose of the 2026-12-10 clips (clean, roll5,
zoomin, feetcut and far, front and side) returns 5 reps at the windows in `tests/body/fixtures`, and the fixture
tests pass unchanged. No threshold moved and no fixture changed.

Added `test_walk_to_and_from_the_phone_is_not_a_rep` to `tests/body/test_reps.py`: a synth set of three reps with a
second at each end where the standing figure sits 0.2 of the frame low at 0.8 visibility (the close approach to the
lens). It counts 3 at the right times; with the artifact filter removed it counts 5, so the test guards the filter.
