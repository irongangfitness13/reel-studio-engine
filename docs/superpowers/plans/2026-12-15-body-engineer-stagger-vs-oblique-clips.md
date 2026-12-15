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
