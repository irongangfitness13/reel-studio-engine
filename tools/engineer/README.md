# Engineer on the phone

The Anatomy Studio for a thumb. One page that draws the Studio's figure, its patterns and the Knees caving chain
story on a phone: the figure takes the top of the screen, everything you tap sits under it and is at least 44 by 44
CSS px. It imports the Studio's own modules (`../anatomy-studio/...`: stage, state, labels, the Lower, Upper and Full
regions, the rigs, the story data), so the figure and every number are the Studio's; nothing here forks its maths.

## Open it on the Mac

Serve the engine repo root and open the page:

```
python3 -m http.server 8765 --bind 127.0.0.1
```

then `http://127.0.0.1:8765/tools/engineer/`. Three.js and lil-gui load from the import map in `index.html` (the
Studio's own three entries); on the phone the training app serves them itself.

## The screens

The page opens on a home with three doors: **Film a set**, **Sets** and **Studio**, and under them the signed in
coach with Sign out when the gate gives one. The figure below is built only when the Studio opens.

- **Film a set** opens the Film screen (see Film and break down).
- **Sets** lists every set the phone holds, each with the client's name from the account (a set with no client shows
  none) and its date. A set that was filmed but never reviewed reads "Not reviewed yet" and opens the Film screen to
  carry on; a reviewed set opens its breakdown.
- **Studio** is the screen below.

## The Studio screen

- **Header:** the title and the region (Lower, Upper, Full). Sign out is on the home.
- **The figure:** one finger orbits, two fingers zoom (pan is off), a double tap goes back to the region's default
  view. With Compare on, each figure carries its pattern name.
- **Depth:** the region's own phase slider, with the Studio's name for it (Lift the other leg for the single leg stance).
- **Play** plays the rep; **Compare** puts a second figure beside; **Adjust** opens a sheet with the Studio's sliders
  for the region; **Share** shares the link, or copies it where the phone has no share sheet. The link opens this
  gated phone page; only its hash is the Studio's own, so the hash pasted after the Studio's address opens the same
  figure on the Mac.
- **The Adjust sheet** holds the Studio's sliders only (no readout); the sliders keep the Studio's own labels. Moving
  one on a story step keeps the step and refreshes the card's read lines.
- **Chips:** one per pattern the movement offers, the active one filled. With Compare on, a second row (Beside)
  picks the pattern of the figure beside it.
- **The story:** when the pattern has one (Knees caving in the squat), a card shows the step, its line, the reads it
  names (each with its label) and back and next; a swipe sideways moves a step too. Each step sets the figure and
  lights the parts it names; the last step holds still (Play is off there). Tapping a chip starts again from that
  pattern; a pattern with no story clears the card.

## Files

- `index.html`: the layout, the import map, the phone metas and the manifest link. Its only script is `boot.js`.
- `boot.js`: imports `gate.js`, waits for `pass()`, then imports `main.js` and calls `start(who)`. Nothing of the
  Studio loads before the gate passes.
- `gate.js`: the gate contract. `pass()` resolves `{ email, signOut, api }`: `email` a string or null, `signOut` a
  function returning a promise, or null, `api` null or the server calls (see Film and break down). The engine's stub
  lets everyone in at once (`{ email: null, signOut: null, api: null }`). The training app replaces this file with its
  sign in gate of the same shape, which lets only a coach through.
- `main.js`: `start(who)`; the stage, rigs, frame loop, bar, chips, story and sheet. Sets `window.__engineer`
  (`P`, `update`, `setRegion`, `step(i)`, `rig`) for checks.
- `shell.js`, `units.js`: the pure logic (chips, story steps, read lines, figure labels) and the client facing units
  (inches, degrees, percent). Tested in Node.
- `sheet.js`: open, close and toggle the Adjust sheet, keeping `aria-expanded` on its button.
- `story-view.js`: draws a story card and attaches the swipe.

## The `highlight` key

A story step lights parts of the figure through `LowerRig.update({ ...p, highlight })`, an array of names from
`HIGHLIGHTS` in `../anatomy-studio/stories/goblet-squat.js`. It is a render key only: `main.js` keeps it in its own
variable and passes it to the rig on each update. It never goes on `P`, into a link, a default or a preset.

## What the training app's sync does to this folder

The training app copies a named engine commit of this folder and the Studio into its own `web/engineer/`, then:
rewrites the import map to its own copies of Three.js, lil-gui and JSZip (no CDN on the phone), rewrites the
`../anatomy-studio/` prefix to where it puts the Studio, replaces `gate.js` with its sign in gate, and writes
`manifest.webmanifest` (linked from `index.html`), `VERSION` and `files.json`. So every import from this folder into
the Studio must begin with `../anatomy-studio/`; `tests/anatomy/engineer-phone-page.test.mjs` checks it.

## Tracking

`track.js` turns a clip into the engine's own landmark file on the phone, with no server and no signal: it seeks the
video frame by frame (15 samples a second, frames 640 px wide, a clip of up to 90 seconds), runs MediaPipe Pose
Landmarker (the `pose_landmarker_full` model) and writes `{fps, start, frames: [{name: [x, y, vis, z]} | null]}` with
the 25 names of `KEEP` in `reel_engine/pose.py`, x and y normalised to the frame. A frame with no body is `null`.
`store.js` keeps each session and its clip Blobs in the phone's IndexedDB (`igt-engineer`).

MediaPipe is not in git and has no CDN fallback. `node tools/engineer/vendor-mediapipe.mjs` downloads the six files
(`@mediapipe/tasks-vision@0.10.14` and the model, about 28 MB in all) into `tools/engineer/vendor/mediapipe/0.10.14/` (versioned: `DIR` in the script, `MEDIAPIPE_DIR` in `track.js`)
(git-ignored), checks each against the SHA-256 in its `PINS` table and skips a file it already has. A hash that does not
match is an error, never a silent update. The Mac page needs that folder; when the model is missing it says "The pose
model is not installed. Run node tools/engineer/vendor-mediapipe.mjs." The training app's build calls the same
`vendorMediapipe()` and serves the files itself.

## Breakdown

`breakdown.js` draws the screen the coach sees after a set is analysed; `breakdown-logic.js` is its pure side (labels,
lines, pattern choices, the Studio hand over). It reuses Body Engineer's modules (`../body-engineer/review.js`,
`ideal.js`, `skeleton.js`, `camera.js`, `phase.js`, `schedule.js`, `pose.js`, `align.js`), never its page, panel or
export code. The training app's sync copies `tools/body-engineer` next to this folder and rewrites that prefix as it
does `../anatomy-studio/`.

What shows: the clip (when there is one) with the skeleton and the fitted Ideal on Body Engineer's schedule (the
Ideal beside the clip at the client's scale by default, side by side for a portrait video and under it for a landscape one, or over the clip at alpha .55 on the Over toggle, which the phone remembers; no rim pass), a timeline strip
and Play; the reads in inches, degrees and percent (a read the engine inferred reads "about 15°"); the footage notes in
the engine's own words (no block at all when there are none); the suggested pattern with the runner up as "Also
showing: ...".

The phone's Ideal is the Studio's: it follows the same `lower/reference.js`, so it draws the coach's reference when
one ships and the built-in figure until then. It is always bodyweight (`studioFor` returns `uLoad: 0`), whatever the
set was filmed with.

**The readout.** A table under the clip with the columns Read, You, Ideal and Difference, in the card's order (a
review with no `suggestion.evidence` lists its rows in card order). A row is red by its difference where the Ideal has
a value, otherwise by the client's value against the card's threshold. Tap a row to seek to the worst rep and light
the segment. The skeleton draws from the first frame.

**Layouts.** Beside, Over and **Anatomy**. Anatomy draws the client's pattern as the Studio's Lower figure beside the
Ideal, both on the clip's clock. It is offered only when the card has a Studio figure and the Ideal drew; a phone that
saved Anatomy and opens a card without one falls back to Beside.

- **Confirm** hands the shown pattern and its Studio sliders to `onConfirm(pattern, studio)`; `sessionPattern` is the
  shape a session stores.
- **Change** opens a chip row (the suggestion first, the runner up second, the rest in the engine's order, Ideal last);
  a tap refits the Ideal through `studioFor`.
- **Open in Studio** calls `onOpenStudio(hash)` with `studioHash(handover(review, fit, pattern))`. The Studio shell
  takes the link's usual keys plus `fit` (the client's height, segment lengths, stance and toe out, applied through
  `fitFromJson`) and `yaw` (the clip's camera angle in degrees, applied to the first camera placement). Both stay in
  the link, so Share carries them; the Adjust sheet shows neither.
- **Save video** shows only when the clip and an `onSaveVideo` are both given, and calls it.
- **Done** calls `onClose`.

`mount(root, { video, review, fit, pose, onConfirm, onOpenStudio, onSaveVideo, onClose })` returns `{ dispose() }`.
`window.__engineer.openBreakdown(session)` opens it full screen over the page. Without a clip the canvas draws the
skeleton alone on the review's own frame size, on a clock.

## Film and break down

The **Film a set** door on the home opens `capture.js`. `session.js` is its pure side (no DOM, no storage),
`save.js` saves a clip to the device, `store.js` keeps everything on the phone.

**The doors.** *Film a set* opens the camera (a file input with `capture`), *Pick a video* the camera roll (the same
input without it); both take a video of up to 90 seconds, and a longer or empty one stops here with "Film one set, up
to 90 seconds". A **Movement** picker sits on the door screen and on the form; it lists the cards in `cards.js`, which mirrors the
engine's card list (a test holds the two equal). The filming line for the chosen movement and view (Front, Side,
Auto) sits under the doors, copied from the card. The sets the phone holds are on the Sets screen.

**The load note.** None, Loaded (with pounds) or Assisted. It is recorded on the session and never sent to the
review: every set is judged against a bodyweight Ideal, so the review gets no load. Loaded with the pounds blank or
0 is refused with a plain line.

**Old sessions.** A session saved as `goblet-squat` (with a load) resolves to the Squat card through the engine's
alias (`ALIASES = {"goblet-squat": "squat"}`), keeps its load row, and opens on the phone as before.

**Before you analyse.** Height in feet and inches and weight in pounds (converted to metres and kilograms before any
call), the load as None, Loaded with pounds, or Assisted (a note kept on the set, never sent: the review is always
against a bodyweight Ideal), the view, and the client: a picker over the workspace's athletes, or *No one yet* with a label for your own
reference. No field asks for a name. The typed values are remembered per client in `localStorage`
(`igt-engineer-typed:<uid or none>`).

**Tracking** runs on the phone with no signal (a progress bar and Cancel); the clip Blob goes to `store.js` and the
landmark file stays in the session record.

**Analyse.** One button, labelled from where the session stands: *Analyse* (`tracked`), *Analyse when connected* (a
network failure, the session stays on the phone with its landmarks and typed values), *Analyse again* (the engine or the
server refused: the footage message, "Only a coach can analyse a set.", or a clip over the limits), *Analysed*. On
success `api.saveSession` stores the session and its landmarks, the session becomes `saved` with a `remoteId`, and the
breakdown opens. After a review, *Add the other view* films a second clip into the same session; its review carries the
first clip's fit so the merged fit takes its lengths from the side and its stance from the front. A session's state is
`tracked`, `pending`, `reviewed` or `saved`.

**Save video** (on the Analyse step, on every earlier session whose clip is still on the phone, and on the
breakdown) saves the clip to the device: the share sheet where the phone can share files (iOS offers Save Video to
Photos), a plain download elsewhere; a toast says "Saved to this phone", and a cancelled share shows nothing. The file
is named by date and view only (`engineer-2026-12-17-front.mov`), never the label, since it lands in Photos. The
session record's `videoOnDevice` is the phone's own note; the Firestore `videoSaved` stays `false`, and nothing about
the video is ever sent to a server.

**What the Mac can and cannot do.** The gate stub gives `api: null`: tracking works (with the model vendored, see
Tracking), Analyse reads "Not on this device", and *Download landmarks* saves `<view>.pose.json`, the landmark file,
so `reel-engine review` can run on it. The review, the sessions list in the account and the client picker need the
training app's gate.

The gate's `api`, when the app supplies it: `review(payload) -> { review, fit, engineVersion }`,
`athletes() -> [{ uid, name }]`, `saveSession(id, doc, clipDocs) -> id` (written at the phone's own session id, so a retry after a timeout rewrites the
same document), `updateSession(id, patch, clipDocs = []) -> void` (writes the clip docs it is given, as `saveSession`
does).
