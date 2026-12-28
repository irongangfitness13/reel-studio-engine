# Reel Studio Engine

The editing engine from Reel Studio as a command-line tool, with no browser, sign-in, server or
cloud services. You give it a video and a JSON spec. It renders a finished, branded MP4 using one
ffmpeg run.

```bash
reel-engine render clip.mp4 spec.json -o reel.mp4
```

It runs on Linux or macOS with **pip installs only**: ffmpeg comes from the `imageio-ffmpeg` wheel
when none is on PATH. Python 3.10 or newer.

## Install

```bash
pip install -r requirements.txt      # pinned versions
pip install -e ".[video]"            # adds the `reel-engine` command and the video tools
```

The bare package (`pip install -e .`) is the review core the server runs, with no video tools.

The engine also needs model files and brand assets, which are **not in git** because of their size and licensing. Put them in
`./assets` (or point `REEL_ENGINE_ASSETS` at the folder):

```
assets/
  models/
    ggml-small.en.bin            488 MB  whisper.cpp speech model (captions)
    pose_landmarker_full.task      9 MB  MediaPipe pose model (reference lines)
  brand/iron-gang/
    brand.json                           colors, text styles, caption style (in git)
    fonts/BigShouldersDisplay-*.ttf      3 fonts + OFL license
    logo.png                             watermark
    endcard.mp4                          1.5 s end card
```

You can get them from Dropbox (`Iron Gang Content Engine/Engine Assets`, the same layout) or from
the original sources:
- whisper model: `https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.en.bin`
- pose model: `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task`
- fonts: Big Shoulders Display from Google Fonts (SIL OFL)

Check the setup:

```bash
reel-engine doctor        # checks ffmpeg, libx264, filters, models, fonts and Python packages
```

You only need the models for the features that use them: `ggml-small.en.bin` for `captions`, and the pose
model for `pose` lines.

## Commands

| Command | What it does |
|---|---|
| `reel-engine render [INPUT] SPEC.json -o OUT.mp4` | Renders the reel. `INPUT` is used by every clip that has no `source`. |
| `reel-engine cover [INPUT] SPEC.json -o COVER.jpg` | Makes only the cover image, from the spec's `"cover"` settings (a frame of the reel by default). See [Cover image](#cover-image). |
| `reel-engine voice list` / `add NAME --voice-id ID` / `say NAME "line" -o out.wav` | Voiceover voices: list yours (and your ElevenLabs account's), add one to the brand, or preview a line. See [Voiceover](#voiceover). |
| `reel-engine transcribe INPUT` | Prints word timings as JSON (`[{"w","s","e"}]`, in seconds), useful for timing overlays. |
| `reel-engine reps INPUT [--in S --out S]` | Finds the bottom of each squat rep and prints JSON, used to place freeze frames. See [Finding reps](#finding-reps). |
| `reel-engine alpha-clip FRAMES.zip -o OUT.mov [--loop N] [--fps 30]` | Turns transparent PNG frames (the [Anatomy Studio](tools/anatomy-studio/README.md) export, or any folder of PNGs) into a ProRes 4444 `.mov` or VP9 `.webm` that keeps the transparency, for a cutaway with `"alpha": true`. |
| `reel-engine review VIDEO... --exercise squat --session DIR [--render \| --compose OVERLAY.zip [--no-review]] [-o OUT.mp4]` | Human Body Engineer: tracks the set, writes `fit.json` and `<video>.review.json` into the session folder, and with `--render` / `--compose` the review MP4 (skeleton, and the page's Ideal overlay). `--compose` renders the review already in the session (no second review) on the overlay zip's layout and schedule. See [Body Engineer](#body-engineer). |
| `reel-engine reference --session DIR [--reps 1-5] [--allow-warnings] [--allow-load] [--out JSON] [--write --repo .]` | Builds the Anatomy Studio's squat Ideal from a reviewed session of the coach's own bodyweight squat (card id `squat`; the old id `goblet-squat` still resolves; one front and one side review; a clip filmed with a load is refused unless `--allow-load`): prints the curves over depth and a report (clips used, samples per depth bin, spread at the bottom, skipped samples), `--out` writes the JSON, and `--write` writes the package JSON and the Studio's `lower/reference.js` together under `--repo`. Run `--write` as `python3.14 -m reel_engine reference ... --write --repo .` from the repo root. See [Shipping the coach's reference](tools/anatomy-studio/README.md#shipping-the-coachs-reference). |
| `reel-engine lesson VIDEO --session DIR --plan [--name NAME] [--slow 1\|2] [--freezes N] [--show ideal\|fault]` then `reel-engine lesson VIDEO --session DIR [--overlay ZIP] [-o OUT.mp4]` | Human Body Engineer teaching video from a session's review (needs a typed height). `--plan` writes `<video>.lesson.json` for the page; the page exports `<video>_lesson_overlay.zip`; the second command composes `<video>.lesson.mp4` with its spec and skeleton zip beside it. See [Body Engineer](#body-engineer). |
| `reel-engine anatomy-clip --setup JSON -o OUT.mov [--size 1080x1920] [--hold] [--seconds S] [--loop N] [--list]` | Renders an [Anatomy Studio](tools/anatomy-studio/README.md) shot headless (Node + Playwright's Chromium, no clicking) and makes the transparent clip in one step. `--setup` names the studio's controls as it shows them, applied in order: `'{"Region": "Lower", "Pattern": "Knees caving", "Side by side": true, "Left figure": "Ideal", "Camera": "Front"}'`. `--list` prints every control and its options for a setup. About 1.5 s a frame without a GPU (one 3 s rep at 1080x1920: about 2 minutes). |
| `reel-engine doctor` | Checks the setup. Exits with 1 if anything is missing. |

`render` options:
- `--assets DIR`
- `--cache DIR`: transcripts and pose data are cached, by default in `~/.cache/reel-engine`.
- `--dry-run`: prints the timeline, captions and ffmpeg command without rendering.
- `--keep-work`
- `-q`

Environment variables:
- `REEL_ENGINE_ASSETS`
- `REEL_ENGINE_FFMPEG`: forces a particular ffmpeg.
- `REEL_ENGINE_WHISPER_MODEL`: full path to a different ggml model.
- `REEL_ENGINE_POSE_MODEL`
- `REEL_ENGINE_VERBOSE=1`: shows whisper and MediaPipe logs.

## JSON spec

Times for `overlays` and `header` are measured on the **finished reel's timeline**, after cuts and freezes and before the
end card. Clip `in`/`out` and freeze `at` are measured in the **source video's own seconds**.

```jsonc
{
  "size": "vertical",            // "vertical"|"9:16" 1080x1920 (default), "square"|"1:1", "portrait"|"4:5",
                                 // "landscape"|"16:9", "WIDTHxHEIGHT", or {"width":..,"height":..}
  "brand": "brand/iron-gang",    // brand folder, relative to --assets (default)
  "header": "Series banner",     // optional: shown for the whole reel in the brand's header style
                                 //   (or {"text","start","end","y"})
  "captions": true,              // speech-to-text captions; or {"y":0.6,"max_words":3,"max_chars":18}
                                 //   "y": "auto" places each caption clear of the body (see Text placement)
  "color": false,                // default for every clip: false | "auto" | {exposure, contrast, ...}
  "dead_time": false,            // default for every clip: false | true | {"mode","min_gap"}
  "auto_correct": false,         // default for every clip and pane: level tilted footage and centre the
                                 //   person (see Auto correct); or {"level","center","rotate"}
  "watermark": true,             // logo in the corner (brand setting by default)
  "endcard": true,               // append the brand end card
  "loudnorm": true,              // normalise loudness to -14 LUFS
  "music": "track.mp3",          // background music under the whole reel (see Background music); off by default
  "crf": 18, "preset": "medium", // x264 quality (0-51, lower = better; 18 default, 16 for 4K masters) / speed
  "sfx": [                       // sound effects on the finished timeline, mixed under the voice (see Parody effects)
    {"at": 0.0, "sound": "boom", "gain_db": -3},     // built-in: boom | riser | whoosh | air_horn_synth
    {"at": 2.5, "file": "sfx/horn.wav"},             // or your own file, relative to the spec (default -6 dB)
    {"on": "fx_words", "sound": "boom"}              // one at the start of every fx_words phrase
  ],
  "sfx_on": "fx_words",          // shorthand: a boom at the start of every fx_words phrase
  "voice": "josh",               // default voiceover voice (from brand/<brand>/voices.json; see Voiceover)
  "voiceover": [                 // narration on the finished timeline, your cloned voice
    {"text": "Knees track over the big toe.", "at": 6.0,      // or "clip": 2, "offset": 0.3
     "voice": "josh", "gain_db": 0, "duck_db": -15, "captions": true},
    {"file": "vo/knees.mp3", "text": "Knees track over the big toe.", "at": 12.0}
                                 // a ready-made recording (Artlist, an ElevenLabs export, your phone)
  ],
  "cutaways": [                  // b-roll over the finished timeline; the reel's own sound carries on
    {"source": "broll/plates.mov", "at": 3.0, "in": 1.5, "duration": 2.0}
  ],
  "sequences": [                 // PNG frames (a zip or folder with manifest.json) laid over or under the picture,
    {"frames": "lesson_overlay.zip", "z": "over"}    //   placed by source time: they ride trims, slow motion, freezes
  ],                             //   "z": "under" | "over" (the Body Engineer's lesson uses these). One manifest
                                 //   stretch per clip, in order: stretch j's frames show only in clip j (else an error)
  "dim": {"masks": "masks.zip", "level": 0.45, "saturation": 0.3, "feather": 6},
                                 // dim everything but the person, from a person-mask zip (the lesson uses this)

  "clips": [                     // played back to back; omit to use the whole INPUT once
    {
      "source": "other.mov",     // optional; relative to the spec file. Default: INPUT
      "in": 0.5, "out": 7.5,     // trim, in source seconds (out defaults to the end)
      "fit": "fill",             // "fill" = crop to fill the frame (default), "fit" = whole frame on black,
                                 //   "blur" = "fit" over a blurred, darkened copy of the frame
      "zoom": 1.0, "focus_x": 0.5, "focus_y": 0.5,   // fill mode: extra zoom and crop position (0..1)
      "auto_frame": true,        // set zoom/focus from the pose instead (see Auto framing)
      "auto_correct": true,      // level a tilted picture and centre the person (overrides the spec default)
      "tilt": 2.5,               // or level by hand: degrees the picture leans clockwise (- = counter-clockwise)
      "turn": 90,                // turn a sideways picture upright: 90 / 180 / 270 degrees clockwise
      "volume": 1.0, "muted": false,
      "color": "auto",           // or {"exposure":0..±1 stops, "contrast":0.6..1.6, "saturation":0..2,
                                 //     "temperature":-1..1 (warm +), "tint":-1..1 (magenta +)}
      "dead_time": {"mode": "both", "min_gap": 0.6},
                                 // auto-cut dead time: "speech" = cut pauses, "movement" = cut stillness,
                                 // "both" = cut only stretches that are silent AND still (safest)
      "freeze": [{"at": 4.0, "duration": 1.0}],     // hold the frame at source second 4.0 for 1 s
      "pose": ["shoulders", "hips", "spine", "legs", "setup", "head", "plumb", "toe_plumb"],
      "toe_offset": 0.0,         // toe_plumb: shift each line toward the big toe, in foot lengths (- = outward)
      "toe_offset_left": 0.15, "toe_offset_right": 0.1,   // per foot (side of the frame); override toe_offset
      "toe_points": {"left": 0.37, "right": 0.50},       // exact line positions, fraction of source width
      "knee_marker": true,       // dot on each knee (works with or without other lines)

      // ---- parody effects (all optional; see Parody effects) ----
      "parody": "monster_truck", // a preset bundle from brand/<brand>/parody.json; the clip's own fields win
      "audio_fx": "loudspeaker", // voice effect: loudspeaker | trailer | radio | megaphone | robot, or an object:
                                 //   {"preset", "pitch": -4 (semitones), "echo": {"delays_ms": [..], "decays": [..]},
                                 //    "reverb": 0..1, "band": {"low_hz", "high_hz"}, "drive": 0..1,
                                 //    "compress": true, "gain_db": 3, "ranges": [[2.1, 3.0]] (source seconds)}
      "fx_words": ["knees out", "best squat ever"],  // the effect only on these phrases (found in the transcript)
      "speed": 1.5,              // 0.25..4, or a ramp {"from": 1.0, "to": 0.5}; video and audio stay in sync
      "speed_pitch": false,      // true: chipmunk / slow-mo voice (pitch follows speed) instead of keeping pitch
      "hype": {                  // the commercial look
        "grade": "hype",         // "hype" (contrast 1.4, saturation 1.35, warm shadows, vignette) or a color object
        "punch_in": {"zoom": 1.12, "focus_y": 0.4, "step": 0.07, "on": "fx_words"},  // steps up per phrase
        "shake": {"px": 10, "hz": 11, "on": "fx_words", "ms": 350},   // "on": "clip" shakes the whole clip
        "flash": {"ms": 120, "color": "white", "on": "fx_words"}      // "on": "clip" = once, at its start
      },
      "sfx": [{"on": "fx_words", "sound": "boom", "gain_db": -4}, {"at": 1.2, "sound": "whoosh"}],
                                 // this clip's sound effects: "at" in SOURCE seconds, or "on": "fx_words"
      "captions": false,         // no captions for this clip only (the spec's captions setting still applies)

      // ---- voiceover and b-roll (see Voiceover, Cutaways) ----
      "voiceover": {"text": "Watch the left knee.", "offset": 0.2, "fit": "hold"},
                                 // narration from this clip's start; "fit": "hold" freezes its last frame
                                 //   until the line ends (or a list of lines)
      "cutaways": [              // b-roll while this clip's sound carries on; "at" in this clip's SOURCE seconds
        {"source": "demo.mov", "at": 4.0, "in": 0, "duration": 2.5},
        {"source": "demo.mov", "at": 8.0, "duration": 2.0, "mode": "pip",
         "pip": {"corner": "top-left", "width": 0.42, "border": 6, "border_color": "accent"}},
        {"source": "anatomy/squat_front.mov", "at": 11.0, "duration": 3.0, "alpha": true}
      ]
    },
    {                            // a split-screen clip: panes play at once (see Split screen)
      "type": "split",
      "layout": "side_by_side",  // "side_by_side" (2-3 panes), "stacked" (2-3), "grid" (2x2, 2-4 panes)
      "sync": "freeze",          // "freeze" (default): every pane hits its first freeze together | "none"
      "match_scale": true,       // auto-framed panes share one scale, so bodies are the same size
      "divider": 6,              // px at 1080 wide (scales with the frame); 0 = none;
                                 //   or {"width": 6, "color": "#000000"} (color: hex or brand color name)
      "audio": "none",           // "none" (default) or a pane index (0 = first pane) whose sound plays
      "label_always": false,     // true: pane labels stay up for the whole split, not just the freeze
      "panes": [                 // each pane takes the same fields as a clip (no dead_time), plus:
        {"source": "correct.mov", "in": 8.4, "out": 11.4, "freeze": [{"at": 10.4, "duration": 3}],
         "auto_frame": true, "pose": ["legs", "toe_plumb"], "knee_marker": true, "muted": true,
         "toe_points": {"left": 0.357, "right": 0.494},
         "label": "CORRECT",     // short text in the headline style, inside this pane
         "label_color": "accent" // optional: hex or brand color name
        },
        {"source": "cave.mov", "in": 9.0, "out": 12.0, "freeze": [{"at": 11.0, "duration": 3}],
         "auto_frame": true, "pose": ["legs", "toe_plumb"], "knee_marker": true, "muted": true,
         "toe_points": {"left": 0.359, "right": 0.505}, "label": "CAVE"}
      ]
    }
  ],

  "overlays": [                  // branded text, drawn in this order (later ones on top)
    {
      "type": "headline",        // a style from brand.json: header | title | headline | explanation
      "text": "Hips *lead*",     // *word* = accent color, **word** = punch color, \n = line break
      "start": 0.5, "end": 3.0,  // seconds on the finished timeline
      "y": 0.5,                  // optional vertical centre, 0 = top .. 1 = bottom (style default),
                                 //   or "auto" to place it clear of the body (see Text placement)
      "x": 0.5,                  // optional horizontal centre, 0 = left .. 1 = right (default: centred)
      "scale": 1.0,              // optional size multiplier
      "max_h": 0.2,              // optional tallest block, share of frame height: shrinks (to 0.6x) until it fits
      "anim": "slide"            // "slide" (fade + 48 px rise, default) | "fade" | "cut" |
                                 //   "slam" (hard cut in, scales down from 130% with a short shake)
    },
    {"type": "impact", "text": "SUNDAY *SUNDAY*", "start": 0.2, "end": 2.6, "anim": "slam", "y": 0.3}
                                 // "impact": the big commercial headline style (brand.json; falls back to a
                                 //   bigger title when a brand has none)
  ],

  "cover": {                     // optional: also write a cover image (see Cover image). Leave it out for none.
    "from": "frame",             // "frame" (from the reel, default) | "logo" | "image"
    "at": "auto",                // frame covers: seconds on the finished timeline, or "auto"
    "image": "still.jpg",        // image covers: a still, relative to the spec file
    "title": "Knee over *toe*",  // optional; same markup as overlays
    "subtitle": "Correct vs cave",
    "logo": false,               // true: the brand logo in the watermark corner (frame and image covers)
    "output": "cover.jpg"        // default: next to the video, <name>.cover.jpg (.png for PNG)
  }
}
```

Pose lines:
- **Moving:** `shoulders`, `hips`, `spine` (with its angle in degrees), `legs` (hip-knee-ankle with knee markers).
- **Frozen at the clip's first frame:** `setup` (shoulder and hip lines), `head` (head height), `plumb` (one
  vertical line through the body's midline).
- **Big-toe lines:** `toe_plumb` draws one vertical line per foot, from the toe (MediaPipe `foot_index`,
  landmarks 31/32) straight up past hip height, with a short tick at the toe.
  - Front view, a knee tracking over its line is "over the big toe". Inside the line, toward the midline, is
    a cave. Outside is knees out. Inside and outside are worked out per leg, so a mirrored camera doesn't matter.
  - MediaPipe tracks roughly the second toe. `toe_offset` moves each line toward the big toe (toward the body's
    midline) by that fraction of foot length, for example `0.15`. A negative value moves it outward.
  - `toe_offset_left` / `toe_offset_right` set each foot separately and override `toe_offset` for that foot.
  - `"toe_points": {"left": X, "right": Y}` draws the line at exactly that position instead of the tracked toe.
    X and Y are fractions of the **source** frame width (0 = left edge, 1 = right edge), measured on the freeze
    frame. Give one side or both. A foot with a toe point ignores its offsets. The bottom of the line still sits
    at the tracked toe height.
  - **Left and right in these settings mean the side of the frame as you see it**, not the person's left
    and right. So you can measure them straight off a frame, and the camera's mirroring doesn't matter.
  - The toe points are a median over ±4 samples (about ±0.27 s), so the lines stay steady. They're fixed during freeze frames.
  - `"knee_marker": true` adds a dot on each knee (lightly smoothed), so the knee-to-line gap is easy to see.
  - Nothing is labelled automatically. Write "correct", "cave" and so on yourself as overlays.

### Auto framing

`"auto_frame": true` on a clip replaces its `zoom` and `focus_x`/`focus_y`.
- It uses the pose across the whole clip to pick one steady framing, so there's no bouncing between reps. The body
  (head top to soles) fills about 80% of the frame height, centered, which leaves about 10% headroom
  and keeps the feet in frame.
- Zoom is capped so the source is never upscaled more than 1.5×. When the cap applies, a warning is logged and the
  body comes out smaller. 4K footage into a 1080×1920 reel can zoom up to 3×. Into a 2160×3840 reel it can zoom up to 1.5×.
- With no body found, the clip keeps its own framing and a warning is logged.

### Parody effects

For the over-the-top fake-commercial intro (monster-truck rally announcer, infomercial, movie trailer) before a
normal talking head, all in one spec. Every field is optional; a spec without them renders exactly as before.

**Voice: `audio_fx`** on a clip or split pane: a preset name or an object.
- Presets: `"loudspeaker"` (stadium PA announcer: pitch down 4.3 semitones, 180–3,800 Hz band, compressor, slap echo at
  140/290/450 ms), `"trailer"` (deep movie-trailer voice with a hall), `"radio"` (thin AM radio), `"megaphone"`
  (narrow and driven), `"robot"`.
- Object fields: `pitch` (semitones; the clip's length never changes), `echo` (`delays_ms`, `decays`), `reverb` (0..1),
  `band` (`low_hz`, `high_hz`), `drive` (0..1, light saturation), `compress` (true), `gain_db`. With `"preset"` too,
  the object's fields override the preset's.
- Pitch uses ffmpeg's `rubberband` filter when the ffmpeg build has it (Homebrew's does), else `asetrate` + `atempo`
  (same pitch and length, a little grainier; the pip-bundled ffmpeg the cloud may use). `reel-engine doctor` says which.
- Every effect ends in a limiter, and each piece of the clip's sound is cut or padded to exactly its picture length,
  so an echo tail never pushes the clips out of sync.

**Only some words:** `"ranges": [[2.1, 3.0], [5.5, 6.5]]` in the object (source seconds), or `"fx_words": ["knees
out", "best squat ever"]` on the clip. `fx_words` are found in the clip's speech-to-text transcript (the same cached
whisper transcript captions use): every time the phrase is said, the effect fades in 30 ms before it and out 30 ms
after. A near-miss on longer words is accepted (whisper hearing "squad" for "squat"); the log shows what was heard, and
a phrase that isn't found is a warning, not an error.

**Speed:** `"speed": 1.5` (0.25 to 4) or a ramp `{"from": 1.0, "to": 0.5}` (linear across the clip's source time).
- The picture is retimed with `setpts`; the sound with `atempo` (chained past 0.5..2), keeping its pitch, or with
  `"speed_pitch": true` the pitch follows the speed (chipmunk / slow-mo voice). A ramp's sound changes rate every 0.25 s.
- Clip `in` / `out`, freeze `at`, `fx_words`, `ranges` and dead time stay in source seconds. The clip's length on the
  finished timeline is worked out after speed, so overlays (finished-timeline seconds), captions, pose lines and cover
  timing all line up. Freeze frames hold for their own `duration` regardless of speed.
- Speed works on clips, not split panes.

**Hype look: `"hype"`** on a clip.
- `grade`: `"hype"` (contrast 1.4, saturation 1.35, slightly warm shadows, vignette) or a color object like the clip's
  `color`. It replaces the clip's own `color`.
- `punch_in`: `zoom` (extra zoom on top of the clip's framing, including auto framing) and `focus_y`. With `"step"` and
  `"on": "fx_words"` it zooms in a further step at each phrase. The 1.5× upscale cap still applies; steps are trimmed
  to fit it, with a warning.
- `shake`: `px` (amplitude at 1080 wide), `hz`; for the whole clip, or `"on": "fx_words"` for `ms` after each phrase.
- `flash`: `ms`, `color`. White fades out; any other colour is a hard flash. At the clip's start, or each phrase.

**Sound effects: `"sfx"`.** At the top level, `"at"` is in finished-timeline seconds; on a clip, in that clip's source
seconds. `"sound"` is a built-in (`"boom"`, `"riser"`, `"whoosh"`, `"air_horn_synth"`, synthesized, so no licences) or
`"file"` is your own sound. `gain_db` defaults to -6 (under the voice). `"on": "fx_words"` drops one at the start of
every effected phrase; top-level `"sfx_on": "fx_words"` is the shorthand for a boom on each.
- With any effect in a spec, loudness is set in two passes (measure the finished mix, then apply it exactly), because
  booms and echoes throw off one-pass loudnorm. It lands within a few tenths of -14 LUFS. Specs without effects keep
  the one-pass filter and render exactly as before.

**Captions off for one clip:** `"captions": false` on a clip, so the intro can carry big headline text without
duplicate captions; the talking head after it still gets captions.

**Impact text:** `"type": "impact"` is a big commercial headline style, and `"anim": "slam"` cuts it in at 130% and
scales it down over 6 frames with a little shake. Any overlay can also take `"x"` (0..1 horizontal centre).

**Presets: `"parody": "monster_truck"`** on a clip adds the preset's fields from `brand/<brand>/parody.json`; anything
the clip sets itself wins (inside `hype`, field by field). Add `"infomercial"`, `"trailer"` and so on to that file
without code changes. `monster_truck` is: loudspeaker voice, hype grade, punch-in steps, a white flash, a short shake
and a boom on every phrase, and captions off for the clip.

**`--dry-run`** adds `speed` (each clip's speed, source and output seconds, and its segments), `audio_fx` (the filter
chain, pitch engine, ranges and the `fx_words` found), `hype`, and `sfx` (every sound effect's time, sound and gain).

#### Worked example: a monster-truck intro, then the talking head

[`examples/monster_truck.json`](examples/monster_truck.json):
```json
{
  "captions": true,
  "clips": [
    {"source": "intro.mov", "in": 0, "out": 7.5, "parody": "monster_truck",
     "fx_words": ["Sunday", "knees out", "best squat ever"], "speed": {"from": 1.0, "to": 0.8}},
    {"source": "talking-head.mov", "in": 1.2, "out": 25}
  ],
  "overlays": [
    {"type": "impact", "text": "SUNDAY *SUNDAY*", "start": 0.2, "end": 2.6, "anim": "slam", "y": 0.3},
    {"type": "impact", "text": "KNEES **OUT**", "start": 4.6, "end": 6.0, "anim": "slam", "y": 0.3}
  ],
  "sfx": [{"at": 0.0, "sound": "riser", "gain_db": -10}]
}
```
- Clip 1 gets the loudspeaker voice on just the three phrases, a boom, flash and punch-in step on each, the hype grade,
  a slow-down from full speed to 0.8×, and no captions. Its 7.5 source seconds become about 8.4 s.
- Clip 2 is the plain talking head with captions; it starts where clip 1 ends on the finished timeline.
- Overlay times are finished-timeline seconds (check them with `--dry-run`, which prints each clip's output length).
- Compared with before, there's no pre-processing with raw ffmpeg, no second reel and no re-concatenation.

Tests: `python -m unittest discover tests` runs the fast unit tests. `REEL_ENGINE_E2E=1 python -m unittest
tests.test_parody_e2e` renders this kind of two-clip spec from generated sample speech (macOS `say` or `espeak-ng`;
set `REEL_ENGINE_SAMPLE_VIDEO` to put it over real footage) and checks the total duration, picture/sound sync within a
frame at each clip boundary and after the speed ramp, -14 LUFS, and that the intro has no captions.

### Voiceover

Narration in your own cloned voice over demo and b-roll footage, or over a talking head.

**Setting up your voice (once):**
1. Clone your voice in ElevenLabs. Professional Voice Cloning (Creator plan and up) gives the closest match and
   verifies that the voice is yours. Record clean, consistent speech in the room and mic you usually use.
2. Put the API key in the environment where the engine runs, never in a spec or the repo:
   `export ELEVENLABS_API_KEY=...` on your Mac, and the same variable in the cloud automation's environment.
3. `reel-engine voice list` shows your account's voices and IDs. Add yours to the brand:
   `reel-engine voice add josh --voice-id <ID>` (optional `--model`, `--settings '{"stability": 0.5,
   "similarity_boost": 0.8}'`). This writes `assets/brand/iron-gang/voices.json`; the first voice you add becomes
   the default. Commit that file so the cloud has it: a voice ID is useless without your API key.
4. `reel-engine voice say josh "Knees track over the big toe." -o test.wav` to hear it.

The brand also has a `"draft"` voice (the computer's own text-to-speech: macOS `say`, or `espeak-ng` on Linux) for
trying out timing for free. A spec can also list voices inline with `"voices": {...}`, in the same shape as voices.json.

**Ready-made recordings:** a line can be an audio file instead of generated speech:
`{"file": "vo/knees.mp3", "text": "Knees track over the big toe.", "at": 12.0}`. Use it for a voiceover made in
Artlist's toolkit (its ElevenLabs, MiniMax or Cartesia voices, or a voice cloned there), an export from the
ElevenLabs website, or a line you recorded yourself.
- `file` is relative to the spec file; any audio ffmpeg reads (MP3, WAV, M4A, AIFF...). Its own length is used.
- `text` is optional but recommended: captions then show your script word for word, timed from a transcription
  of the recording. Without `text`, captions show what the transcription hears.
- Everything else works the same: `at` / `clip` / `offset`, `gain_db`, `duck_db`, `captions`, `"fit": "hold"`.
  No voice or API key is needed.
- `--dry-run` shows it as `"audio": "file vo/knees.mp3"`.

**In a spec:** `"voiceover"` at the top level (`"at"`: finished-timeline seconds, or `"clip": n` and `"offset"`), or on
a clip (from that clip's start, plus `"offset"`).
- `text` is what's said, and exactly what the captions show.
- `voice` (default: the spec's `"voice"`, else the brand default), `gain_db`.
- `duck_db` (default -15): the reel's own sound is lowered this much while the line plays, with 150 ms ramps.
  `null` leaves it alone. The talking head's own speech isn't captioned while a voiceover line plays.
- `captions` (default true): the line is captioned when the spec has captions on, timed word by word: from
  ElevenLabs' own timing, or for draft voices from a transcription of the line, keeping your script's spelling.
- `"fit": "hold"` (on a clip, or with `"clip": n`): if the line runs past the clip's end, the clip's last frame
  holds until the line has finished (plus 0.3 s), and everything after moves later. Without it, a line that runs
  past the end of the reel is cut off with a warning.

**Cost and caching:** every line is generated once and cached by voice and text (`~/.cache/reel-engine/tts`), so
re-renders, retries and the cloud's repeated runs don't pay again; only new or changed lines cost credits.
`--dry-run` never calls ElevenLabs: a line that isn't cached yet gets an estimated length (marked as such).

`--dry-run` lists each line under `voiceover`: start, length, voice, text, duck, captions, whether its audio is
cached / generated / estimated, and `held_clip_seconds` when it extended a clip.

### Cutaways (b-roll)

`"cutaways"` show other footage over the reel while the reel's own sound carries on: the usual "talking head → cut to
the demo → back to you", or a picture-in-picture beside you.
- On a clip, `"at"` is in that clip's source seconds (so it stays put if the clip's trim or speed changes); at the top
  level, in finished-timeline seconds. `in` is where the b-roll starts; `duration` defaults to the rest of the b-roll
  (never past the clip or reel).
- `mode`: `"full"` (default; fills the frame, with `zoom` / `focus_x` / `focus_y` like a clip) or `"pip"`
  (`pip`: `corner` top-left (default) / top-right / bottom-left / bottom-right / center, `width` 0..1 of the frame,
  `margin`, `border` px at 1080 wide (default 6), `border_color`). Picture-in-picture stays inside the app safe zones.
- `alpha: true` for transparent renders (3D anatomy, motion graphics): ProRes 4444 `.mov` or VP9 `.webm` with
  alpha. The whole render fits the frame (or the pip box) and the reel shows through the transparent parts.
- `backdrop` (transparent cutaways only): `"dim"` blurs and darkens the reel inside the cutaway's box while it shows,
  `"dark"` lays a near-black panel there. Use one whenever the figure must read over busy footage (a 3D model over the
  gym); leave it out to keep the reel sharp behind a small overlay.
- `fade` (default 0.12 s), and `volume` (default 0: picture only) to mix the b-roll's own sound in.
- Cutaways sit above pose lines and below text and captions. Auto-placed text still keeps clear of the person in
  the reel underneath, not of the b-roll.

`--dry-run` lists them under `cutaways` with their time, source, mode, box and transparency.

**3D anatomy:** [Anatomy Studio](tools/anatomy-studio/README.md) (in this repo) is a browser tool that shows how foot
pressure and hip control change the knee, the force line and the muscles in a squat or single-leg squat, and (Upper
region) how shoulder blades, shoulder rotation and the elbow share a bar hold, an overhead reach or a push-up, side by
side with the ideal if you like. The Full region shows the whole body together, starting with a shoulder-elevated hip
extension (ribs and pelvis stacked vs the low back arching), and a kettlebell deadlift (legs pushing the floor away vs
shrugging or yanking back and leaning at lockout) and standing posture (ribs stacked over the pelvis vs ribs flared
and the pelvis tipped forward) and a half kneeling rotation (hips held still vs turning with the shoulders). It exports transparent frames; `reel-engine alpha-clip frames.zip -o anatomy/x.mov` makes
the clip.

**AI b-roll:** clips made with ElevenLabs Image & Video (Veo, Sora, Kling...) or anything else are just video files:
use them as cutaways. They're good for atmosphere (chalk, plates, the gym at dawn); film technique yourself, since
AI video gets joint positions wrong.

#### Worked example: a demo clip with your voice, b-roll and an anatomy render

[`examples/voiceover_broll.json`](examples/voiceover_broll.json):
```json
{
  "captions": true,
  "voice": "josh",
  "clips": [
    {"source": "talking-head.mov", "in": 0.8, "out": 22,
     "cutaways": [
       {"source": "squat-demo.mov", "at": 6.0, "in": 3.0, "duration": 3.5},
       {"source": "squat-side.mov", "at": 12.5, "in": 1.0, "duration": 3.0, "mode": "pip"},
       {"source": "anatomy/squat_front.mov", "at": 17.0, "duration": 3.0, "alpha": true}
     ]},
    {"source": "broll/plates.mov", "in": 0, "out": 3, "muted": true,
     "voiceover": {"text": "Load it up. Same knee path, every rep.", "offset": 0.2, "fit": "hold"}}
  ]
}
```

### Cover image

A reel can come with a cover image (thumbnail) for Instagram / YouTube Shorts / TikTok. Nothing is made unless the
spec asks: add `"cover"` to a render spec to get `<name>.cover.jpg` next to the video, or run
`reel-engine cover SPEC.json -o cover.jpg` to make only the cover. `"cover": true` gives a plain frame cover.

**Where the picture comes from** (`"from"`):
- `"frame"` (default): a frame of the finished reel.
  - `"at": "auto"` picks the moment: the first freeze frame (just after any pane labels slide in), the freeze of a
    split, else the sharpest frame with the whole body visible, preferring the bottom of a rep. Or give seconds on
    the finished timeline.
  - `"show"` picks what of the reel is drawn on it: `"lines"` (pose lines, toe lines, knee markers) and `"labels"`
    (split-pane labels) by default; add `"overlays"` (the reel's text and header) or `"captions"` if you want them.
    The watermark and end card never are; use `"logo": true` for a corner logo.
- `"logo"`: the brand logo, centred, on the brand's `canvas` colour, or with `"background": "frame"` over a
  blurred, darkened frame of the reel (`"at"` picks it).
- `"image"`: your own still, `"image": "still.jpg"` (relative to the spec file), scaled to fill the cover size and
  cropped at `"focus_x"` / `"focus_y"` (0..1, centre by default). Phone photos are turned upright from their EXIF.

**Title and subtitle** (both optional): `"title"` in the brand's `title` style, `"subtitle"` under it in the
`header` style. Change them with `"title_style"` / `"subtitle_style"` (any brand style), size with `"title_scale"` /
`"subtitle_scale"`, or pin the pair's centre with `"title_y"` (0..1).
- **Inside what every app shows:** text stays within the middle 3:4 of a vertical cover (the Instagram profile
  grid crops covers to it: 240 px top and bottom at 1920 high) and above the 420 px bottom caption block.
- **Clear of the person:** above the head first, 3% clear. On a frame cover the cover is planned like the reel's
  own auto text: auto-framed clips and split panes zoom out (feet kept in place) to make room above the head, and
  the title keeps clear of pane labels. If it still doesn't fit, it tries the title at 90% and 80% size, then just
  below the chin, then below the feet. A logo cover puts the text under the logo.
- The cover is made in its own pass, so any zoom-out for the title changes only the cover, never the video.
- The log says where the text went, for example `cover: frame at 2.30 s; text above the head -> out/reel.cover.jpg`.

**Size and file:** the cover is the reel's size (1080×1920 by default, 2160×3840 for 4K). JPEG at quality 92 by
default (`"quality"`), or PNG when the output ends in `.png`. `--dry-run` prints the cover plan (`"cover"`: source,
moment, output).

Examples:
```jsonc
"cover": {"title": "Knee over *toe*", "subtitle": "Correct vs cave"}                  // frame of the reel
"cover": {"from": "logo", "title": "Squat *week*", "subtitle": "Knee tracking"}       // logo on black
"cover": {"from": "logo", "background": "frame", "title": "Knee *tracking*"}          // logo on a blurred frame
"cover": {"from": "image", "image": "still.jpg", "title": "Explosive *step up*", "logo": true}
```

### Auto correct

`"auto_correct": true` (for the whole spec, or on a clip or split pane) fixes footage that comes in tilted,
sideways or off-center. It's off by default, so existing specs render as before.

- **Level (camera tilt):** the engine finds straight near-vertical edges in the scene (door frames, racks, pillars,
  box edges), ignores the person, and works out where those edges meet. That gives the camera's lean even when
  the camera points up or down, where vertical edges lean in toward each other. The picture is turned back
  by that amount, measured on 5 frames across the clip.
  - It only levels when the frames agree (within 0.6°) and enough edges line up. Leans under 0.5° are left alone,
    and anything over 20° is treated as a misreading. Each case is logged, for example
    `clip 1: levelled: the picture leaned 2.1 deg clockwise` or `clip 1: level not changed (not enough straight vertical edges in the scene)`.
  - Levelling never shows empty corners: the crop zooms in just enough to hide them (often not at all when
    the clip is already zoomed, such as with `auto_frame`).
  - Set `"tilt"` by hand to override it (degrees the picture leans clockwise; negative for counter-clockwise).
  - Footage with few straight edges (outdoors, plain walls) isn't levelled.
- **Centre:** the person's middle (median over the clip) is moved to the middle of the frame. If the source has no
  room to pan, it zooms in up to 1.5× (never past the 1.5× upscale cap). The log says how far off it was and
  where it ended. Centring is skipped when the clip sets `focus_x` / `focus_y`, uses `auto_frame` (which
  centres anyway) or `"fit": "fit"`. A clip with its own `zoom` keeps that zoom and only pans.
- **Sideways or upside-down pictures:** files with a rotation flag were always shown upright. For a picture that
  is stored sideways, auto_correct checks which quarter turn makes the person stand upright. It **warns** rather
  than turning it, because a plank or a bridge filmed the right way up looks the same to it. Use `"turn": 90`
  (or 180 / 270, degrees clockwise) on the clip, or `"auto_correct": {"rotate": true}` to let it turn by itself.
- Pick parts: `{"level": true, "center": false, "rotate": false}`. Missing parts default to level and centre on,
  rotate warn.
- Pose lines, auto framing and text placement all use the corrected picture. `toe_points` are still measured on
  the stored picture (as you see the file) and are moved with the levelling automatically. On a clip with
  `"turn"`, measure them on the turned picture.
- `--dry-run` adds a `correction` entry to that clip or pane under `framing`: `turn`, `tilt`, what was applied, and
  the `effective_zoom` after any corner zoom.
- `reel-engine reps` reads the stored picture, so for a sideways file its hip heights mean nothing; levelling
  doesn't affect it.

### Split screen

A clip with `"type": "split"` shows 2–4 clips at once, so the viewer sees the knee-to-toe-line difference at the
same moment in every pane. It sits in `clips` like any other clip, for example split screen → a full-screen drill
clip → the end card. [`examples/split.json`](examples/split.json) is Test A below as a ready spec.

- **Layouts:** `side_by_side` puts 2 or 3 tall panes across the frame (two panes in 1080×1920 are 536 and 538 px
  wide), `stacked` puts 2 or 3 wide panes top to bottom, and `grid` is 2×2 (an empty cell is brand black). Panes are
  separated by the divider. Sizes and positions are kept to even pixels, so a divider rounds to an even width.
- **Panes** take the same fields as a clip: `source`, `in`, `out`, `zoom`, `focus_x`, `focus_y`, `auto_frame`,
  `auto_correct`, `tilt`, `turn`, `color`, `volume`, `muted`, `freeze`, `pose`, `toe_points`, `toe_offset` /
  `toe_offset_left` / `toe_offset_right`, `knee_marker`. `dead_time` isn't used in panes.
- **Sync** (`"sync": "freeze"`, the default): every pane needs a freeze, and each pane's **first** freeze lines up
  at the same moment on the finished timeline. The run-in before the freeze is the shortest pane's run-in; panes
  with a longer run-in are trimmed at the start, so all panes start together. The freezes hold together for the
  longest freeze duration given. After the freeze each pane plays on, and a pane that ends sooner **holds its last
  frame** (never black). The split lasts as long as its longest pane. With `"sync": "none"` each pane simply
  plays its own `in`→`out` with its own freezes, from the same start.
- **Framing:** each pane is framed for its own box. `auto_frame` fits the whole body, hands included, into the pane:
  about 80% of the pane height, narrower if the body's width sets the limit (common in three tall panes). Feet stay
  in frame, and the 1.5× upscale cap applies. With `match_scale` (default `true`), every auto-framed pane uses the
  same source-to-screen scale, the smallest any pane needs, so clips filmed from the same camera spot show bodies
  the same size. Each pane is still centred on its own body.
- **Pose lines** draw inside their pane only, at the frame's line widths. `toe_points` are still fractions of the
  **source** frame width, measured on that pane's freeze frame, exactly as for a normal clip.
- **Labels:** a pane's `label` is drawn in the brand's headline style, centred in its pane and placed the way
  `"y": "auto"` is: above the head (3% clear), then below the feet. It's shown only while that pane is frozen,
  unless `"label_always": true` is set on the split or on the pane. Labels that sit above heads in one row line up
  at one height. A label is scaled down (to 60% at most) to fit the pane on one line, and wraps after that.
  - If a centred body leaves too little room under the top safe zone, the body is moved down in its pane first
    (feet stay at least 3% above the pane's bottom edge), if that alone makes room.
  - In a wide pane (`stacked`, `grid`) with no room above the head or below the feet, the label goes **beside** the
    head, on the side with more room.
  - Otherwise the auto-framed panes zoom out, as for full-screen text. With `match_scale` all of the split's
    auto-framed panes zoom out together, so the sizes stay matched. The last resort is least overlap, with a warning.
  - Labels keep clear of captions and other text on screen at the same time.
- **Overlays** still span the full frame and use the finished timeline. During a split, `"y": "auto"` avoids the
  bodies in **all** panes. With stacked or grid panes there's usually no free band across the whole frame, so give
  overlays a fixed `y` there, or use pane labels.
- **Audio:** none by default. `"audio": 1` plays the second pane's sound (respecting its `muted` / `volume`).
  Captions are off during a split unless the pane with audio has speech; then they come from that pane.
- **Divider:** `6` px by default, scaled with the frame (12 px at 2160 wide), in the brand's `dark` color, or its
  `canvas` color (black for Iron Gang) if there's no `dark`. `0` turns it off.
- `--dry-run` lists each split under `framing` with `type: "split"` and, per pane, its `box` in the frame, final
  `zoom` and `focus`, the visible source `crop` in source pixels, `in`/`out` after trimming, `trimmed_start`,
  `freeze_at` (source seconds), `freeze_on_timeline`, `freeze_hold` and `holds_last_frame`. Labels are listed under
  `placements` with their pane and `y` (and `x` when placed beside the head).
- Use `reel-engine reps` on each source to pick each pane's freeze `at`.

Stacked panes from vertical footage are wide and short, so a filled pane shows the source's full width and the
bodies come out smaller than side by side. Side by side is the better layout for front-view knee comparisons.

### Text placement

`"y": "auto"` on an overlay, or in `captions`, uses the pose during that text's time on screen.
- **The whole body counts as occupied:** from the top of the head down to the feet, shoulder to shoulder, with arms
  and hands included (hands are estimated past the wrists). Any of that is occupied whenever it appears during the
  text's time on screen, for example arms swinging overhead.
  - The head top is measured from the ears: 1.6 ear-widths above them. On the test clips, with a cap on, that lands
    8–30 px above the real top of the head. Auto framing still uses its own looser head estimate, so framing
    doesn't change.
- **Order it tries:** first **above the head**, then **below the feet**. Text never goes over the torso by choice.
  (Captions follow their own rule, below.)
- **Where above the head:** at the **bottom** of the free band, sitting just above the head with a **3%** margin
  (58 px at 1920 high). Below the feet, text is centered in the band.
- **Safe zones:** in vertical video it also stays out of the app safe zones (top 210 px = 10.9% and bottom 420 px =
  21.9% of 1920, the same as the web app). Other sizes use 6% at the top and 10% at the bottom.
- **Margins:** every render with auto text logs the margins it uses, for example
  `text placement margins: top safe zone 210 px (10.9%), bottom safe zone 420 px (21.9%), head margin 58 px (3.0%), text spacing 29 px (1.5%)`.
  Text spacing is the gap kept between two pieces of text, and between text and the feet. The slide-in's 48 px rise happens inside the
  head margin, so it isn't reserved separately.
- **Other text:** it keeps clear of the header and any other text on screen at the same time.
- **Zooming out to make room:** if a text finds no free band at all, and it's on screen during a clip with
  `"auto_frame": true`, that clip zooms out (down to 1.0×) to open space above the head. Every text is placed
  again at each step. The search narrows to within 0.0005× of the **least** zoom-out that fits, so the band above
  the head is just the text plus its margin.
  - The feet stay where they were in the frame, so the extra room opens up above the head.
  - A clip has one steady zoom, so when several texts need room, the one that needs the most decides it. The
    others still sit just above the head, with any spare room above them.
  - The zoom it settles on is logged, for example `clip 1: zoomed out 2.146x -> 2.097x so 'Knee over the *big toe*' (1.5-4.5 s) has a clear band`.
  - If even 1.0× doesn't help, the clip's framing is left unchanged and the next fallback applies.
  - Text that already fits above the head or below the feet never changes the framing.
- **Captions use ONE steady height per clip.** With `"y": "auto"`, all of a clip's captions are placed together and
  stay at the same height for that whole clip (each clip in the timeline, and each split, gets its own):
  1. **Above the head, if every caption fits there.** Their bottom edges line up 3% above the highest the head
     reaches during any of them. A two-line caption grows upward, away from the head.
  2. **Otherwise just below the chin.** Their top edges line up 1.5% under the chin, so a two-line caption grows
     downward. On a talking head that's about 0.7 of the frame height. The chin is the median over the clip,
     estimated as 0.55 ear-widths below the nose (front view). During a split, the chin comes from the pane whose
     audio plays. With no face found, captions are centred at 0.7.
  - Below the feet isn't used for captions.
  - Before falling back below the chin, an auto-framed clip still zooms out to try to make room above the head,
    as for other text.
  - Other text (overlays, the header) is kept clear. If something is in the way, the whole clip's captions move
    together to the nearest clear height.
  - It's logged once per clip, for example
    `WARNING: no free band above the head for captions in clip 1 at 0.1-6.7 s; placed all 8 just below the chin (top edge at 0.541)`.
  - `--dry-run` lists each clip's caption band under `placements`, for example
    `{"captions": 1, "count": 8, "band": "below the chin", "top_edge": 0.5413}`.
- **Captions never sit in the bottom 20%** of a vertical frame: with `"y": "auto"`, a caption's bottom edge stays
  at or above 80% of the height. The app safe zone (21.9%) already keeps them higher than that.
- **Fallbacks (other text):** if nothing is clear even after zooming out, it takes the spot with the least overlap and logs
  a warning. Covering the face or other text counts 10 times as bad as covering the rest of the body, so text
  ends up on the body below the face rather than stacked on other text. With no pose data (no body, or no pose model)
  it uses the style's default y.
- `--dry-run` prints the chosen positions under `placements`, the captions' `y`, and each clip's final
  zoom under `framing`.

### Background music

```jsonc
"music": {
  "file": "track.mp3",   // relative to the spec file; use only tracks you hold a commercial licence for
  "volume": 0.15,        // 0 to 2. 0.10 to 0.15 under talking, 0.3 to 0.5 under muted demo clips
  "start": 0,            // seconds into the track to start (skip a slow intro)
  "fade_in": 0.5,
  "fade_out": 1.5        // ends on the last frame of the end card
}
```

A plain string (`"music": "track.mp3"`) uses those defaults. The track runs under the main reel and the end card,
loops if it is shorter than the reel, and is mixed in before loudness normalisation, so the finished file still lands at
-14 LUFS. Covers and still frames ignore it.

### Finding reps

```bash
reel-engine reps "W01 Squat Knee Cave In.mov" --in 8 --out 14
```
```json
{"source": "...", "range": [8, 14], "fps": 15,
 "reps": [{"index": 1, "bottom": 10.533, "hold": [10.533, 12.133], "lowest": 11.933,
           "start": 7.733, "end": 13.467, "depth": 0.98, "confidence": 0.96}]}
```
- `bottom`: the source time the hips first reach their lowest position. **Use this for the freeze frame.**
- `hold`: the span the hips stay at the bottom. Pause squats hold there for 1–2 s.
- `lowest`: the single deepest sample. It's noisy inside a hold.
- `start` / `end`: when the descent begins and the ascent finishes.
- `depth`: this rep's hip drop relative to the deepest rep (0–1).
- `confidence` (0–1): hip visibility × how clearly the rep stands out × whether the whole rep is in the clip.

Reps are judged across the whole clip, then filtered to those whose bottom falls in `--in`/`--out`.
Someone walking into or out of frame is ignored. The pose analysis is cached, so a render of the same file
afterwards doesn't track again.

## Example

[`examples/split.json`](examples/split.json): correct vs cave side by side, frozen together at the bottom, then a
full-screen drill clip (sources are relative to the spec file, so copy the clips next to it or edit the paths).

[`examples/example.json`](examples/example.json) uses every feature on one clip:
- the header, auto color and captions
- dead-time cutting
- pose lines and a 1-second freeze frame
- two overlays

```bash
reel-engine render my-clip.mov examples/example.json -o out/reel.mp4
```

To check the setup without your own footage, this script makes an 8-second test pattern and renders
the example over it. It has no person and no speech, so the pose lines and captions stay empty.

```bash
./examples/run_example.sh     # -> out/example.mp4
```

Speed: a 10-second reel with captions and pose lines took about 20 s on an Apple-silicon Mac. Expect
it to be slower on a CPU-only Linux container. The cache makes re-renders of the same clips faster.
Pose tracking of a 48-second 4K/60 clip took about 25 s. A 7.5-second 2160×3840 render took about 45 s.

### 4K for YouTube

`"size": "2160x3840"` (vertical) and `"3840x2160"` (landscape) render at 30 fps from 4K/60 iPhone footage.
- Text, lines and the watermark scale with the frame.
- `"crf": 16` gives about 25 Mbps on vertical gym footage, which is a good upload master. The default of 18 is lighter.
- For landscape from vertical footage, use `"fit": "fit"`, which centers the clip with black side bars. `"fill"`
  crops the middle third of the frame instead.

## Tests

```bash
python -m unittest discover tests      # unit tests; no video or models needed
REEL_ENGINE_E2E=1 python -m unittest tests.test_parody_e2e tests.test_voiceover_e2e   # real renders, measured
```

GitHub runs the unit tests and the Anatomy Studio model tests (`node --import ./tests/anatomy/register.mjs --test
tests/anatomy/*.test.mjs`) on every pull request and every push to main
([`.github/workflows/tests.yml`](.github/workflows/tests.yml)). The end-to-end renders run only on your Mac.

## How it works

| Step | Tool |
|---|---|
| Probe, trim, frame, grade, concat, overlay, encode (H.264 CRF 18 / AAC 192k, 30 fps) | ffmpeg (from PATH or the `imageio-ffmpeg` static build) |
| Speech to text with word timing (DTW) | whisper.cpp through `pywhispercpp`, model `ggml-small.en.bin` |
| Pose landmarks at 15 samples/s | MediaPipe Tasks `PoseLandmarker` (`pose_landmarker_full.task`) |
| Text, captions and pose lines drawn as transparent PNGs | Pillow, a port of Reel Studio's canvas renderer |
| Dead time | ffmpeg `silencedetect` plus frame-difference motion (`tblend` + `signalstats`) |
| Auto color | gray-world white balance, mid-gray exposure, 2–98 % contrast stretch |
| Auto correct (level) | OpenCV line segment detector (OpenCV comes with mediapipe), vanishing point by RANSAC, ffmpeg `rotate` |
| Voiceover | ElevenLabs text-to-speech with character timing (your cloned voice; standard-library HTTP, cached), or the system voice; ffmpeg `volume` ducking + `amix` |
| Cutaways | ffmpeg `overlay` of fill-cropped, picture-in-picture or transparent (ProRes 4444 / VP9 alpha) clips |
| Parody effects | ffmpeg `rubberband` or `asetrate`+`atempo` (pitch), `aecho`, `acompressor`, `asoftclip`, `afftfilt`, `setpts`/`atempo` (speed), `zoompan`/`eq`/`vignette` (hype), `aevalsrc` (sound effects), two-pass `loudnorm` |

Same math as the web app: the frame/crop, color matrix, caption chunking (3 words / 18
characters, breaks at pauses and sentence ends), overlay motion and the −14 LUFS loudness target.

## Body Engineer

`reel-engine review` reads a phone video of a goblet squat set (reps, the client's own segment lengths and scale, the
reads that matter, a suggested pattern) and writes a session folder. The Body Engineer page in
[tools/body-engineer](tools/body-engineer/README.md) opens that session next to the video, draws the skeleton and a fitted,
camera-matched Ideal over it, and exports the overlay frames that `review --compose` lays on the video, and Ideal-only
alpha frames for a reel (`alpha-clip`, `"alpha": true`). `reel-engine lesson` plans a 45 to 60 s teaching video from the review (the worst rep in slow motion, freezes on the reads that failed, a verdict card), the page exports the lesson's Ideal frames, and `lesson --overlay` composes the video. It is a teaching tool, not a measurement. How to film, every flag,
the page's controls and the file formats are in the tool's README.

## Not included (web app only)

- Interactive preview, dragging text into place, and the timeline UI. The spec replaces these.
- "Build from plan": reading a pasted plan and choosing the busiest stretch of each clip. Do that in your
  own code, then write the spec with `in`/`out` and `overlays`.
- Editing caption words by hand. Use `transcribe`, fix the words, and add them as `overlays`, or keep captions on.
- "Write with AI" (Anthropic API). Not used.
- Media library, projects, uploads, sign-in and Cloud Run. Not needed.

## Licenses

- Code: private, Iron Gang Fitness.
- Dependencies:
  - Pillow (HPND), numpy (BSD), pywhispercpp (MIT), mediapipe (Apache-2.0)
  - imageio-ffmpeg (BSD-2; its bundled ffmpeg binary is GPL because it includes x264, which is fine for running it)
- Models: whisper `small.en` weights (MIT, OpenAI; ggml conversion MIT) and MediaPipe Pose Landmarker (Apache-2.0).
- Fonts: Big Shoulders Display (SIL Open Font License 1.1). Commercial use in videos is allowed. Keep
  the OFL text with the font files, and don't sell the fonts on their own.
- Logo and end card: Iron Gang Fitness brand assets.

## Changes

See [CHANGELOG.md](CHANGELOG.md). Latest: **1.25.0** (unreleased) adds a half kneeling rotation to Full (week 8), and **1.24.0** standing posture (week 9). **1.17.0** (unreleased) puts the Human Body Engineer on the phone
(`tools/engineer`: film a set, track it, break it down, save the video), and **1.16.0** (unreleased) adds the Human Body
Engineer itself (`reel-engine review`, `reel-engine lesson` and the page in `tools/body-engineer`) and a Goblet position
in Anatomy Studio. 1.15.1 has the weekly anatomy build read the content runs' near misses, 1.15.0 added the kettlebell
deadlift to Full (week 8), 1.14.0 the dumbbell skull crusher to Upper (week 7). 1.12.2 runs the tests on GitHub for every
pull request. 1.12.1 made the weekly task read its instructions from main, and 1.12.0 joined background music
(`"music"` in the spec) with the Anatomy Studio line. 1.11.0 added the single-leg stance, 1.10.0 a Full-body region
(hip extension) and a weekly build task, 1.9.0 the upper body, and 1.8.0 Anatomy Studio itself and `reel-engine alpha-clip`.
