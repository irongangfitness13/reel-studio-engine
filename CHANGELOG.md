# Changelog

## 1.6.0

- **Voiceover:** `"voiceover"` lays a narration track over the reel and ducks the clips' own sound under it.
  Captions follow the narration, using VoiceStudio / ElevenLabs word timings when given, else whisper.
  `"fit": "hold"` freezes the last frame until a long narration finishes.
- **Audio only files** can be probed (`media.probe_audio`), so whisper transcription also accepts them.
- **Compatibility:** specs without `"voiceover"` render as in 1.5.0.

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
