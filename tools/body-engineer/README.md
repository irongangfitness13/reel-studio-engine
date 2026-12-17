# Body Engineer

A page that puts a client's goblet squat next to a fitted, camera-matched Ideal and says where they differ. The
engine reads the video (`reel-engine review`), the page shows the result, and two exports carry it into a review video
or a reel. `reel-engine lesson` turns a review into a 45 to 60 s teaching video, with the page in the middle.

It is a teaching tool, not a measurement. Every number is read off a phone video of one set; a read tagged
**inferred** (for example foot pronation) is an inference from the picture, not something the camera saw.

## Who uses it

- **Coach (Josh):** reads a client's set, sees what the Ideal does differently, picks the pattern that fits, and
  exports the review video or a cutaway.
- **Client:** gets the review video (the raw set, then the skeleton and the Ideal over it) and the cues.

## How to film

The card asks for one set:

- **Front:** "Film from the front, phone at hip height, whole body in frame including the feet. Wear something that
  shows the knees. One set."
- **Side:** "Film from the side, phone at hip height, whole body in frame including the feet. Either side is fine.
  One set."

Both views of the same client can go in one session; the front view gives the stance and knee reads, the side view the
trunk and shin reads and the segment lengths.

## The command line

```bash
reel-engine review VIDEO... --exercise goblet-squat --session DIR \
  [--view front|side|auto] [--height M] [--weight KG] [--load KG] [--clean-reps 1-5] \
  [--render] [--compose OVERLAY.zip] [--review | --no-review] [-o OUT.mp4] [--layout over|beside] \
  [--assets DIR] [--cache DIR]
```

| Flag | What it does |
|---|---|
| `VIDEO...` | One or more clips of the set. Pose is tracked once per clip and cached. |
| `--exercise` | The card: `goblet-squat`. |
| `--session DIR` | The session folder: `fit.json` and one `<video>.review.json` per clip are written here, with `<video>.pose.json`. Running again with another clip adds it to the same `fit.json`. |
| `--view` | `front`, `side` or `auto` (from the camera angle the fit found). |
| `--height`, `--weight` | The client's height in metres (default: the session's, else 1.78) and weight in kg. |
| `--load` | The load in kg; it picks the Ideal's load. |
| `--clean-reps` | Reps shown with nothing drawn on them first, 1 to 5 (default 3; other numbers are clamped). |
| `--render` | Write `<video>.review.mp4` into the session: the raw video with the skeleton (no Ideal, no side pane). |
| `--compose OVERLAY.zip` | The same, with the page's Ideal overlay laid on it, on the zip's schedule (see below). |
| `--no-review` / `--review` | `--no-review` renders the session's existing `<video>.review.json` without reviewing the video again (so `--load`, `--clean-reps` and `--view` are not applied). It is the default with `--compose` when the review is already in the session, so the MP4 matches the overlay you exported; `--review` reviews first anyway. |
| `-o, --output` | The output video (one video only; with several videos leave it out). |
| `--layout` | `over` (the Ideal on the client) or `beside` (a pane to the right). Default: the zip's, else `beside` for landscape and `over` for portrait. |
| `--assets`, `--cache` | As for `render`. |

When there are enough reps (at least the clean reps plus 3) the skeleton and the Ideal come in after the clean reps.
With fewer, the video plays raw, then replays the reps with the skeleton and the Ideal. With `--compose`, the overlay
zip's `schedule` (the page's clean reps and replay choice) is used when the zip has one, and the command says so when
it differs from the review's; older zips without it use the review's. The Ideal is laid first and the skeleton on top,
as on the page.

### The lesson

```bash
reel-engine lesson VIDEO --session DIR --plan [--name NAME] [--slow 1|2] [--freezes N] [--show ideal|fault] \
  [--assets DIR] [--cache DIR]
reel-engine lesson VIDEO --session DIR [--overlay <stem>_lesson_overlay.zip] [-o OUT.mp4] [--assets DIR] [--cache DIR]
```

Two stages, with the page between them:

1. **`--plan`** reads the session's review (it must be schema 2, and `fit.json` needs a height typed with
   `reel-engine review ... --height`), plans the lesson, tracks person masks over the stretches it uses (cached) and
   writes `<stem>.lesson.json` into the session. It prints the next step.
2. **The page:** load the session's files with `<stem>.lesson.json`, and press **Export lesson frames**. That writes
   `<stem>_lesson_overlay.zip`.
3. **`--overlay`** composes the video: `<stem>.lesson.mp4`, with `<stem>.lesson.spec.json` and
   `<stem>_lesson_skeleton.zip` beside it. Without `--overlay` it composes the skeleton only.

| Flag | What it does |
|---|---|
| `--plan` | Stage 1: write `<stem>.lesson.json`. |
| `--overlay ZIP` | Stage 2 with the page's lesson frames (without it, the skeleton only). |
| `--name` | The client's name on the title (`--plan`). |
| `--slow` | 1 or 2 slow reps (`--plan`; default by length). |
| `--freezes` | Freezes in the slow reps (`--plan`; default 2). |
| `--show` | What the page's Ideal shows: `ideal` (default) or `fault`, the client's pattern (`--plan`). |
| `-o, --output` | The output video (default `<session>/<stem>.lesson.mp4`). |

The lesson plays 6 to 8 reps (the set is replayed when it has fewer), the worst rep in slow motion with freezes on the
reads that failed, a title, and an 8 s verdict card (headline, cost, fix). When the review names a near-tie second
pattern (`suggestion["also"]`: within 0.05 of the first, and not Ideal), the card adds that pattern's `also` sentence
near the bottom and holds 11 s. A knee pattern is capped just under its driver, so one that outscores the driver
always shows as the also line, by design. Everything a client sees is in US units. The cue copy (`goblet_squat_cues.py`) is the
coach's approved copy, still flagged `"draft": True`. `--plan` warns (and still plans) when the lesson
runs past 60 s with the end card, as long pause squats can: plan it again with `--slow 1`. `--overlay` warns when the
zip's Show is not the plan's `--show`.

## The page

Serve the `tools` folder and open the page (it needs a connection the first time to load Three.js and lil-gui):

```bash
python3 -m http.server 8792 --bind 127.0.0.1 --directory tools
```

Go to <http://127.0.0.1:8792/body-engineer/> and drop four files on it: the video, `<video>.review.json`,
`<video>.pose.json` and `fit.json`, in any order. One video's session at a time: the pose and the video are picked by
the review's video name, and the page says what is wrong (and keeps the session it had) when the pose or `fit.json` is
missing, a file belongs to another video, or several reviews are dropped. Without a video the skeleton plays on black;
a video the browser cannot decode (HEVC in some browsers) is named in the drop zone.

- **Left:** the video with the skeleton (bones, joints, the big-toe line and the key reads). **Right:** the Ideal,
  the Studio's Goblet figure sized to the client's own segment lengths and seen from the client's camera, driven by
  the client's rep phase.
- **Timeline:** the reps, the holds, the cursor (click or drag to seek) and the dashed line where the skeleton comes in.
- **Clean reps:** how many reps play with nothing drawn on them (1 to 5).
- **Ideal: Overlay or Beside.** Overlay draws the Ideal over the client at 55 % opacity, at the client's scale
  (the fit's px per metre), its pelvis on the client's, not turned: a trunk-lean difference stays visible. Beside shows the Ideal in its own pane at the client's scale, which you can orbit. A session
  opens in Beside for landscape video and Overlay for portrait, as the review MP4's default layout.
- **Replay: Auto, Always, Never.** The replay rule: *Auto* plays live (skeleton and Ideal after the clean reps) when
  the set has at least clean reps + 3 reps, else raw then replay; *Always* forces the replay; *Never* forces live
  (when there are more reps than the clean reps). In replay the skeleton and the Ideal show on the replayed pass only
  (the loop after the raw pass), as in the MP4; paused, scrubbing the replayed stretch shows them too.
- **Show: Ideal or Their pattern.** The Ideal is built from the Studio's Ideal preset; the switch shows the client's
  pattern instead. The Ideal's depth follows the client's hips frame by frame, and it holds through a dropped
  landmark for half a second.
- **Glow at speed:** the segment a read names lights on the Ideal (for example the trunk for a rib or pelvis read).
- **Suggestion and Ideal pattern:** the pattern the rules suggest from the reads, and a list to switch it. A fault
  pattern takes the client's measured knee line and trunk lean (to show how far they go); *Ideal* keeps its preset's,
  so the Ideal never copies the client's knee or lean and those differences stay visible.
  *Knees caving* is a pelvis driven pattern: the measured knee line sets `cave` (0.3 to 1, 0.7 without a knee read),
  which sets the foot and knee sliders from the Studio's cave table; `pelvisTilt` is the clip's pelvis tilt read
  (-10 to 20, 12 without one or when the read is under the card's threshold of 10) and `femurBias` is the preset's 15.
  *Pelvis tucks at the bottom* draws `pelvisTilt` -10. *Pelvis drops to one side* sets `hipDrop` from the clip's
  pelvis lateral tilt read (its mean size in degrees divided by 10, 0 to 1), 0.6 without one.
  The suggestion's Studio settings now carry `pelvisTilt`, `femurBias` and `cave`.
- **The Ideal's sliders:** load, depth reached, and the Studio's Foot and Hip & knee folders. *Ankle blocked* gives the
  Ideal a stiff ankle (more trunk lean, weight toward the toes); *Limited depth* keeps the Ideal at the client's
  depth (untick to see the Studio's full depth, shown as a thin line when the client is shallower).
- **Readouts:** the client's reads for the rep under the cursor (the set's mean otherwise), the Ideal's reads at its
  bottom and the difference. A row that differs by more than the card's threshold turns red, and the part of the
  Ideal's body it concerns lights up.
- **Tags:** `measured` (read straight off the pose) or `inferred` (an inference; treat it as a prompt to look).

## Exports

Both are buttons in the panel.

- **Export overlay frames (.zip):** transparent PNGs of the Ideal, one per video frame (30 fps), from the Ideal's
  entrance to the end of the video (or the replayed stretch), plus `manifest.json`
  `{ "fps": 30, "start": <seconds of the first frame>, "layout": "over" | "beside", "frames": ["frame_0000.png", ...],
  "schedule": { "mode", "skeleton_in", "ideal_in", "replay", "clean_reps" } }`. The schedule is the page's (its clean
  reps and replay choice); the engine renders on it.
  The skeleton is not in it: the engine draws that itself. The page's current mode decides the layout: **over** frames
  are the video's size with the figure placed by the same alignment, smoothing and 55 % opacity as the page; **beside**
  frames are the 3D pane at the video's height and half its width (what the engine pads the canvas by). The file is
  named `<stem>_overlay_<W>x<H>.zip`; the panel shows the command to run next in a box:

  ```bash
  reel-engine review <video> --exercise goblet-squat --session <dir> --compose <stem>_overlay_<W>x<H>.zip --no-review -o <stem>.review.mp4
  ```

- **Export lesson frames:** shown only when a lesson plan (`<stem>.lesson.json`) is loaded. The Ideal over the video,
  for exactly the stretches the plan overlays, at each stretch's frame rate, with a 2 px outline and the glow on the
  segment the stretch names. Its manifest has one stretch per plan stretch, in plan order (the engine pairs stretch j
  with clip j): a stretch the plan does not overlay is written empty (`frames: []`). The file is
  `<stem>_lesson_overlay.zip`, and the command line the panel shows switches to
  the lesson command:

  ```bash
  reel-engine lesson <video> --session <session-folder> --overlay <stem>_lesson_overlay.zip
  ```

- **Export Ideal only (alpha frames):** the Studio's frame export of the fitted Goblet Ideal over one rep to the
  client's depth, framed to fit, 1080x1920 (9:16), transparent, as `frame_0000.png`... in `<stem>_ideal_1080x1920.zip`.
  It is reel material: turn it into a cutaway clip and put it in a reel with `"alpha": true`:

  ```bash
  reel-engine alpha-clip bobby_ideal_1080x1920.zip -o ideal.mov --loop 4
  ```
  ```json
  { "cutaways": [ { "source": "ideal.mov", "at": 3.0, "duration": 3.0, "alpha": true } ] }
  ```

  (See the engine README's Cutaways section for the other cutaway fields.)

## Files

`fit.json` (schema 1), written by `review`, one per session (`height_typed` is true when the height was typed, which
`lesson` needs):

| Key | Meaning |
|---|---|
| `schema` | 1 |
| `height_m`, `weight_kg` | the client |
| `segments_m` | `thigh`, `shank`, `torso`, `upper_arm`, `forearm`, in metres |
| `stance_half_m`, `toe_out_deg` | half the stance width and the toe-out angle |
| `sources` | which video each of the above came from (`front` or `side`) |
| `px_per_m` | `{ "<video stem>": pixels per metre }` in that video's own pixels |
| `videos` | the stems in the session |
| `cameras` | `{ "<stem>": { view, yaw_deg, warnings } }` |
| `parts` | which stem gave the lengths and the stance |

`<stem>.review.json` (schema 2, the driver patterns), one per video: `video`, `exercise`, `view`, `fps`, `duration`, `size` `[w, h]`,
`camera` `{ view, yaw_deg, warnings }`, `load` `{ kg, kind }`, `clean_reps`, `reps` (`index`, `start`, `end`, `hold`
`[from, to]`), `reads` `{ per_rep: [...], summary }` (each read has a `value`, a `worst` with its time `worst_t`, a `unit` and a `tag`), `suggestion`
`{ pattern, ranked, studio }` (`studio` is the Ideal's Studio settings), `schedule` `{ skeleton_in, ideal_in, replay,
mode }`, `thresholds`, `warnings`.

`<stem>.pose.json`: the tracked landmarks at the pose fps (hands included, `pose.KEEP`, version 4: each landmark carries x, y, visibility and depth z).

The lesson's files, in the session folder unless noted:

| File | What it is |
|---|---|
| `<stem>.lesson.json` | The plan (`--plan`): the reps and stretches, the freezes, the title and verdict, and the reel spec. |
| `<stem>_lesson_overlay.zip` | The page's lesson frames (Export lesson frames), with `manifest.json`. Saved where the browser saves downloads. |
| `<stem>_lesson_skeleton.zip` | The skeleton frames the composer drew, kept so the spec re-renders. |
| `<stem>.lesson.spec.json` | The reel spec the video was rendered from. |
| `<stem>.lesson.mp4` | The teaching video. |
| masks zip | The person masks for the background dim, in the cache folder (`masks-<key>.zip`, `~/.cache/reel-engine` by default), one per video. |
