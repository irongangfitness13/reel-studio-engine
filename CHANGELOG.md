# Changelog

## 1.23.2 (unreleased)

- **Shoulder rotation: the client's external rotation line no longer compares the two directions.** Under 90 degrees it told every client their shoulder turns in better than it turns out, whatever the internal rotation read. It now speaks of external rotation alone, in wording the coach approved. The bands, goals and reads have not changed.
- **Copy length.** That line may run to 170 characters; every other table test line stays under 140.
- **App.** Sync the page into the training app once this is merged, as the client's assessment reads `card-copy.js`.

## 1.23.1 (unreleased)

- **Shoulder rotation: a reset is not a rep.** Moving the arm between the two directions was counted as a rep, so a clip could read about 170 degrees and "goal". A forearm more than 110 degrees from straight up has left the test (the floor stops it at 90; the rest is for a tilted phone and the tracking), and nothing counts again until it is straight up. Angles past that are left out before smoothing. A direction whose only reps go past it has no number, and the warning says so.
- **Shoulder rotation: one rep far past the others is not scored.** An arm laid on the floor between the directions reads about 90, which a shoulder can do. When the best rep is more than 20 degrees past the next best, that direction has no number and the warning asks for it again. A single rep still reads.
- **Shoulder rotation: a late start reads.** The test starts when the forearm is first within 15 degrees of straight up, not only in the clip's first half second. What comes before is left out, of the shoulder lift flag too. A forearm that is never straight up still gets no read, and now no side.
- **Shoulder rotation: a lost elbow is not scored.** Near the floor the tracked elbow can slide down the forearm, and the angle then runs well past the true one, on every rep alike. When the elbow is tracked more than half a forearm from its place at the top of the furthest rep, that direction has no number and the warning says so.
- **Shoulder rotation: a goal reached with a lifted shoulder is not scored.** The workbook ends the test at the first lift. Below the goal a lift is still a flag beside the number. The lift is now measured from the shoulder's height with the forearm straight up, not from the first half second, when the client may still be settling.
- **Shoulder rotation: a direction that was not tested has no number.** A rep over in under a second is the arm being moved. A direction whose every rep sits next to one at least twice as far the other way is the arm resting past straight up between reps.
- **Shoulder rotation: the tested arm** is the one with more slow, whole reps, then the one that moved further, as the other hand may pass straight up when it moves.
- **Unchanged.** The straight leg raise, hip abduction and squat reads.
- **App.** Re-pin the review function once this is tagged. The phone page has not changed.

## 1.23.0 (unreleased)

- **Cards: the table kind.** Three table test cards, `slr` (straight leg raise), `hip-abduction` and `shoulder-rotation`, read static angles instead of reps. Each carries its filming rules, reads with goals and bands, and draft client lines. The shoulder card's coach note marks an internal rotation that may be a cheat; the straight leg raise card also holds a note for over 90 on both sides, which a one clip review does not raise.
- **Review: `review_table`.** `review_pose` and `run_review` hand table cards to `reel_engine/body/table.py`, which reads the angles from the landmarks alone, with no fit, feet or reps, and `run_review` leaves `fit.json` alone. It returns the side that moved (none when it cannot tell), each read with its band, flags (bent knee, rolled hips, lifted shoulder), coach notes, coverage and warnings in plain words. A read with no movement, a movement with no whole rep (the leg or arm did not start and finish at rest), a shoulder clip that starts with the forearm more than 15 degrees off straight up, or a limb seen in under three quarters of the clip, has no value. A side leg lift counts from the trunk line even when the leg rests below it. A clip with no body in most of it is refused, as a squat clip is.
- **Copy mirror.** `card-copy.js` carries the table cards: client name, filming rules, reads, cues, coach notes and the video note.
- **Phone: the table flow.** The movement picker lists the table tests, and the page can be opened by query on a chosen test, side and client (`?test=&side=&client=&back=assess`). A side is picked before filming. A table test takes one clip and asks for no height, weight or load, and its session carries the picked side.
- **Phone: the result screen.** Each read shows as about so many degrees against its goal, with its band, above any warnings, flags and coach notes, and a note when the side differs from the one picked or could not be read. Show them gives the client their number beside the goal, one line and the video note. Back to the assessment returns to the client, and the Sets row reads the test, side and numbers.
- **Phone: wording.** An analysis refused because you are not a coach reads "Only a coach can analyse here.". A clip over 90 seconds reads "Film one clip, up to 90 seconds.", and the Film screen's screen reader name is "Film".
- **App.** Re-pin the review function to `v2026.12.4` and redeploy hosting once this is tagged.

## 1.22.0 (unreleased)

- **Phone: the training app's look.** The Engineer page now matches the app it opens from: pure black, square edges, thin rules in place of boxed cards, Big Shoulders titles and Barlow text (the app serves both fonts, the Mac page falls back to its system faces). Film a set is the one red door. Views and patterns are words with a rule under the picked one. Back, Play and Pause are words, not symbols.
- **Phone: pattern names are readable.** The Studio's pattern row squeezed its buttons until the names were cut off. The row scrolls now.
- **Body Engineer: `Ideal` takes a backdrop.** `new Ideal(view, fit, studio, camera, { clear })`, default `0x111214` as before. The phone passes black; the Mac page and rendered lessons are unchanged.
- **App.** Sync the page into the training app once this is merged.

## 1.21.0 (unreleased)

- **Cards: a feel line.** Every fault block of the squat card's cues has a `feel` line, the check the client can run on their own body. The Ideal block's is empty, and the face drops it. They are drafts, under 140 characters.
- **Suggest: settings for every pattern.** The suggestion carries `studios`, Studio settings measured from the set for every pattern, so the story can play on the client's figure whichever pattern is shown. A review from before this has none.
- **Copy mirror.** `python -m reel_engine.body.cards.export_copy` writes `tools/engineer/card-copy.js`, the cards' client words and thresholds for the phone. `tests/body/test_cards.py` holds it equal to the Python.
- **Phone: units.** `formatValue` and `fill` in `units.js`, ports of the engine's `units.py`, so the phone words a number the way the engine does.
- **Phone: Show them.** A button on the breakdown turns it into the client's face: their figure beside the goal, tagged You and The goal, the headline, one cue and a feel check. Why plays the story on their own figure, or shows the card with one line about their set. Coach brings the coach view back. A review with no `suggestion.studios` shows the suggested pattern and tells the coach so.
- **Phone: the wake lock.** `awake.js` holds the screen on for the Film screen and the face, lifted out of `capture.js`.
- **App.** Re-pin the review function to `v2026.12.3` and redeploy hosting once this is tagged.

## 1.20.1 (unreleased)

- **Phone: the breakdown opens on the Ideal.** Beside and Over open on the Ideal, as the Mac page does; a pattern the coach confirmed for the session still opens first, and a review with no Ideal preset opens on the engine's lead (Josh, 12/19).

## 1.20.0 (unreleased)

- **Cards: the squat card, kinds and an alias.** The goblet squat card is now the Squat (`id` `squat`, kind `reps-on-feet`), with `kinds.py` (`KINDS`, `KindNotReady`) and `ALIASES = {"goblet-squat": "squat"}` so old reviews and sessions still resolve.
- **The squat card carries its filming rules, no load row without a load, and evidence.** Filming copy per view, an optional `LOAD` (pounds on the hands), a `STUDIO` entry; `load_over_midfoot` is skipped when the review has no load, and `suggest` adds `evidence` to the suggestion.
- **Footage: a side clip off square.** A side view 20 degrees or more off square warns (`SIDE_OFF_SQUARE`), and the footage return carries `side_off_square_deg`.
- **Reference: bodyweight model sets only.** `reference.build(..., allow_load=False)` refuses a clip filmed with a load; `--allow-load` on the CLI lets a deliberate exception through. The reference JSON has a top level `load`, and `synth_session.session(..., load_kg=None)`.
- **Studio: no bell at zero load.** The bell is hidden with no load, and `idealReadsFrom` returns `com_over_midfoot`.
- **Phone: the load note.** The card list is mirrored in `tools/engineer/cards.js` (a test holds it equal to the Python), and the Film screen records a load note (None, Loaded with pounds, Assisted) on the session and never sends it to the review.
- **Phone: Film screen.** A Movement picker on the door screen and the form, and the card's filming rules; a resumed clip keeps its own movement and a finished set clears the pick.
- **Phone: a home.** Three doors (Film a set, Sets, Studio); the figure is built only when the Studio opens.
- **Phone: Sets.** Every set the phone holds, with the client's name from the account; a set never reviewed says "Not reviewed yet" and reopens the Film screen.
- **Phone: the breakdown's readout.** The Mac page's table (Read, You, Ideal, Difference), red by the difference where the Ideal has a value, tap a row to see its rep, and the skeleton from frame one.
- **Phone: Anatomy.** A third layout with the client's pattern as the Studio's Lower figure beside the Ideal on the clip's clock, offered only when the card has a Studio figure and the Ideal drew; a trunk read lights the pelvis, and the camera fits the figure.
- **Phone: the Ideal is bodyweight.** `studioFor` returns `uLoad: 0`, so every set is judged against a bodyweight Ideal, and the Anatomy pane's depth is the Ideal's.
- **Docs.** `docs/model-sets.md` lists the filming session for the coach's model sets; the READMEs describe the three screens, the picker, the readout and the alias.

## 1.19.0 (unreleased)

- **The Ideal from the coach's own squat.** `reel-engine reference --session DIR` builds the goblet squat Ideal as curves over depth (eleven bins from standing to the coach's own bottom: trunk lean, shin angle, hip drop, hips back, knee line) from a reviewed session of the coach's model sets. It prints the reference and a report, `--out` writes the JSON, and `--write` writes both the package JSON (`reel_engine/body/reference/goblet_squat.json`) and the Studio's `tools/anatomy-studio/lower/reference.js`. A clip with footage warnings is refused unless `--allow-warnings`; thin depth bins are filled from their neighbours.
- **The Studio follows it.** The Lower solver reads the curves in place of its built-in squat formulas when a reference applies (the Squat, or a caller's `reference`), lets depth run past the coach's bottom up to 1.25 by straight line extension, and is unchanged to the digit without one. The readout says `Ideal: coach reference, <date>` or `Ideal: built-in figure`.
- **The engine follows it.** With a reference, `studio_settings` reads depth as a share of the coach's bottom scaled to the client's leg (thigh plus shank, or 0.491 of the height without a side clip) and a fault's lean against the coach's trunk curve at that depth; without one the numbers are as before. Every review doc gains a `reference` key: the reference's exercise and date, or `{"source": "built-in", "note": "Judged against the built-in figure, not the coach's reference."}`. Schema stays 3.
- **Standing, front clips, knees and `--write`.** Bin 0 of every curve is the clip's standing window (the reps alone left it nearly empty, so it was copied from a bent knee); the solver takes a shin leaning back of vertical as it is and says `refClamped` whenever the plan cannot be met exactly. With a reference, a clip with no depth read (a front clip) gets the coach's bottom, 1.0, as the Studio's `idealDepth()`, and a fault's knee is the client's knee line less the coach's at the client's depth, since the Studio draws his line under every figure. `--write` puts both files under `--repo` and checks both folders before writing either; the report names the clip used for each view and two clips of one view are refused. The synthetic clip's default trunk reads the reference at the synth's depth on the coach's scale.
- **When a reference ships, tests flip.** Shipping one flips the tests that assume the built-in figure (24 Node, 2 Python with the 12/10 test reference); the follow-up that ships it pins or regenerates them, as the Studio README's "Shipping the coach's reference" lists.
- **No reference ships yet.** `GOBLET_REFERENCE` is `null` and the package JSON is absent, so the Studio and the reviews draw and judge against the built-in figure. The ten review fixtures were regenerated and gained only the `reference` key. Tests use a reference built from the coach's 12/10 session, kept as a numbers only fixture.

## 1.18.0 (unreleased)

- **Engineer on the phone: Beside by default.** The breakdown opens with the clip and the Ideal side by side at the same scale (a landscape clip sits over the Ideal instead), whatever the clip's orientation: laid over the clip, the figure and the client hid each other on the first phone test. A Beside / Over toggle sits by the clock, and the phone keeps the last pick. The desktop Body Engineer's orientation rule is unchanged.

## 1.17.2 (unreleased)

- **Engineer on the phone: seeking on an iPhone.** Tracking a set picked from Photos on an iPhone stopped with "The video would not seek": iPhone Safari can leave out the `seeked` event for a blob video (WebKit bugs 236604 and 194986). The tracker now also accepts a frame presented at the asked time (`requestVideoFrameCallback`) or the time settling there with data to draw, primes the decoder with a muted play and pause before the first seek, and names the frame and ready state when it does give up.

## 1.17.1 (unreleased)

- **Packaging.** A plain install (`pip install`, the git tag the training app pins) now ships `reel_engine.body` and `reel_engine.body.cards`. The package list named only `reel_engine`, so the built package had no review core; an editable install hid it. `tests/test_packaging.py` checks that every package under `reel_engine` is in the list.

## 1.17.0 (unreleased)

- **Packaging.** The package's own dependencies are now empty; the video tools (Pillow, numpy, ffmpeg, whisper, MediaPipe, OpenCV) are the `[video]` extra. `reel_engine.body.review` imports none of them, so a server can run the review alone.
- **`review_pose`.** `reel_engine.body.review.review_pose(data, size, exercise, view, height_m, weight_kg, load_kg, clean_reps, stem, session_fits)` runs the goblet squat review from a landmark file alone (no video, no disk) and returns `(review_doc, fit_doc)`; `session_fits(fit_doc)` turns an earlier fit document into the list it takes. `run_review` goes through it, so the CLI and the review fixtures are unchanged. The fit's `px_per_m`, `cameras` and `videos` are now rebuilt from the session's fits plus the new clip, so a third or later video that an old fit.json still listed is no longer carried (a session has two parts, length and stance).
- **Anatomy Studio: the coach's cave.** Knees caving now starts at the pelvis, as the coach teaches it.
  - **Two drivers** in the Hip & knee folder: **Pelvis tilt (° forward)** (-10 to 20) tips the pelvis forward on top of the
    rep's own tilt; **Thigh starts turned out (°)** (0 to 25) turns the standing thigh about its own axis, so the
    kneecap and the muscle attachments turn out while the knee stays put. The readout shows "Pelvis tilt (set)" as
    forward or back and "starts turned out N°" with the knee nearly straight.
  - **One cave amount** (**Knee cave (pelvis driven)**, 0 to 1) writes the knee, pronation, glute med and the three pressure sliders from a
    four row table (`CAVE_ROWS`: rows at 0, 0.3, 0.7 and 1, exact at a row, a straight line between). A saved link
    keeps its own sliders and does not re-apply the table.
  - **Knees caving** is now pelvis tilt 12, thigh turned out 15, cave 0.7 (pronation 0.35, glute med 0.5, knee -0.4, heel
    0.28, big 0.40, little 0.32). It was pronation 0.8, knee -0.3, glute med 0.2, heel 0.25, big 0.50, little 0.10.
    Every other pattern's figure is unchanged (the lower solve fixture still matches with both drivers and the cave at 0).
  - **The Knees caving chain story** is data in `tools/anatomy-studio/stories/goblet-squat.js`: five steps in the coach's
    words, ready for the phone page. Nothing draws it yet.
  - **The goblet squat card** copies the new presets and the cave table (a test fails when they drift from the Studio),
    names the pelvis as Knees caving's driver and marks it a symptom of that group (when *Pelvis drops to one side*
    or *Pelvis tucks at the bottom* scores on the same clip, that pattern headlines and Knees caving is flagged as
    the runner-up), and `studio_settings` returns `pelvisTilt`, `femurBias` and `cave`:
    a measured knee line sets `cave` (0.7 without one) and the six sliders, and the clip's pelvis tilt read sets
    `pelvisTilt` (12 without one, or when the read is under the card's pelvis tilt threshold of 10, since the read
    is unsigned). *Pelvis tucks at the bottom* draws a pelvis tilt of -10.
  - *Pelvis drops to one side* now sets `hipDrop` from the clip's pelvis lateral tilt read (its mean size in degrees
    divided by 10, clamped to 0 to 1), 0.6 without one.
  - The ten review fixtures were regenerated for the new settings.
- Lesson: on the frame a freeze holds, the frozen read carries one label with the cue's number, in the punch
  colour on the cue's side (drawn even on a far leg when its landmark is seen), in place of that read's
  per-rep labels; so the cue and the skeleton label agree. The rest of the rep keeps its labels.
- Lesson: a freeze on a trunk read (ribs, pelvis, centre of mass) puts its cue box above the head instead of on it,
  so the box no longer covers the fault it names; every freeze box shrinks to fit a fifth of the frame.
- **Human Body Engineer: the teaching video (`reel-engine lesson`).** Two stages, with the page between them.
  - **Stage 1, `reel-engine lesson VIDEO --session DIR --plan [--name NAME] [--slow 1|2] [--freezes N] [--show ideal|fault]`:**
    plans the lesson from the session's review (it needs a schema 2 review and a height typed with
    `reel-engine review ... --height`), tracks person masks over the stretches it uses (cached), writes
    `<stem>.lesson.json` and prints the page step. `--name` puts the client's name on the title, `--slow` is 1 or 2 slow
    reps (default by length), `--freezes` is the freezes in the slow reps (default 2), `--show` is what the page's Ideal shows.
  - **The page** loads the session with the plan and exports `<stem>_lesson_overlay.zip` ("Export lesson frames").
  - **Stage 2, `reel-engine lesson VIDEO --session DIR --overlay <stem>_lesson_overlay.zip [-o OUT.mp4]`:** composes
    `<stem>.lesson.mp4`, with `<stem>.lesson.spec.json` and `<stem>_lesson_skeleton.zip` beside it, so the spec
    re-renders. Without `--overlay` it composes the skeleton only.
  - **The lesson:** 6 to 8 reps shown (the set is replayed if it has fewer), the worst rep in slow motion with freezes
    on the reads that failed, a title and an 8 s verdict card (headline, cost, fix; 11 s with an `also` line); 45 to 60 s. Every client-facing
    figure is in US units (inches, feet, pounds, whole degrees). The cue copy in `goblet_squat_cues.py` is a draft for
    the coach's approval.
  - **Overlay `"max_h"`:** a text overlay's tallest block as a share of the frame height; the renderer shrinks its scale
    (0.05 steps, not below 0.6) until it fits. The verdict headline uses it (y 0.19, max_h 0.20), so a long headline
    stays below the logo and above the cost box.
- **The goblet squat card reads the drivers.**
  - **New reads:** front view `rib_lateral_tilt`, `rib_twist`, `hip_twist`; side view `com_over_midfoot`, `rib_tilt`
    and `pelvis_tilt` (a coach-only hint no rule scores). `pelvis_drop` is now `pelvis_lateral_tilt`.
  - **Patterns:** nine (`PATTERNS`), each naming a driver (`DRIVER`) and the reads that show it (`EVIDENCE`): Centre of
    mass drifts forward, Rib cage tips forward, Rib cage flares back, Pelvis tucks at the bottom, Pelvis drops to one
    side, Rib cage leans or turns, Knees caving, Knees shoved out, and Ideal. Each has a cue block marked `"draft": True`.
  - **Every read is judged over the whole rep:** each rep carries a `worst` and its time, `worst_t`.
  - **Review documents are schema 2.** `lesson` refuses an older review and `review` redoes it.
- **The page** (`tools/body-engineer/`): the Ideal is built from the Ideal preset, with a **Show** switch (Ideal or the
  client's pattern); the Ideal's depth follows the client's hips frame by frame and holds through a dropped landmark
  for half a second; the exported Ideal has a 2 px outline; a **Glow at speed** switch lights the segment a read
  names; **Export lesson frames** appears when a lesson plan is loaded, and the command line shown switches to the
  lesson command.
- **Render:** three new spec keys.
  - `"sequences": [{"frames": "<zip or folder with manifest.json>", "z": "under" | "over"}]`: PNG frames placed by
    source time, so they ride trims, slow motion and freezes.
  - `"dim": {"masks": "<zip>", "level", "saturation", "feather"}`: dims the background behind a person mask.
  - `"fit": "blur"`: like `"fit"`, with a blurred, darkened fill in the letterbox.
  - Loudness normalizing is skipped on a silent mix.
- **Pose:** landmarks carry `z` (depth) as well as x, y and visibility; `pose.VERSION` is 4, so cached analyses are
  redone once.
- **Fixtures:** `tests/body/fixtures` are schema 2, regenerated from the coach's footage.
- **Rib cage flares back:** a new pattern for the ribs tipping backward. `rib_tilt` keeps its most backward extreme
  per rep (`worst_back`) beside its forward one, and the pattern reads that one: it starts at 6° back and is full at
  15°. A pattern can now judge a read in its own direction, against its own threshold and on its own worst key
  (`PATTERN_SIGN`, `PATTERN_THRESHOLDS`, `WORST_KEY_OF`), and the lesson's freezes and slow rep follow the headline
  pattern's extreme and threshold, with the freeze value given as a size.
- **The verdict's `also` line:** when the second-ranked pattern scores within 0.05 of the first and is not Ideal, the
  review's `suggestion["also"]` names it, and the lesson's verdict card adds its `also` sentence near the bottom
  (an `explanation` overlay at y 0.80, max_h 0.10). The verdict then holds 11 s instead of 8.
- **Render: sequence frames are keyed by stretch.** Manifest stretch j belongs to output clip j, so two clips over the
  same source seconds (a slow rep and its at-speed pass) each show their own frames; a manifest whose stretch count
  is not the spec's clip count is a spec error.
- **Page: the lesson export writes one manifest stretch per plan stretch,** in plan order, with the plan stretch's
  `from` and `fps`; a stretch the plan does not overlay (the clean reps) has `frames: []`. Its count now matches the
  lesson spec's clips, as the renderer requires.
- **Cues in the coach's voice:** `goblet_squat_cues.py` holds the coach's approved copy for every pattern; each block
  keeps its `"draft": True` flag.
- **Anatomy Studio: the lower rig can light up one part.** `LowerRig.update(p)` takes one render only key, `highlight`,
  an array of the story's part names (`pelvis`, `femur`, `knee`, `foot`, `glutes`); a part in it is lit with the new
  `MAT.boneHi`, the rest dims, and the muscles fade except the glutes when they are named. Every mesh and line the rig
  builds now carries `userData.part`, and muscle tubes `userData.muscle`. It is never stored or put in a link; with it
  absent or empty the figure is drawn exactly as before.
- **The Engineer on the phone (`tools/engineer/`).** A page that draws the Anatomy Studio's figure for one thumb: the
  figure full width, a depth slider, Play, Compare, Adjust (the Studio's own folders and readout in a bottom sheet)
  and Share; pattern chips (a second row picks the figure beside it when Compare is on); and the Knees caving chain
  story as five step cards with back, next and a swipe, each step lighting the part it names. It imports the Studio's
  modules and forks none of its maths; links use the Studio's own hash. `boot.js` loads `gate.js` before anything of
  the Studio (the engine's gate lets everyone in; the training app swaps in its coach sign in). See
  tools/engineer/README.md.

## 1.16.0 (unreleased)

- **Human Body Engineer, phase 1 (goblet squat).** See tools/body-engineer/README.md.
  - **`reel-engine review`:** tracks a set, finds the reps, fits the client (segment lengths, scale, camera angle),
    reads the card's measures, suggests a pattern (a fault pattern shows the client's measured knee and lean, the
    Ideal keeps its preset's) and writes `fit.json` and `<video>.review.json` into a session folder;
    `--render` / `--compose` write the review MP4 (skeleton, and the page's Ideal overlay; the Ideal under the
    skeleton). `--compose` renders the session's existing review without reviewing again (`--no-review`, its default
    when the review exists; `--review` forces one) on the overlay zip's layout and schedule; `--render` alone adds no
    side pane; `--clean-reps` is 1 to 5; `-o` takes one video.
  - **The page** (`tools/body-engineer/`): the client's skeleton over the video, the fitted, camera-matched Ideal
    (overlay or beside; beside to start for landscape video), readouts with differences and tags, the replay rule
    (the overlay on the replayed pass only), and two exports: the overlay frames (a zip with `manifest.json`, carrying
    the page's schedule, for `review --compose --no-review`) and Ideal-only alpha frames (for `alpha-clip`). The loader
    pairs the files by the review's video name and refuses a missing pose or fit.json, another video's files or
    several reviews.
  - **Anatomy Studio:** the Goblet position, and fit-to-client (the figure takes the client's segment lengths, the
    torso through the lumbar segment, so the Ideal's pelvis-to-shoulder line is fitted too) and
    external load; the Studio's frame export now takes its scene from `ctx` so other pages can reuse it.
  - **Pose:** hands (pinky, index, thumb) are in `pose.KEEP`; `pose.VERSION` is 3, so cached analyses are redone once.
    `body_box` leaves them out, so existing reels keep their framing.
  - Every existing Anatomy Studio reading is unchanged (fixture tests).
  - **Calibrated on real footage** (a 1.88 m client, front and side goblet sets): the camera yaw reads the shoulder
    width against 0.20 of height (the joint width the pose landmarks give, not the 0.245 acromion figure, which made
    every front clip "oblique"), with the front view under 35°; side reads built on a knee or ankle midpoint take the
    seen side when the far leg hides behind the near one (they came back empty before); the hips vote on the yaw too
    (arms held at the chest narrow the shoulder landmarks) and the page renders a named front or side view square-on;
    the overlay is drawn at the client's scale (the fit's px per metre) with the pelvis on the pelvis, not turned (a
    trunk-lean difference stays visible), instead of a similarity on the trunk line, which a lean toward the camera foreshortens (it scaled the
    figure about 2x at the bottom of a front-view squat).
- **Anatomy Studio: Goblet (Upper region).** A squat holding a load at the chest: the load is drawn at the hands, the
  figure squats it with the Lower patterns, Foot and Hip & knee folders, and the panel reads the knee against the big-toe line.

## 1.15.1 (2026-12-17)

- **Weekly anatomy builds read the content runs' near misses.** When a content run meets a fault no pattern models, it
  notes it in the tracker. The Monday build now reads those notes: it builds one in the same movement as that week's
  shot, and lists the rest in its pull request for the coach to choose.
- No engine or studio behaviour changes; no readings move.

## 1.15.0 (2026-12-14)

Week 8 (Crimes Against Technique, "Stop Pulling With Your Shoulders on Deadlifts"), built by the weekly task.

- **Full: a new position, Deadlift.** A kettlebell deadlift, standing: the bell (about 24 kg) between the feet over
  the middle of the foot, overhand grip, arms straight and hanging ("your arms are ropes"), from the bell on the floor
  (a hip hinge, shins near vertical, solved so the bell rests on the floor) to lockout. *Play the rep* animates it. No
  bench. The model is `full/deadlift.js`; `solveFull` picks it by position.
- **Patterns** (the deadlift offers its own): *Ideal*, *Shrugging at the top* (the shoulder blades lift 22° at
  lockout and lift the bell with them) and *Yanking back and leaning* (the blades pull back, the hips drift forward,
  the low back arches, and the shoulders finish 14 cm behind the hips). Both faults carry less leg drive. A new folder,
  **Deadlift**, has three sliders: *Shrug at the top*, *Yank back and lean at the top*, *Leg drive (push the floor
  away)*.
- **What it shows:** shoulders vs hips (the row's self test), the shrug and the pull-back, the trunk lean, the arch;
  glows on the lower back, the top of the shoulders and neck, and the front of the shoulder (a sign, not a
  diagnosis); the upper trapezius, mid trap + rhomboids and lats join the Full muscles for this position. A teaching
  model of where the load goes, not a measurement.
- **New camera in both Full positions:** *Shoulders close-up*. The Full cameras now follow the position (the deadlift's
  are aimed at the standing figure; same names).
- Ideal now also sets the three deadlift sliders (0, 0, 1). Hip extension never reads them.
- Upper's hand drawing grips for the Deadlift position (`upper/rig.js`, one condition); no Upper position changes.
- **No earlier reading moves.** Every Hip extension pattern was compared before and after at five phases (angles,
  loads, muscle efforts and lengths, every drawn mesh, the side panel): identical. Lower and Upper are untouched. Old
  links open as before; a link without the new sliders gets Ideal's.
- Tests: `tests/anatomy/deadlift.test.mjs` (each pattern moves its readings the right way against Ideal, the leg
  drive, the geometry, links, cameras, the drawing); the Full tests now expect two positions and seven cameras.

## 1.14.0 (2026-12-13)

Week 7 (Where It Hurts, "Elbow Pain on Skull Crushers? Check Your Hands First", Client A), built by the weekly task.

- **Upper: a new position, Skull crusher.** Dumbbells in the coach's semi-pronated grip (palms halfway, 45°, between
  facing each other and facing the feet), lying on the back on a flat bench (legs along the pad), from lockout (arms straight up) to the bottom (elbows bent 100°, the dumbbells beside and behind the
  head). *Play the rep* animates it. A bench and the two dumbbells are drawn.
- **Patterns** (the skull crusher offers its own three): *Ideal* (pressure between the index finger and thumb, wrist
  stacked), *Pinky-side pressure* (the pressure on the little-finger side; the hand tips toward it) and *Wrist bent
  back* (35°, so the dumbbell sits behind the forearm). Two new sliders under Position options: *Hand pressure: index
  + thumb ↔ pinky side* and *Wrist bent back (°)*. The Shoulder sliders are hidden for this position.
- **Hand pressure works like the foot's:** shared between the thumb, the index-finger knuckle and the pinky side (40 ·
  45 · 15 in Ideal, 12 · 14 · 75 in Pinky-side pressure), drawn as gold spots sized by their share and listed in the
  panel.
- **What it shows:** the inner elbow and wrist glow (Pinky-side
  pressure lights the inner elbow; Wrist bent back the wrist and the inner elbow); the triceps work hardest at the
  bottom; with pinky-side pressure the wrist flexors / pronators work harder, with the wrist bent back they read grey
  (not holding the wrist). A coaching model of where the load goes, not a measurement.
- **New camera in every Upper position:** *Wrist close-up (side)*, the left hand and wrist, all but straight
  side on, leaning toward the back of the hand so the near dumbbell head does not hide it at any point of the rep.
- `skeleton.arm()` takes an optional `wristDev` (ulnar deviation, 0 by default).
- **No earlier reading moves.** Every Bar hold, Overhead and Push-up pattern was compared before and after at five
  phases (angles, loads, arm positions, muscle lengths and efforts): identical. Old links open as before; a link
  without the two new sliders gets Ideal's.
- Tests: `tests/anatomy/skull-crusher.test.mjs` (each pattern moves its readings the right way against Ideal, the
  geometry, links, the camera, the drawing); the Upper tests now expect seven cameras and six sliders per pattern.

## 1.12.2 (2026-12-13)

- **Tests run on GitHub.** A new workflow, `.github/workflows/tests.yml`, runs on every pull request and every push
  to main: the Anatomy Studio model tests under Node 22 with Three.js 0.170.0, and the engine unit tests under
  Python 3.14 with the pinned packages from `requirements.txt`. A pull request now shows whether both pass before
  anyone opens it, including the unattended weekly builds. The end-to-end renders stay on the Mac.
- **The Lower and Upper feet check allows a last-digit difference.** It compared the drawn feet to saved numbers
  rounded to 6 decimals, and on GitHub's Linux machines a few land one unit away (0.202495 against 0.202496) from
  floating-point rounding on a different processor. It now allows 0.0000015 (about a thousandth of a millimetre);
  any real change still fails it.
- No engine or studio behaviour changes; no readings move.

## 1.12.1 (2026-12-12)

- **Weekly anatomy builds read their instructions from main.** The scheduled task's prompt now only says to fetch
  the repo and follow `tools/anatomy-studio/weekly/TASK.md` from `origin/main`, instead of carrying a frozen copy, so
  improvements to `TASK.md` reach the Monday runs once merged.
- **No two open pull requests share a version.** A weekly build now bumps to the next minor above the highest version
  on the base and on every open pull request (before, Week 7 would have taken 1.13.0, which the open Body Engineer
  pull request already uses).
- **`CLAUDE.md`:** the coach's standing rules (branches and pull requests only, never merge, commit author, version
  and CHANGELOG on every change, no Anthropic API, the tracker read only, the web app untouched), so every session
  follows them, including the unattended Monday runs.
- `build/` is ignored by git.
- No engine or studio behaviour changes; no readings move.

## 1.12.0 (2026-12-08)

- **One line of releases again.** Main carried background music as 1.6.0 while the Anatomy Studio line carried
  parody effects, voiceover, cutaways and Anatomy Studio as 1.6.0 to 1.11.0. 1.12.0 joins them: everything from both.
- **Music with voiceover and two-pass loudness:** the music bed is mixed in before loudness, so the -14 LUFS
  measure pass and the final pass both see the finished mix with music.
- **`reel-engine anatomy-clip`:** renders an Anatomy Studio shot with no one clicking (headless Chromium through
  Node and Playwright) and makes the transparent clip in one step. Set the shot with the studio's own control names
  (`--setup '{"Region": "Lower", "Pattern": "Knees caving", "Camera": "Front"}'`); `--list` shows every control and
  option. Three.js, lil-gui and JSZip load from a local `node_modules`, never the CDN, so it works where jsDelivr is
  blocked. `doctor` reports whether it is ready.
- **Anatomy Studio `configure()` and `controls()`** on `window.__studio`: set controls by name, in order, as a click
  would (a pattern sets its sliders), or list them. An unknown name or option stops with the list of valid ones.
- **`"backdrop"` on transparent cutaways:** `"dim"` (the reel blurred and darkened behind the figure) or `"dark"`
  (a near-black panel), only while the cutaway shows. A small side-by-side pair in a corner is too small to read on a
  phone; a full-frame cutaway on a dim backdrop is.

## 1.11.0 (2026-12-07)

- **Anatomy Studio: Single-leg stance (Lower region).** Built for Week 6 of the tracker (Locked Doors: Seated Hip
  Abduction Machine vs Single Leg Hip Control). A third **Movement**, *Single-leg stance*: standing tall on the left
  leg with a soft knee; the Depth slider becomes **Lift the other leg** (the free foot from just off the floor to knee
  up), so *Play the rep* lifts and lowers it.
  - Its own patterns: *Ideal* (pelvis level, hip over the foot, trunk upright: the row's "stand tall, hip over your
    foot, other hip level"), *Hip shifts out* (the pelvis slides out over the standing foot, the trunk leans to the
    free side to stay balanced, the weight rolls to the outside of the foot) and *Other hip drops* (the pelvis drops
    on the free side). The squats keep their five patterns; the Pattern and Left figure lists follow the movement.
  - Two new sliders, shown for the stance only: **Standing hip shifts out** and **Other hip drops**.
  - Readings: pelvis drop on the free side, how far the hip slid out, the trunk's lean to the free side, standing-hip
    adduction (the thigh angled in under the pelvis), and a new **Outer hip compression** load (the side of the hip:
    a sign to look at, not a diagnosis) that glows red on the side of the hip. Muscles: Ideal works glute med and the
    adductors together (the row's feel cue); in both faults glute med eases off (under-working) and TFL / IT band
    takes over.
  - A pelvis guide (with *Big-toe line + knee marker* on): a line through both hip joints and a dashed level line,
    and a new camera, **Pelvis (back)**.
  - The inner / outer knee loads are the squats' (calibrated on a bent knee); the stance leaves them at 0 and its panel
    does not show them.
  - **No earlier reading moved.** Squat and Single-leg squat solve exactly as in 1.10 (the 1.10 fixtures still match,
    and a test checks the stance sliders never touch them); Upper and Full are unchanged. Every pattern now also
    sets the two stance sliders (0 for the squat patterns), so picking a pattern resets them. Old links open as
    before, with the stance sliders at 0; a link naming a pattern its movement does not offer opens *Ideal*.

## 1.10.0 (2026-12-04)

- **Anatomy Studio: Full region.** A third **Region** (Lower, Upper, Full) for movements that need the legs, pelvis,
  spine, rib cage and arms together. It starts with shoulder-elevated hip extension on a bench: feet on the floor,
  upper back on the bench edge, an object squeezed between the thighs. Controls: **Rib flare**, **Pelvic tilt**
  (posterior to anterior), **Hip finish** and **Adductor squeeze**. Patterns: *Ideal*, *Low back arching*, *No
  adductor squeeze*. The lower-back arch (lumbar extension) follows the rib flare and the pelvic tilt and is drawn as
  a curve. It shows load on the lower back, the front of the hip and the high glute, and the muscles glute max,
  hamstrings, adductors, hip flexors (psoas, rectus femoris), erector spinae, rectus abdominis and obliques.
  Cameras: Front, Side, Side above (the default), 45°, Back and Lower back close-up. Side by side puts a label at
  each figure and a caption naming which is near and which is behind (or left and right) for the camera in use.
  Built for Week 5 of the tracker (Full Hip Extension vs Low Back Arching). `window.__studio` gains `solveFull(P)`.
- **Foot model (Lower and the Upper bar hold).** The coach's model: pressure under the big-toe ball and inside heel,
  controlled pronation with the thigh turning in at the bottom, and the knee tracking over the big-toe line.
  - Patterns renamed: *Ideal (tripod foot)* is now *Ideal*, *Foot collapse* is *Knees caving*, *Knees out (overdone)*
    is *Knees shoved out*. *Weight on the toes* and *Weak glute medius* keep their names (*Weak glute medius* is
    re-tuned: on two feet its knee drifts in less than *Knees caving*, on one leg the pelvis drops).
  - The **Knee** slider now means the knee against the big-toe line (inside, over, outside), not the 2nd-toe line.
    A new **Femur rotation** reading is measured against the foot. The word "tripod" is gone from the page.
  - Push-up is unchanged; overhead only moves its standing legs. The main Lower readings that moved at depth .65 are listed below, with the reason, followed by the largest change anywhere on the depth grid.
  - **Lower, two-foot squat at depth .65, 1.9 to 1.10** (knee vs force line in cm, + outside; pressure is inside
    heel / big-toe ball / little-toe side / arch, in %; loads in %):
    - *Ideal*: knee over the big-toe line (0.0 cm). Knee vs force line 9.3 to 5.0. Pressure 40/35/25/0 to
      37/46/7/10. Quads 47 to 46, calf 26 to 26. Inner and outer knee stay 0 at every depth. Why: the knee now sits
      over the big toe (about 5 cm further in than 1.9's knee, which was outside the 2nd-toe line), and the heel
      point is the inside heel.
    - *Knees caving* (was *Foot collapse*): knee 5.0 cm inside the line. Knee vs force line 3.6 to 0.5. Pressure
      23/53/1/23 to 18/57/1/23. Inner knee 89 to 80, quads 45 to 43, calf 32 to 36. Why: the cave is now measured from
      the big-toe line, and the inside heel is lighter.
    - *Weak glute medius*: knee 2.3 cm inside the line. Knee vs force line 3.5 to 2.4. Inner knee 90 to 41, quads 46
      to 45. Pressure unchanged. Why: re-tuned so it reads as a drift in, milder than *Knees caving*.
    - *Knees shoved out* (was *Knees out (overdone)*): knee 5.6 cm outside the line. Knee bend 98.3 to 95.1, hip
      bend 87.9 to 68.0 (the trunk leans more), dorsiflexion 34.4 to 28.0. Knee vs force line 11.8 to 7.6. Pressure
      30/2/68/0 to 45/10/45/0. Outer knee 42 to 55, quads 44 to 40, hip extensors 38 to 46, calf 30 to 21. Why: the
      shin stays upright because ankle range is blocked, so the hips go back and the trunk leans forward, and
      the thigh turns out.
    - *Weight on the toes*: knee 0.7 cm outside the line. Knee vs force line 8.4 to 5.1. Dorsiflexion 44.0 to 43.8,
      pressure unchanged. Inner knee 0 to 0, quads 46 to 46. Why: same knee reference as the others.
  - **Lower, single-leg squat at depth .65:**
    - *Ideal*: dorsiflexion 36.9 to 35.0, knee vs force line 7.6 to 3.3, quads 98 to 91, hip abductors 88 to 93.
    - *Knees caving*: knee 5.5 cm inside the line, vs force line 1.7 to -2.1, inner knee 120 to 120, quads 86 to 77,
      calf 65 to 72.
    - *Weak glute medius*: knee 4.5 cm inside the line, vs force line 1.4 to -2.2, quads 86 to 78, hip abductors 94
      to 98.
    - *Knees shoved out*: hip bend 85.0 to 64.7, dorsiflexion 38.6 to 29.9, outer knee 31 to 86, quads 97 to 82,
      hip extensors 70 to 84, calf 60 to 41.
    - *Weight on the toes*: knee vs force line 6.7 to 3.2, quads 95 to 90, inner knee 12 to 0.
  - **Standing:** the knee-load reference now follows depth, so *Ideal* shows no inner or outer knee stress at any
    depth (1.9 showed 76 % and 120 % standing, in the squat and the single-leg squat).
  - **Upper, bar hold:** the squatting legs use the new *Ideal*. The upper-body readings (shoulder blades, shoulder,
    spine, rib cage, arms, loads, muscles) did not move. The legs' angles in the readout did: with *Ideal* and
    *Limited shoulder ER*, hip flexion -0.5 / +0.4 / +0.9, knee bend -2.0 / -0.4 / -0.2 and dorsiflexion +1.3 / +0.1 /
    0.0 degrees (start / middle / bottom); with *Pinned shoulder blades* and *Limited ER + pinned*, hip flexion +1.6 /
    +1.2 / +2.1, knee bend -1.9 / -0.6 / -0.5 and dorsiflexion +0.8 / -0.5 / -0.7. The drawn feet (and up to 2.3 mm
    of lower-back vertebra position) change with the new foot. Overhead only moves its standing legs (knee bend -2.0,
    dorsiflexion +1.3 degrees). Why: the legs squat on the new foot model.
  - **Largest change anywhere on the depth grid** (depths 0, .3, .65, 1; two-foot and single-leg; 1.9 to 1.10):
    - *Ideal*: knee bend -2.0, hip bend -1.2, dorsiflexion -4.9 degrees; knee vs the force line -5.0 cm; pressure
      heel -3.5, big +10.7, little -17.6, arch +10.4 %; quads -17.7, hip extensors -1.6, hip abductors +5.0 %; inner
      knee -120 % standing (1.9 lit it up standing).
    - *Knees caving*: hip bend +2.2, dorsiflexion -2.2 degrees; knee vs the force line -3.9 cm; heel -4.4, big +4.2 %;
      quads -11.6, calf +6.6, hip abductors +4.2 %; inner knee -110.5 % standing.
    - *Weak glute medius*: dorsiflexion -2.9 degrees; knee vs the force line -3.7 cm; quads -10.1, hip abductors
      +3.9 %; inner knee -120 % standing.
    - *Knees shoved out*: hip bend -28.1, dorsiflexion -11.9, knee bend -5.0 degrees; knee vs the force line -4.9
      cm; heel +15.1, big +8.3, little -23.4 %; quads -26.1, calf -18.9, hip extensors +14.4 %; inner knee -109.7,
      outer knee +120 %.
    - *Weight on the toes*: hip bend -3.5, dorsiflexion -4.3 degrees; knee vs the force line -4.1 cm; quads -5.5,
      hip abductors +4.5 %; inner knee -112.8 % standing.
- **Links:** old links still open. A link with an old pattern name whose sliders equal the old pattern's values, or
  that leaves the sliders out, gets the new pattern's values. A link whose sliders were tweaked keeps them and only
  the label changes. A kept **Knee** value now means the big-toe line instead of the 2nd-toe line, so the knee sits about
  2-5 cm further in, because the line it is measured from moved from the 2nd toe to the big toe. Re-pick the
  pattern or nudge Knee if a saved link looks off. Lower now clamps out-of-range slider values in a link to the slider ranges.
- **Weekly builds.** `tools/anatomy-studio/weekly/`: `ledger.mjs` (the picker, and the ledger at
  `~/.local/share/reel-engine/anatomy-weekly.json`) and `TASK.md`, the prompt for a local scheduled task, Mondays
  06:00. It reads the Video Idea Tracker read-only, builds the next due week's shot, and opens one pull request per
  week. It never merges and never writes to the tracker.
- Tests: 166 Node model tests (`node --import ./tests/anatomy/register.mjs --test tests/anatomy/*.test.mjs`); the
  Python suite runs the same ones (80 tests, 14 skipped when `node` or Three.js is missing).

## 1.9.0 (2026-12-04)

- **Anatomy Studio: Upper region.** A new **Region** dropdown (first control) switches between Lower and Upper. Upper
  models the shoulder blades, shoulder joint (external rotation), lats / pec minor, elbow and wrist in three positions:
  bar hold (back squat, grip .36 to .60 m, high or low bar), overhead reach and push-up (elbow flare 15 to 80°).
  Patterns: ideal, limited shoulder ER, pinned shoulder blades, limited ER + pinned blades, tight lats (overhead) and
  elbows flared (push-up). It shows the bar-hold chain with pinned blades (rib flare, pelvis tips forward, centre of
  mass forward of mid-foot, hips / knees / ankles sharing the squat differently, more lower-back load) and, with limited
  ER, the extra load on the inner elbow and wrist. Six cameras (front, side, 45°, back, shoulder blades, elbow
  close-up), side by side in every position, the same transparent-frame export.
- `window.__studio` gains `solveUpper(P)` and `setRegion`. Model tests for both regions run with Node
  (`node --import ./tests/anatomy/register.mjs --test tests/anatomy/*.test.mjs`) and from `python -m unittest discover tests`.
- **Compatibility:** the Lower region gives the same results as 1.8.0 and links without a region open Lower exactly as
  before. Rendering is unchanged; no spec fields were added.

## 1.8.0

- **Anatomy Studio** (`tools/anatomy-studio/`, a single browser page, Three.js): a lower-body teaching model for
  squats and single-leg squats. Foot tripod pressure and arch collapse, knee cave / knees out, glute-medius weakness
  (pelvic drop) and trunk lean drive the skeleton by inverse kinematics; it shows the ground-force line, where the knee
  sits against it and against the 2nd-toe line, pressure maps, inner / outer knee load, hip, quad and calf demand, and
  13 muscles coloured by effort or length. Five patterns (ideal tripod foot, foot collapse, weak glute medius, knees
  out overdone, weight on the toes), side-by-side comparison, seven camera angles, settings kept in the link.
- Exports transparent PNG frames (full reel, split pane, square, landscape; one rep or a held pose), framed so the
  whole movement fits.
- **`reel-engine alpha-clip FRAMES.zip -o OUT.mov|.webm [--loop N] [--fps F]`** turns those frames (or any folder of
  PNGs) into ProRes 4444 or VP9-alpha clips for `"alpha": true` cutaways.
- **Compatibility:** rendering is unchanged; no spec fields were added.

## 1.7.0

- **Voiceover** in your cloned ElevenLabs voice (or a free system "draft" voice): `"voiceover"` lines at the top level
  (timeline seconds or a clip) or on clips. The reel's sound ducks under each line (`duck_db`, default -15), captions
  come from the script with real word timing, and `"fit": "hold"` freezes a clip's last frame until its line ends.
  Lines are cached by voice and text, so only new lines cost credits; `--dry-run` never calls the API.
- Voiceover lines can also be **ready-made recordings**: `{"file": "vo/line.mp3", "text": "..."}` (from Artlist's toolkit,
  an ElevenLabs export or your own recording), with captions from the script timed to the recording.
- Voices live in `brand/<brand>/voices.json` (or inline `"voices"` in a spec); the API key only in
  `ELEVENLABS_API_KEY`. `reel-engine voice list | add | say`; `doctor` checks the key when a voice needs it.
- **Cutaways (b-roll)**: `"cutaways"` on clips (source seconds) or at the top level (timeline seconds), full frame or
  picture-in-picture (corner, width, border), with the reel's sound carrying on; transparent renders (ProRes 4444 /
  VP9 alpha) for 3D anatomy and motion graphics; optional fade and b-roll sound.
- `--dry-run` lists `voiceover` and `cutaways`.
- Tests: unit tests (ElevenLabs mocked) and an end-to-end render test (`REEL_ENGINE_E2E=1`) measuring the hold, the
  duck depth, b-roll over continuing sound, a transparent render, script captions and loudness.
- **Compatibility:** specs without the new fields render exactly as in 1.6.0 (identical dry runs for 10 test specs,
  byte-identical MP4s for two, including a parody spec).

## 1.6.0

Parody-commercial effects, so an over-the-top fake-commercial intro and the talking head after it are one spec
(no raw-ffmpeg pre-processing, second reel or re-concatenation). Every field is optional.

- **`audio_fx`** on clips and split panes: presets `loudspeaker`, `trailer`, `radio`, `megaphone`, `robot`, or an
  object with `pitch` (duration kept; rubberband when available, else asetrate + atempo), `echo`, `reverb`, `band`,
  `drive`, `compress`, `gain_db`. Each piece's sound is trimmed or padded to its exact picture length.
- **Word ranges:** `"ranges"` (source seconds) or **`fx_words`**, found in the whisper transcript (near-misses like
  "squad" for "squat" accepted), with 30 ms ramps.
- **`speed`** (0.25-4 or a `{"from", "to"}` ramp) with `setpts` / `atempo` (or `speed_pitch` for pitch that follows).
  Freezes, overlays, captions, dead time, pose lines and covers stay in line; clip lengths are worked out after speed.
- **`hype`**: `grade` ("hype" or a color object), `punch_in` (with steps per phrase), `shake`, `flash`; the 1.5x upscale
  cap and auto framing are kept.
- **`sfx`** at the top level (finished timeline) and on clips (source seconds), built-in synthesized `boom`, `riser`,
  `whoosh`, `air_horn_synth` or your own files, and `"on": "fx_words"` / `"sfx_on": "fx_words"`. Specs with effects
  get two-pass loudness, which lands within a few tenths of -14 LUFS.
- **`"captions": false`** on a clip; **`"type": "impact"`** (new brand style) and **`"anim": "slam"`**; overlay **`"x"`**.
- **`"parody": "monster_truck"`** presets from `brand/iron-gang/parody.json`; add more without code changes.
- `--dry-run` prints `speed`, `audio_fx` (chain, ranges, phrases found), `hype` and `sfx`; `doctor` checks the effect
  filters and reports rubberband (optional) and what falls back without it.
- Tests: unit tests for every new field, and an end-to-end render test (`REEL_ENGINE_E2E=1`) that measures duration,
  picture/sound sync at the clip boundary and after a speed ramp, loudness and captions.
- **Compatibility:** specs that don't use the new fields render exactly as in 1.5.0 (identical dry runs for 8 test
  specs; byte-identical MP4s for three of them). The brand gains an `impact` style and `parody.json`.

## 1.6.0 (music, released on main)

- **Background music**: `"music": "track.mp3"` or `{"file", "volume", "start", "fade_in", "fade_out"}` mixes a track
  under the whole reel, end card included. Short tracks loop; the mix happens before loudnorm. A missing or invalid
  track stops the render before any slow work.
- **Compatibility:** specs without `"music"` render exactly as in 1.5.0.

## 1.5.0

- **Cover images** for reels / shorts, only when asked for: `"cover"` in a render spec writes `<name>.cover.jpg` next to
  the video, and `reel-engine cover SPEC.json -o cover.jpg` makes only the cover.
  - From a frame of the reel (`"at"`: seconds or `"auto"`: the freeze, else the sharpest full-body frame, preferring a
    rep's bottom), from the brand logo (on the canvas colour or a blurred frame), or from your own still image.
  - Optional title and subtitle in the brand's styles, inside the 3:4 profile-grid crop, above the head (frame covers
    zoom auto-framed clips and split panes out to make room, and keep clear of pane labels), else 90% / 80% size, else
    below the chin or feet. The cover is planned in its own pass, so the video's framing never changes.
  - Choose what of the reel shows (`"show"`: pose lines, pane labels, overlays, captions); `"logo": true` adds a
    corner logo. JPEG or PNG.
- **Compatibility:** specs without `"cover"` render exactly as in 1.4.2 (identical dry runs for 7 test specs, and
  byte-identical MP4s for the compat and split specs) and write no cover.

## 1.4.2

- `"y": "auto"` captions use **one steady height per clip** instead of moving caption by caption. Above the head if
  every caption in the clip fits there (bottom edges in line), otherwise just below the chin (top edges in line).
  Other text moves the whole clip's captions together. Below the feet is no longer used for captions.
- Logged once per clip; `--dry-run` lists each clip's caption band under `placements`.
- **Compatibility:** only specs with `"y": "auto"` captions change. Of the test specs, `wide.json` changed: 6 of its 8
  captions sat above the head at 6 different heights (0.16–0.21) and 2 below the chin (0.42); one of them doesn't fit
  above the head, so now all 8 sit at 0.42, below the chin. Everything
  else is unchanged.

## 1.4.1

- `"y": "auto"` captions never sit in the bottom 20% of a vertical frame (bottom edge at or above 80% of the height).
- When an auto caption finds no free band, it goes just below the chin (top edge 1.5% under it), at one steady height
  per clip, instead of the least-overlap spot, which jumped between chunks. The chin is estimated from the nose and
  ears; with no face found, captions are centred at 0.7 of the height.
- **Compatibility:** only auto captions that had no free band move. Everything else renders exactly as in 1.4.0.
  Of the test specs, only `wide.json` changed: two captions moved from 0.51 and 0.74 to 0.42 (below the chin).

## 1.4.0

- **`auto_correct`** (spec-wide default, or per clip / split pane; off by default):
  - **Level:** measures camera tilt from straight vertical edges in the scene (person masked out, vanishing point,
    so camera pitch doesn't fool it) on 5 frames, and turns the picture back. It levels only when the frames agree;
    leans under 0.5° or over 20° are left alone. The crop zooms in just enough to hide the rotated corners.
  - **Centre:** moves the person to the middle of the frame, zooming in up to 1.5× when the source has no room to pan.
  - **Rotate:** spots pictures stored sideways or upside down and warns; `{"rotate": true}` turns them.
- Manual `"tilt"` (degrees clockwise) and `"turn"` (90 / 180 / 270) on clips and panes.
- Pose lines, auto framing, labels and text placement use the corrected picture; `toe_points` are moved with it.
- `--dry-run` shows a `correction` entry for corrected clips and panes. `doctor` checks OpenCV.
- `opencv-contrib-python==5.0.0.93` is pinned (mediapipe already installs it).
- **Compatibility:** specs without auto_correct, tilt or turn render exactly as in 1.3.0: identical dry runs for every
  test spec, and byte-identical MP4s for the compat spec and split Test A. The web app is unchanged.

## 1.3.0

- **Split screen:** a clip can be `{"type": "split", ...}` with 2–4 panes in a `side_by_side`, `stacked` or `grid`
  layout, and sits in the timeline like any other clip. Details are in the README under "Split screen".
  - `"sync": "freeze"` (default) lines up each pane's first freeze on the same moment and holds them together.
    Longer run-ins are trimmed so the panes start together; shorter panes hold their last frame.
  - Each pane is framed for its own box: `auto_frame` fits the whole body (by height or width), and `match_scale`
    (default on) gives every auto-framed pane the same scale so bodies match in size.
  - Pose lines, `toe_plumb`, `toe_points` (still fractions of the source width) and knee markers draw inside each pane.
  - Pane `label`s use the headline style. They sit above the head (or beside it in wide panes), show while the pane is
    frozen unless `label_always` is set, and keep clear of bodies, captions and other text.
  - `divider` (default 6 px, brand dark), `audio` (`"none"` or a pane index), captions only from the pane with audio.
  - Full-frame `"y": "auto"` overlays avoid the bodies in every pane during a split.
  - `--dry-run` lists each pane's box, zoom, focus, source crop and freeze alignment under `framing`.
- Added `tests/` (`python -m unittest discover tests`).
- **Compatibility:** specs without a split clip render exactly as in 1.2.3. The dry-run JSON is identical for every
  test spec, and the compat MP4 is byte-identical to a 1.2.3 render. The web app is unchanged.

## 1.2.3

- auto text above the head sits at the bottom of its band with a 3% head margin (was: top of the band
  when zoomed out, else centered). The head top is measured from the ears (about 50 px tighter), the slide-in rise is no
  longer reserved, and the margins are logged. Clips zoom out much less: the 2.146× correct-position test clip now
  goes to 2.097×, where 1.2.2 took it to 1.945×. Only specs with `"y": "auto"` change.

## 1.2.2

- the zoom-out for text stops at the least zoom-out that fits (to within 0.0005×, not 0.02× steps), and in a
  zoomed-out clip auto-placed text sits at the top of its band, so no empty space is left above it. Only specs where a clip
  zoomed out for text change: they zoom out slightly less and the text sits a little higher.

## 1.2.1

- `"y": "auto"` treats the whole body as occupied (head top plus a margin, to the feet, arms and hands
  included), so text goes above the head, then below the feet, then the clip zooms out. It no longer goes over the torso.
  The least-overlap fallback now avoids the face and other text first. **Specs with `"y": "auto"` can place text
  differently, and auto-framed clips under it may zoom out more than in 1.2.0.** Everything else renders
  byte-identically, including auto framing itself.

## 1.2.0

- when `"y": "auto"` text finds no free band, auto-framed clips under it zoom out (down to 1.0×,
  feet kept in place) until it fits, and the zoom is logged. Specs where every text already fits render
  byte-identically to 1.1.0.

## 1.1.0

- `toe_points` (exact toe-line positions) and the per-foot `toe_offset_left` / `toe_offset_right`.
  A negative `toe_offset` now moves the line outward. Before, it moved inward like a positive one.
  Specs with no offset or a positive offset render byte-identically to 1.0.0.

## 1.0.0

- first release, plus `toe_plumb`, `knee_marker`, `auto_frame`, `"y": "auto"`, `reel-engine reps`
  and the 4K sizes.
