"""reel-engine command line.

  reel-engine render INPUT.mp4 SPEC.json -o OUT.mp4 [--assets DIR]
  reel-engine cover [INPUT.mp4] SPEC.json -o COVER.jpg   # only the cover image (see "cover" in the spec)
  reel-engine voice list | add NAME --voice-id ID | say NAME "line" -o out.wav   # voiceover voices
  reel-engine transcribe INPUT.mp4                # word timings as JSON (for writing overlays)
  reel-engine reps INPUT.mov [--in S --out S]     # bottom of each squat rep as JSON (for freezes)
  reel-engine review VIDEO... --exercise squat --session DIR [--view front|side|auto] [--height M] [--weight KG] [--load KG]
                     [--clean-reps 1-5] [--render | --compose OVERLAY.zip [--no-review]] [-o OUT.mp4] [--layout over|beside]
                                                  # Human Body Engineer: fit.json + <video>.review.json per video
  reel-engine reference --session DIR [--exercise squat] [--reps 1-5] [--allow-warnings] [--allow-load] [--out JSON] [--write] [--repo DIR]
                                                  # the coach's reference curves from a reviewed session: print, --out, or --write
  reel-engine lesson VIDEO --session DIR (--plan | [--overlay ZIP]) [--name NAME] [--slow 1|2] [--freezes N]
                     [--show ideal|fault] [-o OUT.mp4]
                                                  # Body Engineer teaching video: --plan, the page's export, then --overlay
  reel-engine alpha-clip FRAMES.zip -o OUT.mov    # transparent PNG frames (Anatomy Studio) -> alpha cutaway clip
  reel-engine anatomy-clip --setup JSON -o OUT.mov  # Anatomy Studio shot, rendered headless -> alpha cutaway clip
  reel-engine doctor                              # check ffmpeg, encoders, models, fonts
"""
import argparse
import json
import os
import sys
from pathlib import Path

from . import __version__, media


def default_assets():
    return Path(os.environ.get("REEL_ENGINE_ASSETS") or Path.cwd() / "assets")


def cmd_render(a):
    from .render import Job
    spec_path = Path(a.spec)
    spec = json.loads(spec_path.read_text())
    job = Job(spec, a.input, a.output, a.assets, spec_dir=spec_path.parent, cache=a.cache,
              log=(lambda *x: None) if a.quiet else (lambda *x: print(*x, file=sys.stderr, flush=True)))
    job.run(keep_work=a.keep_work, dry_run=a.dry_run)


def cmd_cover(a):
    from .render import Job
    spec_path = Path(a.spec)
    spec = json.loads(spec_path.read_text())
    job = Job(spec, a.input, a.output, a.assets, spec_dir=spec_path.parent, cache=a.cache,
              log=(lambda *x: None) if a.quiet else (lambda *x: print(*x, file=sys.stderr, flush=True)))
    job.run(keep_work=a.keep_work, dry_run=a.dry_run, cover_only=True, cover_out=a.output)


def cmd_voice(a):
    from . import voice
    from .brand import Brand
    brand = Brand(Path(a.assets) / "brand" / a.brand)
    if a.action == "list":
        local = voice.load_voices(brand.dir)
        print(f"voices.json ({voice.voices_file(brand.dir)}):")
        for name, cfg in local.items():
            if not name.startswith("_"):
                mark = " (default)" if local.get("_default") == name else ""
                print(f"  {name}{mark}: {cfg.get('provider', 'elevenlabs')} {cfg.get('voice_id') or cfg.get('name') or ''}")
        if os.environ.get(voice.KEY_ENV):
            print("ElevenLabs account:")
            for v in voice.list_remote_voices():
                print(f"  {v['name']} ({v['category']}): {v['voice_id']}")
        else:
            print(f"(set {voice.KEY_ENV} to list the voices in your ElevenLabs account)")
    elif a.action == "add":
        if a.system:
            cfg = {"provider": "system", **({"name": a.system_voice} if a.system_voice else {})}
        else:
            if not a.voice_id:
                raise ValueError("give --voice-id (from `reel-engine voice list` or ElevenLabs), or --system")
            cfg = {"provider": "elevenlabs", "voice_id": a.voice_id, "model": a.model or voice.DEFAULT_MODEL}
            if a.settings:
                cfg["settings"] = json.loads(a.settings)
        f = voice.save_voice(brand.dir, a.name, cfg, a.default)
        print(f"saved voice {a.name!r} in {f}")
    else:                                              # say: preview one line
        name, cfg = voice.resolve(voice.load_voices(brand.dir), a.name)
        cache = Path(a.cache or os.environ.get("REEL_ENGINE_CACHE") or Path.home() / ".cache" / "reel-engine")
        out = voice.speak(a.text, cfg, cache)
        import shutil
        shutil.copyfile(out["wav"], a.output)
        print(f"{a.output}: {out['duration']:.2f} s, {len(out['words'])} words"
              f"{' (from the cache)' if out['cached'] else ''}")


def cmd_transcribe(a):
    from . import speech
    model = Path(os.environ.get("REEL_ENGINE_WHISPER_MODEL") or Path(a.assets) / "models" / "ggml-small.en.bin")
    with media.quiet_native_logs():
        words = speech.transcribe(a.input, model)
    print(json.dumps(words, indent=1))


def cmd_reps(a):
    from . import reps
    from .render import Job
    src = Path(a.input)
    if not src.exists():
        raise FileNotFoundError(f"video not found: {src}")
    job = Job({}, src, os.devnull, a.assets, cache=a.cache,
              log=lambda *x: print(*x, file=sys.stderr, flush=True))
    data = job.source_pose(src, why=" (whole clip, cached for later renders)")
    found = reps.find_reps(data, a.start, a.end)
    print(json.dumps({"source": str(src), "range": [a.start, a.end], "fps": data["fps"],
                      "reps": found}, indent=1))


def clean_reps_arg(v):
    """--clean-reps: an integer, clamped to 1..5 (as the page's control)."""
    return max(1, min(5, int(v)))


def reps_arg(v):
    """--reps: a range `a-b` or a comma list, 1-based, as a list of rep numbers."""
    v = v.strip()
    if "-" in v:
        lo, hi = (int(x) for x in v.split("-", 1))
        return list(range(lo, hi + 1))
    return [int(x) for x in v.split(",")]


def cmd_review(a):
    from .body import review
    log = lambda *x: print(*x, file=sys.stderr, flush=True)
    videos, session = [Path(v) for v in a.videos], Path(a.session)
    if a.output and len(videos) > 1:
        raise ValueError("-o names one review video: give one video, or leave -o out "
                         "(each goes to <session>/<video>.review.mp4)")
    existing = [session / f"{v.stem}.review.json" for v in videos]
    reuse = a.review is False or (a.review is None and bool(a.compose) and all(p.exists() for p in existing))
    if reuse:
        if not (a.render or a.compose):
            raise ValueError("--no-review only renders: give --render or --compose")
        missing = [p.name for p in existing if not p.exists()]
        if missing:
            raise FileNotFoundError(f"--no-review: no {', '.join(missing)} in {session} (review the video first)")
        log(f"using the session's {', '.join(p.name for p in existing)} (--review reviews the video again)")
        fit_path, reviews = session / "fit.json", existing
    else:
        out = review.run_review(videos, a.exercise, a.view, session, height_m=a.height,
                                weight_kg=a.weight, load_kg=a.load, clean_reps=a.clean_reps,
                                pose_source=review.default_pose_source(a.assets, a.cache, log), log=log)
        fit_path, reviews = out["fit"], out["reviews"]
    if a.render or a.compose:
        from .body import render
        for video in videos:
            out_path = Path(a.output) if a.output else session / f"{video.stem}.review.mp4"
            # layout None: the overlay zip's, else beside for landscape / over for portrait (render.render_review)
            written = render.render_review(session, video, out_path, overlay_zip=a.compose, layout=a.layout, log=log)
            print(f"wrote {written}", file=sys.stderr)
    print(json.dumps({"fit": str(fit_path), "reviews": [str(r) for r in reviews]}, indent=1))


def cmd_reference(a):
    from .body import reference
    out = reference.build(a.session, a.exercise, a.reps, a.allow_warnings, a.allow_load)
    doc, rep = out["reference"], out["report"]
    if a.write:
        # Both files from --repo, checked before either is written, so the pair never splits.
        json_path, js_path = reference.repo_paths(a.repo, a.exercise)
        for folder, rel in ((js_path.parent, "tools/anatomy-studio/lower"), (json_path.parent.parent, "reel_engine/body")):
            if not folder.is_dir():
                raise FileNotFoundError(f"no {rel} in {Path(a.repo).resolve()} (--repo is the engine checkout)")
    print("clips: " + ", ".join(f"{v} {stem}" for v, stem in rep["clips"].items()))
    for name, values in doc["curves"].items():
        print(f"{name}: {', '.join(f'{x:g}' for x in values)}")
    print("samples per bin:")
    for name, counts in rep["samples_per_bin"].items():
        print(f"  {name}: {', '.join(str(n) for n in counts)}")
    print("spread at the bottom: " + ", ".join(f"{k} {v:.3g}" for k, v in rep["spread_at_bottom"].items()))
    print("reps used: " + "; ".join(f"{v} {', '.join(str(i) for i in r)}" for v, r in doc["source"]["reps_used"].items()))
    print("skipped: " + ("; ".join(rep["skipped"]) if rep["skipped"] else "none"))
    if a.out:
        reference.write_json(doc, a.out)
        print(f"wrote {a.out}", file=sys.stderr)
    if a.write:
        reference.write_json(doc, json_path)
        reference.write_js(doc, js_path)
        print(f"wrote {json_path} and {js_path}", file=sys.stderr)


def cmd_lesson(a):
    from .body import lesson
    from .render import Job
    log = lambda *x: print(*x, file=sys.stderr, flush=True)
    video, session = Path(a.video), Path(a.session)
    if not video.exists():
        raise FileNotFoundError(f"video not found: {video}")
    job = Job({}, video, os.devnull, a.assets, cache=a.cache, log=log)
    if a.plan:
        opts = {"name": a.name, "slow": a.slow, "freezes": a.freezes, "show": a.show, "size": "1080x1920"}
        out = lesson.plan_stage(video, session, opts, job)
        print(json.dumps({"plan": str(out["plan"]), "masks": str(out["masks"]),
                          "next": f"load {session} with {out['plan'].name} in the Body Engineer page, Export lesson "
                                  f"frames, then: reel-engine lesson {video.name} --session {session} "
                                  f"--overlay {video.stem}_lesson_overlay.zip"}, indent=1))
        return
    out = lesson.compose_stage(video, session, a.overlay, a.output, job)
    print(json.dumps({"video": str(out), "spec": str(out.parent / f"{video.stem}.lesson.spec.json"),
                      "duration": round(media.probe(out)["duration"], 2)}, indent=1))


def cmd_alpha_clip(a):
    info = media.alpha_clip(a.frames, a.output, fps=a.fps, loops=a.loop)
    print(f"{a.output}: {info['frames']} frames, {info['seconds']} s, {info['width']}x{info['height']}, transparent"
          f' (use it as a cutaway with "alpha": true)', file=sys.stderr)


def studio_dir():
    d = Path(os.environ.get("ANATOMY_STUDIO") or Path(__file__).resolve().parents[1] / "tools" / "anatomy-studio")
    if not (d / "headless" / "export.cjs").exists():
        raise FileNotFoundError(f"Anatomy Studio not found at {d} (install the engine with pip install -e from the "
                                f"repo, or set ANATOMY_STUDIO)")
    return d


def cmd_anatomy_clip(a):
    import shutil
    import subprocess
    import tempfile
    try:
        setup = json.loads(a.setup)
    except json.JSONDecodeError as e:
        raise ValueError(f"--setup must be JSON, e.g. '{{\"Region\": \"Lower\", \"Pattern\": \"Knees caving\"}}': {e}")
    if not isinstance(setup, dict):
        raise ValueError("--setup must be a JSON object of control name -> value")
    script = studio_dir() / "headless" / "export.cjs"
    node = shutil.which("node")
    if not node:
        raise FileNotFoundError("node is not installed (Anatomy Studio renders in headless Chromium through Node)")
    if a.list:
        r = subprocess.run([node, str(script), "--list", "--setup", json.dumps(setup)], capture_output=True, text=True)
        if r.returncode:
            raise RuntimeError(r.stderr.strip() or "anatomy export failed")
        for c in json.loads(r.stdout):
            opts = f"  [{' | '.join(map(str, c['options']))}]" if c.get("options") else ""
            print(f"{c['name']} = {c['value']}{opts}")
        return
    if not a.output:
        raise ValueError("-o OUT.mov is required (or use --list)")
    tmp = Path(tempfile.mkdtemp(prefix="anatomy-"))
    try:
        cmd = [node, str(script), "--setup", json.dumps(setup), "--out", str(tmp), "--size", a.size,
               "--clip", "hold" if a.hold else "rep"]
        if a.seconds:
            cmd += ["--seconds", str(a.seconds)]
        print(f"anatomy: rendering {json.dumps(setup)} at {a.size} (about 1.5 s a frame without a GPU)",
              file=sys.stderr, flush=True)
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode:
            raise RuntimeError(r.stderr.strip() or "anatomy export failed")
        info = media.alpha_clip(tmp, a.output, fps=30, loops=a.loop)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    print(f"{a.output}: {info['frames']} frames, {info['seconds']} s, {info['width']}x{info['height']}, transparent"
          f' (use it as a cutaway with "alpha": true)', file=sys.stderr)


def cmd_doctor(a):
    ok = True
    def line(good, what, detail=""):
        nonlocal ok
        ok &= good
        print(f"{'ok  ' if good else 'FAIL'} {what}{(' - ' + detail) if detail else ''}")
    exe = media.ffmpeg()
    line(Path(exe).exists() or bool(exe), "ffmpeg", exe)
    enc = media.run(["-hide_banner", "-encoders"], capture_output=True, text=True).stdout
    flt = media.run(["-hide_banner", "-filters"], capture_output=True, text=True).stdout
    line("libx264" in enc, "H.264 encoder (libx264)")
    for f in ("loudnorm", "silencedetect", "colorchannelmixer", "lutrgb", "tblend", "signalstats"):
        line(f" {f} " in flt, f"filter {f}")
    fx_filters = ("atempo", "asetrate", "aecho", "acompressor", "alimiter", "asoftclip", "afftfilt", "aevalsrc",
                  "amix", "adelay", "zoompan", "eq", "colorbalance", "vignette")
    missing = [f for f in fx_filters if f" {f} " not in flt]
    line(not missing, "filters for parody effects (speed, audio_fx, sfx, hype)",
         f"missing: {', '.join(missing)}" if missing else "")
    from . import voice as _voice
    try:
        from .brand import Brand as _Brand
        vs = _voice.load_voices(_Brand(Path(a.assets) / "brand" / "iron-gang").dir)
    except FileNotFoundError:
        vs = {}
    names = [k for k in vs if not k.startswith("_")]
    if any(vs[k].get("provider", "elevenlabs") == "elevenlabs" for k in names):
        line(bool(os.environ.get(_voice.KEY_ENV)), "ElevenLabs API key for voiceover",
             f"{_voice.KEY_ENV} is set" if os.environ.get(_voice.KEY_ENV) else f"set {_voice.KEY_ENV}")
    print(f"{'ok  ' if names else 'note'} voiceover voices: {', '.join(names) if names else 'none yet (reel-engine voice add)'}")
    if " rubberband " in flt:
        print("ok   rubberband (optional) - audio_fx pitch uses it")
    else:
        print("note rubberband (optional) not in this ffmpeg - audio_fx pitch falls back to asetrate + atempo "
              "(same length and pitch, slightly grainier); everything else is unaffected")
    import shutil as _sh
    import subprocess as _sp
    nm = Path(os.environ.get("ANATOMY_NODE_MODULES") or Path.home() / ".cache/reel-engine-dev/node/node_modules")
    libs = [f for f in ("three/build/three.module.js", "lil-gui/dist/lil-gui.esm.js", "jszip/dist/jszip.min.js")
            if not (nm / f).exists()]
    node = _sh.which("node")
    pw = bool(node) and _sp.run([node, "-e", "try{require('playwright')}catch(e){require(require('path').join("
                                 "require('child_process').execSync('npm root -g').toString().trim(),'playwright'))}"],
                                capture_output=True).returncode == 0
    try:
        studio_dir()
        found = True
    except FileNotFoundError:
        found = False
    anat_ok = bool(node) and pw and not libs and found
    print(f"{'ok  ' if anat_ok else 'note'} anatomy-clip (optional): "
          + ("node, Playwright, Three.js, lil-gui and JSZip found" if anat_ok else
             "; ".join(x for x in ("" if node else "node missing", "" if pw else "Playwright missing",
                                   "" if found else "Anatomy Studio folder missing",
                                   f"run: npm install --prefix ~/.cache/reel-engine-dev/node three@0.170.0 "
                                   f"lil-gui@0.19.2 jszip@3.10.1" if libs else "") if x)))
    assets = Path(a.assets)
    for name, env in (("ggml-small.en.bin", "REEL_ENGINE_WHISPER_MODEL"), ("pose_landmarker_full.task", "REEL_ENGINE_POSE_MODEL")):
        p = Path(os.environ.get(env) or assets / "models" / name)
        line(p.exists(), f"model {name}", f"{p} ({p.stat().st_size / 1e6:.0f} MB)" if p.exists() else f"missing: {p}")
    brand = assets / "brand" / "iron-gang"
    try:
        from .brand import Brand
        b = Brand(brand)
        for f in b.get("fonts", []):
            p = b.dir / f["file"]
            line(p.exists(), f"font {f['family']}", str(p))
        for key in ("logo", "endcard"):
            if b.get(key):
                p = b.dir / b.get(key)
                line(p.exists(), f"brand {key}", str(p))
    except FileNotFoundError as e:
        line(False, "brand", str(e))
    for mod in ("PIL", "numpy", "pywhispercpp", "mediapipe", "cv2"):
        try:
            __import__(mod); line(True, f"python package {mod}")
        except Exception as e:
            line(False, f"python package {mod}", str(e))
    sys.exit(0 if ok else 1)


def main(argv=None):
    p = argparse.ArgumentParser(prog="reel-engine", description="Headless Reel Studio renderer")
    p.add_argument("--version", action="version", version=__version__)
    sub = p.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("render", help="render a video from a JSON spec")
    r.add_argument("input", nargs="?", help="video file (clips without a 'source' use this)")
    r.add_argument("spec", help="JSON spec file")
    r.add_argument("-o", "--output", required=True)
    r.add_argument("--assets", default=default_assets(), help="folder with models/ and brand/ (default ./assets or $REEL_ENGINE_ASSETS)")
    r.add_argument("--cache", help="cache folder for transcripts and pose data")
    r.add_argument("--keep-work", action="store_true", help="keep the intermediate PNGs and ffmpeg command")
    r.add_argument("--dry-run", action="store_true", help="print the timeline and ffmpeg command, don't render")
    r.add_argument("-q", "--quiet", action="store_true")
    r.set_defaults(fn=cmd_render)
    c = sub.add_parser("cover", help="make only the cover image (spec \"cover\" settings; frame from the reel by default)")
    c.add_argument("input", nargs="?", help="video file (clips without a 'source' use this)")
    c.add_argument("spec", help="JSON spec file")
    c.add_argument("-o", "--output", required=True, help="cover image (.jpg or .png)")
    c.add_argument("--assets", default=default_assets())
    c.add_argument("--cache", help="cache folder for transcripts and pose data")
    c.add_argument("--keep-work", action="store_true")
    c.add_argument("--dry-run", action="store_true", help="print the cover plan, don't make it")
    c.add_argument("-q", "--quiet", action="store_true")
    c.set_defaults(fn=cmd_cover)
    vo = sub.add_parser("voice", help="voiceover voices: list, add a voice, or say a line")
    vo.add_argument("action", choices=("list", "add", "say"))
    vo.add_argument("name", nargs="?", help="voice name (add, say)")
    vo.add_argument("text", nargs="?", help="line to say (say)")
    vo.add_argument("--voice-id", help="ElevenLabs voice ID (add)")
    vo.add_argument("--model", help=f"ElevenLabs model (add; default eleven_multilingual_v2)")
    vo.add_argument("--settings", help='voice settings JSON (add), e.g. \'{"stability": 0.5, "similarity_boost": 0.8}\'')
    vo.add_argument("--system", action="store_true", help="add a system voice (say / espeak) for drafts")
    vo.add_argument("--system-voice", help="system voice name, e.g. Fred (add --system)")
    vo.add_argument("--default", action="store_true", help="make it the brand's default voice (add)")
    vo.add_argument("-o", "--output", default="voice.wav", help="output WAV (say)")
    vo.add_argument("--brand", default="iron-gang")
    vo.add_argument("--assets", default=default_assets())
    vo.add_argument("--cache")
    vo.set_defaults(fn=cmd_voice)
    t = sub.add_parser("transcribe", help="print word timings as JSON")
    t.add_argument("input")
    t.add_argument("--assets", default=default_assets())
    t.set_defaults(fn=cmd_transcribe)
    rp = sub.add_parser("reps", help="find the bottom of each squat rep (JSON)")
    rp.add_argument("input")
    rp.add_argument("--in", dest="start", type=float, default=None, help="only reps whose bottom is after S seconds")
    rp.add_argument("--out", dest="end", type=float, default=None, help="only reps whose bottom is before S seconds")
    rp.add_argument("--assets", default=default_assets())
    rp.add_argument("--cache", help="cache folder (shared with render)")
    rp.set_defaults(fn=cmd_reps)
    rv = sub.add_parser("review", help="Human Body Engineer: review videos of a set into a session folder (JSON)")
    rv.add_argument("videos", nargs="+")
    rv.add_argument("--exercise", required=True, help="exercise card, e.g. squat")
    rv.add_argument("--view", choices=("front", "side", "auto"), default="auto")
    rv.add_argument("--session", required=True, help="session folder (fit.json and reviews are written here)")
    rv.add_argument("--height", type=float, default=None, help="client height in metres (default: the session's, else 1.78)")
    rv.add_argument("--weight", type=float, default=None, help="client weight in kg")
    rv.add_argument("--load", type=float, default=None, help="load in kg")
    rv.add_argument("--clean-reps", type=clean_reps_arg, default=3, help="reps shown without the overlay first (1-5)")
    rv.add_argument("--render", action="store_true", help="render the review MP4 (the video with the skeleton)")
    rv.add_argument("--compose", metavar="OVERLAY.zip", help="render the review MP4 with the page's overlay export on it")
    rv.add_argument("--review", action=argparse.BooleanOptionalAction, default=None,
                    help="--no-review renders the session's existing <video>.review.json without reviewing again "
                         "(the default with --compose when it exists); --review always reviews first")
    rv.add_argument("-o", "--output", help="output video (--render/--compose, one video)")
    rv.add_argument("--layout", choices=("over", "beside"), default=None,
                    help="default: the overlay zip's, else beside for landscape, over for portrait")
    rv.add_argument("--assets", default=default_assets())
    rv.add_argument("--cache", help="cache folder (shared with render)")
    rv.set_defaults(fn=cmd_review)
    rf = sub.add_parser("reference", help="the coach's reference curves from a reviewed session (print, --out, --write)")
    rf.add_argument("--session", required=True, help="session folder with one front and one side review")
    rf.add_argument("--exercise", default="squat")
    rf.add_argument("--reps", type=reps_arg, default=None, help="reps to use, 1-based: a range 1-5 or a list 1,3,5 (default all)")
    rf.add_argument("--allow-warnings", action="store_true", help="build from clips that carry footage warnings")
    rf.add_argument("--allow-load", action="store_true", help="build from clips filmed with a load (the reference is bodyweight)")
    rf.add_argument("--out", help="write the reference JSON here")
    rf.add_argument("--write", action="store_true", help="write the package JSON and the Studio's reference.js, both under --repo")
    rf.add_argument("--repo", default=".", help="engine checkout for --write (default: the current folder)")
    rf.set_defaults(fn=cmd_reference)
    ls = sub.add_parser("lesson", help="Body Engineer: a teaching video from a review (--plan, then compose)")
    ls.add_argument("video")
    ls.add_argument("--session", required=True, help="the review's session folder")
    stage = ls.add_mutually_exclusive_group()
    stage.add_argument("--plan", action="store_true", help="stage 1: write <video>.lesson.json for the page")
    stage.add_argument("--overlay", metavar="ZIP", help="stage 2 with the page's <video>_lesson_overlay.zip "
                                                        "(without it: the skeleton only)")
    ls.add_argument("--name", help="client name on the title (--plan)")
    ls.add_argument("--slow", type=int, choices=(1, 2), default=None, help="slow reps (--plan; default by length)")
    ls.add_argument("--freezes", type=int, default=2, help="freezes in the slow reps (--plan)")
    ls.add_argument("--show", choices=("ideal", "fault"), default="ideal", help="what the page's Ideal shows (--plan)")
    ls.add_argument("-o", "--output", help="output video (default <session>/<video>.lesson.mp4)")
    ls.add_argument("--assets", default=default_assets())
    ls.add_argument("--cache", help="cache folder (shared with render)")
    ls.set_defaults(fn=cmd_lesson)
    ac = sub.add_parser("alpha-clip", help="PNG frames with transparency (.zip or folder) -> ProRes 4444 .mov / VP9 .webm")
    ac.add_argument("frames", help="the Anatomy Studio export (.zip) or a folder of PNGs")
    ac.add_argument("-o", "--output", required=True, help="clip to write: .mov (ProRes 4444) or .webm (VP9 with alpha)")
    ac.add_argument("--fps", type=float, default=30)
    ac.add_argument("--loop", type=int, default=1, help="play the frames N times (e.g. 3 reps from a one-rep export)")
    ac.set_defaults(fn=cmd_alpha_clip)
    an = sub.add_parser("anatomy-clip", help="render an Anatomy Studio shot headless -> transparent cutaway clip")
    an.add_argument("--setup", default="{}", help='JSON of control name -> value as the studio shows them, applied in '
                    'order, e.g. \'{"Region": "Lower", "Pattern": "Knees caving", "Side by side": true, '
                    '"Left figure": "Ideal", "Camera": "Front"}\'')
    an.add_argument("-o", "--output", help="clip to write: .mov (ProRes 4444) or .webm (VP9 with alpha)")
    an.add_argument("--size", default="1080x1920", help="1080x1920 (default), 536x1920, 1080x1080 or 1920x1080")
    an.add_argument("--hold", action="store_true", help="hold the pose (2 s) instead of one rep")
    an.add_argument("--seconds", type=float, help="clip length before --loop (default: one rep, or 2 s with --hold)")
    an.add_argument("--loop", type=int, default=1, help="play the clip N times")
    an.add_argument("--list", action="store_true", help="print the controls and options for this setup, render nothing")
    an.set_defaults(fn=cmd_anatomy_clip)
    d = sub.add_parser("doctor", help="check that everything the engine needs is in place")
    d.add_argument("--assets", default=default_assets())
    d.set_defaults(fn=cmd_doctor)
    a = p.parse_args(argv)
    if a.cmd in ("render", "cover") and a.input and a.input.endswith(".json") and a.spec and not a.spec.endswith(".json"):
        a.input, a.spec = a.spec, a.input
    try:
        a.fn(a)
    except (ValueError, FileNotFoundError, RuntimeError, KeyError) as e:
        print(f"error: {e}", file=sys.stderr)
        sys.exit(2)


if __name__ == "__main__":
    main()
