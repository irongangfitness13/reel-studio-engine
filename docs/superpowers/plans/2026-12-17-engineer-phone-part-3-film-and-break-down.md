# Engineer on the phone, Part 3: film and break down. Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The coach films one goblet squat set on the phone (or picks one from the camera roll), the phone tracks the body itself, the engine's review runs on the server from the landmarks alone, and the breakdown (the clip with the skeleton and the Ideal, the reads in client units, the footage warnings, the suggested pattern) opens on the phone and hands the fitted figure to the Studio shell from Part 2.

**Architecture:** Three pieces, one review. The engine repo gains `review_pose` (the review from a landmark file, no video path, no disk) and splits its dependencies so that `pip install reel-studio-engine` with no extra pulls nothing heavy; its phone page gains the tracker (MediaPipe in the browser, served and cached by the app), the capture flow, a small IndexedDB store and the breakdown screen, all reusing Body Engineer's modules. The training app gains a Python Firebase Functions codebase with one callable, `engineerReview`, that checks the coach and runs `review_pose`; Firestore holds each session and its gzipped landmarks under the coach's workspace; the gate's `pass()` grows an `api` object the engine page calls; the sync and the service worker learn to serve the WebAssembly files and the pose model. The video never leaves the phone.

**Tech Stack:** Browser ES modules, `@mediapipe/tasks-vision@0.10.14` (`vision_bundle.mjs`, its `wasm/` files) and `pose_landmarker_full.task` (float16, ~9 MB) vendored into the app and cached by the worker; `CompressionStream('gzip')` for the landmarks; IndexedDB for the phone's own copy. Node 22 tests (`node:test`) in both repos. Python 3.10+ engine, `unittest`. Firebase Functions 2nd gen in Python (`firebase-functions` SDK, runtime `python312`, region `us-east1`), Firestore, Hosting. Firebase web SDK 13.1.0 (esbuild bundle, as the app's gate already is).

**Spec:** `docs/superpowers/specs/2026-12-17-engineer-phone-design.md`, section "Part 3. Film and break down (door one)", plus Goals, Non-goals, Anti-goals, Constraints, "What the coach decides" and "Open question for the coach". Parts 1 and 2 (engine PRs #16 and #17, app PR #10) supply the Studio drivers, the story and the phone shell this plan builds on.

## Where the work runs

- **Engine (Tasks 1 to 5):** worktree `/Users/joshgangaware/Documents/reel-studio-engine/.worktrees/week-6`, branch `feature/engineer-phone-part-3`, created off `feature/engineer-phone-part-2` at 70214bf. Its PR targets `feature/engineer-phone-part-2` (stacks on PR #17). Node suite: `export PATH="/opt/homebrew/bin:$PATH"; node --import ./tests/anatomy/register.mjs --test tests/anatomy/*.test.mjs` (252 pass today). Python suite: `PYTHONPATH=. ~/.local/share/reel-engine/venv/bin/python3.14 -m unittest discover tests` (Ran 361, OK, 17 skipped today); every task that touches Python ends with it green and the fixtures in `tests/body/fixtures/` byte identical (`git diff --stat tests/body/fixtures` empty).
- **App (Tasks 6 to 9):** repo `/Users/joshgangaware/iron-gang-training`. Before Task 6: `git fetch origin && git worktree add .claude/worktrees/engineer-phone-3 -b engineer-phone-3 engineer-phone` (off the Part 2 branch at 9d398ee; the Part 2 worktree `.claude/worktrees/engineer-phone` and the main checkout stay untouched). Its PR targets `engineer-phone` (stacks on PR #10). Tests: `node --test tests/engineer-*.test.mjs`; the Firestore rules test runs with `npm run test:rules`. The Firebase emulators need Java: `export PATH=/opt/homebrew/opt/openjdk@21/bin:/opt/homebrew/bin:$PATH`. The only local Python is 3.14 (`/opt/homebrew/bin/python3`); the Python functions emulator needs a `functions-engine/venv` (Task 6 makes it). **Never deploy in this plan**; Josh deploys (pull main, `npm run build`, then deploy), and the Python codebase deploys only once the engine tag exists (see Global Constraints).
- The shell's cwd resets between Bash calls: start every command with `cd` to the right worktree. The session's permission guard refuses scripted wholesale rewrites of tracked files: change existing files with targeted Edit-tool replacements.
- Pushes only on Josh's word. Never force push, never merge, never enable auto merge, never push `main`. The engine repo is public: never a client name in a file, commit message, PR body or URL (a workflow on `main` fails the push if one appears; feature branches get no CI run, so grep the diff and the messages yourself before any push). Nothing with a person in it (a name, a video, a landmark file) is committed to either repo; Josh's own clips in `~/Library/CloudStorage/Dropbox/Iron Gang Content Engine/9 Body Engineer/Josh 2026-12-10/` are read only and are used only for the local check in Task 9.

## Global Constraints

- "Browser only, no bundler. The Studio and Body Engineer are static ES modules on Three.js 0.170, lil-gui 0.19.2 and JSZip 3.10.1 from jsDelivr. On the phone the libraries are served from the app itself and cached by the app's service worker." The same for MediaPipe: "On the phone the WebAssembly files and the model (about 9 MB) are served by the app and cached by its service worker, or the tracker is not offline." No CDN at run time on the phone.
- "Pose. MediaPipe Pose Landmarker, the `pose_landmarker_full` model, 15 samples a second, frames 640 px wide, the engine's landmark set (`reel_engine/pose.py` KEEP, 25 names) as `{fps, start, frames: [{name: [x, y, vis, z]} | null]}` with x and y normalised to the frame." The phone's file must read like the engine's own; the frame order of `KEEP` in `pose.py` and `tools/body-engineer/pose.js` is the order.
- "Packaging. ... The server must not carry those. Part 3 moves the heavy imports inside the functions that use them and splits the dependencies into a small core (what review needs) and a `[video]` extra the Mac install uses. The Mac keeps working the same way: its install line asks for the extra." `requirements.txt` (the Mac's and CI's pinned set) does not change.
- "`functions-engine/`, Firebase Functions 2nd gen in Python, region `us-east1`, one callable `engineerReview`. `requirements.txt` pins the engine's core (no `[video]` extra) from its public GitHub repo at a tag ... `v2026.12`." The tag is made on engine `main` after Parts 1 to 3 merge, by Josh or on his word; this plan writes the pin and never makes the tag. Locally the engine is installed editable from the worktree instead.
- "The function verifies the Firebase ID token, requires `users/{uid}.role == "coach"`, rejects landmark files over 2 MB or longer than 90 s, runs `review_pose`, and returns both docs. It writes nothing itself."
- Sessions: "Firestore `workspaces/{wid}/engineer/{sessionId}`: `{createdAt, clientUid | null, label, exercise, heightM, weightKg, loadKg, fit, pattern, engineVersion, clips: [{view, review, videoSaved}]}`." "Landmarks: `workspaces/{wid}/engineer/{sessionId}/clips/{clipId}` holds the landmark file gzipped in a Bytes field, coordinates rounded to four places. ... clips are capped at 90 s". "Rules: coach of the workspace only." "Attach to a client: a picker over the workspace's athletes, or *No one yet* for a prospect with an optional label. No field asks for a name."
- Cloud Storage: the open question is answered as proposed, "build without it (landmarks in Firestore, the video stays on the phone)". Josh's addition (2026-12-17): *Save video* saves the clip **to the device** (the phone's share sheet, where iOS offers Save Video to Photos; a plain download where there is no share sheet), never to the cloud. The Firestore field `videoSaved` keeps the spec's meaning (saved to the cloud) and is always `false`; the phone's own session record carries `videoOnDevice`.
- "Offline. Tracking works with no signal. If the review call fails, the session is kept on the phone with the landmark file and a *Analyse when connected* button; nothing is lost."
- Voice and units: "plain words, the why, no hype, no dashes as punctuation, no emoji. Inches, feet and pounds on anything the client sees; metric inside the engine. The foot is 'big-toe ball and inside heel', never 'tripod'." In the page's own copy write "big toe ball" (the stories test forbids every dash character in client copy). Height is typed as feet and inches, weight and load as pounds, converted to metres and kilograms before any call; every number shown on the breakdown is in inches, degrees (whole) or percent and carries its label. The words "measured", "inferred", "confirmed", "fixed", "cured", "healed", "pain free" never appear on the phone: an inferred read is shown as "about 15°", a measured one as "15°".
- Anti-goals: "A number shown as a bare measurement"; "A screen that needs two hands or a desk. If a control is smaller than a thumb, it is wrong": every tappable control is at least 44 by 44 CSS px. "A client's name, video or landmarks ever landing in the public engine repo, a commit message or a URL."
- "Rib cage, pelvis and centre of mass first. Knees and feet are evidence of a driver, not the headline." The breakdown shows the engine's suggested pattern first and its `also` runner up second; it never reorders them.
- Commits end with exactly `Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>`. PR bodies end with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
- No feature needs a paid AI key. Nothing here touches MailerLite or the live website forms.

## Review Focus

1. A clip longer than 90 s, or a landmark file over 2 MB: the phone refuses before any call with a plain message ("Film one set, up to 90 seconds") and keeps nothing; the server refuses the same with `invalid-argument`. Tests in Task 7 (`clipCheck`) and Task 6 (`check_payload`).
2. A clip with no body in it (the floor, a wall): the engine raises its `NO_BODY` footage message; the server returns it as `failed-precondition`; the phone shows the engine's words and keeps the session with its landmarks. Tests in Task 2 (`review_pose` raises `ValueError(footage.NO_BODY)`), Task 6 (the handler maps it), Task 7 (`afterReview` keeps a `pending` session on that error).
3. No signal at *Analyse*: the session stays on the phone as `pending` with its landmark file and typed values, the button reads *Analyse when connected*, and a later tap sends the same payload. Test in Task 7 (`afterReview` on a network error, `reviewPayload` from a stored session).
4. A second clip (side) after a front clip in the same session: the payload carries the first clip's `fit` document; the server rebuilds the session fits and the merged fit takes its lengths from the side clip and its stance from the front one. Tests in Task 2 (`session_fits` + `review_pose` with `session_fits`) and Task 7 (`reviewPayload` carries `sessionFit`).
5. Someone who is not the workspace's coach: `engineerReview` returns `permission-denied` for a client, a lead or a signed-out call, and the rules refuse every read and write under `workspaces/{wid}/engineer`. Tests in Task 6 (handler) and Task 7 (`tests/rules.test.mjs`).

---

### Task 1: The engine's core imports nothing heavy (engine)

**Files:**
- Modify: `reel_engine/pose.py`, `reel_engine/media.py`, `reel_engine/text.py`, `pyproject.toml`, `README.md` (Install), `CHANGELOG.md` (under `## 1.13.0 (unreleased)`)
- Test: `tests/test_core_imports.py`

**Interfaces:**
- Consumes: nothing new.
- Produces: `import reel_engine.body.review` and `import reel_engine.cli` load no module from `PIL`, `numpy`, `cv2`, `mediapipe`, `pywhispercpp` or `imageio_ffmpeg`. `pyproject.toml` has `dependencies = []` and `[project.optional-dependencies] video = [...]` holding the six pins exactly as `requirements.txt` lists them (`pillow==13.0.0`, `numpy==2.5.4`, `imageio-ffmpeg==0.8.1`, `pywhispercpp==1.5.1`, `mediapipe==1.2.3`, `opencv-contrib-python==5.0.0.93`).

Rules: in `pose.py` the `from PIL import ...` moves inside `draw` and `frame` (and any helper that uses `Image`/`ImageDraw`); `from . import media` moves inside `analyze`; the `from .text import _font, hex_rgba` stays. In `text.py` the PIL import moves inside the functions that use `Image`, `ImageDraw` or `ImageFont` (`_font` and the drawing helpers); `hex_rgba` stays pure. In `media.py` `import numpy as np` moves inside `frames_rgb` (and any other function that uses `np`); `probe`, `run`, `ffmpeg`, `audio_duration` stay as they are. Nothing else changes: every call site keeps working because the heavy module is imported on first use. README's install becomes `pip install -r requirements.txt` then `pip install -e ".[video]"`, with one sentence: the bare package (`pip install -e .`) is the review core the server runs, with no video tools.

- [ ] **Step 1: Write the failing test**

```python
# tests/test_core_imports.py
import json, subprocess, sys, unittest
from pathlib import Path

HEAVY = ("PIL", "numpy", "cv2", "mediapipe", "pywhispercpp", "imageio_ffmpeg")
ROOT = Path(__file__).resolve().parents[1]

class CoreImportTests(unittest.TestCase):
    def _loaded(self, module):
        code = (f"import sys, {module}; print(json.dumps(sorted(m for m in sys.modules "
                f"if m.split('.')[0] in {HEAVY!r})))")
        out = subprocess.run([sys.executable, "-c", "import json; " + code], cwd=ROOT, capture_output=True, text=True, check=True)
        return json.loads(out.stdout)

    def test_review_core_imports_nothing_heavy(self):
        self.assertEqual(self._loaded("reel_engine.body.review"), [])

    def test_cli_imports_nothing_heavy(self):
        self.assertEqual(self._loaded("reel_engine.cli"), [])

    def test_pyproject_splits_core_and_video(self):
        import tomllib
        p = tomllib.loads((ROOT / "pyproject.toml").read_text())["project"]
        self.assertEqual(p["dependencies"], [])
        pins = [l.split("#")[0].strip() for l in (ROOT / "requirements.txt").read_text().splitlines()]
        self.assertEqual(sorted(p["optional-dependencies"]["video"]), sorted(l for l in pins if l))
```

- [ ] **Step 2: Run it to see it fail**

Run: `cd /Users/joshgangaware/Documents/reel-studio-engine/.worktrees/week-6 && PYTHONPATH=. ~/.local/share/reel-engine/venv/bin/python3.14 -m unittest tests.test_core_imports -v`
Expected: the two import tests FAIL listing `PIL` and `numpy`; the pyproject test FAILS on `dependencies`.

- [ ] **Step 3: Move the imports and split the dependencies** as the rules above say (`pose.py`, `text.py`, `media.py`, `pyproject.toml`), then the README install lines and a CHANGELOG line under 1.13.0: "The package's own dependencies are now empty; the video tools (Pillow, numpy, ffmpeg, whisper, MediaPipe, OpenCV) are the `[video]` extra. `reel_engine.body.review` imports none of them, so a server can run the review alone."

- [ ] **Step 4: Run the new test, then the whole Python suite**

Run: the Step 2 command → PASS. Then `PYTHONPATH=. ~/.local/share/reel-engine/venv/bin/python3.14 -m unittest discover tests` → `Ran 364`, OK (361 plus these three; the skipped count unchanged). Then `git diff --stat tests/body/fixtures` → empty.

- [ ] **Step 5: Commit**

```bash
git add reel_engine/pose.py reel_engine/media.py reel_engine/text.py pyproject.toml README.md CHANGELOG.md tests/test_core_imports.py
git commit -m "Split the engine into a review core and a [video] extra

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

### Task 2: `review_pose`: the review from a landmark file alone (engine)

**Files:**
- Modify: `reel_engine/body/review.py`, `CHANGELOG.md`
- Test: `tests/body/test_review.py` (new class `ReviewPoseTests`)

**Interfaces:**
- Consumes: `_review_one`, `_load_session`, `_stems`, `_resolve_view`, `reps_mod`, `fit_mod`, `footage_mod`, `schedule`, `suggest`, `FootFrame`, `get_card` as `review.py` has them today.
- Produces, in `reel_engine/body/review.py`:
  - `session_fits(fit_doc: dict | None) -> list[dict]`: the body of today's `_load_session` applied to an already loaded fit.json dict (`[]` for `None`; `ValueError("not a Body Engineer fit.json (schema 1)")` for a bad one). `_load_session(path)` becomes `session_fits(json.loads(path.read_text())) if path.exists() else []`, with the path put into the error message as today.
  - `review_pose(data, size, exercise, view, height_m, weight_kg, load_kg, clean_reps, stem, session_fits) -> (review_doc, fit_doc)`: everything `_review_one` does today, with no video path and no disk. `exercise` is the card name (`get_card(exercise)` inside); `clean_reps` is clamped 1..5; `height_m` `None` means `DEFAULT_HEIGHT_M`; `session_fits` is the list `session_fits()` returns (each entry carries `stem`, `px_per_m`, `camera`, `segments_m`, `height_m`, `weight_kg`, `stance_half_m`, `toe_out_deg`). The fit document's `px_per_m`, `cameras` and `videos` are rebuilt from the session fits plus this clip (`{f["stem"]: f["px_per_m"]}`, `{f["stem"]: f["camera"]}`, the stems in order with this one appended when new); `review_doc["video"]` is `stem`. Raises `ValueError(footage_mod.NO_BODY)` when no body is found, as today.
  - `_review_one(video, data, size, card, exercise, view, fit_path, height, weight, load_kg, clean_reps)` keeps its signature and becomes: `doc, fit_doc = review_pose(data, size, exercise, view, height, weight, load_kg, clean_reps, video.stem, _load_session(fit_path))`, then `doc["video"] = video.name`, then returns both. (`card` is still passed by `run_review` and unused inside, so no caller changes.)

Note for the builder: today `_review_one` also carries `px_per_m`, `cameras` and `videos` entries of a third or later video from the old fit.json even when `_load_session` dropped that video from the fits; `review_pose` rebuilds them from the fits only. A session has at most two parts (length and stance), so the ten fixtures and every existing test are unchanged; the CHANGELOG line says so.

- [ ] **Step 1: Write the failing tests**

```python
# tests/body/test_review.py (add to the imports: from reel_engine.body import footage)
class ReviewPoseTests(unittest.TestCase):
    def setUp(self):
        self.front = synth.squat("front", knee_cm=-3); self.side = synth.squat("side")
        self.size = (1080, 1920)

    def test_matches_run_review_for_one_clip(self):
        tmp = Path(tempfile.mkdtemp()); v = tmp / "front.mov"; v.write_bytes(b"")
        out = review.run_review([v], "goblet-squat", "front", tmp / "s", height_m=1.75, weight_kg=80, load_kg=16,
                                pose_source=lambda p: self.front, log=lambda *a: None)
        written = json.loads(out["reviews"][0].read_text()); written_fit = json.loads(out["fit"].read_text())
        doc, fit = review.review_pose(self.front, self.size, "goblet-squat", "front", 1.75, 80, 16, 3, "front", [])
        self.assertEqual(doc["video"], "front"); doc["video"] = "front.mov"
        self.assertEqual(doc, written)
        written_fit.pop("height_typed"); self.assertEqual(fit, written_fit)

    def test_second_clip_merges_through_session_fits(self):
        _, fit1 = review.review_pose(self.front, self.size, "goblet-squat", "front", 1.75, 80, 16, 3, "front", [])
        fits = review.session_fits(fit1)
        self.assertEqual([f["stem"] for f in fits], ["front"])
        doc, fit2 = review.review_pose(self.side, self.size, "goblet-squat", "auto", 1.75, 80, 16, 3, "side", fits)
        self.assertEqual(doc["view"], "side"); self.assertEqual(fit2["videos"], ["front", "side"])
        self.assertEqual(fit2["sources"]["thigh"], "side"); self.assertEqual(fit2["sources"]["stance_half_m"], "front")
        self.assertEqual(set(fit2["px_per_m"]), {"front", "side"}); self.assertEqual(set(fit2["cameras"]), {"front", "side"})
        self.assertEqual(fit2["parts"], {"length": "side", "stance": "front"})

    def test_session_fits_rejects_a_bad_doc_and_accepts_none(self):
        self.assertEqual(review.session_fits(None), [])
        with self.assertRaises(ValueError): review.session_fits({"schema": 2})

    def test_no_body_raises_the_footage_message(self):
        data = dict(self.front, frames=[None] * len(self.front["frames"]))
        with self.assertRaises(ValueError) as cm:
            review.review_pose(data, self.size, "goblet-squat", "front", None, None, None, 3, "x", [])
        self.assertEqual(str(cm.exception), footage.NO_BODY)

    def test_clean_reps_is_clamped_and_height_defaults(self):
        doc, fit = review.review_pose(self.front, self.size, "goblet-squat", "front", None, None, None, 9, "front", [])
        self.assertEqual(doc["clean_reps"], 5); self.assertEqual(fit["height_m"], review.DEFAULT_HEIGHT_M)
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd /Users/joshgangaware/Documents/reel-studio-engine/.worktrees/week-6 && PYTHONPATH=. ~/.local/share/reel-engine/venv/bin/python3.14 -m unittest tests.body.test_review.ReviewPoseTests -v`
Expected: FAIL, `module 'reel_engine.body.review' has no attribute 'review_pose'`.

- [ ] **Step 3: Implement `session_fits` and `review_pose`, and make `_review_one` the wrapper** as the Interfaces say. Update the module docstring (one line: `review_pose` is the review with no disk; the server calls it). CHANGELOG line under 1.13.0.

- [ ] **Step 4: Run the review tests, then the whole suite**

Run: `PYTHONPATH=. ~/.local/share/reel-engine/venv/bin/python3.14 -m unittest tests.body.test_review -v` → all PASS, `FixtureReviewTests` included. Then the whole suite → `Ran 369`, OK. Then `git diff --stat tests/body/fixtures` → empty. Then `PYTHONPATH=. ~/.local/share/reel-engine/venv/bin/python3.14 -m unittest tests.test_core_imports` → still PASS.

- [ ] **Step 5: Commit**

```bash
git add reel_engine/body/review.py tests/body/test_review.py CHANGELOG.md
git commit -m "review_pose: the Body Engineer review from a landmark file, no video, no disk

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

### Task 3: The tracker, the units and the phone's own store (engine)

**Files:**
- Create: `tools/engineer/track.js`, `tools/engineer/store.js`, `tools/engineer/vendor-mediapipe.mjs`
- Modify: `tools/engineer/units.js`, `tools/engineer/README.md` (a "Tracking" section), `.gitignore` (`tools/engineer/vendor/`)
- Test: `tests/anatomy/engineer-phone-track.test.mjs`, `tests/anatomy/engineer-phone-units.test.mjs` (extend)

**Interfaces:**
- Consumes: `KEEP` from `tools/body-engineer/pose.js` (25 names, in the engine's order); MediaPipe's `PoseLandmarker`, `FilesetResolver` from `vision_bundle.mjs`; the landmark indices of `reel_engine/pose.py` KEEP (`nose 0, lEar 7, rEar 8, lShoulder 11, rShoulder 12, lElbow 13, rElbow 14, lWrist 15, rWrist 16, lHip 23, rHip 24, lKnee 25, rKnee 26, lAnkle 27, rAnkle 28, lHeel 29, rHeel 30, lFoot 31, rFoot 32, lPinky 17, rPinky 18, lIndex 19, rIndex 20, lThumb 21, rThumb 22`).
- Produces, `track.js`:
  - `export const FPS = 15, WIDTH = 640, MAX_SECONDS = 90;` `export const INDEX = { nose: 0, ... }` (the 25 pairs above); `export const MEDIAPIPE_FILES = ['vision_bundle.mjs', 'wasm/vision_wasm_internal.js', 'wasm/vision_wasm_internal.wasm', 'wasm/vision_wasm_nosimd_internal.js', 'wasm/vision_wasm_nosimd_internal.wasm', 'pose_landmarker_full.task']`.
  - `sampleTimes(duration, fps = FPS) -> number[]`: `i / fps` for `i` in `0..floor(duration * fps)`, the last clamped to `duration - 0.01` as Reel Studio does (never negative).
  - `frameOf(landmarks) -> { [name]: [x, y, vis, z] } | null`: from one MediaPipe `landmarks[0]` array (objects with `x, y, z, visibility`); `x, y, z` rounded to 4 places, `vis` to 2 (`visibility ?? 1`); `null` for `undefined`, `null` or an empty array.
  - `landmarkFile(frames, fps = FPS) -> { fps, start: 0, frames }`.
  - `clipCheck(duration) -> string | null`: `null` when `0 < duration <= MAX_SECONDS`, else `"Film one set, up to 90 seconds."` (over) or `"That video is empty."`.
  - `async loadLandmarker(base) -> PoseLandmarker`: `const { PoseLandmarker, FilesetResolver } = await import(new URL('vision_bundle.mjs', base).href)`; `FilesetResolver.forVisionTasks(new URL('wasm/', base).href)`; `createFromOptions` with `modelAssetPath: new URL('pose_landmarker_full.task', base).href`, `runningMode: 'VIDEO'`, `numPoses: 1`, `minPoseDetectionConfidence: 0.5`, `minTrackingConfidence: 0.5`, delegate `'GPU'` then `'CPU'` on failure (Reel Studio's `make`). `base` is a URL ending in `/`.
  - `async trackVideo(videoEl, landmarker, { onProgress, signal } = {}) -> { data, size: [w, h] }`: builder's seek method (ruled here: `videoEl.currentTime = t` then one `seeked` event, as Reel Studio; `requestVideoFrameCallback` is not used because a paused element is seeked, not played); each frame drawn to one reused canvas `WIDTH` px wide (height by aspect) and passed to `landmarker.detectForVideo(canvas, Math.round(i * 1000 / FPS) + 1)`; `frames.push(frameOf(result.landmarks?.[0]))`; `onProgress(i / n)` every 5 frames and at the end; `signal.aborted` ends the loop with `DOMException('AbortError')`; `size` is `[videoWidth, videoHeight]`. Returns `landmarkFile(frames)`.
- Produces, `units.js` (added): `ftInToM(ft, inch) -> number` (`(ft * 12 + inch) * 0.0254`, 3 places), `lbToKg(lb) -> number` (`lb * 0.45359237`, 1 place), `cmToIn(cm) -> string` (`inches(cm / 100)`), `mToFtIn(m) -> { ft, in }` (whole feet, inches rounded to the nearest whole, carrying 12 in to a foot), `kgToLb(kg) -> number` (whole pounds). `readValue(worst, unit, tag) -> string`: `unit 'deg'` → `deg(worst)`, `'cm'` → `cmToIn(worst)`, `'m'` → `inches(worst)`, `''` → `pct(worst)`; prefixed with `"about "` when `tag !== 'measured'`; `"no read"` when `worst` is `null`.
- Produces, `store.js` (IndexedDB `igt-engineer`, version 1, stores `sessions` keyed by `id` and `videos` keyed by `id`; no DOM beyond `indexedDB`; not tested in Node): `openStore()`, `putSession(session) -> Promise<void>`, `getSession(id)`, `allSessions() -> Promise<Session[]>` (newest first by `createdAt`), `deleteSession(id)` (and its video), `putVideo(id, blob)`, `getVideo(id) -> Promise<Blob | null>`. `Session` is Task 5's shape.
- Produces, `vendor-mediapipe.mjs` (Node 22, no dependencies; run with `node tools/engineer/vendor-mediapipe.mjs [outDir]`, default `tools/engineer/vendor/mediapipe/`): downloads the five `@mediapipe/tasks-vision@0.10.14` files from `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/` and the model from `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task`, checks each against a SHA-256 in its `PINS` table (the builder fills the table from the first download and records the hashes in the commit; a later mismatch is an error), skips a file already present with the right hash, and exports `FILES` (= `MEDIAPIPE_FILES`) and `vendorMediapipe(outDir) -> Promise<string[]>` for the app's sync (Task 8). `tools/engineer/vendor/` is git-ignored in the engine repo.

- [ ] **Step 1: Write the failing tests**

```js
// tests/anatomy/engineer-phone-track.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { KEEP } from '../../tools/body-engineer/pose.js';
import { FPS, WIDTH, MAX_SECONDS, INDEX, MEDIAPIPE_FILES, sampleTimes, frameOf, landmarkFile, clipCheck } from '../../tools/engineer/track.js';

test('constants match the engine: 15 fps, 640 px, 90 s, the 25 KEEP names with pose.py\'s indices', () => {
  assert.equal(FPS, 15); assert.equal(WIDTH, 640); assert.equal(MAX_SECONDS, 90);
  assert.deepEqual(Object.keys(INDEX), KEEP);
  const py = readFileSync(new URL('../../reel_engine/pose.py', import.meta.url), 'utf8');
  for (const [name, i] of Object.entries(INDEX)) assert.match(py, new RegExp(`"${name}": ${i}\\b`), name);
  assert.equal(MEDIAPIPE_FILES.length, 6); assert.ok(MEDIAPIPE_FILES.includes('pose_landmarker_full.task'));
});
test('sampleTimes: one per 1/15 s, the last inside the clip', () => {
  const t = sampleTimes(2);
  assert.equal(t.length, 31); assert.equal(t[1], 1 / 15); assert.equal(t.at(-1), 1.99);
  assert.deepEqual(sampleTimes(0.005), [0]);
});
test('frameOf: the engine\'s tuple, rounded, null for no body', () => {
  const lm = Array.from({ length: 33 }, (_, i) => ({ x: i / 100 + 0.00004, y: 0.5, z: -0.12346, visibility: 0.987 }));
  const f = frameOf(lm);
  assert.deepEqual(f.nose, [0, 0.5, 0.99, -0.1235]); assert.deepEqual(f.rFoot, [0.32, 0.5, 0.99, -0.1235]);
  assert.deepEqual(Object.keys(f), KEEP);
  const noVis = Array.from({ length: 33 }, () => ({ x: 1, y: 1, z: 0 }));
  assert.deepEqual(frameOf(noVis).nose, [1, 1, 1, 0]);
  assert.equal(frameOf(undefined), null); assert.equal(frameOf(null), null); assert.equal(frameOf([]), null);
});
test('landmarkFile and clipCheck', () => {
  assert.deepEqual(landmarkFile([null, { nose: [0, 0, 1, 0] }]), { fps: 15, start: 0, frames: [null, { nose: [0, 0, 1, 0] }] });
  assert.equal(clipCheck(45), null); assert.equal(clipCheck(90), null);
  assert.equal(clipCheck(90.5), 'Film one set, up to 90 seconds.'); assert.equal(clipCheck(0), 'That video is empty.');
  for (const s of [clipCheck(91), clipCheck(0)]) for (const d of ['-', '–', '—']) assert.ok(!s.includes(d));
});
```

Add to `tests/anatomy/engineer-phone-units.test.mjs`:

```js
import { ftInToM, lbToKg, cmToIn, mToFtIn, kgToLb, readValue } from '../../tools/engineer/units.js';
test('typed units go metric and come back in client units', () => {
  assert.equal(ftInToM(6, 2), 1.88); assert.equal(ftInToM(5, 0), 1.524); assert.equal(lbToKg(190), 86.2); assert.equal(lbToKg(25), 11.3);
  assert.deepEqual(mToFtIn(1.88), { ft: 6, in: 2 }); assert.deepEqual(mToFtIn(1.829), { ft: 6, in: 0 }); assert.equal(kgToLb(86.2), 190);
  assert.equal(cmToIn(2.54), '1.0 in');
  assert.equal(readValue(4.554, 'deg', 'measured'), '5°'); assert.equal(readValue(-3.2, 'cm', 'measured'), '1.3 in');
  assert.equal(readValue(15.4, 'deg', 'inferred'), 'about 15°'); assert.equal(readValue(0.8, '', 'inferred'), 'about 80%');
  assert.equal(readValue(0.05, 'm', 'measured'), '2.0 in'); assert.equal(readValue(null, 'cm', 'measured'), 'no read');
  for (const s of [readValue(15, 'deg', 'inferred'), readValue(null, 'cm', 'x')]) for (const w of ['-', '–', '—', 'inferred', 'measured']) assert.ok(!s.includes(w));
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd /Users/joshgangaware/Documents/reel-studio-engine/.worktrees/week-6 && export PATH="/opt/homebrew/bin:$PATH"; node --import ./tests/anatomy/register.mjs --test tests/anatomy/engineer-phone-track.test.mjs tests/anatomy/engineer-phone-units.test.mjs`
Expected: FAIL, cannot find `tools/engineer/track.js`; `ftInToM` is not exported.

- [ ] **Step 3: Write `track.js`, the `units.js` additions, `store.js` and `vendor-mediapipe.mjs`** as the Interfaces say. Run `node tools/engineer/vendor-mediapipe.mjs` once to fill `PINS` and check the six files land in `tools/engineer/vendor/mediapipe/` (git-ignored). README section "Tracking": what the tracker does, the vendor script, that the Mac page needs the vendored folder (no CDN fallback: the page says "The pose model is not installed. Run node tools/engineer/vendor-mediapipe.mjs." when the model is missing).

- [ ] **Step 4: Run the tests, then the whole Node suite**

Run: the Step 2 command → PASS. Then `node --import ./tests/anatomy/register.mjs --test tests/anatomy/*.test.mjs` → every test passes (252 plus the new ones). Then `git status --short` shows no file under `tools/engineer/vendor/`.

- [ ] **Step 5: Commit**

```bash
git add tools/engineer/track.js tools/engineer/store.js tools/engineer/vendor-mediapipe.mjs tools/engineer/units.js tools/engineer/README.md .gitignore tests/anatomy/engineer-phone-track.test.mjs tests/anatomy/engineer-phone-units.test.mjs
git commit -m "Engineer phone page: the pose tracker, typed units and the phone's own store

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

### Task 4: The breakdown screen (engine)

**Files:**
- Create: `tools/engineer/breakdown-logic.js`, `tools/engineer/breakdown.js`
- Modify: `tools/engineer/index.html` (a `#breakdown` section and its CSS), `tools/engineer/main.js` (apply a handed-over fit and yaw), `tools/engineer/README.md`
- Test: `tests/anatomy/engineer-phone-breakdown.test.mjs`

**Interfaces:**
- Consumes: from `tools/body-engineer/`: `pxPerM`, `defaultMode`, `pickStudio`, `presetSliders` (`review.js`); `overlaySchedule` (`schedule.js`); `poseAt` (`pose.js`); `draw` (`skeleton.js`); `phaseAt`, `depthPhase` (`phase.js`); `Ideal` (`ideal.js`); `applyTo`, `smoothT`, `holdTransform`, `figureBounds` (`align.js`); `renderYaw` (`camera.js`). Never `panel.js`, `main.js`, `export.js`, `zip.js`, `outline.js` (the rim pass is desktop weight; the phone draws the Ideal with alpha .55 and no rim). From the Studio: `PRESETS` (`lower/model.js`), `applyFit`, `fitFromJson`, `resetFit` (`core/fit.js`), `saveState` (`core/state.js`). From Task 3: `readValue`, `inches`, `deg` (`units.js`). The review document (schema 3): `reads.summary[rid] = {mean, worst, worst_t, worst_rep, trend, unit, tag}` or `{left: {...}, right: {...}}`; `footage.warnings`, `warnings`; `suggestion.{pattern, also, ranked, studio_ideal, studio_fault, presets}`; `camera.{view, yaw_deg}`; `reps`, `hip_levels`, `clean_reps`, `duration`, `size`, `thresholds`.
- Produces, `breakdown-logic.js` (pure, no DOM):
  - `READ_LABELS`: `{ pelvis_lateral_tilt: 'Pelvis drops to one side', rib_lateral_tilt: 'Rib cage leans', rib_twist: 'Rib cage turns', hip_twist: 'Hips turn', knee_vs_toe_line: 'Knee against the big toe line', lateral_shift: 'Weight shifts sideways', stance_half: 'Stance, half width', toe_out: 'Toes turned out', pronation: 'Arch drops', load_drift: 'Load drifts', com_over_midfoot: 'Centre of mass over the midfoot', rib_tilt: 'Rib cage tips', pelvis_tilt: 'Pelvis tips', hip_drop: 'Hip drop', hip_below_knee: 'Hip below the knee', trunk_angle: 'Trunk lean', shin_angle: 'Shin lean', trunk_minus_shin: 'Trunk against shin', load_over_midfoot: 'Load over the midfoot', heel_lift: 'Heel lifts', knee_travel: 'Knee travels forward', bottom_tuck: 'Pelvis tucks at the bottom' }` (plain words; a read id not in the table shows the engine's own `label` from nowhere, so every id above is covered by the test).
  - `summaryLines(review) -> Line[]`, `Line = { label: string, value: string }`: one per read in `reads.summary`, in the summary's order; a per side read gives `"Left: 1.3 in, right: 0.4 in"` (each side through `readValue`); `value` from `readValue(worst, unit, tag)`.
  - `warningLines(review) -> string[]`: `review.warnings` as they are (the engine's wording).
  - `patternChoices(review) -> string[]`: `Object.keys(review.suggestion.presets)` (the card's patterns, `'Ideal'` among them) with the suggested pattern first and `also` second, the rest in the map's order, `'Ideal'` last.
  - `patternSummary(review) -> { lead: string, also: string | null }`: `lead = suggestion.pattern`, `also = suggestion.also`.
  - `studioFor(review, pattern) -> object`: `pickStudio(review.suggestion, 'fault')` when `pattern === suggestion.pattern`, `pickStudio(review.suggestion, 'ideal')` for `'Ideal'`, else `{ ...pickStudio(review.suggestion, 'ideal'), ...presetSliders(pattern, review.suggestion.presets, PRESETS), preset: pattern }` (the client's stance, toe out, depth and load with the pattern's own sliders).
  - `handover(review, fit, pattern) -> object`: `{ region: 'Lower', exercise: 'Squat', ...studioFor(review, pattern), preset: pattern, fit: { height_m: fit.height_m, segments_m: fit.segments_m, stance_half_m: fit.stance_half_m, toe_out_deg: fit.toe_out_deg }, yaw: renderYaw(review.camera), compare: false, playing: false }`; `studioHash(h) -> string` is `'#' + saveState(h)`.
  - `sessionPattern(pattern, studio) -> { name, studio }`: what the session stores as `pattern` after Confirm or Change.
- Produces, `breakdown.js`: `mount(root, { video: Blob | null, review, fit, pose, onConfirm(pattern, studio), onOpenStudio(hash), onSaveVideo: (() => Promise<void>) | null, onClose })` draws into `root` (a *Save video* button, shown only when `video` and `onSaveVideo` are both given, calls `onSaveVideo`): a `<video playsinline muted>` with a canvas over it (the skeleton and the Ideal overlay on Body Engineer's schedule, `defaultMode` deciding overlay or beside; beside puts the Ideal's canvas under the video on a phone), a timeline strip, Play, then the reads list (`summaryLines`), the warnings (`warningLines`, each its own line), the pattern card (`lead`, `also` as "Also showing: ..."), *Confirm* and *Change* (a chip row from `patternChoices`; a tap sets the pattern and refits the Ideal through `studioFor`), *Open in Studio* (calls `onOpenStudio(studioHash(handover(...)))`), *Done* (`onClose`). Without a video the canvas draws the skeleton alone on the review's `size`. Every control at least 44 by 44 CSS px. Returns `{ dispose() }`.
- Produces, `main.js`: `start(who)` reads `P.fit` and `P.yaw` after `loadState`: when `P.fit` is an object, `applyFit(fitFromJson(P.fit))`, else `resetFit()`; when `P.yaw` is a finite number, the first `setCam` turns the camera position about the target by `P.yaw` degrees (`region.cams(P)` gives `[pos, tgt]`; rotate `pos - tgt` about the vertical). Both keys are kept in `P` so Share carries them; the Adjust sheet does not show them. The stories flow is unchanged: a Knees caving handover shows step 1 as today's `resetStory` does on start. `window.__engineer.openBreakdown(session)` is exposed for Task 5.

- [ ] **Step 1: Write the failing tests**

```js
// tests/anatomy/engineer-phone-breakdown.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PRESETS } from '../../tools/anatomy-studio/lower/model.js';
import { READ_LABELS, summaryLines, warningLines, patternChoices, patternSummary, studioFor, handover, studioHash, sessionPattern } from '../../tools/engineer/breakdown-logic.js';
const fx = n => JSON.parse(readFileSync(new URL(`../body/fixtures/${n}.review.json`, import.meta.url), 'utf8'));
const front = fx('goblet-front'), side = fx('goblet-side-roll5');
const fit = { height_m: 1.88, segments_m: { thigh: 0.46, shank: 0.46, ankle: 0.07, torso: 0.56 }, stance_half_m: 0.2, toe_out_deg: 12 };
const BAN = ['-', '–', '—', 'tripod', 'measured', 'inferred', 'confirmed', 'fixed', 'cured', 'healed', 'pain free', 'cm', 'kg'];

test('every read id the card knows has a plain label', () => {
  const py = readFileSync(new URL('../../reel_engine/body/cards/goblet_squat.py', import.meta.url), 'utf8');
  for (const [, id] of py.matchAll(/_read\("([a-z_]+)"/g)) assert.ok(READ_LABELS[id], id);
  for (const l of Object.values(READ_LABELS)) for (const w of BAN) assert.ok(!l.includes(w), l);
});
test('summaryLines: client units, labels, sides, about for inferred', () => {
  const lines = summaryLines(front);
  const by = Object.fromEntries(lines.map(l => [l.label, l.value]));
  assert.equal(by['Pelvis drops to one side'], '5°');
  assert.match(by['Knee against the big toe line'], /^Left: .* in, right: .* in$/);
  assert.match(by['Rib cage turns'], /^about \d+°$/);
  for (const l of lines) for (const w of BAN) assert.ok(!(l.label + ' ' + l.value).includes(w), l.label);
});
test('warnings are the engine\'s own words; the side roll5 fixture carries its tilt warning', () => {
  assert.deepEqual(warningLines(front), []);
  assert.ok(warningLines(side).some(w => /tilted about 6 degrees/.test(w)));
});
test('pattern choices lead with the suggestion, then also, Ideal last', () => {
  const c = patternChoices(front);
  assert.equal(c[0], front.suggestion.pattern); assert.equal(c[1], front.suggestion.also); assert.equal(c.at(-1), 'Ideal');
  assert.deepEqual([...c].sort(), [...Object.keys(front.suggestion.presets)].sort());
  assert.deepEqual(patternSummary(front), { lead: 'Pelvis drops to one side', also: 'Knees shoved out' });
});
test('studioFor: the client\'s measured fault, the Ideal, or a preset over the client\'s stance', () => {
  assert.deepEqual(studioFor(front, front.suggestion.pattern), front.suggestion.studio_fault);
  assert.deepEqual(studioFor(front, 'Ideal'), front.suggestion.studio_ideal);
  const other = studioFor(front, 'Knees caving');
  assert.equal(other.preset, 'Knees caving'); assert.equal(other.stance, front.suggestion.studio_ideal.stance);
  assert.equal(other.cave, PRESETS['Knees caving'].cave);
});
test('handover carries the fit, the yaw and the pattern into a Studio hash', () => {
  const h = handover(front, fit, 'Knees caving');
  assert.equal(h.region, 'Lower'); assert.equal(h.exercise, 'Squat'); assert.equal(h.preset, 'Knees caving');
  assert.deepEqual(h.fit, fit); assert.equal(h.yaw, 0); assert.equal(h.compare, false); assert.equal(h.playing, false);
  assert.equal(handover(side, fit, 'Ideal').yaw, side.camera.yaw_deg < 0 ? -90 : 90);
  const hash = studioHash(h);
  assert.ok(hash.startsWith('#')); assert.deepEqual(JSON.parse(decodeURIComponent(hash.slice(1))), h);
  assert.deepEqual(sessionPattern('Ideal', { a: 1 }), { name: 'Ideal', studio: { a: 1 } });
});
test('main.js applies a handed over fit and yaw; breakdown.js never imports the desktop modules', () => {
  const main = readFileSync(new URL('../../tools/engineer/main.js', import.meta.url), 'utf8');
  assert.match(main, /fitFromJson\(P\.fit\)/); assert.match(main, /P\.yaw/);
  const bd = readFileSync(new URL('../../tools/engineer/breakdown.js', import.meta.url), 'utf8');
  for (const m of ['panel.js', 'body-engineer/main.js', 'export.js', 'zip.js', 'outline.js']) assert.ok(!bd.includes(m), m);
  for (const m of ['review.js', 'ideal.js', 'skeleton.js', 'align.js', 'camera.js', 'pose.js', 'phase.js', 'schedule.js']) assert.ok(bd.includes(`../body-engineer/${m}`), m);
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `cd /Users/joshgangaware/Documents/reel-studio-engine/.worktrees/week-6 && export PATH="/opt/homebrew/bin:$PATH"; node --import ./tests/anatomy/register.mjs --test tests/anatomy/engineer-phone-breakdown.test.mjs`
Expected: FAIL, cannot find `tools/engineer/breakdown-logic.js`.

- [ ] **Step 3: Write `breakdown-logic.js`, `breakdown.js`, the `#breakdown` section and CSS in `index.html`, and the `main.js` fit and yaw handling** as the Interfaces say. The breakdown's frame loop is Body Engineer's `main.js` logic (schedule alpha, replay loop, depth phase, overlay transform with `smoothT` and `holdTransform`) without the rim pass. README: a "Breakdown" section (what shows, Confirm and Change, Open in Studio, what the Studio takes).

- [ ] **Step 4: Run the tests, then the whole Node suite; open the Mac page**

Run: the Step 2 command → PASS; the whole Node suite → all pass. Then `python3 -m http.server 8765 --bind 127.0.0.1` from the repo root and open `http://127.0.0.1:8765/tools/engineer/#` with the hash from `studioHash(handover(goblet-front fixture, fit, 'Knees caving'))` (the controller runs this in the browser pane): the figure is fitted (the thigh longer than the standard body), the camera faces the front, the Knees caving story's step 1 is up, `P.fit` and `P.yaw` are in the Share link.

- [ ] **Step 5: Commit**

```bash
git add tools/engineer/breakdown-logic.js tools/engineer/breakdown.js tools/engineer/index.html tools/engineer/main.js tools/engineer/README.md tests/anatomy/engineer-phone-breakdown.test.mjs
git commit -m "Engineer phone page: the breakdown screen and the Studio handover

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

### Task 5: The capture flow, sessions, Save video and the page's door (engine)

**Files:**
- Create: `tools/engineer/session.js`, `tools/engineer/capture.js`, `tools/engineer/save.js`
- Modify: `tools/engineer/index.html` (a Film button in the header, the `#capture` section and CSS), `tools/engineer/main.js` (wire Film, the breakdown and the handover), `tools/engineer/gate.js` (the stub returns `api: null`), `tools/engineer/README.md`
- Test: `tests/anatomy/engineer-phone-session.test.mjs`, `tests/anatomy/engineer-phone-page.test.mjs` (one assertion changes: the stub now resolves `{ email: null, signOut: null, api: null }`)

**Interfaces:**
- Consumes: Task 3 (`track.js`, `store.js`, `units.js`), Task 4 (`breakdown.js`, `breakdown-logic.js`), the card's filming lines (copied as data into `session.js`: `FILM = { front: "Film from the front, phone at hip height, whole body in frame including the feet. One set.", side: "Film from the side, phone at hip height, whole body in frame including the feet. One set." }`), and the gate contract: `who.api` is `null` on the Mac or an object with `review(payload) -> Promise<{ review, fit, engineVersion }>`, `athletes() -> Promise<[{ uid, name }]>`, `saveSession(doc, clips) -> Promise<string>` (the new session id), `updateSession(id, patch) -> Promise<void>` (Task 7 builds it).
- Produces, `session.js` (pure, no DOM):
  - `Session = { id, createdAt (ms), clientUid: string | null, label: string, exercise: 'goblet-squat', typed: { ft, in, lb, loadLb, view: 'front' | 'side' | 'auto' }, heightM, weightKg, loadKg, clips: [{ clipId, view, stem, size: [w, h], data, review: object | null }], fit: object | null, pattern: { name, studio } | null, state: 'tracked' | 'pending' | 'reviewed' | 'saved', remoteId: string | null, engineVersion: string | null, error: string | null, errorKind: 'network' | 'engine' | 'denied' | 'invalid' | null, videoOnDevice: boolean }` (`videoOnDevice` starts `false` and is set by `markVideoSaved`; the clip itself is in `store.js`'s `videos` store under the session id, one clip's video per session being the common case, the second clip's under `id + ':' + clipId`).
  - `newSession({ clientUid, label, typed }) -> Session` (`id` a random UUID, `createdAt: Date.now()`, metric values through `ftInToM`, `lbToKg`; `loadKg` `null` when `loadLb` is blank; `state: 'tracked'`, empty clips).
  - `addClip(session, { data, size }) -> Session` (a new object; `clipId` `'c' + (clips.length + 1)`, `stem` = `typed.view === 'auto' ? 'clip' + n : typed.view`, `view: typed.view`).
  - `reviewPayload(session, clipId) -> { data, size, exercise, view, heightM, weightKg, loadKg, cleanReps: 3, stem, sessionFit }`: `sessionFit` is `session.fit` (the earlier clip's fit document, `null` for the first clip).
  - `afterReview(session, clipId, result) -> Session`: with `result = { review, fit, engineVersion }` sets the clip's `review`, `session.fit = fit`, `engineVersion`, `state: 'reviewed'`, `error: null`, and `pattern` to `sessionPattern(review.suggestion.pattern, review.suggestion.studio_fault)` when `pattern` is `null`; with `result = { error: message, kind: 'network' | 'engine' | 'denied' | 'invalid' }` sets `state: 'pending'`, `errorKind: kind`, `error` (the engine's or server's own words for `'engine'` and `'invalid'`, `"No signal. Analyse when connected."` for `'network'`, `"Only a coach can analyse a set."` for `'denied'`) and changes nothing else.
  - `analyseLabel(session) -> string`: `'Analyse'` for `tracked`, `'Analyse when connected'` for `pending` with `errorKind 'network'`, `'Analyse again'` for `pending` with any other kind, `'Analysed'` for `reviewed` and `saved`.
  - `sessionDoc(session) -> object`: the Firestore document of the spec: `{ clientUid, label, exercise, heightM, weightKg, loadKg, fit, pattern, engineVersion, clips: [{ view, review, videoSaved: false }] }` (`createdAt` is the server's, added by the app); `clipDocs(session) -> [{ clipId, view, stem, size, data }]` (the app gzips `data`).
  - `rememberTyped(session) -> { key, value }`: `key = 'igt-engineer-typed:' + (clientUid ?? 'none')`, `value = typed` (the page keeps it in `localStorage`; "remembered per client").
  - `videoFileName(session, clipId, mimeType) -> string`: `'engineer-' + <createdAt as YYYY-MM-DD> + '-' + <clip stem> + '.' + ext`, `ext` `'mov'` for `video/quicktime`, `'mp4'` for anything else. Never the label or a client's name: the file lands in the phone's Photos, where a name would travel with it.
  - `markVideoSaved(session) -> Session` (a new object with `videoOnDevice: true`).
- Produces, `save.js`: `async saveVideo(blob, fileName) -> 'shared' | 'downloaded'`: builds `new File([blob], fileName, { type: blob.type || 'video/mp4' })`; when `navigator.canShare?.({ files: [file] })` is true, `await navigator.share({ files: [file] })` and returns `'shared'` (iOS puts Save Video in that sheet); otherwise creates an `<a download=fileName href=URL.createObjectURL(blob)>`, clicks it, revokes the URL after a tick, and returns `'downloaded'`. A share the coach cancels (`AbortError`) rethrows so the caller shows nothing; any other failure rethrows with its message. No DOM beyond `document.createElement('a')`.
- Produces, `capture.js`: `mount(root, { who, onBreakdown(session), onClose })`, the screens in order: **Doors** (two 64 px tall buttons: *Film a set* is a `<label>` over `<input type="file" accept="video/*" capture="environment">`, *Pick a video* the same input without `capture`; the filming line for the chosen view under them; an "Earlier sessions" list from `store.allSessions()` with each row's label or client, date, `analyseLabel`, opening the breakdown for a reviewed session or the Analyse step for a pending one); **Before you analyse** (height ft and in, weight lb, load lb, view as three chips, the client picker: a `<select>` of `who.api.athletes()` plus *No one yet*, a label field shown for *No one yet*; typed values prefilled from `rememberTyped`); **Tracking** (a progress bar, the line "Tracking the body, about a minute for a 60 second set", Cancel); **Analyse** (one button with `analyseLabel`, the error line when any, *Add the other view* after a review to add a second clip); on success `who.api.saveSession` runs, the session becomes `saved` with `remoteId`, then `onBreakdown(session)`. With `who.api === null` the Analyse button reads *Not on this device* and the Tracking step offers *Download landmarks* (a JSON file `<stem>.pose.json`) so the Mac can run `reel-engine review` on it. The clip `Blob` goes to `store.putVideo` and the session to `store.putSession` at every state change. A clip over 90 s or empty stops at the Doors with `clipCheck`'s message. **Save video:** a *Save video* button (44 px) sits on the Analyse step and on each "Earlier sessions" row that still has its clip in the store; it calls `saveVideo(blob, videoFileName(session, clipId, blob.type))`, then `markVideoSaved` and `store.putSession`, and a toast says "Saved to this phone" (`'shared'` or `'downloaded'` alike); a cancelled share shows nothing. The breakdown gets the same through `onSaveVideo` (Task 4). A row whose video was saved shows "Video saved" under its date. Nothing about the video is ever sent to the server.
- Produces, `main.js`: a header button *Film* (44 px) shows `#capture` (mounting `capture.js`) over the figure; `onBreakdown` shows `#breakdown` through Task 4's `mount` with the session's first reviewed clip, the stored video Blob, and `onSaveVideo` wired to `save.js` as the capture screen's button is (or `null` when the store has no clip); `onOpenStudio(hash)` closes both, sets `location.hash`, re-runs `loadState` + the fit and yaw handling + `setRegion('Lower')` + `resetStory()`; `onConfirm(pattern, studio)` stores `sessionPattern` on the session (`store.putSession`) and, when `remoteId`, calls `who.api.updateSession(remoteId, { pattern })`.
- Produces, `gate.js` stub: `export async function pass() { return { email: null, signOut: null, api: null }; }`.

- [ ] **Step 1: Write the failing tests**

```js
// tests/anatomy/engineer-phone-session.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FILM, newSession, addClip, reviewPayload, afterReview, analyseLabel, sessionDoc, clipDocs, rememberTyped, videoFileName, markVideoSaved } from '../../tools/engineer/session.js';
const fx = n => JSON.parse(readFileSync(new URL(`../body/fixtures/${n}.review.json`, import.meta.url), 'utf8'));
const data = { fps: 15, start: 0, frames: [null, { nose: [0.5, 0.1, 0.99, 0] }] };
const typed = { ft: 6, in: 2, lb: 190, loadLb: 25, view: 'front' };
const BAN = ['-', '–', '—', 'tripod', 'measured', 'inferred', 'confirmed', 'fixed', 'cured', 'healed', 'pain free'];

test('the filming lines are the card\'s', () => {
  const py = readFileSync(new URL('../../reel_engine/body/cards/goblet_squat.py', import.meta.url), 'utf8');
  for (const v of ['front', 'side']) assert.ok(py.includes(FILM[v].replace(' One set.', '')), v);
});
test('newSession converts the typed values and starts tracked with no clips', () => {
  const s = newSession({ clientUid: null, label: 'Tuesday prospect', typed });
  assert.equal(s.heightM, 1.88); assert.equal(s.weightKg, 86.2); assert.equal(s.loadKg, 11.3);
  assert.equal(s.state, 'tracked'); assert.deepEqual(s.clips, []); assert.equal(s.fit, null); assert.equal(s.pattern, null);
  assert.equal(newSession({ clientUid: 'u1', label: '', typed: { ...typed, loadLb: '' } }).loadKg, null);
  assert.deepEqual(rememberTyped(s), { key: 'igt-engineer-typed:none', value: typed });
});
test('addClip and reviewPayload: the first clip has no session fit, the second carries the first\'s', () => {
  let s = addClip(newSession({ clientUid: 'u1', label: '', typed }), { data, size: [1080, 1920] });
  assert.equal(s.clips[0].clipId, 'c1'); assert.equal(s.clips[0].stem, 'front');
  const p1 = reviewPayload(s, 'c1');
  assert.deepEqual(p1, { data, size: [1080, 1920], exercise: 'goblet-squat', view: 'front', heightM: 1.88, weightKg: 86.2, loadKg: 11.3, cleanReps: 3, stem: 'front', sessionFit: null });
  const r = fx('goblet-front'); const fit = { schema: 1, height_m: 1.88 };
  s = afterReview(s, 'c1', { review: r, fit, engineVersion: '1.13.0' });
  assert.equal(s.state, 'reviewed'); assert.deepEqual(s.fit, fit); assert.equal(s.pattern.name, r.suggestion.pattern);
  s = addClip({ ...s, typed: { ...s.typed, view: 'auto' } }, { data, size: [1080, 1920] });
  assert.equal(s.clips[1].stem, 'clip2'); assert.deepEqual(reviewPayload(s, 'c2').sessionFit, fit);
});
test('afterReview on a failure keeps the session pending with the landmarks and the right words', () => {
  const s0 = addClip(newSession({ clientUid: null, label: '', typed }), { data, size: [1080, 1920] });
  const net = afterReview(s0, 'c1', { error: 'fetch failed', kind: 'network' });
  assert.equal(net.state, 'pending'); assert.deepEqual(net.clips[0].data, data); assert.equal(analyseLabel(net), 'Analyse when connected');
  const eng = afterReview(s0, 'c1', { error: 'No body found in the clip.', kind: 'engine' });
  assert.equal(eng.error, 'No body found in the clip.'); assert.equal(analyseLabel(eng), 'Analyse again');
  assert.equal(analyseLabel(s0), 'Analyse');
  for (const s of [net.error, afterReview(s0, 'c1', { error: 'x', kind: 'denied' }).error, analyseLabel(net)]) for (const w of BAN) assert.ok(!s.includes(w), s);
});
test('sessionDoc is the spec\'s document; clipDocs carry the landmarks apart', () => {
  let s = addClip(newSession({ clientUid: 'u1', label: '', typed }), { data, size: [1080, 1920] });
  s = afterReview(s, 'c1', { review: fx('goblet-front'), fit: { schema: 1 }, engineVersion: '1.13.0' });
  const d = sessionDoc(s);
  assert.deepEqual(Object.keys(d).sort(), ['clientUid', 'clips', 'engineVersion', 'exercise', 'fit', 'heightM', 'label', 'loadKg', 'pattern', 'weightKg']);
  assert.deepEqual(d.clips[0], { view: 'front', review: s.clips[0].review, videoSaved: false });
  assert.ok(!JSON.stringify(d).includes('"frames"'));
  assert.deepEqual(clipDocs(s), [{ clipId: 'c1', view: 'front', stem: 'front', size: [1080, 1920], data }]);
});
test('the saved video is named by date and view, never by label, and the device flag never reaches Firestore', () => {
  let s = addClip({ ...newSession({ clientUid: 'u1', label: 'Tuesday prospect', typed }), createdAt: Date.UTC(2026, 11, 17, 15, 0) }, { data, size: [1080, 1920] });
  assert.equal(videoFileName(s, 'c1', 'video/quicktime'), 'engineer-2026-12-17-front.mov');
  assert.equal(videoFileName(s, 'c1', 'video/mp4'), 'engineer-2026-12-17-front.mp4'); assert.equal(videoFileName(s, 'c1', ''), 'engineer-2026-12-17-front.mp4');
  assert.equal(s.videoOnDevice, false); s = markVideoSaved(s); assert.equal(s.videoOnDevice, true);
  s = afterReview(s, 'c1', { review: fx('goblet-front'), fit: { schema: 1 }, engineVersion: '1.13.0' });
  const d = sessionDoc(s);
  assert.equal(d.clips[0].videoSaved, false); assert.ok(!('videoOnDevice' in d)); assert.ok(!JSON.stringify(d).includes('Tuesday prospect') || d.label === 'Tuesday prospect');
});
```

(`videoFileName` takes the date in the phone's local time; the test fixes a midday UTC instant so every zone from UTC-12 to UTC+8 agrees. If the builder's machine sits east of that, set `TZ=UTC` for the Node suite.)

In `tests/anatomy/engineer-phone-page.test.mjs` change the stub assertion to `assert.deepEqual(await pass(), { email: null, signOut: null, api: null });` and add, in the "every Studio import" test's loop, that `capture.js` and `breakdown.js` import nothing from `cdn.jsdelivr.net` or `storage.googleapis.com`.

- [ ] **Step 2: Run them to see them fail**

Run: `cd /Users/joshgangaware/Documents/reel-studio-engine/.worktrees/week-6 && export PATH="/opt/homebrew/bin:$PATH"; node --import ./tests/anatomy/register.mjs --test tests/anatomy/engineer-phone-session.test.mjs tests/anatomy/engineer-phone-page.test.mjs`
Expected: FAIL, cannot find `tools/engineer/session.js`; the stub assertion fails.

- [ ] **Step 3: Write `session.js`, `save.js`, `capture.js`, the `#capture` markup and CSS, the `main.js` wiring and the gate stub** as the Interfaces say. README: a "Film and break down" section (the doors, the typed values, the states, Save video to the device, what the Mac can and cannot do).

- [ ] **Step 4: Run the tests, the whole Node suite, then the Python suite (it runs the Node suite inside it); open the Mac page**

Run: the Step 2 command → PASS; `node --import ./tests/anatomy/register.mjs --test tests/anatomy/*.test.mjs` → all pass; the Python suite → OK. Then serve the repo and open `http://127.0.0.1:8765/tools/engineer/` in the browser pane (the controller does this): *Film* opens the doors with the filming line; with no vendored model the Tracking step shows the install message from Task 3; the figure page is unchanged otherwise. Check every button is at least 44 px tall in the computed styles.

- [ ] **Step 5: Commit**

```bash
git add tools/engineer/session.js tools/engineer/save.js tools/engineer/capture.js tools/engineer/index.html tools/engineer/main.js tools/engineer/gate.js tools/engineer/README.md tests/anatomy/engineer-phone-session.test.mjs tests/anatomy/engineer-phone-page.test.mjs
git commit -m "Engineer phone page: film a set, track it, analyse it, keep it on the phone until it is

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

### Task 6: `engineerReview`: the Python function (training app)

**Files:**
- Create: `functions-engine/main.py`, `functions-engine/validate.py`, `functions-engine/requirements.txt`, `functions-engine/.gitignore` (`venv/`, `__pycache__/`), `functions-engine/tests/test_validate.py`, `functions-engine/tests/test_main.py`
- Modify: `firebase.json` (a second functions codebase), `README.md` ("Engineer page": the Python codebase, its venv, the tag), `.gitignore` (`functions-engine/venv/`)

**Interfaces:**
- Consumes: `reel_engine.body.review.review_pose` and `session_fits` (Task 2), `reel_engine.__version__`, `reel_engine.body.footage.NO_BODY`; the `firebase-functions` Python SDK (`https_fn.on_call`, `https_fn.CallableRequest`, `https_fn.HttpsError`, `https_fn.FunctionsErrorCode`, `options.MemoryOption`); `firebase_admin` (`initialize_app`, `firestore.client()`).
- Produces, `validate.py` (pure): `MAX_BYTES = 2 * 1024 * 1024`, `MAX_SECONDS = 90`, `VIEWS = ("front", "side", "auto")`, `EXERCISES = ("goblet-squat",)`; `check_payload(payload: dict) -> dict` returns `{data, size, exercise, view, height_m, weight_kg, load_kg, clean_reps, stem, session_fit}` or raises `ValueError(message)`: `data` a dict with `fps == 15`, `start` a number, `frames` a list whose items are `None` or dicts of 4-number lists; `len(frames) / fps <= 90`; `len(json.dumps(data, separators=(",", ":")).encode()) <= MAX_BYTES`; `size` two ints `> 0`; `exercise in EXERCISES`; `view in VIEWS`; `heightM` a number in `1.2..2.3` or `None`; `weightKg` `None` or `30..250`; `loadKg` `None` or `0..200`; `cleanReps` an int `1..5` (default 3); `stem` a string of `[A-Za-z0-9_-]{1,40}`; `sessionFit` `None` or a dict (checked by `session_fits` later). Messages are plain ("The clip is longer than 90 seconds", "The landmark file is over 2 MB", "Height must be between 1.2 and 2.3 metres", ...).
- Produces, `main.py`: `engineerReview = https_fn.on_call(region="us-east1", memory=options.MemoryOption.GB_1, timeout_sec=120)(engineer_review)` where `engineer_review(req: https_fn.CallableRequest) -> dict`: no `req.auth` → `HttpsError(UNAUTHENTICATED, "Sign in first.")`; `users/{uid}` missing or `role != "coach"` → `HttpsError(PERMISSION_DENIED, "Only a coach can do this.")`; `check_payload` `ValueError` → `HttpsError(INVALID_ARGUMENT, message)`; `session_fits` `ValueError` → `INVALID_ARGUMENT`; `review_pose` `ValueError` whose message is `NO_BODY` or any other `ValueError` → `HttpsError(FAILED_PRECONDITION, message)`; success → `{"review": doc, "fit": fit_doc, "engineVersion": reel_engine.__version__}`. The Firestore read is the only I/O; nothing is written. The role lookup is `_role(uid) -> str | None` so tests patch it.
- Produces, `requirements.txt`: `firebase-functions==<the current release on PyPI the day of the build, pinned exactly>` and `reel-studio-engine @ git+https://github.com/irongangfitness13/reel-studio-engine@v2026.12`.
- Produces, `firebase.json`: `functions` gains `{ "source": "functions-engine", "codebase": "engine", "runtime": "python312", "ignore": ["venv", ".git", "__pycache__", "*.local", "tests"] }`.
- Local venv (for the tests here and the emulator in Task 9), made once: `cd functions-engine && /opt/homebrew/bin/python3 -m venv venv && venv/bin/pip install firebase-functions==<the pin> && venv/bin/pip install -e /Users/joshgangaware/Documents/reel-studio-engine/.worktrees/week-6` (the engine editable from the Part 3 worktree, no `[video]` extra: this is the proof the core imports nothing heavy). The Firebase emulator runs this codebase from `functions-engine/venv`.

- [ ] **Step 1: Write the failing tests**

```python
# functions-engine/tests/test_validate.py
import json, unittest
from validate import check_payload, MAX_SECONDS

def payload(**over):
    base = {"data": {"fps": 15, "start": 0, "frames": [None, {"nose": [0.5, 0.1, 0.99, 0.0]}]}, "size": [1080, 1920],
            "exercise": "goblet-squat", "view": "front", "heightM": 1.88, "weightKg": 86.2, "loadKg": 11.3,
            "cleanReps": 3, "stem": "front", "sessionFit": None}
    base.update(over); return base

class CheckPayloadTests(unittest.TestCase):
    def test_accepts_and_normalises(self):
        p = check_payload(payload())
        self.assertEqual(p["size"], (1080, 1920)); self.assertEqual(p["clean_reps"], 3); self.assertEqual(p["height_m"], 1.88)
        self.assertEqual(check_payload(payload(heightM=None, weightKg=None, loadKg=None))["height_m"], None)
    def test_rejects_a_long_clip(self):
        frames = [None] * (MAX_SECONDS * 15 + 1)
        with self.assertRaisesRegex(ValueError, "longer than 90 seconds"): check_payload(payload(data={"fps": 15, "start": 0, "frames": frames}))
    def test_rejects_a_big_file(self):
        frame = {k: [0.1234, 0.5678, 0.99, -0.1234] for k in ["nose", "lEar", "rEar", "lShoulder", "rShoulder", "lElbow", "rElbow", "lWrist", "rWrist", "lHip", "rHip", "lKnee", "rKnee", "lAnkle", "rAnkle", "lHeel", "rHeel", "lFoot", "rFoot", "lPinky", "rPinky", "lIndex", "rIndex", "lThumb", "rThumb"]}
        data = {"fps": 15, "start": 0, "frames": [frame] * 1350}            # 90 s of full frames: under 2 MB
        check_payload(payload(data=data))
        fat = {"fps": 15, "start": 0, "frames": [dict(frame, pad=[0.0] * 400)] * 1350}
        with self.assertRaisesRegex(ValueError, "over 2 MB"): check_payload(payload(data=fat))
    def test_rejects_bad_fields(self):
        for bad in [dict(view="back"), dict(exercise="deadlift"), dict(heightM=0.9), dict(weightKg=10), dict(loadKg=500),
                    dict(cleanReps=0), dict(stem="../x"), dict(size=[0, 10]), dict(data={"fps": 30, "start": 0, "frames": []}),
                    dict(data={"fps": 15, "start": 0, "frames": [{"nose": [1, 2]}]})]:
            with self.assertRaises(ValueError, msg=str(bad)): check_payload(payload(**bad))
```

```python
# functions-engine/tests/test_main.py
import importlib.util, os, sys, unittest
from pathlib import Path
from unittest import mock
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import main
from firebase_functions import https_fn
from test_validate import payload

# The engine's synthetic squat (tests/body/synth.py, pure math) by file, from the engine checkout the venv installed.
ENGINE = Path(os.environ.get("REEL_ENGINE_DIR", "/Users/joshgangaware/Documents/reel-studio-engine/.worktrees/week-6"))
def _synth():
    spec = importlib.util.spec_from_file_location("synth", ENGINE / "tests/body/synth.py")
    mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod); return mod
synth = _synth() if (ENGINE / "tests/body/synth.py").exists() else None

class Req:
    def __init__(self, data, uid="coach"):
        self.data = data; self.auth = mock.Mock(uid=uid) if uid else None

@unittest.skipUnless(synth, "set REEL_ENGINE_DIR to an engine checkout for the synthetic clips")
class EngineerReviewTests(unittest.TestCase):
    def call(self, data, uid="coach", role="coach"):
        with mock.patch.object(main, "_role", return_value=role): return main.engineer_review(Req(data, uid))
    def test_signed_out_and_non_coaches_are_refused(self):
        with self.assertRaises(https_fn.HttpsError) as cm: self.call(payload(), uid=None)
        self.assertEqual(cm.exception.code, https_fn.FunctionsErrorCode.UNAUTHENTICATED)
        for role in ("client", "lead", None):
            with self.assertRaises(https_fn.HttpsError) as cm: self.call(payload(), role=role)
            self.assertEqual(cm.exception.code, https_fn.FunctionsErrorCode.PERMISSION_DENIED)
    def test_bad_payload_is_invalid_argument(self):
        with self.assertRaises(https_fn.HttpsError) as cm: self.call(payload(view="back"))
        self.assertEqual(cm.exception.code, https_fn.FunctionsErrorCode.INVALID_ARGUMENT)
    def test_no_body_is_failed_precondition_with_the_engine_words(self):
        from reel_engine.body import footage
        d = synth.squat("front"); d = dict(d, frames=[None] * len(d["frames"]))
        with self.assertRaises(https_fn.HttpsError) as cm: self.call(payload(data=d))
        self.assertEqual(cm.exception.code, https_fn.FunctionsErrorCode.FAILED_PRECONDITION); self.assertEqual(cm.exception.message, footage.NO_BODY)
    def test_a_good_clip_returns_both_docs_and_the_version(self):
        import reel_engine
        out = self.call(payload(data=synth.squat("front", knee_cm=-3)))
        self.assertEqual(out["review"]["suggestion"]["pattern"], "Knees caving"); self.assertEqual(out["fit"]["schema"], 1)
        self.assertEqual(out["engineVersion"], reel_engine.__version__); self.assertEqual(out["review"]["video"], "front")
    def test_second_clip_merges_the_first_fit(self):
        first = self.call(payload(data=synth.squat("front")))
        out = self.call(payload(data=synth.squat("side"), view="auto", stem="side", sessionFit=first["fit"]))
        self.assertEqual(out["fit"]["videos"], ["front", "side"]); self.assertEqual(out["fit"]["sources"]["thigh"], "side")
    def test_nothing_is_written(self):
        with mock.patch.object(main, "_db") as db: self.call(payload(data=synth.squat("front")))
        self.assertFalse(db.called)
```

- [ ] **Step 2: Make the venv, run the tests to see them fail**

Run: `cd /Users/joshgangaware/iron-gang-training/.claude/worktrees/engineer-phone-3/functions-engine && /opt/homebrew/bin/python3 -m venv venv && venv/bin/pip install firebase-functions==<pin> && venv/bin/pip install -e /Users/joshgangaware/Documents/reel-studio-engine/.worktrees/week-6 && venv/bin/python -c "import sys, reel_engine.body.review; assert not [m for m in sys.modules if m.split('.')[0] in ('PIL','numpy')]"` (the core imports nothing heavy on a bare install), then `venv/bin/python -m unittest discover tests -v`
Expected: FAIL, `No module named 'validate'` / `'main'`.

- [ ] **Step 3: Write `validate.py`, `main.py`, `requirements.txt`, the `firebase.json` codebase, the ignores and the README section** as the Interfaces say. README adds, under "Engineer page": the Python codebase, the venv line, that it deploys only once engine `main` carries the `v2026.12` tag (`git tag v2026.12 <sha> && git push origin v2026.12`, Josh's step), and the merge order (engine Parts 1 to 3, the tag, then app PRs #10 and this one).

- [ ] **Step 4: Run the tests, then the app's Node tests**

Run: `venv/bin/python -m unittest discover tests -v` → all PASS. Then `cd .. && node --test tests/engineer-*.test.mjs` → still passing. `git status --short` shows no `venv/`.

- [ ] **Step 5: Commit**

```bash
git add functions-engine/main.py functions-engine/validate.py functions-engine/requirements.txt functions-engine/.gitignore functions-engine/tests firebase.json README.md .gitignore
git commit -m "engineerReview: the Body Engineer review as a Python function, coach only, writes nothing

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

### Task 7: Sessions in Firestore and the gate's api (training app)

**Files:**
- Create: `web/src/engineer/api.js`, `web/src/engineer/clips.js`
- Modify: `web/src/engineer/gate.js` (`pass()` returns `api`), `firestore.rules`, `tests/rules.test.mjs`
- Test: `tests/engineer-clips.test.mjs`, `tests/rules.test.mjs`

**Interfaces:**
- Consumes: the engine's expectations of `who.api` (Task 5): `review(payload)`, `athletes()`, `saveSession(doc, clips)`, `updateSession(id, patch)`; the Firebase web SDK 13.1.0 (`getFunctions`, `httpsCallable`, `connectFunctionsEmulator`; Firestore `collection`, `addDoc`, `doc`, `setDoc`, `updateDoc`, `getDocs`, `serverTimestamp`, `Bytes`); `firestore.rules` helpers `isCoach(wid)`.
- Produces, `clips.js` (pure, Node testable): `roundLandmarks(data) -> data` (every number in a frame tuple to 4 places; a new object), `clipSeconds(data) -> number` (`frames.length / fps`), `tooLong(data) -> boolean` (`> 90`), `async gzipJson(obj) -> Uint8Array` (`CompressionStream('gzip')`, Node 22 has it), `async gunzipJson(bytes) -> obj`, `clipDoc({ clipId, view, stem, size, data }, gz: Uint8Array) -> { view, stem, size, seconds, bytes: gz.length, gz }` (the caller wraps `gz` in `Bytes.fromUint8Array`), `errorKind(e) -> 'network' | 'denied' | 'engine' | 'invalid'` from a callable error: `code` `'functions/unavailable'`, `'functions/deadline-exceeded'`, `'functions/internal'` with a fetch message, or a `TypeError` → `'network'`; `'functions/permission-denied'` or `'functions/unauthenticated'` → `'denied'`; `'functions/failed-precondition'` → `'engine'`; else `'invalid'`.
- Produces, `api.js`: `makeApi({ app, db, auth, wid }) -> api` with `review(payload)` (`httpsCallable(getFunctions(app, "us-east1"), "engineerReview")`, emulator at `127.0.0.1:5001` when `isLocal`; resolves `{ review, fit, engineVersion }`; rejects with `{ message, kind: errorKind(e) }`, the message the server's for `'engine'` and `'invalid'`), `athletes()` (`getDocs(collection(db, "workspaces/" + wid + "/athletes"))` → `[{ uid: d.id, name: d.data().name || "Client" }]` sorted by name), `saveSession(doc, clips)` (`addDoc` to `workspaces/{wid}/engineer` with `{ ...doc, createdAt: serverTimestamp() }`, then one `setDoc` per clip at `.../clips/{clipId}` with `clipDoc(clip, await gzipJson(roundLandmarks(clip.data)))` and `gz` as `Bytes`; refuses with `{ message: "Film one set, up to 90 seconds.", kind: 'invalid' }` before writing when any clip `tooLong`; resolves the session id), `updateSession(id, patch)` (`updateDoc`).
- Produces, `gate.js`: `pass()` resolves `{ email, signOut, api }` where `api = makeApi({ app, db, auth, wid })` and `wid` comes from the role document (`users/{uid}.wid`); a remembered coach passing at once reads `wid` from `localStorage` key `igt-engineer-wid` (written next to `COACH_KEY` when a coach passes, cleared in `goHome`).
- Produces, `firestore.rules`: inside `match /workspaces/{wid}`: `match /engineer/{sid} { allow read, write: if isCoach(wid); match /clips/{cid} { allow read, write: if isCoach(wid); } }`.

- [ ] **Step 1: Write the failing tests**

```js
// tests/engineer-clips.test.mjs
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { roundLandmarks, clipSeconds, tooLong, gzipJson, gunzipJson, clipDoc, errorKind } from "../web/src/engineer/clips.js";

const data = { fps: 15, start: 0, frames: [null, { nose: [0.123456, 0.654321, 0.98765, -0.00049] }] };
describe("clips", () => {
  it("rounds every coordinate to four places without touching the input", () => {
    const r = roundLandmarks(data);
    assert.deepEqual(r.frames[1].nose, [0.1235, 0.6543, 0.9877, -0.0005]); assert.equal(data.frames[1].nose[0], 0.123456);
    assert.equal(r.frames[0], null);
  });
  it("knows a clip's length and the 90 s cap", () => {
    assert.equal(clipSeconds(data), 2 / 15); assert.equal(tooLong(data), false);
    assert.equal(tooLong({ fps: 15, start: 0, frames: new Array(1351).fill(null) }), true);
    assert.equal(tooLong({ fps: 15, start: 0, frames: new Array(1350).fill(null) }), false);
  });
  it("gzips a 60 s file to well under 150 KB and reads it back", async () => {
    const frame = Object.fromEntries(["nose", "lEar", "rEar", "lShoulder", "rShoulder", "lElbow", "rElbow", "lWrist", "rWrist", "lHip", "rHip", "lKnee", "rKnee", "lAnkle", "rAnkle", "lHeel", "rHeel", "lFoot", "rFoot", "lPinky", "rPinky", "lIndex", "rIndex", "lThumb", "rThumb"].map((k, i) => [k, [0.1 + i / 100, 0.5, 0.99, -0.12]]));
    const big = { fps: 15, start: 0, frames: Array.from({ length: 900 }, (_, i) => ({ ...frame, nose: [0.5 + (i % 7) / 1000, 0.1, 0.99, 0] })) };
    const gz = await gzipJson(roundLandmarks(big));
    assert.ok(gz instanceof Uint8Array); assert.ok(gz.length < 150 * 1024, String(gz.length));
    assert.deepEqual(await gunzipJson(gz), roundLandmarks(big));
    const d = clipDoc({ clipId: "c1", view: "front", stem: "front", size: [1080, 1920], data: big }, gz);
    assert.deepEqual({ ...d, gz: undefined }, { view: "front", stem: "front", size: [1080, 1920], seconds: 60, bytes: gz.length, gz: undefined });
  });
  it("sorts a callable's failure into network, denied, engine or invalid", () => {
    assert.equal(errorKind({ code: "functions/unavailable" }), "network"); assert.equal(errorKind(new TypeError("Load failed")), "network");
    assert.equal(errorKind({ code: "functions/permission-denied" }), "denied"); assert.equal(errorKind({ code: "functions/unauthenticated" }), "denied");
    assert.equal(errorKind({ code: "functions/failed-precondition" }), "engine"); assert.equal(errorKind({ code: "functions/invalid-argument" }), "invalid");
  });
});
```

Add to `tests/rules.test.mjs` (a new `describe("engineer sessions")`): the coach reads, creates and updates `${W}/engineer/s1` and `${W}/engineer/s1/clips/c1`; `alice` (client) and `otherCoach` fail to read or write either; an unauthenticated context fails to read.

- [ ] **Step 2: Run them to see them fail**

Run: `cd /Users/joshgangaware/iron-gang-training/.claude/worktrees/engineer-phone-3 && node --test tests/engineer-clips.test.mjs` → FAIL, cannot find `web/src/engineer/clips.js`. Then `export PATH=/opt/homebrew/opt/openjdk@21/bin:/opt/homebrew/bin:$PATH; npm run test:rules` → the new engineer cases FAIL (everything is closed today).

- [ ] **Step 3: Write `clips.js`, `api.js`, the `gate.js` change and the rules** as the Interfaces say.

- [ ] **Step 4: Run the tests and the build**

Run: `node --test tests/engineer-*.test.mjs` → all pass (23 plus the new ones); `npm run test:rules` → all pass; `npm run build` → `web/engineer/gate.js` is written (git-ignored) with no error.

- [ ] **Step 5: Commit**

```bash
git add web/src/engineer/api.js web/src/engineer/clips.js web/src/engineer/gate.js firestore.rules tests/engineer-clips.test.mjs tests/rules.test.mjs
git commit -m "Engineer sessions: Firestore rules, gzipped landmarks, and the page's api behind the coach gate

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

### Task 8: Serving MediaPipe: the sync, the worker, the hosting headers (training app)

**Files:**
- Modify: `scripts/sync-engineer.mjs`, `web/sw.js`, `firebase.json` (headers), `.gitignore` (`web/engineer/vendor/mediapipe/`), `package.json` (`"vendor:mediapipe"` script, run inside `"build"`), `README.md` ("Engineer page")
- Test: `tests/engineer-sync.test.mjs` (extend), `tests/engineer-sw.test.mjs` (extend)

**Interfaces:**
- Consumes: the engine's `tools/engineer/vendor-mediapipe.mjs` (Task 3: `vendorMediapipe(outDir)`, `FILES`) as archived into the sync's temp folder; `web/sw.js` today (`ENGINEER`, `engineerFetch(r, opts)` with its 20 s AbortController, `keepEngineer`, `cacheEngineer`, the `/engineer/` fetch branch); `web/engineer/files.json` written by the sync.
- Produces, `scripts/sync-engineer.mjs`: `syncEngineer` copies `tools/engineer/vendor-mediapipe.mjs` to `web/engineer/vendor-mediapipe.mjs` (it is a plain Node script, shipped so `npm run build` can run it without the engine checkout), appends the six `vendor/mediapipe/<file>` paths to `files.json` (from the script's `FILES`), and does not download anything itself. `package.json` gains `"vendor:mediapipe": "node web/engineer/vendor-mediapipe.mjs web/engineer/vendor/mediapipe"`, run first in `"build"`; `web/engineer/vendor/mediapipe/` is git-ignored (a deploy runs the build first, so the six files are on disk before upload). The sync's skip list leaves `vendor-mediapipe.mjs` in.
- Produces, `web/sw.js`: `engineerFetch` takes its timeout from the path: 180 000 ms for paths under `/engineer/vendor/mediapipe/`, 20 000 ms otherwise; `keepEngineer` unchanged (`.wasm` and `.task` are not `text/html`); the `ENGINEER` line is set by the sync as today.
- Produces, `firebase.json`: a header for `/engineer/vendor/mediapipe/**`: `Cache-Control: public, max-age=31536000, immutable` (the files are pinned by hash; a new MediaPipe version is a new file name in the engine script), placed before the `/engineer/**` no-cache entry so the more specific rule applies (Firebase applies every matching header; both would set `Cache-Control`, so the mediapipe rule must come last to win; the builder checks which order wins with `firebase serve` and keeps the one where `curl -I /engineer/vendor/mediapipe/pose_landmarker_full.task` shows the long max-age).

- [ ] **Step 1: Write the failing tests**

In `tests/engineer-sync.test.mjs`, in the test that lists the synced files: `assert.ok(files.includes("vendor-mediapipe.mjs"))`, and `const list = JSON.parse(read("files.json")); for (const f of ["vendor/mediapipe/vision_bundle.mjs", "vendor/mediapipe/wasm/vision_wasm_internal.wasm", "vendor/mediapipe/pose_landmarker_full.task"]) assert.ok(list.includes("/engineer/" + f), f);` and that no file under `vendor/mediapipe/` was written by the sync itself (`!existsSync(join(out, "vendor/mediapipe"))`).

In `tests/engineer-sw.test.mjs` add:

```js
it("gives the pose model three minutes, other files twenty seconds", async () => {
  const w2 = worker([...FILES, "/engineer/vendor/mediapipe/pose_landmarker_full.task"]);
  const seen = [];
  w2.sandbox.setTimeout = (fn, ms) => { seen.push(ms); return 0; };     // the sandbox is the worker's global: this is its setTimeout
  await w2.run("fetch", { request: w2.req("/engineer/vendor/mediapipe/pose_landmarker_full.task") });
  await w2.run("fetch", { request: w2.req("/engineer/boot.js") });
  assert.deepEqual(seen, [180000, 20000]);
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd /Users/joshgangaware/iron-gang-training/.claude/worktrees/engineer-phone-3 && node --test tests/engineer-sync.test.mjs tests/engineer-sw.test.mjs`
Expected: FAIL on the three new assertions.

- [ ] **Step 3: Change the sync, the worker, `firebase.json`, `.gitignore`, `package.json` and the README** as the Interfaces say. README: the model and WebAssembly files are fetched by `npm run build` (`npm run vendor:mediapipe`), never committed, served immutable, cached by the worker with the page.

- [ ] **Step 4: Run the tests and the build**

Run: `node --test tests/engineer-*.test.mjs` → all pass. `npm run build` → `web/engineer/vendor/mediapipe/` holds six files, `git status --short` does not list them.

- [ ] **Step 5: Commit**

```bash
git add scripts/sync-engineer.mjs web/sw.js firebase.json .gitignore package.json README.md tests/engineer-sync.test.mjs tests/engineer-sw.test.mjs
git commit -m "Serve the pose model and MediaPipe from the app: fetched at build, cached by the worker, never committed

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

### Task 9: Sync the real page and run the whole flow in the emulators (training app)

**Files:**
- Modify: `web/engineer/**` (the sync's output from the engine's Part 3 tip), `web/sw.js` (`ENGINEER` line, set by the sync)
- No new tests: this task runs the suites and the browser check.

**Interfaces:**
- Consumes: the engine branch `feature/engineer-phone-part-3` at its final commit (Tasks 1 to 5); `node scripts/sync-engineer.mjs /Users/joshgangaware/Documents/reel-studio-engine/.worktrees/week-6 <commit>`; the emulators (`npm run dev` with the Java PATH, `firebase.json` now starts both codebases; the Python one needs `functions-engine/venv` from Task 6); the seed coach `scripts/make-coach.mjs --project demo-iron-gang --email coach@example.test --wid ironGang --name "Iron Gang Fitness"` with `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099`; a sign-in code read from the functions log (`grep "sign-in code"`); one of Josh's own goblet clips from the Dropbox folder named in "Where the work runs", opened through the browser pane's file upload (never copied into either repo, never committed, deleted from any temp folder after).

- [ ] **Step 1: Sync and build**

Run: `cd /Users/joshgangaware/iron-gang-training/.claude/worktrees/engineer-phone-3 && node scripts/sync-engineer.mjs /Users/joshgangaware/Documents/reel-studio-engine/.worktrees/week-6 <engine Part 3 tip> && npm run build && node --test tests/engineer-*.test.mjs`
Expected: `web/engineer/VERSION` holds the engine commit, `web/engineer/capture.js`, `breakdown.js`, `track.js`, `session.js`, `store.js`, `vendor-mediapipe.mjs` are present, `web/sw.js` `ENGINEER` is `igt-engineer-<7 chars>`, all tests pass, `web/engineer/vendor/mediapipe/` has six files.

- [ ] **Step 2: Start the emulators and seed the coach**

Run (background): `export PATH=/opt/homebrew/opt/openjdk@21/bin:/opt/homebrew/bin:$PATH; npx firebase emulators:start --project demo-iron-gang`; then the seed line. Expected: the functions emulator lists `engineerReview` under the `engine` codebase (Python) next to the Node ones; Hosting on 5050.

- [ ] **Step 3: The flow, in the browser pane (the controller runs it)**

1. Open `http://127.0.0.1:5050/engineer/` signed out → sign in with the code → `/engineer/` draws the figure (Part 2 unchanged).
2. Tap *Film* → the doors; *Pick a video* → choose one of Josh's front clips (`file_upload`) → the typed form prefilled empty; type 6 ft 2 in, 190 lb, 25 lb, Front, *No one yet*, label "Check" → Tracking runs to the end (CPU delegate in the pane is fine; note the time) → *Analyse* → the breakdown opens: the clip with the skeleton on the schedule, the reads list in inches and degrees with their labels (no "cm", no "inferred"), warnings if any, the pattern card with the engine's suggestion and `also`.
3. *Save video* on the breakdown → the pane has no share sheet, so a download of `engineer-<date>-front.<ext>` starts and the toast says "Saved to this phone" (delete that download afterwards: it is a clip of a person); the session row then shows "Video saved". *Change* → pick another pattern → the Ideal refits; *Confirm* → the session is `saved`; the emulator UI (`http://127.0.0.1:4000/firestore`) shows `workspaces/ironGang/engineer/<id>` with `clips[0].review`, `fit`, `pattern`, `engineVersion`, `videoSaved: false`, and `.../clips/c1` with `gz` bytes under 150 KB and `seconds` under 90; no `frames` anywhere in the session document.
4. *Open in Studio* → the figure fitted (the Share link carries `fit` and `yaw`), the chosen pattern's chip active, the story's step 1 up when it is Knees caving.
5. Stop the functions emulator only (or block `127.0.0.1:5001` in the pane's network) → *Film* → the same clip → *Analyse* → the session is kept, the button reads *Analyse when connected*, the error line is the network line; start the emulator again → the button sends the same payload and the breakdown opens.
6. Sign in as a client (seed one with `scripts/seed-local.mjs` or the emulator UI) and call `engineerReview` from the console with any payload → `permission-denied`.
7. Console: no uncaught errors through the flow (stale-session errors from earlier loads are not this flow's).

- [ ] **Step 4: Commit the sync**

```bash
git add web/engineer web/sw.js
git commit -m "Sync the Engineer page from engine <7 chars>: film, track, analyse, break down

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

Then stop the emulators, delete any copy of the clip outside Dropbox, and run `git log --format=%B feature/engineer-phone-part-2..HEAD` in the engine worktree and `git log --format=%B engineer-phone..HEAD` in the app worktree through a case insensitive grep for every first name on the coach's client list (the controller holds the list; it is never written into a file) → no output, and check every commit ends with the trailer.

## Self-review notes (written with the spec open)

- Spec coverage: two doors, the clip stays on the phone, the filming line → Task 5. Tracker at 15 samples a second, 640 px, GPU then CPU, the engine's landmark file, progress → Task 3. Typed height, weight, load, view, converted and remembered per client → Tasks 3 and 5. `functions-engine/` Python callable, region, token and role checks, the 2 MB and 90 s caps, `review_pose`, writes nothing → Task 6. Pin from GitHub at `v2026.12` → Task 6 (the tag itself is Josh's step after merge, recorded in Global Constraints and the README). `review_pose` with `session_fits`, the CLI on the same path, tests on the fixtures → Task 2. The dependency split → Task 1. Sessions, clips as gzipped Bytes rounded to four places, the 90 s cap, rules coach only, the athlete picker and *No one yet* → Tasks 5 and 7. No Cloud Storage; *Save video* saves to the device through the share sheet or a download (Josh's addition, 2026-12-17) → Global Constraints, Tasks 4 and 5. Breakdown reusing the eight modules and not the desktop ones, reads in client units, warnings in the engine's words, Confirm and Change, Open in Studio with the fit, stance, toe out and camera, the story's first step → Task 4. Offline: tracking with no signal, the kept session, *Analyse when connected* → Tasks 5 and 7. WebAssembly and the model served and cached by the app → Tasks 3 and 8.
- Builder's calls recorded for the coach to check: the tag `v2026.12` is made on `main` after merge, never on a feature branch, so the Python codebase cannot deploy before then and the README says so; the model and MediaPipe files are fetched by `npm run build` with hash pins and never committed (the engine's code copy is committed as the spec asks, the 9 MB Google model is not engine code); an inferred read shows "about" before its value, a measured one shows the value plain, and the words measured, inferred and confirmed never reach the phone; the breakdown has no rim pass around the Ideal; `Film a set` is a file input with `capture="environment"` (iOS opens the camera straight into it) rather than `getUserMedia` and a recorder; frames are seeked, not played; the Mac page can track and download the landmark file but cannot analyse (the review lives on the server); the second clip's stem is its view, or `clipN` when the view is "let the engine say"; the saved video file is named by date and view only, never by the label, because it lands in Photos; `review_pose` rebuilds `px_per_m`, `cameras` and `videos` from the session fits, which drops a third video's entries that the old fit.json would have carried (a session never has more than two parts, so no fixture moves); the gate stores the workspace id next to the remembered coach so the offline pass can still save a session later; a clip longer than 90 s is refused on the phone before any call and again on the server.
- Not in this plan: Cloud Storage (saving the video to the cloud); reading earlier sessions back from Firestore on another phone (the phone's own store lists them); a lesson video from the phone; patterns other than the goblet squat card's; the engine tag and any deploy; signing the side clip's pelvis read (still open from Part 1).
