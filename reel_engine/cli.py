"""reel-engine command line.

  reel-engine render INPUT.mp4 SPEC.json -o OUT.mp4 [--assets DIR]
  reel-engine cover [INPUT.mp4] SPEC.json -o COVER.jpg   # only the cover image (see "cover" in the spec)
  reel-engine transcribe INPUT.mp4                # word timings as JSON (for writing overlays)
  reel-engine reps INPUT.mov [--in S --out S]     # bottom of each squat rep as JSON (for freezes)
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
    if " rubberband " in flt:
        print("ok   rubberband (optional) - audio_fx pitch uses it")
    else:
        print("note rubberband (optional) not in this ffmpeg - audio_fx pitch falls back to asetrate + atempo "
              "(same length and pitch, slightly grainier); everything else is unaffected")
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
    d = sub.add_parser("doctor", help="check that everything the engine needs is in place")
    d.add_argument("--assets", default=default_assets())
    d.set_defaults(fn=cmd_doctor)
    a = p.parse_args(argv)
    if a.cmd in ("render", "cover") and a.input and a.input.endswith(".json") and a.spec and not a.spec.endswith(".json"):
        a.input, a.spec = a.spec, a.input
    try:
        a.fn(a)
    except (ValueError, FileNotFoundError, RuntimeError) as e:
        print(f"error: {e}", file=sys.stderr)
        sys.exit(2)


if __name__ == "__main__":
    main()
