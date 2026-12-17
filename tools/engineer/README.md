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

## The screen

- **Header:** the title, Sign out under it when the gate gives one, and the region (Lower, Upper, Full).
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
- `gate.js`: the gate contract. `pass()` resolves `{ email, signOut }`: `email` a string or null, `signOut` a
  function returning a promise, or null. The engine's stub lets everyone in at once (`{ email: null, signOut: null }`).
  The training app replaces this file with its sign in gate of the same shape, which lets only a coach through.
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
(`@mediapipe/tasks-vision@0.10.14` and the model, about 28 MB in all) into `tools/engineer/vendor/mediapipe/`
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
Ideal at alpha .55 over the clip for a portrait video, under it for a landscape one; no rim pass), a timeline strip
and Play; the reads in inches, degrees and percent (a read the engine inferred reads "about 15°"); the footage notes in
the engine's own words (no block at all when there are none); the suggested pattern with the runner up as "Also
showing: ...".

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
