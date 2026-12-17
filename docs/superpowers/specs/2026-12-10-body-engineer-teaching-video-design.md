# Body Engineer: the teaching video (2026-12-10)

Parent: `2026-12-09-body-engineer-design.md` (phase 1, shipped as 1.12.0 and calibrated on real footage in PR #8).
Cards: `2026-12-09-body-engineer-exercise-cards.md`.

## Intent

Phase 1 produced a review MP4: the client's set with a skeleton and an Ideal figure drawn over it. The coach watched
his own goblet-squat reviews and found they do not teach: the raw set plays untouched for most of the video, the
figure arrives late and vanishes, it is hard to see over a bright gym, it modelled his fault instead of the Ideal,
and nothing on screen says what is wrong, where the load goes or what to change.

This project replaces that output with a teaching video per view, 45 to 60 seconds, cut like the reels: the set
trimmed to its reps, the client's own reps clean, then with the Ideal, then slowed down, with the video pausing on
the moments that matter and a verdict card at the end. The analysis is re-centred on the coach's lens: the rib cage,
the pelvis and the centre of mass drive the movement; knees and feet are evidence of one of those being out of
position, not the headline.

The coach's words: the idea is teaching and outlining issues; going through it too fast defeats the purpose.

## Goals

- From one filmed set (front or side) and the phase-1 review, one finished 9:16 teaching video of 45 to 60 s:
  title, clean reps, overlaid reps at speed, one or two reps at half speed, freezes on the worst moments with one
  line of text each, a verdict card (the driver, what it costs, the fix), the brand end card.
- The goblet squat card reads the three drivers (rib cage, pelvis, centre of mass) on both views, judged over the
  whole rep with the worst moment flagged, and its fault rules name a driver first and the distal read as evidence.
- The Ideal figure is the Ideal: the card's Ideal preset at the client's proportions, stance, depth and load. The
  client's own fault is a second figure the coach can switch to, never the default.
- The overlay is legible: the client stays at full brightness, the background behind them drops back, the figure
  has an outline and its loaded segments glow during the slow rep and the freezes.
- The Ideal follows the client's measured depth frame by frame, so it pauses when they pause and stays on screen
  through a dropped landmark.
- Every number a client sees is in inches, feet or pounds.

## Non-goals

- Voiceover. The engine has one (`voice.py`); it waits until the written cues have been through a few clients.
- A single command from clips to video with no page step (headless Ideal rendering). The page still exports the
  Ideal frames; that is the follow-on project.
- Deadlift and pulldown. They get the same treatment once the squat video is right.
- Changing how the coach reviews in the page (sliders, pattern dropdown, beside mode) beyond the fixes listed here.

## Anti-goals

- Modelling the client's fault and calling it the Ideal. The default figure is always the Ideal preset.
- A verdict that names a knee or a foot as the cause. The headline is a driver; the distal read is what it did.
- A video that races. Every freeze is long enough to read its line; the verdict card stays 8 s.
- Metric units anywhere a client looks.
- Confidence words on the finished video. "Measured", "inferred" and "eye" stay in the review JSON and the page
  for the coach; the client's video gives the information plainly and the coach sorts out what it means. This is
  the coach's call and overrides the parent spec's tagging rule for this output only.

## Constraints

- Tracking is MediaPipe PoseLandmarker (33 landmarks, 2D plus a rough per-point depth) at 15 samples per second
  in `reel_engine/pose.py`. No ribs, spine, belly button or pelvis bones. The same model can output a person
  segmentation mask per frame (`output_segmentation_masks`), which is how the background is dimmed.
- The reel render (`reel_engine/render.py`) already does what the edit needs from a JSON spec: clip trims, dead-time
  cuts, freezes at source seconds, speed and speed ramps, branded text overlays with timing, captions, the pose
  layer as PNGs, the end card, loudness. It does not yet take an arbitrary PNG sequence as a layer, nor a per-frame
  mask.
- The Ideal is rendered by the Body Engineer page (Three.js, browser only) and exported as transparent PNGs in a zip
  with a manifest. The engine composites them (`reel_engine/body/render.py`).
- The review JSON (schema 1) carries per-rep reads with tags, rep times (`start`, `bottom`, `hold`, `end`), a ranked
  pattern list with its Studio settings, thresholds and the schedule. The fixtures in `tests/body/fixtures/` are the
  coach's own sets.
- Reps come from `reel_engine/reps.py` (hip height); phase is 0 at rep start, 1 through the hold, 0 at the end.

## Approaches considered

- **A. Teach the reel pipeline to cut the review (chosen).** A new engine command builds a reel spec from the review
  JSON and the page's Ideal frames, then runs the existing render. Trims, ramps, freezes, text and the end card are
  the reel engine's; the new work is the spec builder, an overlay-sequence layer, the background mask, the card
  rework and the page fixes. Two steps per video (page export, then one command). Chosen because it reuses the
  pipeline that already makes the reels look right and keeps all new code testable in Python.
- **B. Build the edit in the page.** Browser canvas and MediaRecorder. One place, but poor encoding control, slow at
  1080p, and it re-implements the reel engine. Dropped.
- **C. Headless Ideal, one command.** A, plus the Ideal rendered in Node so a session goes from clips to videos in
  one call. Right end state; headless WebGL for the Studio rig is a project of its own, so it follows A.

## The design

### 1. The video

One video per view, 9:16 (1080×1920), from a portrait source; a landscape source is letterboxed into 9:16 with the
background dim filling the bars. Target 45 to 60 s. The structure, in order:

1. **Title** (2 s): "Goblet squat · side view" with the client's first name if given, over the first clean frame,
   background dimmed.
2. **Clean reps** (reps 1 to 2, or 1 to 3 when the set has 6 or more): the client's own movement, skeleton only,
   no figure. Rests between reps are cut (dead-time cut, hip still for more than 0.6 s); the walk-in and the
   walk-out are trimmed.
3. **Overlaid reps at speed** (the next 2 to 3 reps): the Ideal over the client, outline on, loaded segments glowing
   when a read is past its threshold.
4. **Slow reps** (the last 1 to 2 reps, at half speed): same overlay. When the set is short (5 reps: 2 clean, 2 at
   speed, 1 slow) the slow rep is the set's worst rep for the headline driver, replayed from the source.
5. **Freezes** (two by default, `--freezes N` for more or fewer, 3 s each): on the frame where a flagged driver read is at its worst (`worst_t` from the
   card), the video holds, the segment glows, and one line of text in the coach's voice appears above the body,
   e.g. "Centre of mass is 11 in ahead of midfoot. Knees and low back carry what the hips should." Freezes land
   inside the slow reps when the worst frame is there, else inside the overlaid reps; never in the clean reps.
6. **Verdict card** (8 s): the headline driver in the brand's title style; one line on what it costs (the load
   shift); the fix as two cues. All from the card's cue block for that pattern.
7. **End card**: the brand's, as the reels.

Timing rule of thumb for a 5-rep, 36 s set: 25 s of reps after cuts, plus 4 s for the half-speed rep, 6 s of
freezes, 2 s title, 8 s verdict, 1.5 s end card: about 47 s.

**Which reps go where.** The video always plays 6 to 8 reps, whatever the set held (the coach's rule). With n
source reps:
- Clean: the first 2 when n is 5 or fewer, else the first 3.
- At speed with the overlay: 3, taken from the reps after the clean ones in order; when the source runs out the
  count continues from rep 1 again, so those are replays. A 3-rep set plays 1, 2 clean then 3, 1, 2 at speed.
- Slow: the worst rep for the headline driver, always, replayed from the source after the at-speed reps even when
  it was already shown; when n is 6 or more the last rep follows it as a second slow rep.
So a set of 5 or fewer plays 6 reps and a set of 6 or more plays 8. Reps past the sixth are not shown at speed
(the last one still serves as the second slow rep). `--slow 1|2` overrides the slow count only.

Freezes land in the slow stretch, at the worst sample of the top N flagged driver reads that fall inside it (N is
2 by default; `--freezes N` raises or lowers it, and there is no cap beyond the number of flagged reads); a
flagged read whose worst sample is outside the slow stretch gets no freeze.

**Who owns the structure.** The engine does. `reel-engine lesson` runs in two stages: `--plan` writes
`<stem>.lesson.json` (the stretches, the slow and freeze times, glow on or off per stretch, and the reel spec); the
page loads that plan with the session and exports exactly those stretches with the glow the plan says; the second
run composes. The spec builder is therefore testable without the page.

**Frame rates.** The page exports the Ideal at 30 output frames per second, and at 60 per source second for the
slow stretches so half speed still plays at 30. The skeleton is drawn at the same rates from landmarks
interpolated linearly between the 15 per second pose samples. A freeze repeats one frame; a dropout holds the last
transform (section 3), so neither needs extra frames.

### 2. The card, re-centred on the drivers

`reel_engine/body/cards/goblet_squat.py` gains driver reads and re-ranks its patterns.

Constructed trunk points, on the hip-mid → shoulder-mid line, as fractions up from the hips (the coach's estimate):
bottom of the rib cage 0.55, top of the pelvis 0.20, belly button halfway between them at 0.375. The belly button
is the centre of mass.

Every read gains `worst_t`, the source time of its worst sample in that rep, beside its worst value.

Side view reads (sagittal), measured per sample, judged over the whole rep, worst flagged with its time:
- `com_over_midfoot` (measured): horizontal distance from the belly button to the midfoot (ankle to toe midpoint),
  positive forward. Replaces `load_over_midfoot` as the headline load read; the wrist read stays as evidence.
- `rib_tilt` (measured): angle between the upper trunk line (ear → shoulder) and the lower trunk line
  (shoulder → hip). Positive when the ribs tip forward of the trunk line, negative when flared back.
- `pelvis_tilt` (inferred, weak): the trunk line against the thigh at the hip, with the projected trunk length
  shortening past the Ideal's at the same depth as the tuck signal. Tagged inferred in the JSON and the page;
  never a freeze on its own.
- Existing: `hip_below_knee`, `shin_angle`, `trunk_minus_shin`, `heel_lift`, `knee_travel`, `bottom_tuck`.

Front view reads (lateral and twist):
- `rib_lateral_tilt` (measured): shoulder line off level, degrees, signed toward the low side.
- `pelvis_lateral_tilt` (measured): hip line off level (today's `pelvis_drop`, renamed, degrees and inches).
- `rib_twist` (inferred): one shoulder nearer the camera than the other, from the landmark depth and the shoulder
  width shrink; signed toward the forward shoulder.
- `hip_twist` (inferred): one knee or foot nearer the camera than the other, from depth and the lower foot in the
  frame.
- Existing: `knee_vs_toe_line`, `lateral_shift`, `pronation`, `stance_half`, `toe_out`.

Patterns, each with a driver, the reads that evidence it, the Studio settings and a cue block:
- Side: **Centre of mass drifts forward** (driver COM; evidence `com_over_midfoot`, `heel_lift`, `shin_angle`;
  the old "Weight on the toes" is its symptom line). **Rib cage tips forward** (driver ribs; `rib_tilt`,
  `trunk_minus_shin`; the old "trunk collapsing"). **Pelvis tucks at the bottom** (driver pelvis; `pelvis_tilt`,
  `bottom_tuck`; inferred). **Shallow depth** stays a read-out, not a pattern.
- Front: **Pelvis drops to one side** (driver pelvis; `pelvis_lateral_tilt`, `lateral_shift`, `knee_vs_toe_line` on
  that side). **Rib cage leans or turns** (driver ribs; `rib_lateral_tilt`, `rib_twist`, load drift in the wrists).
  **Knees caving** and **Knees shoved out** remain as patterns but rank below any driver pattern that is past
  threshold, and their cue block names the driver to look at.

Thresholds are bands around the client's own Ideal as today, set in the card and tuned on the coach's fixtures:
COM over midfoot 2 in, rib tilt 8°, pelvis tilt 10° (inferred), lateral tilts 4°, twists 15° of yaw equivalent.

Cue block per pattern: `headline` (the driver line), `cost` (where the load goes), `fix` (two cues), `freeze` (the
one-line freeze text with a `{value}` slot for the worst read in inches or degrees; no confidence word on the
video, and a 0..1 read is worded without a number). The builder
drafts every block in the coach's voice, marked draft in the card; the coach approves the first set before any
client sees them. Units: the card stores metric reads; the cue
formatter converts to inches, feet and pounds, rounded as a coach would say them (nearest half inch, whole degree).

### 3. The Ideal, fixed

In the page (`tools/body-engineer`):
- `review.suggestion.studio` splits into `studio_ideal` (the Ideal preset at the client's stance, toe-out, depth
  and load) and `studio_fault` (the suggested pattern at the client's degree of it). The page builds the Ideal from
  `studio_ideal`. The pattern dropdown gains a "Show: Ideal / Their pattern" switch; exports carry which one.
- Depth follows the client: per frame the Ideal's `uDepthMax` is the client's measured hip drop at that frame as a
  fraction of the set's deepest, so a pause is a pause. Between reps the figure stands. A client who stops short
  gets an Ideal that stops with them: that is the parent spec's rule (compare shape at the same point; depth is a
  readout, with the ghost marker at the Ideal's own depth), not a change.
- Dropouts: when the pelvis or shoulder midpoint is missing for under 0.5 s, the last transform holds; the figure
  does not blink.
- Outline: the export draws a 2 px dark outline around the figure's alpha so it reads over any background.
- Glow: the difference highlight (`ideal.highlight`) lights the segments of the flagged reads at their worst, during
  the slow reps and the freezes; off during the at-speed overlaid reps unless the coach turns it on.

### 4. The engine: `reel-engine lesson`

New command: `reel-engine lesson VIDEO --session DIR --overlay ZIP [--name "Josh"] [--slow 1|2] [--freezes N] [-o OUT]`.

- `reel_engine/body/lesson.py` builds a reel spec (the same JSON the `render` command takes) from the review JSON,
  the rep times, the card's cue block and the overlay manifest: clips for the clean, overlaid and slow stretches
  (source in/out from rep times, dead-time cut on, `speed` 0.5 on the slow clips), `freeze` entries at the worst
  times of the flagged reads, `overlays` for the title, freeze lines and verdict card in the brand's styles, the end
  card, captions off. It writes the spec beside the output for the coach to edit and re-render by hand.
- The render gains two things it lacks: an **image-sequence layer** (the Ideal PNGs and the skeleton PNGs, placed by
  source time through the timeline so trims, freezes and slow-motion carry them along) and a **background dim**
  from a per-frame person mask. The mask comes from a separate `lesson --plan` pass over only the stretches the
  plan uses (PoseLandmarker with `output_segmentation_masks`, 15 masks per source second, grayscale PNGs in
  `<stem>.masks.zip` beside the pose cache; a 5-rep set is a few hundred small files). Outside the mask the frame
  is darkened to 45 % and desaturated; inside it is untouched; the mask is upsampled to the output rate and its
  edge feathered 6 px. Existing pose caches stay as they are; the lesson re-tracks the stretches it needs.
- A landscape source is a minor case (every fixture is portrait): it is centred in 9:16 over its own frame blurred
  and dimmed, as the cover backdrop does; the mask applies inside the source only.
- The lesson needs a typed height in the session (`fit.json` records whether it was typed or defaulted): without
  one the distances in inches would rest on a guessed scale, so the command refuses with a message naming the
  review flag to re-run with.
- The skeleton PNGs come from `draw.skeleton` as today, with readouts in inches and degrees through the cue
  formatter and without the measured / inferred / eye words (an option on `draw.skeleton`; the page keeps them).
- Output: `<stem>.lesson.mp4` beside the review MP4, plus `<stem>.lesson.json` (the spec).

### 5. Tests

- Card: driver reads on the synthetic squat (`tests/body/synth.py` gains an ear and a rib/pelvis tilt knob) and on
  the two real fixtures; the fixture test asserts the side headline is the COM driver and the front headline is a
  pelvis or rib pattern, with their worst times inside a rep.
- Lesson: the spec builder on the fixtures (clip count and order, slow clips at 0.5, two freezes by default and N with the option, every
  freeze inside the slow stretch, verdict card 8 s, total 45 to 60 s); the cue formatter (metric in, inches
  and degrees out, rounding); the image-sequence layer and mask dim on a 1 s synthetic clip.
- Page: Node tests for the depth-follow mapping, the dropout hold, and the ideal/fault split.
- E2E (opt in, as today): the lesson rendered on the coach's footage.

### 6. Phases

1. **Ideal fixed and legible.** Ideal/fault split, depth follow, dropout hold, outline, glow. The coach can see a
   correct side-view Ideal over himself in the page.
2. **Card on the drivers.** Driver reads, patterns, cue block, units. Fixture headlines agree with the coach.
3. **Lesson render.** Spec builder, image-sequence layer, mask dim, command, E2E. First two videos to the coach.

## Decisions made with the coach

- Structure: own reps clean, own reps with the overlay at speed, then one or two slowed down with the overlay.
- Always 6 to 8 reps on screen; a shorter set replays reps to reach it.
- Length 45 to 60 s; the video pauses on the moments that matter with a brief line of text.
- Analysis lens: rib cage, pelvis, centre of mass drive movement; distal faults are their consequences.
- Centre of mass is the belly button, estimated halfway between the bottom of the rib cage and the top of the pelvis.
- Front view sees lateral tilt and twist of ribs and pelvis; side view sees their sagittal tilt.
- Judge over the whole rep, flag the worst moment.
- Background adjusted so it does not drown out the person.
- US units for everything a client sees.
- No "inferred" or "measured" on the finished video: the information plainly, the coach interprets.
- Approach A now, headless (C) after.

## Calls made by the designer (correct if wrong)

- Trunk fractions 0.55 / 0.20 / 0.375 from the coach's description; tune on footage.
- Pelvis sagittal tilt is the weakest read and never triggers a freeze alone.
- Two freezes by default, no cap (`--freezes N`), 3 s each; the verdict card 8 s; half speed for the slow reps.
- The slow rep is always the worst rep for the headline driver, replayed after the at-speed reps, plus the last
  rep when the set has 6 or more; freezes land only in the slow stretch.
- Clean 2 or 3, at speed 3 (replaying from rep 1 when the set is short), slow 1 or 2: 6 or 8 reps shown.
- The engine owns the lesson structure; the page exports to a plan the engine wrote (two-stage command).
- Ideal frames at 30 fps, 60 per source second on slow stretches; skeleton landmarks interpolated to match.
- Masks from a separate pass over the used stretches only, cached beside the pose cache.
- A landscape source sits over its own blurred, dimmed frame; the fixtures are all portrait.
- The lesson refuses without a typed height rather than printing inches from a guessed scale.
- The builder drafts the cue copy in the coach's voice, marked draft, for the coach's approval.
- No name on the title when none is given; no consent handling, these are the coach's own clients.
- Background: mask-based dim to 45 % with desaturation, feathered, rather than a global dim or blur.
- The lesson writes its reel spec next to the output so the coach can hand-edit and re-render.
- Knees caving / shoved out stay as patterns, ranked under driver patterns.

## Left to the builder

- Exact caption styles and y positions from `brand.json`; where the freeze line sits relative to the body.
- How the image-sequence layer is expressed in the reel spec and how it rides through freezes and ramps.
- Mask caching format and the feather implementation.
- The synthetic ear and tilt knobs in `tests/body/synth.py`.
- Rounding rules in the cue formatter beyond "as a coach would say it".
