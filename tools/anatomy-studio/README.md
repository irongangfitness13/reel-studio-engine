# Anatomy Studio (lower body)

A 3D teaching model for reels: change how the foot loads the ground or how the hip controls the knee, and watch what
the bones, joints and muscles do, then export the shot as transparent frames for a cutaway.

It is a single HTML page (Three.js). Nothing to install; it needs an internet connection the first time to load
Three.js, lil-gui and JSZip from jsDelivr.

## Open it

Serve the folder and open it in Chrome or Safari:

```bash
python3 -m http.server 8791 --bind 127.0.0.1 --directory tools/anatomy-studio
```

then go to <http://127.0.0.1:8791>. (Opening `index.html` straight from Finder does not work: browsers block
modules on `file://`.)

## What it shows

- **Movement:** squat or single-leg squat, any depth; *Play the rep* animates it.
- **Foot:** pressure under the heel, big-toe ball and little-toe ball (the tripod), arch collapse, stance width and
  toe-out. The pressure shows as a heat map under each foot and as a flat map in the panel (toes up, inner edge left).
- **Hip and knee:** knee caving in or pushed out, glute-medius weakness (the pelvis drops on a single leg), extra
  trunk lean.
- **Ground force:** the arrow from the centre of pressure, its line through the knee, and whether the knee sits inside
  or outside it. The 2nd-toe line shows where the knee "should" track.
- **Joint load glow:** red halo on the inner knee (valgus stress) or outer knee (varus stress).
- **Muscles** colour by how hard they work (idle / working / grey when weak and under-working) or by length against
  standing (blue lengthened, orange shortened). The panel lists the biggest length changes and the relative load on the
  knee, hip extensors, hip abductors and ankle.
- **Patterns:** *Ideal (tripod foot)*, *Foot collapse*, *Weak glute medius*, *Knees out (overdone)*, *Weight on the
  toes*. Pick one, then fine-tune the sliders.
- **Side by side:** a comparison figure on the left (any pattern) and your settings on the right, same depth, same
  rep timing. Labels follow the figures.
- **Cameras:** front, side, 45°, back, feet (front, low), knee close-up, foot pressure (above), plus mouse orbit / zoom.
- **Cutaway (left leg only)** hides the right leg to see the inner thigh; **Body outline** adds a faint skin.

The settings live in the page address (the part after `#`), so a bookmark or *Copy link to this setup* brings a set-up back.

**Accuracy:** proportions come from standard anthropometry (1.78 m adult), joint positions from inverse kinematics,
the force line from a static balance (centre of mass over centre of pressure), and loads from where that line passes
each joint. It shows cause and effect for teaching; it is not a measurement of any person.

## Export a cutaway

1. Set up the shot (camera, pattern, side by side or not). The floor is left out of the export.
2. *Export (transparent frames)* folder: choose the **Size** (1080x1920 full reel, 536x1920 for one split-screen pane, square or
   landscape) and the **Clip** (*One rep* lasts the rep length; *Hold this pose* is 2 s).
   *Fit figure to frame* (on by default) keeps your camera angle but zooms so the whole movement fits.
3. *Render frames (.zip)*: transparent PNGs at 30 fps, saved to your Downloads folder.
4. Make a clip the engine can lay over a reel:

```bash
reel-engine alpha-clip ~/Downloads/anatomy_squat_foot-collapse_1080x1920.zip -o anatomy/collapse.mov --loop 2
```

`.mov` is ProRes 4444 (best for editing apps too); `.webm` is VP9 with alpha (much smaller). `--loop N` repeats a
one-rep export.

5. Use it as a cutaway with `"alpha": true`:

```json
{"source": "talking-head.mov",
 "cutaways": [{"source": "anatomy/collapse.mov", "at": 8.0, "duration": 4.0, "alpha": true},
              {"source": "anatomy/collapse.mov", "at": 14.0, "duration": 3.0, "alpha": true,
               "mode": "pip", "pip": {"corner": "top-right", "width": 0.45}}]}
```

## Scripting

The page exposes `window.__studio` for automation: `P` (the settings), `solve(P)` (the numbers behind the
readout), `update()` and `exportFrames({frames, size, mode, fit, noZip})`.

## Next

Upper body (thorax, scapula, humerus and elbow): limited shoulder external rotation and elbow stress, shoulder
blades pinned back and what compensates.
