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
  "color": false,                // default for every clip: false | "auto" | {exposure, contrast, ...}
  "dead_time": false,            // default for every clip: false | true | {"mode","min_gap"}
  "watermark": true,             // logo in the corner (brand setting by default)
  "endcard": true,               // append the brand end card
  "loudnorm": true,              // normalise loudness to -14 LUFS
  "crf": 18, "preset": "medium", // x264 quality/speed

  "clips": [                     // played back to back; omit to use the whole INPUT once
    {
      "source": "other.mov",     // optional; relative to the spec file. Default: INPUT
      "in": 0.5, "out": 7.5,     // trim, in source seconds (out defaults to the end)
      "fit": "fill",             // "fill" = crop to fill the frame (default), "fit" = whole frame on black
      "zoom": 1.0, "focus_x": 0.5, "focus_y": 0.5,   // fill mode: extra zoom and crop position (0..1)
      "volume": 1.0, "muted": false,
      "color": "auto",           // or {"exposure":0..±1 stops, "contrast":0.6..1.6, "saturation":0..2,
                                 //     "temperature":-1..1 (warm +), "tint":-1..1 (magenta +)}
      "dead_time": {"mode": "both", "min_gap": 0.6},
                                 // auto-cut dead time: "speech" = cut pauses, "movement" = cut stillness,
                                 // "both" = cut only stretches that are silent AND still (safest)
      "freeze": [{"at": 4.0, "duration": 1.0}],     // hold the frame at source second 4.0 for 1 s
      "pose": ["shoulders", "hips", "spine", "legs", "setup", "head", "plumb"]
    }
  ],

  "overlays": [                  // branded text, drawn in this order (later ones on top)
    {
      "type": "headline",        // a style from brand.json: header | title | headline | explanation
      "text": "Hips *lead*",     // *word* = accent color, **word** = punch color, \n = line break
      "start": 0.5, "end": 3.0,  // seconds on the finished timeline
      "y": 0.5,                  // optional vertical centre, 0 = top .. 1 = bottom (style default)
      "scale": 1.0,              // optional size multiplier
      "anim": "slide"            // "slide" (fade + 48 px rise, default) | "fade" | "cut"
    }
  ]
}
```

Pose lines:
- **Moving:** `shoulders`, `hips`, `spine` (with its angle in degrees), `legs` (hip-knee-ankle with knee markers).
- **Frozen at the clip's first frame:** `setup` (shoulder and hip lines), `head` (head height), `plumb` (vertical through the ankles).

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
