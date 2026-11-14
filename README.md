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
pip install -e .                     # adds the `reel-engine` command
```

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
| `reel-engine transcribe INPUT` | Prints word timings as JSON (`[{"w","s","e"}]`, in seconds), useful for timing overlays. |
| `reel-engine reps INPUT [--in S --out S]` | Finds the bottom of each squat rep and prints JSON, used to place freeze frames. See [Finding reps](#finding-reps). |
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
  "watermark": true,             // logo in the corner (brand setting by default)
  "endcard": true,               // append the brand end card
  "loudnorm": true,              // normalise loudness to -14 LUFS
  "crf": 18, "preset": "medium", // x264 quality (0-51, lower = better; 18 default, 16 for 4K masters) / speed

  "clips": [                     // played back to back; omit to use the whole INPUT once
    {
      "source": "other.mov",     // optional; relative to the spec file. Default: INPUT
      "in": 0.5, "out": 7.5,     // trim, in source seconds (out defaults to the end)
      "fit": "fill",             // "fill" = crop to fill the frame (default), "fit" = whole frame on black
      "zoom": 1.0, "focus_x": 0.5, "focus_y": 0.5,   // fill mode: extra zoom and crop position (0..1)
      "auto_frame": true,        // set zoom/focus from the pose instead (see Auto framing)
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
      "knee_marker": true        // dot on each knee (works with or without other lines)
    }
  ],

  "overlays": [                  // branded text, drawn in this order (later ones on top)
    {
      "type": "headline",        // a style from brand.json: header | title | headline | explanation
      "text": "Hips *lead*",     // *word* = accent color, **word** = punch color, \n = line break
      "start": 0.5, "end": 3.0,  // seconds on the finished timeline
      "y": 0.5,                  // optional vertical centre, 0 = top .. 1 = bottom (style default),
                                 //   or "auto" to place it clear of the body (see Text placement)
      "scale": 1.0,              // optional size multiplier
      "anim": "slide"            // "slide" (fade + 48 px rise, default) | "fade" | "cut"
    }
  ]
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

### Text placement

`"y": "auto"` on an overlay, or in `captions`, uses the pose during that text's time on screen.
- **The whole body counts as occupied:** from the top of the head down to the feet, shoulder to shoulder, with arms
  and hands included (hands are estimated past the wrists). Any of that is occupied whenever it appears during the
  text's time on screen, for example arms swinging overhead.
  - The head top is measured from the ears: 1.6 ear-widths above them. On the test clips, with a cap on, that lands
    8–30 px above the real top of the head. Auto framing still uses its own looser head estimate, so framing
    doesn't change.
- **Order it tries:** first **above the head**, then **below the feet**. Text never goes over the torso by choice.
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
- **Fallbacks:** if nothing is clear even after zooming out, it takes the spot with the least overlap and logs
  a warning. Covering the face or other text counts 10 times as bad as covering the rest of the body, so text
  ends up on the body below the face rather than stacked on other text. With no pose data (no body, or no pose model)
  it uses the style's default y.
- `--dry-run` prints the chosen positions under `placements`, the captions' `y`, and each clip's final
  zoom under `framing`.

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

## How it works

| Step | Tool |
|---|---|
| Probe, trim, frame, grade, concat, overlay, encode (H.264 CRF 18 / AAC 192k, 30 fps) | ffmpeg (from PATH or the `imageio-ffmpeg` static build) |
| Speech to text with word timing (DTW) | whisper.cpp through `pywhispercpp`, model `ggml-small.en.bin` |
| Pose landmarks at 15 samples/s | MediaPipe Tasks `PoseLandmarker` (`pose_landmarker_full.task`) |
| Text, captions and pose lines drawn as transparent PNGs | Pillow, a port of Reel Studio's canvas renderer |
| Dead time | ffmpeg `silencedetect` plus frame-difference motion (`tblend` + `signalstats`) |
| Auto color | gray-world white balance, mid-gray exposure, 2–98 % contrast stretch |

Same math as the web app: the frame/crop, color matrix, caption chunking (3 words / 18
characters, breaks at pauses and sentence ends), overlay motion and the −14 LUFS loudness target.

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

- **1.2.3**: auto text above the head sits at the bottom of its band with a 3% head margin (was: top of the band
  when zoomed out, else centered). The head top is measured from the ears (about 50 px tighter), the slide-in rise is no
  longer reserved, and the margins are logged. Clips zoom out much less: the 2.146× correct-position test clip now
  goes to 2.097×, where 1.2.2 took it to 1.945×. Only specs with `"y": "auto"` change.
- **1.2.2**: the zoom-out for text stops at the least zoom-out that fits (to within 0.0005×, not 0.02× steps), and in a
  zoomed-out clip auto-placed text sits at the top of its band, so no empty space is left above it. Only specs where a clip
  zoomed out for text change: they zoom out slightly less and the text sits a little higher.
- **1.2.1**: `"y": "auto"` treats the whole body as occupied (head top plus a margin, to the feet, arms and hands
  included), so text goes above the head, then below the feet, then the clip zooms out. It no longer goes over the torso.
  The least-overlap fallback now avoids the face and other text first. **Specs with `"y": "auto"` can place text
  differently, and auto-framed clips under it may zoom out more than in 1.2.0.** Everything else renders
  byte-identically, including auto framing itself.
- **1.2.0**: when `"y": "auto"` text finds no free band, auto-framed clips under it zoom out (down to 1.0×,
  feet kept in place) until it fits, and the zoom is logged. Specs where every text already fits render
  byte-identically to 1.1.0.
- **1.1.0**: `toe_points` (exact toe-line positions) and the per-foot `toe_offset_left` / `toe_offset_right`.
  A negative `toe_offset` now moves the line outward. Before, it moved inward like a positive one.
  Specs with no offset or a positive offset render byte-identically to 1.0.0.
- **1.0.0**: first release, plus `toe_plumb`, `knee_marker`, `auto_frame`, `"y": "auto"`, `reel-engine reps`
  and the 4K sizes.
