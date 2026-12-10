"""The review MP4: the raw video with the skeleton (and the page's Ideal overlay) on it.

  live    skeleton from schedule["skeleton_in"] over the rest of the clip, the overlay from its own start times
  replay  the raw video to replay["to"], then the replay["from"]..["to"] stretch again with the skeleton
          and the overlay from that stretch's first frame

The schedule is the overlay zip's (manifest "schedule": the page's clean reps and replay choice) when it has
one, else the review's. Layers are PNG sequences listed in ffconcat files (the Job.write_layer approach,
copied, not imported), laid on the video with `overlay`, the Ideal first and the skeleton on top (as the page
draws them); H.264, 30 fps, no audio.
"""
import json
import math
import shutil
import zipfile
from pathlib import Path

from PIL import Image

from .. import media, pose as pose_mod
from . import draw

FPS = 30
FADE = 0.5            # seconds the skeleton takes to fade in
DEFAULT_HEIGHT_M = draw.DEFAULT_HEIGHT_M


def default_layout(w, h):
    """`beside` for landscape sources, `over` for portrait (and square)."""
    return "beside" if w > h else "over"


def read_overlay(zip_path, work_dir):
    """Extract an overlay zip ({"fps", "start", "layout", "frames": [names]} + the PNGs) into work_dir;
    returns [{"start": manifest start + i / fps, "png": Path}] in manifest order."""
    work = Path(work_dir)
    work.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zip_path) as z:
        manifest = json.loads(z.read("manifest.json"))
        fps, start = float(manifest["fps"]), float(manifest["start"])
        out = []
        for i, name in enumerate(manifest["frames"]):
            if Path(name).name != name or name in ("", ".", ".."):
                raise ValueError(f"{zip_path}: frame name {name!r} is not a plain file name")
            png = work / name
            png.write_bytes(z.read(name))
            out.append({"start": start + i / fps, "png": png})
    return out


def overlay_manifest(zip_path):
    """A zip's manifest.json as a dict."""
    with zipfile.ZipFile(zip_path) as z:
        return json.loads(z.read("manifest.json"))


def overlay_layout(zip_path):
    """The layout a zip's manifest names ("over" or "beside"), or None."""
    return overlay_manifest(zip_path).get("layout")


SCHEDULE_KEYS = ("mode", "skeleton_in", "ideal_in", "replay")


def _same_schedule(a, b):
    def norm(v):
        if isinstance(v, dict):
            return {k: norm(x) for k, x in v.items()}
        return round(float(v), 3) if isinstance(v, (int, float)) and not isinstance(v, bool) else v
    return all(norm(a.get(k)) == norm(b.get(k)) for k in SCHEDULE_KEYS)


def pick_schedule(review, manifest, log=print):
    """The schedule to render: the overlay manifest's (the page's clean reps and replay choice) when it has
    one, else the review's. Says so when the two differ."""
    sch = review["schedule"]
    m = (manifest or {}).get("schedule")
    if not isinstance(m, dict):
        return sch
    if not _same_schedule(sch, m):
        log(f"note: the overlay's schedule ({m.get('mode')}, clean reps {m.get('clean_reps', '?')}) differs from "
            f"the review's ({sch.get('mode')}, clean reps {review.get('clean_reps', '?')}); using the overlay's")
    return {k: m.get(k) for k in SCHEDULE_KEYS}


def canvas_plan(layout, w, ow):
    """(pane, ov_x): the width padded to the right of a `w`-wide video, and where the overlay PNGs (`ow`
    wide, 0 = no overlay) are laid. Only `beside` with an overlay gets a pane."""
    if layout != "beside" or not ow:
        return 0, 0
    return (ow - w, 0) if ow > w else (w // 2, w)


def _write_layer(folder, items, total, size):
    """ffconcat listing of full-size PNGs: items = [{"start", "end", "png"}] (seconds on the output
    timeline), blank frames between and after them, up to `total`."""
    folder.mkdir(parents=True, exist_ok=True)
    blank = folder / "blank.png"
    Image.new("RGBA", size, (0, 0, 0, 0)).save(blank)
    lines, cur = ["ffconcat version 1.0"], 0.0
    for it in sorted(items, key=lambda f: f["start"]):
        start, end = max(it["start"], cur), min(it["end"], total)
        if end - start < 0.01:
            continue
        if start - cur > 0.005:
            lines += [f"file '{blank.resolve()}'", f"duration {start - cur:.4f}"]
        lines += [f"file '{Path(it['png']).resolve()}'", f"duration {end - start:.4f}"]
        cur = end
    if total - cur > 0.005:
        lines += [f"file '{blank.resolve()}'", f"duration {total - cur:.4f}"]
    lines.append(f"file '{blank.resolve()}'")
    listing = folder / "layer.ffconcat"
    listing.write_text("\n".join(lines) + "\n")
    return listing


def _rep_reads(review, t):
    """The per-rep reads of the rep whose [start, end) contains source time t, else {}."""
    for rep, reads in zip(review["reps"], review["reads"]["per_rep"]):
        if rep["start"] <= t < rep["end"]:
            return reads
    return {}


def _skeleton_frames(work, review, data, fit_info, size, out_start, total, src_of):
    """PNGs of the skeleton at the pose fps from output time out_start to total; the alpha fades in over
    FADE seconds from out_start. Frames where the body isn't seen are left out (a gap in the layer)."""
    fps = data["fps"]
    folder = work / "skeleton"
    folder.mkdir(parents=True, exist_ok=True)
    opts = {"thresholds": review.get("thresholds") or {}, "height_m": fit_info["height_m"]}
    items = []
    n = int(math.ceil((total - out_start) * fps - 1e-9))
    for k in range(max(0, n)):
        t_out = out_start + k / fps
        t_src = src_of(t_out)
        lm = pose_mod.at(data, t_src)
        img = Image.new("RGBA", size, (0, 0, 0, 0))
        opts["alpha"] = min(1.0, (t_out - out_start) / FADE) if FADE > 0 else 1.0
        if not draw.skeleton(img, lm, fit_info["px_per_m"], _rep_reads(review, t_src), opts):
            continue
        png = folder / f"s{k:05d}.png"
        img.save(png, compress_level=1)
        items.append({"start": t_out, "end": t_out + 1.0 / fps, "png": png})
    return items


def _quote(args):
    return " ".join(a if a.replace("/", "").replace(".", "").replace("-", "").replace("_", "").replace(":", "").isalnum()
                    else f"'{a}'" for a in args)


def render_review(session, video, out, overlay_zip=None, layout=None, log=print):
    """Write the review MP4 for `video` from the session's <stem>.review.json / .pose.json (and fit.json
    for the scale). `layout` None takes the overlay manifest's, else default_layout(w, h); `beside` with an
    overlay pads the canvas to the right by the pane width (see canvas_plan): the overlay PNG width minus the
    video width when the PNGs are wider than the video (they are the whole canvas, placed at 0,0), else half
    the video width (the PNGs are the pane, placed at x = video width). No overlay: no pane. The schedule is
    the manifest's when it carries one (pick_schedule). Returns `out`."""
    session, video, out = Path(session), Path(video), Path(out)
    stem = video.stem
    review = json.loads((session / f"{stem}.review.json").read_text())
    data = json.loads((session / f"{stem}.pose.json").read_text())
    fit_json = session / "fit.json"
    fit = json.loads(fit_json.read_text()) if fit_json.exists() else {}
    fit_info = {"px_per_m": (fit.get("px_per_m") or {}).get(stem), "height_m": fit.get("height_m") or DEFAULT_HEIGHT_M}

    info = media.probe(video)
    w, h, duration = info["width"], info["height"], info["duration"]
    manifest = overlay_manifest(overlay_zip) if overlay_zip else {}
    sch = pick_schedule(review, manifest, log)
    work = session / ".work" / stem
    if work.exists():
        shutil.rmtree(work)
    work.mkdir(parents=True)

    replay = sch.get("replay")
    if replay:
        r_from, r_to = max(0.0, replay["from"]), min(duration, replay["to"])
        total = r_to + (r_to - r_from)
        skeleton_out = r_to
        src_of = lambda t: t if t < r_to else r_from + (t - r_to)
    else:
        r_from = r_to = None
        total = duration
        skeleton_out = sch.get("skeleton_in")
        src_of = lambda t: t

    ov_frames = read_overlay(overlay_zip, work / "overlay") if overlay_zip else []
    if layout is None:
        layout = manifest.get("layout") or default_layout(w, h)
    ow = oh = 0
    if ov_frames:
        with Image.open(ov_frames[0]["png"]) as im:
            ow, oh = im.size
    pane, ov_x = canvas_plan(layout, w, ow)
    log(f"layout {layout}{f', pane {pane} px' if pane else ''}")
    cw, ch = w + pane, h
    cw, ch = cw + cw % 2, ch + ch % 2

    layers = []                                  # (listing, size, x, y), bottom first: the Ideal, then the skeleton
    if ov_frames:
        # replay: the overlay's first frame lands on the stretch's first frame; live: its own start times
        shift = r_to - ov_frames[0]["start"] if replay else 0.0
        items = []
        for i, fr in enumerate(ov_frames):
            end = ov_frames[i + 1]["start"] + shift if i + 1 < len(ov_frames) else total   # the last frame holds
            items.append({"start": fr["start"] + shift, "end": end, "png": fr["png"]})
        if not replay and sch.get("ideal_in") is None:
            items = []                           # live with no reps: nothing to show the Ideal against
        if items:
            layers.append((_write_layer(work / "overlay_layer", items, total, (ow, oh)), (ow, oh), ov_x, 0))
    if skeleton_out is not None:
        items = _skeleton_frames(work, review, data, fit_info, (w, h), skeleton_out, total, src_of)
        if items:
            layers.append((_write_layer(work / "skeleton_layer", items, total, (w, h)), (w, h), 0, 0))

    args = ["-y", "-hide_banner", "-loglevel", "error"]
    graph = []
    if replay:
        args += ["-ss", "0", "-t", f"{r_to:.3f}", "-i", str(video),
                 "-ss", f"{r_from:.3f}", "-t", f"{r_to - r_from:.3f}", "-i", str(video)]
        graph.append(f"[0:v]fps={FPS},setpts=PTS-STARTPTS[a]")
        graph.append(f"[1:v]fps={FPS},setpts=PTS-STARTPTS[b]")
        graph.append("[a][b]concat=n=2:v=1:a=0[base]")
        nvid = 2
    else:
        args += ["-i", str(video)]
        graph.append(f"[0:v]fps={FPS},setpts=PTS-STARTPTS[base]")
        nvid = 1
    graph.append(f"[base]pad={cw}:{ch}:0:0:color=black[c0]")
    cur = "c0"
    for k, (listing, _, x, y) in enumerate(layers):
        args += ["-f", "concat", "-safe", "0", "-i", str(listing)]
        graph.append(f"[{nvid + k}:v]fps={FPS},format=rgba,setpts=PTS-STARTPTS[ly{k}]")
        graph.append(f"[{cur}][ly{k}]overlay=x={x}:y={y}:eof_action=pass[c{k + 1}]")
        cur = f"c{k + 1}"
    args += ["-filter_complex", ";".join(graph), "-map", f"[{cur}]", "-an", "-t", f"{total:.3f}",
             "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-r", str(FPS),
             "-movflags", "+faststart", str(out)]

    out.parent.mkdir(parents=True, exist_ok=True)
    log(f"ffmpeg {_quote(args)}")
    res = media.run(args, capture_output=True, text=True)
    if res.returncode != 0:
        tail = (res.stderr or "").strip().splitlines()[-5:]
        raise RuntimeError(f"ffmpeg failed for {video.name}: {' | '.join(tail)}")
    shutil.rmtree(work)
    try:
        work.parent.rmdir()
    except OSError:
        pass
    return out
