# Human Body Engineer: design (2026-12-09)

Companion: `2026-12-09-body-engineer-exercise-cards.md` (the nine exercise cards, approved by the coach).

## Intent

A teaching tool with two users and one build. The coach reviews a client's filmed set and gets a skeleton drawn on
the video with readable analysis, then an Ideal figure arrives over or beside the client (after 3 to 5 clean reps)
and shows where the differences live. The same setup exports a reel: raw reps, skeleton fades in, the Ideal arrives,
the difference lights up. Anatomy Studio (`tools/anatomy-studio`) supplies the Ideal and the "why": bones, joints,
muscles and loads for the pattern the coach confirms.

The coach's words for the whole: represent how the body creates, distributes and accepts force through movement,
bodyweight and loaded, using arthrokinematics and functional anatomy, not just rigid-body physics. In practice the
anatomy is a rulebook the coach authors (the cards), the tracker measures what one phone can see, and the Studio is
the display of the rulebook.

## Goals

- Review a client video for one of the nine card exercises, from the view the card prescribes, and produce: skeleton
  overlay, per-rep readouts with confidence tags, a suggested pattern, and an Ideal figure fitted to that client.
- The coach confirms or changes the pattern and the Ideal's settings before anything is exported.
- Export a review video (any orientation, for the client) and reel material (alpha frames / alpha clip, 9:16) from
  the same setup.
- First three exercises end to end: goblet squat (front and side), deadlift (side, then front), seated lat pulldown
  (side and behind). The other six follow the same card format later.
- Anatomy Studio gains what those three need: a hinge model, a pulldown model, a general external force (cable, sled,
  bench) alongside the ground force, and a fit-to-client mode (segment lengths, camera).

## Non-goals (for this project)

- Clients using the tool themselves, uploads through the iron-gang-training app, or reviews appearing in a client's
  Assessment tab. The coach reviews; integration comes later.
- A "mirror" mode where tracked landmarks drive the 3D figure frame by frame.
- Measuring arthrokinematics (roll, glide, spin). They are inferred from joint angles by card rules and shown as such.
- Multi-camera or depth-camera capture. One phone, one prescribed view per set.
- The six remaining exercises (leg press, cable curl, overhead press, cable chop, RFE split squat, cable crunch).
  Their cards are written; their engine and Studio work is a later project.

## Anti-goals (would make it a failure even if it works)

- Showing an inferred or eye-only read as a bare number. Every read carries measured / inferred / eye.
- Reporting a fault that is really the client's proportions or the camera angle. The Ideal is rescaled to the client's
  segment lengths and rendered from their camera; angle mismatch warns before any readout.
- Overlaying before the viewer has seen the raw movement. 3 to 5 reps clean, then the comparison.
- Diagnosing a person. Wording stays "a sign to look at", never a medical claim; the Studio README already says so.

## Constraints

- Tracking is MediaPipe Pose (33 landmarks, 2D with unreliable depth) at 15 samples per second, already in
  `reel_engine/pose.py` (Python, ffmpeg frames) and `reel-studio/web/pose.js` (browser). No spine or shoulder-blade
  landmarks exist. Hand landmarks (thumb, index, pinky) exist but are dropped by the current KEEP list.
- Client footage: a phone, one view at a time, not always squared up, variable light and clothing. Machines can hide
  joints (pulldown frame, leg press sled).
- Load is not visible. Weight is entered per set. A barbell can be found in the side view (plate disc); cables need
  the pulley position marked once on the frame. Dumbbells and kettlebells are tracked by the wrists.
- The Studio is a static Three.js page (no bundler), modules per region, pure model files testable in Node. Its
  physics is quasi-static: ground-reaction force from centre of pressure toward centre of mass; loads from where that
  line passes each joint. Proportions are a 1.78 m standard body (`core/math.js` HEIGHT).
- The engine is a Python CLI (`reel-engine`: render, cover, voice, transcribe, reps, alpha-clip, doctor) with ffmpeg
  and Pillow. Alpha clips (ProRes 4444 / VP9) already flow into reel cutaways.
- The coach works alone; the tool must run on their Mac with what is installed (Python 3, ffmpeg, mediapipe, Chrome).

## Approaches considered

**A. A review mode inside Reel Studio** (the vertical-reel browser editor, where pose tracking already runs). One
page does everything. Rejected: Reel Studio is a 9:16 assembler; reviews want any orientation, a different timeline
and a confirm step; everything grows inside an already busy page; browser tracking is slow.

**B. A new Body Engineer tool in reel-studio-engine beside Anatomy Studio.** The Python engine tracks, detects reps,
computes the card's reads and writes a JSON result. A browser page loads the video and that JSON, draws skeleton and
readouts, renders the Studio's Ideal fitted to the client, and lets the coach confirm. Two exports from one setup.
The Studio gains the models the cards need. **Chosen.** Reuses the Studio's rig, state and export code and the
engine's pose and reps modules; keeps Reel Studio focused.

**C. Engine only, no page.** `reel-engine review ...` renders the review video directly. Fastest first result, but no
place to look, confirm the pattern or adjust the ideal. Not chosen on its own; it is B's first milestone, and the page
is a front end over the same engine functions.

## The build

### 1. Exercise cards as data

Each card from the companion document becomes a Python module under `reel_engine/body/cards/<exercise>.py` with a
small declarative header and the read functions:

- `id`, `name`, `views`: per view the filming instruction, the reads (name, tag, unit, function), the rep signal, and
  the view check (expected landmark geometry: e.g. side view when shoulder width is small relative to torso height).
- `patterns`: Ideal and faults, each with the Studio settings that illustrate it and the rule that suggests it from
  the reads (thresholds relative to the client's own Ideal, see fit).
- `studio`: which Studio region/position renders this exercise and how card reads map to its sliders.
- `load`: how load is captured (entered weight; barbell detection; pulley mark) and how it becomes an external force
  for the Studio.

Read functions take the tracked frames (plus the fit) and return a per-rep series with the tag attached. The card is
the single source of truth for both the engine readouts and the page's text.

### 2. Engine: `reel-engine review`

New subcommand and module `reel_engine/body/`:

1. `track`: `pose.analyze` with an extended KEEP (adds thumb, index, pinky; heels already in; bump `VERSION`). Cached
   as today in `~/.cache/reel-engine/pose-*.json`.
2. `fit`: from the first clean standing frames, segment lengths (pixel) and a scale from the entered or default
   height; a camera estimate (which view, approximate yaw from shoulder/hip width ratio against expected). The fit
   belongs to the client's review session, not to one video: a session folder holds one `fit.json` shared by every
   video in it (the front view supplies stance and toe-out, the side view supplies segment lengths best) plus one
   `review.json` per video. The client's height and body weight are entered once per session. Warns when the view
   does not match the card.
3. `reps`: per-card rep signal, generalising `reps.py` (hip height today) to wrist height, knee angle, elbow angle,
   shoulder-hip distance, wrist path. Each rep gets start, bottom/turn, end, phase 0..1 by time.
4. `reads`: run the card's read functions per rep, smoothed; summarise per set (mean, worst rep, trend across reps).
5. `suggest`: apply the pattern rules, rank patterns, pick one, and compute the Studio settings for the Ideal and for
   the suggested fault.
6. `load`: entered weight; optional barbell detection (plate disc in the side view, Hough circle on a downscaled
   frame, tracked across frames) giving bar path; optional pulley point from the CLI or page.
7. Write `review.json` (per video) and `fit.json` (per session): reps, reads, suggestion, studio settings, load,
   confidence tags, warnings; fit with segment lengths, stance, toe-out, camera, height, body weight.
8. `render` (milestone C): draw skeleton and readouts onto the video with Pillow (reusing `pose.py` drawing style),
   and optionally composite an Ideal frame sequence exported from the Studio page (see 4). Output MP4 in the source
   orientation.

### 3. The Body Engineer page: `tools/body-engineer/`

A static page like Anatomy Studio, served from the engine folder, importing the Studio's modules
(`../anatomy-studio/core/*`, region models and rigs). Layout: video left, 3D Ideal right (or over the video as an
overlay toggle), readout panel, timeline with rep markers.

- Loads a video and its `review.json` (dropped in, or chosen from the engine's cache).
- Draws the skeleton on a canvas over the video, per frame, with the card's reads next to the joints they concern.
  Inferred and eye reads are styled differently and never as bare numbers.
- Timeline: rep markers; "clean reps" count (default 3, up to 5) before the overlay arrives; scrubbing moves the
  Ideal to the same rep phase. Short sets: when a set has fewer reps than clean reps + 1 (a 3-rep deadlift set), the
  review and the reel replay the same reps with the overlay after the raw pass. Sets of six or more also get the
  overlay live from the rep after the clean ones. Replay is the default structure; live-only is a toggle.
- The Ideal: the Studio's whole-body figure (the Upper region's rig, which already squats as a whole body in Bar hold)
  for the card's exercise, driven by the client's fit (segment lengths, stance, toe-out) and the suggested Ideal
  settings, rendered with a camera matching the client's view (yaw, approximate height). Phase comes from the client's
  current rep, and the Ideal moves to the client's own measured depth at that phase, so the overlay compares shape at
  the same point; depth itself is a readout, and a ghost marker (hip height line) shows where the Ideal's own depth
  would have been. Overlay mode renders it semi-transparent at the client's scale and pelvis position; beside mode
  shows it at the same scale next to the video.
- The coach's controls: pattern dropdown (suggested pattern pre-selected), the region's sliders (as in the Studio),
  "Ideal is their shape" toggles for known restrictions (ankle blocked, limited shoulder ER, as the Studio already
  has), clean-reps count, overlay/beside, and a difference highlight (segments where the client departs from the
  Ideal beyond the card's threshold glow in the Studio's load colour).
- The why: the Studio's readout and muscle colouring for the confirmed pattern, in the panel.
- Exports: (a) review MP4: the page renders overlay frames per sample, hands them to the engine to composite with
  the video (`reel-engine review --compose`); (b) reel material: the Studio's existing `exportFrames` with the client
  fit applied, as transparent PNGs for `alpha-clip`; (c) the Studio-only shot (no client video) for a cutaway.
- Settings live in the hash as in the Studio, plus the review.json path.

### 4. Anatomy Studio additions

- **Fit-to-client.** `core/fit.js`: a figure's segment lengths come from a fit object (defaults to the standard
  body). Lower, Upper and Full rigs read lengths from it instead of constants (`L1`, `L2`, `ANKLE_H`, `HIP_HALF`, the
  upper skeleton's lengths). With the default fit every existing reading is numerically unchanged, proven by the
  existing fixture tests. Cameras can be set from a yaw/height pair. `core/scene.js` builds its renderer on import
  and needs a small refactor so the Body Engineer page can create its own.
- **Goblet position (phase 1).** An Upper position: the whole body squats with the load held at the chest (wrists
  and elbows in the figure), on the Lower foot model, so the side-view reads (trunk vs shin, load over mid-foot) have
  a figure to compare against.
- **External force.** `core/force.js`: a force with a line of action (point, direction, magnitude). Magnitude is the
  entered load as a fraction of the client's entered body weight, so it changes the per-joint loads and not only the
  drawn line. The ground force stays as it is; bar, cable and sled become additional forces that shift the balance
  and the per-joint loads the regions read. Regions add it to their solve where a card needs it.
- **Hinge (deadlift).** An Upper (whole-body) position: feet set, hip hinge with a bar on the floor, bar load as an
  external force along gravity at the hands; shin, trunk and hip-share rules; faults from the deadlift card.
- **Pulldown.** An Upper position: seated, arms overhead on a cable; cable force from the pulley; scapula/humerus
  share from the existing upper rig; trunk angle; faults from the pulldown card.
- **Pattern settings from the engine.** Each card exercise maps reads to the region's sliders; the page passes them in
  as `P`.
- Tests in Node for the new models, as today.

### 5. Phases

1. **Squat, end to end.** Cards 1 for both views; `review` track/fit/reps/reads/suggest/render for the squat;
   the page with skeleton, timeline, clean-reps, Ideal (Lower rig, fit-to-client, camera match), pattern confirm,
   exports. Deliverable: a client's goblet squat reviewed and a reel made from it.
2. **Deadlift.** Hinge model in the Studio; barbell detection; wrist/bar rep signal; front view second.
3. **Pulldown.** External force; pulldown model; behind view with inferred humeral rotation; pulley marking.

Each phase ships as a `reel-engine` minor version with README and CHANGELOG, as the Studio does.

## Decisions made with the coach

- Diagnose and illustrate, not mirror.
- The Ideal is the client's shape: rescaled to their segment lengths and known restrictions, rendered from their camera.
- The ideal comes from Anatomy Studio, not a video of the coach. The coach's own footage is reel material.
- 3 to 5 clean reps before the overlay, for reviews and reels alike.
- The client is told which angle to film, per exercise and per question; both views are legitimate when a card lists both.
- First exercises: goblet squat, deadlift, seated lat pulldown, in that order.
- Scope after that: the nine cards.

## Calls made by the designer (correct if wrong)

- **Ingest:** videos are dragged into the page or passed to the CLI; clients keep sending files the way they do now.
  No app integration in this project.
- **Load entry:** a number typed per set (plus unit), the barbell detector and the pulley mark optional.
- **Height and body weight:** typed once per client session (height defaults to 1.78 m) to turn pixel segment lengths
  into metres and the load into a fraction of body weight.
- **One fit per session:** a review session holds one or more videos of the same client sharing one fit.
- **The Ideal is the whole-body figure**, with a goblet position added in phase 1 and the hinge in phase 2; the
  legs-only Lower rig stays for Studio shots.
- **Overlay anchor and depth:** the Ideal's pelvis is pinned to the client's pelvis midpoint per frame, and the Ideal
  squats to the client's measured depth at each phase; depth is reported, not drawn, apart from a ghost hip-height
  marker where the Ideal's own depth would be.
- **Short sets:** the raw pass is followed by a replay of the same reps with the overlay; sets of six or more also
  overlay live from the rep after the clean ones.
- **The Monday weekly task keeps running.** Body Engineer branches stack on the newest `feature/anatomy-week-*`
  branch, reserve their minor versions ahead of the weekly ones, and the fit refactor must leave every standard-body
  reading identical (existing fixture tests are the proof) so the weekly shots never move.
- **Difference threshold:** per card read, a band around the client's Ideal (e.g. knee vs big-toe line ±1.5 cm,
  trunk angle ±5 degrees) before a segment lights up; set in the card, tuned in phase 1.
- **Review MP4 orientation:** the client's video orientation, with the Ideal beside it when landscape and over it
  when portrait, unless the coach toggles.
- **Where it lives:** `tools/body-engineer/` and `reel_engine/body/` in reel-studio-engine; Studio changes in place.

## Left to the builder

- Exact smoothing and the per-read thresholds (start from the card, tune on the coach's own test footage).
- The barbell detector's method, as long as it reports confidence and falls back to the wrists.
- Page layout details within the stated structure; styling follows the Studio's.
- How the page and engine exchange overlay frames for the review MP4 (zip of PNGs as the Studio does, or a local
  endpoint), as long as it works offline on the coach's Mac.
- Test footage: the builder records or requests two or three sets per exercise and view from the coach for fixtures.
