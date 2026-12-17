# Engineer on the phone: design (2026-12-17)

The Human Body Engineer and Anatomy Studio as one web app on the coach's phone, used on the gym floor with a
client or a prospect standing there. Companions: `2026-12-09-body-engineer-design.md` (the engine and the page),
`2026-12-09-body-engineer-exercise-cards.md` (the goblet squat card), the Anatomy Studio README.

## Intent

A teaching tool the coach holds in one hand. It has two front doors that matter equally:

- **Film and break down.** Film one set on the phone. Within about a minute the screen shows what Body Engineer
  shows today: the raw reps, then the skeleton, then the Ideal fitted to that person, the reads and a suggested
  pattern. The coach confirms or changes the pattern. One tap opens Anatomy Studio set to that pattern and that
  person's proportions, and walks the client through the chain: where the position starts, what it costs the
  joints and muscles, and why the fix starts where it starts.
- **Show, no filming.** The Studio on its own, with touch controls. A prospect says "my knees hurt when I squat";
  the coach pulls up Knees caving beside Ideal, plays the rep, and tells the story. The coach can also explain the
  gap between what they see and what they want: this position versus that one.

Why: it replaces the whiteboard, the YouTube clip and "trust me" with one object, and for a prospect it is the sales
conversation. It is the coach's tool. Clients do not use it themselves.

## Goals

- One web app at `app.irongangfit.com/engineer`, behind the training app's coach sign in, installable to the home
  screen, usable in portrait with one hand.
- Door two first: every lower-body pattern the Studio has today, playable and comparable side by side on the phone,
  with the **Knees caving** chain story written as the coach tells it.
- The Studio's lower body gains two drivers it lacks: **pelvis tilt** and **femur rotation**. Knees caving is
  rebuilt around them.
- Door one second: record a set (or pick one from the camera roll), track the pose on the phone, get the review from
  the engine, show the breakdown, hand the confirmed pattern and fit into the Studio.
- A session (review, fit, confirmed pattern, landmarks) can be attached to a client's record or kept unattached for
  a prospect. The video stays on the phone unless the coach saves it.
- Goblet squat only, front and side, the one card the engine reads today.

## Non-goals

- Clients using the app, or reviews showing in a client's Assessment tab. Later.
- A native App Store app.
- Live tracking during the rep, or a "mirror" where landmarks drive the figure frame by frame. The set is filmed,
  then tracked.
- The lesson video (`reel-engine lesson`) from the phone. It stays a Mac export.
- Deadlift, pulldown and the other cards. Same shape later.
- New 3D geometry for tendons and ligaments. See "The bill" below.
- Stories for patterns other than Knees caving. The format is built; the coach writes the words.

## Anti-goals

- A number shown as a bare measurement. Every read keeps its tag; every story line is "a sign to look at", never a
  diagnosis. No "fixed", "cured", "pain free".
- A fault that is really the person's proportions or the camera angle. The Ideal stays fitted and camera matched;
  the footage check runs before any read is shown (unchanged from Body Engineer).
- A client's name, video or landmarks ever landing in the public engine repo, a commit message or a URL.
- A screen that needs two hands or a desk. If a control is smaller than a thumb, it is wrong.

## Constraints

- **Repos.** The engine (`reel-studio-engine`, public) owns the pages, the Studio model and the Python review. The
  training app (`iron-gang-training`) owns hosting, sign in, storage and the thin server function. Nothing with a
  person in it goes in the engine repo.
- **Browser only, no bundler.** The Studio and Body Engineer are static ES modules on Three.js 0.170, lil-gui
  0.19.2 and JSZip 3.10.1 from jsDelivr. On the phone the libraries are served from the app itself and cached by the
  app's service worker: the coach's own Wi-Fi has stalled CDN loads before, and the gym signal is not reliable.
- **Pose.** MediaPipe Pose Landmarker, the `pose_landmarker_full` model, 15 samples a second, frames 640 px wide,
  the engine's landmark set (`reel_engine/pose.py` KEEP, 25 names) as `{fps, start, frames: [{name: [x, y, vis,
  z]} | null]}` with x and y normalised to the frame. The phone tracker produces exactly this so the review on the
  server reads it as it reads its own. The Reel Studio browser tracker (`reel-studio/web/pose.js`) already loads
  this model with `@mediapipe/tasks-vision@0.10.14`, GPU with a CPU fallback, but from the CDN and Google's model
  bucket. On the phone the WebAssembly files and the model (about 9 MB) are served by the app and cached by its
  service worker, or the tracker is not offline.
- **Review input.** `reel_engine.body.review._review_one` computes from the landmark file, the frame size, the
  card and the typed height, weight, load and view; the video path only gives the stem, and the session's earlier
  fits are read from `fit.json` on disk. So the server needs the `review_pose` function in Part 3, not the CLI.
- **Packaging.** The body package's own logic is `math` and `statistics`, but today `reel_engine.pose` and
  `reel_engine.media` import Pillow and numpy at load time, and the project's `pyproject.toml` lists mediapipe,
  opencv-contrib, pywhispercpp and imageio-ffmpeg as plain dependencies. The server must not carry those. Part 3
  moves the heavy imports inside the functions that use them and splits the dependencies into a small core (what
  review needs) and a `[video]` extra the Mac install uses. The Mac keeps working the same way: its install line
  asks for the extra.
- **Training app.** Firebase Hosting serves `web/`, with a `**` rewrite to `index.html` and named rewrites before it.
  Firebase Functions v2 in Node, region `us-east1`. Firestore: `users/{uid}` carries `{wid, role}`;
  `workspaces/{wid}/…` is what a coach owns; rules already have `isCoach(wid)`. A service worker caches the app
  shell. Sign in is by email code.
- **Voice and units.** iron-gang-voice: plain words, the why, no hype, no dashes as punctuation, no emoji. Inches,
  feet and pounds on anything the client sees; metric inside the engine. The foot is "big-toe ball and inside heel",
  never "tripod".
- **Coaching rules.** Rib cage, pelvis and centre of mass first. Knees and feet are evidence of a driver, not the
  headline. A hip driven squat has the knee travelling over the big toe. Cave is the knee inside the big-toe line.

## Approaches considered

1. **Studio on the phone first, then the camera.** Chosen. Door two ships in weeks and nothing built for it is
   thrown away when door one arrives, because door one ends in the same Studio shell. Cost: a new Python server
   function and a signal in the gym for the review step.
2. **Camera first.** Body Engineer already reviews, so start there. Rejected: the Studio work is on the path either
   way, so this only delays the first usable thing, and delays the prospect conversation most.
3. **Everything on the phone, no server.** Port fit, reads and suggestion to JavaScript. Rejected: two engines that
   drift and two test suites. Revisit only if the gym signal proves unusable; the tracker already runs offline, so
   the check is cheap.

## The build, in three parts, in this order

### Part 1. The Studio learns the coach's cave

In the engine repo, `tools/anatomy-studio/lower/model.js` and `rig.js`, pure model code testable in Node.

**Two new drivers.**

- `pelvisTilt` (degrees, + anterior). The lower model already reads `p.antTilt` into the pelvis quaternion; this
  makes it a first-class pattern value with a slider, range -10 to +20, Ideal 0.
- `femurBias` (degrees). A standing bias that turns the thigh about the hip-ankle line before the rep starts, so
  the thigh starts turned out while the feet stay planted where `toeOut` puts them. It does not change `toeOut`.
  The existing `femurRot` read stays as it is, including its sign (+ turned in, as `rig.js` shows it today; the Full
  region's `femurER` is the opposite sign, and nothing shares a signed number between regions). The bias adds to
  the rep's own swing; it does not fade as `cave` rises. Range 0 to 25 turned out, Ideal 0. Today the femur read is
  hidden until the knee bends past 30 degrees; when a bias is set it shows standing, as "Thigh starts turned out
  15°". On screen, direction is always a word, never a sign.

  **How the cave and the bias fit together.** In this model a knee inside the big-toe line is placed by a target
  across the foot, and the thigh's rotation is read back from how far it swung to get there. At a caved depth that
  read says "turned in", which is not the story (the thigh had no inward turn to give; the knee went in anyway).
  So the story shows two different lines and never the swing read: on step 1 and 2, the bias ("Thigh starts turned
  out 15°. Nothing left to turn in."); on step 3 onward, the knee against the big-toe line in inches. The Adjust
  sheet still shows the swing read for a coach who wants it.

**Knees caving, rebuilt.** One pattern, one story, one `cave` amount (0 to 1, the pattern's main slider) on top of
`pelvisTilt` 12 and `femurBias` 15. The rows are the **slider values the pattern sets**, not what the figure ends
up showing; the model then does what it does (pronation past the controlled amount pulls the knee further in,
pressure shifts toward the big toe and arch as pronation rises), and that is wanted:

| cave | knee | pronation | gluteMed | foot pressure (heel, big, little) | what should be visible |
|---|---|---|---|---|---|
| 0.3 (mild) | -0.2 | 0.05 (cannot pronate) | 0.3 | 0.30, 0.25, 0.45 (stuck outside) | knee inside the line, inner-knee load rising, glutes greying |
| 0.7 | -0.4 | 0.35 | 0.5 | 0.28, 0.40, 0.32 | the arch starting to go |
| 1.0 (full) | -0.5 | 0.9 (collapsed) | 0.6 | 0.25, 0.55, 0.10 | arch collapsed, inner-knee load high, glutes grey |

Between rows the values interpolate. The old foot-first values (`pronation 0.8, knee -0.3, gluteMed 0.2`) go. Both
ends share the headline on the pressure map: poor foot stabilisation. The numbers are my call for the builder; the
coach tunes them on the phone once the slider exists, and the fixtures are regenerated, never hand edited.

**Physics and story.** The panel's bars are demand: what the position asks of the quads, hip extensors and hip
abductors, from the ground force's lever arms. They stay honest and are not tuned to the story. A caved, tipped,
leaning position may ask more of the hip extensors, and that is the point: the position asks more of glutes that
cannot deliver. "Cannot deliver" is the Studio's existing weak-muscle state (grey, under working), driven here by
`gluteMed` rising with `cave`, and it is what the bill step points at. The shell labels the two so a client cannot
confuse them: bars are "what the position asks", grey is "what the muscle can give".

**The engine's copy of the Studio.** `reel_engine/body/cards/goblet_squat.py` keeps `STUDIO_PRESETS` in step with
the Studio and maps a review to Studio settings. Part 1 updates it too: the new Knees caving values; `DRIVER["Knees
caving"]` becomes the pelvis (the coach's chain: a tipped pelvis and a thigh that starts turned out), and Knees caving
is a symptom of that group (`SYMPTOM`): when a pelvis pattern scores on the same clip, the pelvis pattern headlines and
Knees caving is flagged as the runner-up (Josh, 2026-12-17: "the knee caving is a symptom, the hip lack of
mobility/instability gets closer to the root cause", so flag both and lead with the hip); and
`studio_settings()` maps a measured cave to `cave` from the knee-line read in inches (the table's knee column read
backwards, clamped to 0.3 to 1.0), keeps `pelvisTilt` and `femurBias` at the pattern's 12 and 15 unless the same
session has a side clip with a pelvis tilt read, in which case `pelvisTilt` is that read clamped to the slider's
range. The pelvis patterns the card maps to Ideal today because the Studio had no tilt ("Pelvis tucks at the
bottom", "Pelvis drops to one side") now map to `pelvisTilt` and the existing `hipDrop`, values the builder picks
and the coach tunes.

**The chain story.** A story is data, not code: `tools/anatomy-studio/stories/goblet-squat.js` exports one story per
pattern. A story is an ordered list of steps; each step has `title`, `line` (the coach's words, one or two
sentences), `figure` (the model values to set, usually a partial pattern plus depth), `highlight` (which parts light
up: `pelvis`, `femur`, `knee`, `foot`, `glutes`), and an optional `read` (a panel line to show, in client units).
The Knees caving story, written from the coach's words on 2026-12-17:

1. **Pelvis tipped forward.** The bowl spills out the front. The thigh sits turned out before the rep starts.
   figure: standing, `pelvisTilt` 12, `femurBias` 15, cave 0. highlight: pelvis, femur.
2. **No inward turn left.** A squat needs the thigh to turn in on the way down. This one is already turned out, so
   there is nothing to spend. figure: depth 0.4, cave 0.3. highlight: femur. read: femur rotation.
3. **The knee caves to make room.** Not a knee problem. The knee is buying the space the hip would not give.
   figure: depth 0.8, cave 0.7. highlight: knee. read: knee vs big-toe line, in inches.
4. **The shin cannot rotate, so the foot stays on its outside edge.** It cannot pronate. Pressure never gets to the
   big-toe ball and inside heel. figure: depth 0.8, cave 0.7. highlight: foot (pressure map).
5. **The bill.** The inside of the knee takes the stress. The glutes never get a position they can work from: less
   force, less power, less growth. figure: depth 0.8, cave 1.0. highlight: knee glow, glutes greyed as under working.
   read: inner-knee stress bar, hip extensors bar.

Steps 1 to 4 can also play the rep. Every step can be shown beside Ideal at the same depth. Tendons and structures
are words on the bill step when the coach writes them, not geometry; the step holds an optional `notes` list for
that. Other patterns get `story: null` and open on the pattern with no steps.

Tests: Node tests on the model (the pattern sets the three rows' slider values exactly; the Ideal unchanged to the
digit; both drivers at 0 reproduce today's figure; the standing read equals the bias; as `cave` rises the knee's
distance inside the big-toe line grows, the little-toe pressure falls past 0.6 and the inner-knee load rises), a
test that every story step names only model keys that exist, and the engine's Python tests on the card's copy of
the presets and the `studio_settings()` mapping, with fixtures regenerated.

### Part 2. The phone shell (door two)

**In the engine repo:** `tools/engineer/`, a new static page that imports the Studio's modules. It is the Studio
for a thumb, not a port of lil-gui. Portrait, full-bleed figure, controls in a bottom sheet:

```
┌──────────────────────────┐
│ ◀ Engineer      Lower ▾  │  region, sign out under the title
│                          │
│       [3D figure]        │  one finger orbits, two fingers zoom, double tap resets
│   (Ideal | Knees caving) │  side by side when Compare is on
│                          │
│  ○━━━━━━━━●━━━━━━━○      │  depth scrubber
│ ▶ Play   ⇆ Compare  ⚙    │  Play the rep; Compare opens the left figure's pattern list; Adjust opens sliders
├──────────────────────────┤
│ Ideal  Knees caving  …   │  pattern chips, scroll sideways
│ 1 Pelvis tipped forward  │  the story: step cards, swipe or tap ◀ ▶
│ "The bowl spills out…"   │
└──────────────────────────┘
```

- Pattern chips set the figure. If the pattern has a story, the first step card appears; swiping steps drives the
  figure and highlights. The read line on a step shows in client units.
- Compare puts Ideal (or any pattern) on the left at the same depth and rep timing; labels follow the figures.
- Adjust is the full slider panel from the Studio in a sheet, for the "what I see versus what I want" conversation.
  Pelvis tilt and femur rotation are in it.
- Regions Upper and Full are reachable with their existing patterns and no stories.
- The page works with no network once cached: the service worker caches the page, its modules, Three.js and the
  libraries, which the app serves itself (no CDN at run time).
- Share: the Studio's existing permalink, so a position can be sent to the Mac.

**In the training app:**

- `scripts/sync-engineer.mjs` copies `tools/anatomy-studio`, `tools/body-engineer` and `tools/engineer` from a
  named engine commit into `web/engineer/`, vendors the three libraries into `web/engineer/vendor/`, rewrites the
  CDN imports to local paths, and writes `web/engineer/VERSION` with the engine commit. The copy is committed, so a
  deploy of the app is a deploy of a known engine version.
- Hosting: a rewrite for `^/engineer(/.*)?$` to `/engineer/index.html` ahead of the catch-all. The app's service
  worker answers every extension-less page request with the cached main app page, so it needs an exception: paths
  under `/engineer` are served from their own cache (page, modules, vendored libraries, model and WebAssembly), never
  the app shell. Bump the shell version.
- Gate: `web/engineer/index.html` loads Firebase Auth the way the app does; a visitor with no session or with
  `users/{uid}.role != "coach"` is sent to the app's sign in and back. Nothing of the Studio loads before the gate
  passes.
- Home screen: `manifest.webmanifest` gains a shortcut named Engineer pointing at `/engineer`.

### Part 3. Film and break down (door one)

**Capture, on the phone (engine repo, `tools/engineer/capture.js`, `track.js`).**

- Two ways in: *Film a set* (camera, rear, portrait or landscape, the card's filming line on screen: "Film from the
  front, phone at hip height, whole body in frame including the feet. One set.") and *Pick a video* (camera roll).
  The clip stays in memory and, when saved, in the browser's origin storage; it is never uploaded unless the coach
  taps *Save video*.
- Tracking: after recording, the tracker seeks the clip at 15 samples a second, resizes each frame to 640 px wide,
  runs `pose_landmarker_full` with the GPU delegate (CPU fallback), and writes the engine's landmark file. A plain
  progress bar shows how far along it is. A 60 s set is about 900 detections,
  under a minute on a recent iPhone; the screen says what it is doing.
- Typed before analysing: height (feet and inches), weight (lb), load (lb), view (front, side, or let the engine
  say). Converted to metres and kilograms before the call. Remembered per client.

**Review, on the server (training app, new Python functions codebase).**

- `functions-engine/`, Firebase Functions 2nd gen in Python, region `us-east1`, one callable `engineerReview`.
  `requirements.txt` pins the engine's core (no `[video]` extra) from its public GitHub repo at a tag the engine
  repo gains for this (it has none today; `v2026.12` is fine), so the server's review is the same code as the Mac's.
- The engine exposes `reel_engine.body.review.review_pose(data, size, exercise, view, height_m, weight_kg,
  load_kg, clean_reps, stem, session_fits)` returning `(review_doc, fit_doc)`: `_review_one` without a video path
  and with the session's other clips' fits passed in rather than read from disk. The CLI calls it too, so there is
  one path. Tests in the engine cover it with the existing fixtures.
- The function verifies the Firebase ID token, requires `users/{uid}.role == "coach"`, rejects landmark files over
  2 MB or longer than 90 s, runs `review_pose`, and returns both docs. It writes nothing itself.

**Where a session lives (training app).**

- A session is one person on one occasion: one or two clips (front, side, or both), one merged fit. The second
  clip's review passes the first clip's fit as `session_fits`, as the CLI does; earlier days are not merged (the
  body has not changed, the filming has). A prospect starts from nothing, like a first client clip.
- Firestore `workspaces/{wid}/engineer/{sessionId}`: `{createdAt, clientUid | null, label, exercise, heightM,
  weightKg, loadKg, fit, pattern, engineVersion, clips: [{view, review, videoSaved}]}`. `review` and `fit` are the
  engine's documents as returned (a few tens of KB each). `pattern` is the coach's confirmed pattern with any
  Studio values changed. Rules: coach of the workspace only.
- Landmarks: `workspaces/{wid}/engineer/{sessionId}/clips/{clipId}` holds the landmark file gzipped in a Bytes
  field, coordinates rounded to four places. A 60 s set is under 150 KB that way; clips are capped at 90 s (a set is
  30 to 60 s) so a document stays well under Firestore's 1 MiB. The live Firebase project has no Cloud Storage set
  up and earlier setup hit organisation policy, so this project does not depend on it.
- Saved video: only once Cloud Storage is turned on for the project, as `workspaces/{wid}/engineer/{sessionId}/
  {clipId}.mp4`, coach only. Until then *Save video* is not offered and the clip stays on the phone. Whether to turn
  Storage on is the coach's call (see the questions below).
- Attach to a client: a picker over the workspace's athletes, or *No one yet* for a prospect with an optional label.
  No field asks for a name.

**The breakdown screen (engine repo, `tools/engineer/breakdown.js`, reusing Body Engineer's modules).** The clip
plays with Body Engineer's schedule: clean reps raw, then the skeleton, then the Ideal over or beside, from the
person's camera. Below it: the reads summary in client units with their tags, the footage warnings in the engine's
wording, and the suggested pattern with *Confirm* and *Change*. The modules `review.js`, `ideal.js`, `skeleton.js`,
`align.js`, `camera.js`, `pose.js`, `phase.js` and `schedule.js` are imported as they are; `panel.js` and
`main.js` are desktop and are not. *Open in Studio* hands over `{pattern, fit.segments_m, fit.stance_half_m,
fit.toe_out_deg, camera}`: the Studio shell opens the pattern with the figure fitted and the camera at the
person's yaw, with the story's first step up.

**Offline.** Tracking works with no signal. If the review call fails, the session is kept on the phone with the
landmark file and a *Analyse when connected* button; nothing is lost.

## What the coach decides, and what is left to the builder

Decided by the coach (2026-12-17): the two doors, equal; a web app; one Knees caving pattern that starts at the
pelvis and the turned-out thigh, foot stuck outside at a mild cave, arch going at a full one, both ending in poor
foot stabilisation; build order 1, 2, 3.

My calls, for the coach to check while reading: the app's address and the coach gate; pose on the phone, judgment
on the server; goblet squat only; the video stays on the phone; story as data; tendons as words, not geometry;
the bias adds to the swing and does not fade; the story shows the bias and the knee line, never the swing read;
bars stay demand and the glutes grey rather than the bars being tuned; Knees caving's driver in the engine's
ranking is the pelvis; the pelvis patterns now use the tilt driver; a session is one occasion with up to two
clips; landmarks live in Firestore, not Storage; the engine's dependencies split into core and `[video]`.

Left to the builder: the exact sheet and chip styling (within the app's look); how the tracker seeks frames (video
element seek or `requestVideoFrameCallback`); the Python function framework details; how the sync script vendors
the libraries; the shell version bump; tolerances in the model tests; whether `cave` interpolation is linear or
eased (either is fine; the rows are what must hold).

## Open question for the coach

- **Cloud Storage.** Turning it on for the live Firebase project is what makes *Save video* possible, and it is a
  billing and setup step on the project, which has had organisation-policy trouble before. My proposal: build
  without it (landmarks in Firestore, the video stays on the phone) and add saved video as its own small task when
  wanted. Status: open.
