"""JSON spec -> finished MP4, with one ffmpeg run.

Pipeline: build the timeline (clip trims, dead-time cuts, freeze frames) -> work out captions
(whisper words mapped through the timeline) and pose lines -> draw every text/pose layer as
transparent PNGs with Pillow -> one ffmpeg filter graph: per-segment frame + color grade, concat,
pose layer, text overlays (fade/slide), caption layer, watermark, end card, loudness to -14 LUFS,
H.264/AAC.
"""
import hashlib
import bisect
import json
import re
import math
import os
import shutil
import statistics
import subprocess
import sys
import tempfile
import zipfile
from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image

from . import color, cover, deadtime, fx, geometry, media, music, pose, reps, speech, voice
from .brand import Brand
from .text import TextRenderer

FPS = 30
HEAD_MARGIN = 0.03     # clear space between auto-placed text and the top of the head (fraction of height)
TEXT_GAP = 0.015       # space between two pieces of text, and between text and the feet (fraction of height)
CAPTION_LIMIT = 0.8    # vertical frames: an auto caption's bottom edge never goes below 80 % of the height
CAPTION_FALLBACK = 0.7 # auto caption with no free band and no face found: centre at 70 % of the height
CHIN_BELOW_NOSE = 0.55 # chin estimate: this many ear-widths below the nose (front view)
SIZES = {"vertical": (1080, 1920), "9:16": (1080, 1920), "square": (1080, 1080), "1:1": (1080, 1080),
         "portrait": (1080, 1350), "4:5": (1080, 1350), "landscape": (1920, 1080), "16:9": (1920, 1080)}


LAYOUTS = ("side_by_side", "stacked", "grid")


class SpecError(ValueError):
    pass


def split_boxes(layout, n, W, H, d):
    """Pane boxes (x, y, w, h) in the output frame, d px apart; sizes and positions kept even."""
    def cuts(L, k):
        size = (L - (k - 1) * d) // k
        size -= size % 2
        out, x = [], 0
        for i in range(k):
            w = size if i < k - 1 else L - x
            out.append((x, w)); x += w + d
        return out
    cols, rows = {"grid": (2, 2), "stacked": (1, n)}.get(layout, (n, 1))
    xs, ys = cuts(W, cols), cuts(H, rows)
    return [(xs[k % cols][0], ys[k // cols][0], xs[k % cols][1], ys[k // cols][1]) for k in range(n)]


def parse_size(v):
    if v is None:
        return SIZES["vertical"]
    if isinstance(v, str):
        if v in SIZES:
            return SIZES[v]
        try:
            w, h = (int(x) for x in v.lower().split("x"))
        except ValueError:
            raise SpecError(f"size {v!r}: use WIDTHxHEIGHT or one of {', '.join(SIZES)}")
    else:
        w, h = int(v["width"]), int(v["height"])
    if w < 240 or h < 240 or w > 4096 or h > 4096:
        raise SpecError("size must be between 240 and 4096 pixels per side")
    return w - w % 2, h - h % 2


def frame_rect(clip, sw, sh, W, H, tag="fb"):
    """Where the source frame sits in the W x H output: (dx, dy, dw, dh) and the ffmpeg filter.
    "fit": "blur" is "fit" over the source scaled to fill, blurred and darkened to 50 %: a labelled
    sub-graph (statements joined by ";", labels from tag), so each use needs its own tag."""
    if clip.get("fit") in ("fit", "blur"):
        s = min(W / sw, H / sh)
        rect = ((W - sw * s) / 2, (H - sh * s) / 2, sw * s, sh * s)
        inside = f"scale={W}:{H}:force_original_aspect_ratio=decrease"
        if clip["fit"] == "fit":
            return rect, inside + f",pad={W}:{H}:(ow-iw)/2:(oh-ih)/2:black"
        return rect, (f"split=2[{tag}a][{tag}b];[{tag}a]scale={W}:{H}:force_original_aspect_ratio=increase,"
                      f"crop={W}:{H},gblur=sigma=40,colorchannelmixer=rr=0.5:gg=0.5:bb=0.5[{tag}c];"
                      f"[{tag}b]{inside}[{tag}d];[{tag}c][{tag}d]overlay=(W-w)/2:(H-h)/2")
    zoom = max(1.0, float(clip.get("zoom", 1)))
    fx = min(1.0, max(0.0, float(clip.get("focus_x", 0.5))))
    fy = min(1.0, max(0.0, float(clip.get("focus_y", 0.5))))
    if clip.get("tilt"):
        zoom, fx, fy = level_fill(zoom, fx, fy, sw, sh, W, H, float(clip["tilt"]))
    s = max(W / sw, H / sh) * zoom
    w2, h2 = max(W, round(sw * s / 2) * 2), max(H, round(sh * s / 2) * 2)
    cx, cy = round((w2 - W) * fx), round((h2 - H) * fy)
    return (-cx, -cy, w2, h2), f"scale={w2}:{h2},crop={W}:{H}:{cx}:{cy}"


def read_sequence(path, work):
    """An exported image sequence (a folder or zip holding manifest.json) -> one [(t, png, step)] list per
    manifest stretch, in manifest order, each sorted by t: frame i of a stretch is at from + i / fps source
    seconds and step = 1 / fps. A zip is extracted into work."""
    path = Path(path)
    if path.is_file():
        folder = Path(tempfile.mkdtemp(prefix="seq-", dir=work))
        with zipfile.ZipFile(path) as z:
            z.extractall(folder)
    else:
        folder = path
    try:
        m = json.loads((folder / "manifest.json").read_text())
        out = [sorted(((float(st["from"]) + i / float(st["fps"]), folder / f, 1 / float(st["fps"]))
                       for i, f in enumerate(st["frames"])), key=lambda x: x[0])
               for st in m["stretches"]]
    except (OSError, ValueError, KeyError, TypeError) as e:
        raise SpecError(f"sequence {path}: needs manifest.json with stretches of from, fps, frames ({e})")
    return out


def _window(zoom, fx, fy, sw, sh, W, H):
    s = max(W / sw, H / sh) * zoom
    w2, h2 = max(W, round(sw * s / 2) * 2), max(H, round(sh * s / 2) * 2)
    cx, cy = round((w2 - W) * fx), round((h2 - H) * fy)
    kx, ky = sw / w2, sh / h2
    return cx * kx, cy * ky, (cx + W) * kx, (cy + H) * ky, w2, h2


@lru_cache(maxsize=4096)
def level_fill(zoom, fx, fy, sw, sh, W, H, tilt):
    """Zoom and focus for a levelled clip: the least extra zoom (0.5 % steps) that keeps the rotated
    picture's empty corners out of the crop, holding the crop's centre (eased toward the middle if needed)."""
    x0, y0, x1, y1, _, _ = _window(zoom, fx, fy, sw, sh, W, H)
    if geometry.window_ok(x0, y0, x1, y1, sw, sh, tilt):
        return zoom, fx, fy
    ux, uy = (x0 + x1) / 2, (y0 + y1) / 2
    for k in range(1, 400):
        z = zoom * 1.005 ** k
        m = min(1.0, k / 150)                        # ease the centre toward the middle as zoom grows
        cx, cy = ux + (sw / 2 - ux) * m * 0.5, uy + (sh / 2 - uy) * m * 0.5
        s = max(W / sw, H / sh) * z
        w2, h2 = max(W, round(sw * s / 2) * 2), max(H, round(sh * s / 2) * 2)
        nfx = min(1.0, max(0.0, (cx * w2 / sw - W / 2) / (w2 - W))) if w2 > W else 0.5
        nfy = min(1.0, max(0.0, (cy * h2 / sh - H / 2) / (h2 - H))) if h2 > H else 0.5
        if geometry.window_ok(*_window(z, nfx, nfy, sw, sh, W, H)[:4], sw, sh, tilt):
            return round(z, 4), nfx, nfy
    return zoom, fx, fy


class Job:
    def __init__(self, spec, input_path, out_path, assets, spec_dir=".", cache=None, log=print):
        self.spec, self.out, self.log = spec, Path(out_path), log
        self.assets = Path(assets)
        self.spec_dir = Path(spec_dir)
        self.input = Path(input_path) if input_path else None
        self.cache = Path(cache or os.environ.get("REEL_ENGINE_CACHE") or Path.home() / ".cache" / "reel-engine")
        self.cache.mkdir(parents=True, exist_ok=True)
        self.W, self.H = parse_size(spec.get("size"))
        self.clips, self.segs = [], []
        self._brand = self._text = None

    @property
    def brand(self):
        if self._brand is None:
            bp = Path(self.spec.get("brand") or "brand/iron-gang")
            self._brand = Brand(bp if bp.is_absolute() else
                                (self.assets / bp if (self.assets / bp).exists() else self.spec_dir / bp))
        return self._brand

    @property
    def text(self):
        if self._text is None:
            self._text = TextRenderer(self.brand, self.W, self.H)
        return self._text

    # ---- inputs -----------------------------------------------------------------------------
    def model(self, name, env):
        p = Path(os.environ.get(env) or self.assets / "models" / name)
        if not p.exists():
            raise FileNotFoundError(f"model not found: {p} (copy it from Engine Assets/models or set {env})")
        return p

    def source(self, clip):
        src = clip.get("source")
        if src:
            p = Path(src)
            p = p if p.is_absolute() else self.spec_dir / p
        elif self.input:
            p = self.input
        else:
            raise SpecError("clip has no source and no input video was given")
        if not p.exists():
            raise FileNotFoundError(f"video not found: {p}")
        return p

    def cache_file(self, kind, path, extra):
        st = Path(path).stat()
        key = hashlib.sha1(f"{Path(path).resolve()}|{st.st_size}|{st.st_mtime_ns}|{extra}".encode()).hexdigest()[:20]
        return self.cache / f"{kind}-{key}.json"

    def cached(self, kind, path, extra, fn):
        f = self.cache_file(kind, path, extra)
        if f.exists():
            return json.loads(f.read_text())
        data = fn()
        f.write_text(json.dumps(data))
        return data

    @staticmethod
    def quiet(fn, *a):
        with media.quiet_native_logs():
            return fn(*a)

    # ---- pose data (shared by pose lines, auto framing, text placement and `reps`) -----------
    def pose_model(self, required=True):
        p = Path(os.environ.get("REEL_ENGINE_POSE_MODEL") or self.assets / "models" / "pose_landmarker_full.task")
        if p.exists():
            return p
        if required:
            raise FileNotFoundError(f"model not found: {p} (copy it from Engine Assets/models or set REEL_ENGINE_POSE_MODEL)")
        return None

    def source_pose(self, src, lo=None, hi=None, required=True, why="", turn=0):
        """Pose samples for a source file: a whole-file analysis if one is cached (e.g. from
        `reel-engine reps`), otherwise the [lo, hi] range, analyzed once and cached. turn: analyze the
        picture turned clockwise by 90/180/270 (cached separately)."""
        memo = self.__dict__.setdefault("_pose_memo", {})
        key = (str(src), lo, hi, turn)
        tk = f"-turn{turn}" if turn else ""
        if key in memo:
            return memo[key]
        model = self.pose_model(required)
        data = None
        if model:
            full = self.cache_file("pose", src, f"v{pose.VERSION}-full{tk}")
            if full.exists():
                data = json.loads(full.read_text())
            elif lo is None:
                self.log(f"  tracking pose in {Path(src).name}{why}…")
                data = self.cached("pose", src, f"v{pose.VERSION}-full{tk}",
                                   lambda: self.quiet(pose.analyze, src, model, 0.0, None, turn))
            else:
                if not self.cache_file("pose", src, f"v{pose.VERSION}-{lo:.3f}-{hi:.3f}{tk}").exists():
                    self.log(f"  tracking pose in {Path(src).name} {lo:.1f}-{hi:.1f} s{why}…")
                data = self.cached("pose", src, f"v{pose.VERSION}-{lo:.3f}-{hi:.3f}{tk}",
                                   lambda: self.quiet(pose.analyze, src, model, lo, hi, turn))
        memo[key] = data
        return data

    def clip_pose(self, clip, required=True, why=""):
        turn = clip.get("turn", 0)
        same = [c for c in self.clips if c["src"] == clip["src"] and c.get("turn", 0) == turn] or [clip]
        data = self.source_pose(clip["src"], min(c["in"] for c in same), max(c["out"] for c in same), required, why, turn)
        return self.levelled(clip, data)

    def levelled(self, c, data):
        """Pose samples as they appear after the clip is levelled (memoized per data and angle)."""
        tilt = c["view"].get("tilt")
        if not data or not tilt:
            return data
        memo = self.__dict__.setdefault("_level_memo", {})
        key = (id(data), float(tilt))
        if key not in memo:
            memo[key] = (data, geometry.level_pose(data, c["info"]["width"], c["info"]["height"], float(tilt)))
        return memo[key][1]

    # ---- straightening: turn, level, centre ---------------------------------------------------
    def setup_geometry(self, c, where):
        """Validate turn / tilt / auto_correct and apply a manual quarter turn (swaps width and height)."""
        spec = c["spec"]
        turn = spec.get("turn", 0)
        if turn not in (0, 90, 180, 270):
            raise SpecError(f"{where}: turn must be 0, 90, 180 or 270 (degrees clockwise)")
        tilt = spec.get("tilt")
        if tilt is not None and (not isinstance(tilt, (int, float)) or isinstance(tilt, bool) or abs(tilt) > 45):
            raise SpecError(f"{where}: tilt must be degrees between -45 and 45 (+ = the picture leans clockwise)")
        ac = spec.get("auto_correct", self.spec.get("auto_correct", False))
        if ac is True:
            ac = {}
        elif ac in (False, None):
            ac = None
        elif not isinstance(ac, dict) or set(ac) - {"level", "center", "rotate"}:
            raise SpecError(f'{where}: auto_correct must be true, false or {{"level", "center", "rotate"}}')
        c["fix"] = None if ac is None else {"level": ac.get("level", True), "center": ac.get("center", True),
                                            "rotate": ac.get("rotate", "warn")}
        c["where"], c["fixes"] = where, {}
        self.set_turn(c, turn)

    def set_turn(self, c, turn):
        c["turn"] = turn
        w, h = geometry.turned_size(c["info"]["width"], c["info"]["height"], turn)
        c["info"] = {**media.probe(c["src"]), "width": w, "height": h}

    def apply_corrections(self):
        for clip in self.clips:
            for c in clip["panes"] if clip.get("type") == "split" else [clip]:
                if c.get("fix"):
                    self.correct(c)

    def correct(self, c):
        fix, spec, where = c["fix"], c["spec"], c["where"]
        src, a, b = c["src"], c["in"], c["out"]
        times = [a + (b - a) * k / 4 for k in (0.4, 1, 2, 3, 3.6)]
        # 1. quarter turns (sideways or upside-down picture with no rotation flag)
        if fix["rotate"] and "turn" not in spec:
            model = self.pose_model(required=False)
            if model:
                sc = self.cached("turn", src, f"v1-{a:.2f}-{b:.2f}", lambda: self.quiet(
                    geometry.measure_turn, src, times[1:4], model))
                sc = {int(k): v for k, v in sc.items()}
                best = max(sc, key=sc.get)
                if best and sc[best] >= 0.5 and sc[0] < 0.25:
                    if fix["rotate"] is True:
                        self.set_turn(c, best)
                        c["fixes"]["turn"] = best
                        self.log(f"  {where}: picture was sideways/upside down; turned {best} deg clockwise")
                    else:
                        self.log(f"  WARNING {where}: the person looks upright only when the picture is turned {best} deg "
                                 f'clockwise. If it really is sideways, add "turn": {best} (or "auto_correct": '
                                 f'{{"rotate": true}}). Floor exercises can look like this too, so it is not turned automatically.')
        # 2. level (camera roll), from straight vertical edges in the scene, person masked out
        if fix["level"] and spec.get("tilt") is None:
            turn = c["turn"]
            data = self.source_pose(src, a, b, required=False, why=" for levelling", turn=turn)
            people = {}
            for t in times:
                bb = pose.body_box(pose.at(data, t), aspect=c["info"]["width"] / c["info"]["height"]) if data else None
                if bb:
                    people[t] = bb["occupied"]
            m = self.cached("level", src, f"v1-t{turn}-{a:.3f}-{b:.3f}",
                            lambda: geometry.measure_tilt(src, times, turn, people))
            if m["tilt"] is None or not m["confident"]:
                self.log(f"  {where}: level not changed ({m['why']})")
            elif abs(m["tilt"]) < 0.5:
                self.log(f"  {where}: already level ({m['tilt']:+.1f} deg)")
            elif abs(m["tilt"]) > 20:
                self.log(f"  WARNING {where}: measured a {m['tilt']:+.1f} deg lean, too large to trust; not levelled "
                         f'(set "tilt" by hand if it is real)')
            else:
                c["view"]["tilt"] = m["tilt"]
                c["fixes"]["tilt"] = m["tilt"]
                self.log(f"  {where}: levelled: the picture leaned {abs(m['tilt']):.1f} deg "
                         f"{'clockwise' if m['tilt'] > 0 else 'counter-clockwise'}")
        # 3. centre the person (only when the spec doesn't frame the clip itself)
        if fix["center"] and not spec.get("auto_frame") and spec.get("fit") not in ("fit", "blur") \
                and spec.get("focus_x") is None and spec.get("focus_y") is None:
            self.center(c)

    def center(self, c):
        """Put the body's middle at the frame's middle; may zoom in up to 1.5x (never past the
        1.5x upscale cap, never below the spec's zoom) when the source has no room to pan."""
        data = self.pane_pose(c, " for centring") if c.get("box") else self.clip_pose(c, required=False, why=" for centring")
        boxes = []
        for i, fr in enumerate((data or {}).get("frames", [])):
            t = data["start"] + i / data["fps"]
            bb = pose.body_box(fr) if c["in"] <= t <= c["out"] else None
            if bb:
                boxes.append(bb["body"])
        if len(boxes) < 3:
            self.log(f"  {c['where']}: no body found to centre")
            return
        xc = statistics.median((b[0] + b[2]) / 2 for b in boxes)
        yc = statistics.median((b[1] + b[3]) / 2 for b in boxes)
        sw, sh = c["info"]["width"], c["info"]["height"]
        W, H = c["box"][2:] if c.get("box") else (self.W, self.H)
        v = c["view"]
        z0 = max(1.0, float(spec_zoom)) if (spec_zoom := c["spec"].get("zoom")) is not None else 1.0
        s0 = max(W / sw, H / sh)
        zmax = z0 if c["spec"].get("zoom") is not None else max(z0, min(1.5, max(1.0, 1.5 / s0)))

        def at(z):
            s = s0 * z
            w2, h2 = max(W, round(sw * s / 2) * 2), max(H, round(sh * s / 2) * 2)
            fx = min(1.0, max(0.0, (xc * w2 - W / 2) / (w2 - W))) if w2 > W else 0.5
            fy = min(1.0, max(0.0, (yc * h2 - H / 2) / (h2 - H))) if h2 > H else 0.5
            return fx, fy, abs((fx * (w2 - W) + W / 2) / w2 - xc) * w2

        before = at(z0)[2] if v.get("focus_x") is None else None
        z = z0
        while at(z)[2] > 0.02 * W and z < zmax:
            z = min(zmax, z * 1.01)
        fx, fy, off = at(z)
        v.update(zoom=round(z, 3), focus_x=round(fx, 3), focus_y=round(fy, 3))
        c["fixes"]["center"] = {"zoom": round(z, 3), "focus_x": round(fx, 3), "focus_y": round(fy, 3)}
        msg = f"  {c['where']}: centred on the person"
        if before is not None and before > 0.02 * W:
            msg += f" (was {before / W:.0%} of the width off centre"
            msg += f", now {off / W:.0%}" if off > 0.02 * W else ""
            msg += f"; zoomed {z:.2f}x to make room)" if z > z0 + 1e-3 else ")"
        self.log(msg)

    def level_toes(self, c, data):
        """toe_points are measured on the stored picture; move them into the levelled one (at toe height)."""
        tp = c["spec"].get("toe_points")
        tilt = c["view"].get("tilt")
        if not tp or not tilt or not data:
            return tp
        sw, sh = c["info"]["width"], c["info"]["height"]
        fr = c["spec"].get("freeze") or []
        t = float(fr[0]["at"]) if fr else c["in"]
        feet = sorted(pose.smoothed(data, t, ("lFoot", "rFoot")).values(), key=lambda v: v[0])
        out = {}
        for side, X in tp.items():
            f = (feet[0] if side == "left" else feet[-1]) if feet else None
            y = geometry.unlevel_point(f[0], f[1], sw, sh, float(tilt))[1] if f else 0.9
            out[side] = geometry.level_point(float(X), y, sw, sh, float(tilt))[0]
        return out

    # ---- timeline ---------------------------------------------------------------------------
    def build_timeline(self):
        raw = self.spec.get("clips") or [{}]
        default_dead = self.spec.get("dead_time", False)
        default_color = self.spec.get("color", False)
        clips, segs, t = [], [], 0.0
        self.labels = []
        for ci, c in enumerate(raw):
            if c.get("type") == "split":
                clip = self.build_split(ci, c, t, default_color)
                segs.append({"clip": ci, "kind": "split", "a": 0.0, "b": clip["dur"], "dur": clip["dur"], "start": t})
                t += clip["dur"]
                clip["end"] = t
                clips.append(clip)
                continue
            if c.get("parody"):
                c = fx.expand_parody(c, self.parody_presets(), f"clip {ci + 1}")
            src = self.source(c)
            info = media.probe(src)
            a = max(0.0, float(c.get("in", 0)))
            b = min(info["duration"], float(c["out"])) if c.get("out") is not None else info["duration"]
            if b - a < 0.1:
                raise SpecError(f"clip {ci + 1}: in/out leaves less than 0.1 s")
            dead = c.get("dead_time", default_dead)
            if dead:
                opt = dead if isinstance(dead, dict) else {}
                keep = deadtime.keep_segments(src, a, b, opt.get("mode", "both"), float(opt.get("min_gap", 0.6)))
                self.log(f"  clip {ci + 1}: dead time removed {round((b - a) - sum(y - x for x, y in keep), 2)} s")
            else:
                keep = [[a, b]]
            grade = self.grade(c, src, a, b, default_color, f"clip {ci + 1}")
            freezes = sorted((float(f["at"]), float(f.get("duration", 1.0))) for f in c.get("freeze", []))
            self.check_pose_opts(c, f"clip {ci + 1}")
            clip = {"index": ci, "src": src, "info": info, "in": a, "out": b, "spec": c, "view": dict(c), "color": grade,
                    "pose": [x for x in (c.get("pose") or []) if x in pose.LINES], "start": t}
            self.setup_geometry(clip, f"clip {ci + 1}")
            self.setup_effects(clip, f"clip {ci + 1}")
            speed = clip.get("speed")
            pieces = self.insert_freezes([["play", x, y] for x, y in keep], freezes, a, b)
            for kind, x, y in pieces:
                dur = (y - x) if kind == "play" else y
                sg = {"clip": ci, "kind": kind, "a": x, "b": y if kind == "play" else x, "dur": dur, "start": t}
                if speed and kind == "play":      # v(x) = v0 + k * (seconds from the segment start)
                    v_from, v_to = speed
                    k = (v_to - v_from) / (b - a)
                    sg["v0"], sg["k"] = v_from + k * (x - a), k
                    sg["dur"] = dur = fx.out_time(y - x, sg["v0"], k)
                segs.append(sg)
                t += dur
            clip["end"] = t
            clips.append(clip)
        self.clips, self.segs, self.main_dur = clips, segs, t
        return segs

    @staticmethod
    def seg_out(sg, x):
        """Output seconds into a segment for x source seconds from its start (speed aware)."""
        return x if "v0" not in sg else fx.out_time(x, sg["v0"], sg["k"])

    @staticmethod
    def seg_src(sg, u):
        """Source seconds from a segment's start for u output seconds into it (speed aware)."""
        return u if "v0" not in sg else fx.src_time(u, sg["v0"], sg["k"])

    def parody_presets(self):
        if getattr(self, "_parody", None) is None:
            f = self.brand.dir / "parody.json"
            self._parody = json.loads(f.read_text()) if f.exists() else {}
        return self._parody

    def setup_effects(self, c, where):
        """Check speed / audio_fx / fx_words / hype / captions / sfx on a clip or pane."""
        spec = c["spec"]
        sp = spec.get("speed")
        if sp is not None:
            if c.get("box"):
                raise SpecError(f"{where}: speed works on clips, not split panes")
            ok = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool) and 0.25 <= v <= 4
            if ok(sp):
                c["speed"] = None if sp == 1 else (float(sp), float(sp))
            elif isinstance(sp, dict) and ok(sp.get("from", 1)) and ok(sp.get("to", 1)) and set(sp) <= {"from", "to"}:
                c["speed"] = (float(sp.get("from", 1)), float(sp.get("to", 1)))
            else:
                raise SpecError(f'{where}: speed is a number from 0.25 to 4, or {{"from": 1.0, "to": 0.5}}')
        try:
            c["fx"], ranges = fx.resolve(spec.get("audio_fx"), where)
            if spec.get("hype") is not None:
                if c.get("box"):
                    raise SpecError(f"{where}: hype works on clips, not split panes")
                fx.check_hype(spec["hype"], where)
        except fx.FxError as e:
            raise SpecError(str(e))
        c["fx_ranges"] = ranges
        words = spec.get("fx_words")
        if words is not None and (not isinstance(words, list) or not all(isinstance(w, str) and w.strip() for w in words)):
            raise SpecError(f'{where}: fx_words is a list of phrases, like ["knees out", "best squat ever"]')
        c["phrases"] = None
        if spec.get("captions") not in (None, True, False):
            raise SpecError(f"{where}: captions on a clip is true or false")
        for e in spec.get("sfx") or []:
            self.check_sfx(e, where, clip_level=True)

    def check_sfx(self, e, where, clip_level=False):
        if not isinstance(e, dict):
            raise SpecError(f"{where}: each sfx is an object")
        name = e.get("file") or e.get("sound")
        if not name:
            raise SpecError(f'{where}: sfx needs "file" (a path, or one of {", ".join(fx.SYNTH)})')
        if name not in fx.SYNTH:
            p = Path(name)
            p = p if p.is_absolute() else self.spec_dir / p
            if not p.exists():
                raise FileNotFoundError(f"{where}: sfx file not found: {p} (built-in: {', '.join(fx.SYNTH)})")
        if e.get("on") not in (None, "fx_words"):
            raise SpecError(f'{where}: sfx "on" can only be "fx_words"')
        if e.get("on") is None and not isinstance(e.get("at"), (int, float)):
            raise SpecError(f'{where}: sfx needs "at" (seconds) or "on": "fx_words"')

    def resolve_words(self):
        """Find each clip's fx_words in its transcript (cached); they become the effect's ranges."""
        model = None
        for clip in self.clips:
            for c in clip["panes"] if clip.get("type") == "split" else [clip]:
                words = c["spec"].get("fx_words")
                if not words:
                    continue
                model = model or self.model(os.environ.get("REEL_ENGINE_WHISPER_NAME", "ggml-small.en.bin"),
                                            "REEL_ENGINE_WHISPER_MODEL")
                tr = self.cached("words", c["src"], model.name, lambda: self.quiet(speech.transcribe, c["src"], model))
                found, missing = fx.find_phrases(tr, words, c["in"], c["out"])
                c["phrases"] = found
                where = c.get("name") or f"clip {c['index'] + 1}"
                for s0, e0, ph in found:
                    self.log(f"  {where}: fx_words {ph!r} at {s0:.2f}-{e0:.2f} s")
                for ph in missing:
                    self.log(f"  WARNING {where}: fx_words {ph!r} not found in the transcript")

    def fx_ranges(self, c):
        """Source ranges the voice effect covers: explicit ranges plus fx_words; None = the whole clip."""
        rs = list(c.get("fx_ranges") or [])
        rs += [(s0, e0) for s0, e0, _ in (c.get("phrases") or [])]
        return sorted(rs) or None

    def cues(self, c):
        """Source times of the cues for "on": "fx_words": phrase starts, or the clip's start without phrases."""
        if c.get("phrases"):
            return [s0 for s0, _, _ in c["phrases"]]
        return [c["in"]]

    def seg_cues(self, sg, c, on):
        """Cue times (output seconds into segment sg) for "clip" (its first play segment) or "fx_words"."""
        if on == "fx_words":
            return [self.seg_out(sg, x - sg["a"]) for x in self.cues(c) if sg["a"] <= x < sg["b"]]
        first = next(g for g in self.segs if g["clip"] == sg["clip"] and g["kind"] == "play")
        return [0.0] if first is sg else []

    def tl_time(self, clip, x):
        """Finished-timeline seconds for source second x of a clip (None if it was cut)."""
        for g in self.segs:
            if g["clip"] == clip["index"] and g["kind"] == "play" and g["a"] - 1e-6 <= x < g["b"] + 1e-6:
                return g["start"] + self.seg_out(g, x - g["a"])
        return None

    def sfx_events(self):
        """[(timeline seconds, sound or file, gain_db)] from the spec's sfx, sfx_on and clips' sfx."""
        ev = []
        for e in self.spec.get("sfx") or []:
            self.check_sfx(e, "sfx")
            if e.get("on") == "fx_words":
                for clip in self.clips:
                    if clip.get("type") != "split" and clip["spec"].get("fx_words"):
                        ev += [(self.tl_time(clip, x), e.get("file") or e.get("sound"), e.get("gain_db"))
                               for x in self.cues(clip)]
            else:
                ev.append((float(e["at"]), e.get("file") or e.get("sound"), e.get("gain_db")))
        on = self.spec.get("sfx_on")
        if on:
            o = {"on": "fx_words", "sound": "boom"} if on == "fx_words" else on
            if not isinstance(o, dict) or o.get("on", "fx_words") != "fx_words":
                raise SpecError('sfx_on is "fx_words" or {"sound": "boom", "gain_db": -4}')
            for clip in self.clips:
                if clip.get("type") != "split" and clip["spec"].get("fx_words"):
                    ev += [(self.tl_time(clip, x), o.get("file") or o.get("sound", "boom"), o.get("gain_db"))
                           for x in self.cues(clip)]
        for clip in self.clips:
            if clip.get("type") == "split":
                continue
            for e in clip["spec"].get("sfx") or []:
                xs = self.cues(clip) if e.get("on") == "fx_words" else [float(e["at"])]
                ev += [(self.tl_time(clip, x), e.get("file") or e.get("sound"), e.get("gain_db")) for x in xs]
        ev = [(round(t, 3), n, -6.0 if g is None else float(g)) for t, n, g in ev
              if t is not None and 0 <= t < self.main_dur]
        return sorted(ev)

    def grade(self, c, src, a, b, default_color, where):
        grade = c.get("color", default_color)
        if grade is True or grade == "auto":
            grade = color.auto(src, (a + b) / 2)
            self.log(f"  {where}: auto color {grade}")
        elif not isinstance(grade, dict):
            grade = None
        return grade

    @staticmethod
    def check_pose_opts(c, where):
        tp = c.get("toe_points")
        if tp is not None:
            if not isinstance(tp, dict) or not tp or set(tp) - {"left", "right"} or not all(
                    isinstance(v, (int, float)) and not isinstance(v, bool) and 0 <= v <= 1 for v in tp.values()):
                raise SpecError(f'{where}: toe_points must be {{"left": X, "right": Y}} with X, Y '
                                f'between 0 and 1 (fractions of the source frame width)')
        for k in ("toe_offset", "toe_offset_left", "toe_offset_right"):
            v = c.get(k)
            if v is not None and (not isinstance(v, (int, float)) or isinstance(v, bool) or abs(v) > 2):
                raise SpecError(f"{where}: {k} must be a number of foot lengths between -2 and 2")

    @staticmethod
    def insert_freezes(pieces, freezes, a, b):
        """Split play pieces [["play", x, y], ...] at each freeze (at, duration)."""
        for at, dur in freezes:
            at = min(max(at, a), b - 0.05)
            for k, p in enumerate(pieces):          # split the play piece that contains `at`
                if p[0] == "play" and p[1] <= at < p[2]:
                    pieces[k:k + 1] = [x for x in (["play", p[1], at], ["freeze", at, dur], ["play", at, p[2]])
                                       if x[0] == "freeze" or x[2] - x[1] > 0.02]
                    break
            else:                                     # inside a removed stretch: next kept point
                k = next((k for k, p in enumerate(pieces) if p[0] == "play" and p[1] >= at), len(pieces))
                at2 = pieces[k][1] if k < len(pieces) else pieces[-1][2] - 0.05
                pieces.insert(k, ["freeze", at2, dur])
        return pieces

    # ---- split screen -----------------------------------------------------------------------
    def build_split(self, ci, c, t, default_color):
        """A {"type": "split"} clip: 2-4 panes playing at once, each framed for its own box."""
        n, where = ci + 1, f"clip {ci + 1} (split)"
        layout = c.get("layout", "side_by_side")
        if layout not in LAYOUTS:
            raise SpecError(f"{where}: layout must be one of {', '.join(LAYOUTS)}")
        raw = c.get("panes")
        if not isinstance(raw, list) or not 2 <= len(raw) <= (4 if layout == "grid" else 3):
            raise SpecError(f"{where}: panes must be a list of 2 to {4 if layout == 'grid' else 3} panes for {layout}")
        sync = c.get("sync", "freeze")
        if sync not in ("freeze", "none"):
            raise SpecError(f'{where}: sync must be "freeze" or "none"')
        div = c.get("divider", {})
        if div is False or div is None:
            div = {"width": 0}
        elif isinstance(div, (int, float)) and not isinstance(div, bool):
            div = {"width": div}
        if not isinstance(div, dict) or not isinstance(div.get("width", 6), (int, float)) or div.get("width", 6) < 0:
            raise SpecError(f'{where}: divider must be a width in px, 0, or {{"width": 6, "color": "#000000"}}')
        dw = float(div.get("width", 6)) * min(self.W, self.H) / 1080
        dw = 0 if dw <= 0 else max(2, round(dw / 2) * 2)          # even pixels keep the 4:2:0 picture clean
        dcol = self.brand.colors.get(div.get("color") or "dark",
                                     div.get("color") or self.brand.colors.get("canvas", "#000000"))
        audio = c.get("audio", "none")
        if audio not in ("none", None) and (not isinstance(audio, int) or isinstance(audio, bool)
                                            or not 0 <= audio < len(raw)):
            raise SpecError(f'{where}: audio must be "none" or a pane index (0 = first pane) below {len(raw)}')
        boxes = split_boxes(layout, len(raw), self.W, self.H, dw)
        panes = []
        for j, pc in enumerate(raw):
            pw = f"{where} pane {j + 1}"
            if not isinstance(pc, dict):
                raise SpecError(f"{pw}: each pane must be an object")
            src = self.source(pc)
            info = media.probe(src)
            a = max(0.0, float(pc.get("in", 0)))
            b = min(info["duration"], float(pc["out"])) if pc.get("out") is not None else info["duration"]
            if b - a < 0.1:
                raise SpecError(f"{pw}: in/out leaves less than 0.1 s")
            self.check_pose_opts(pc, pw)
            freezes = sorted((min(max(float(f["at"]), a), b - 0.05), float(f.get("duration", 1.0)))
                             for f in pc.get("freeze", []))
            panes.append({"index": j, "name": f"clip {n} pane {j + 1}", "src": src, "info": info, "in": a, "out": b,
                          "in_spec": a, "spec": pc, "view": dict(pc), "freezes": freezes, "box": boxes[j],
                          "color": self.grade(pc, src, a, b, default_color, pw),
                          "pose": [x for x in (pc.get("pose") or []) if x in pose.LINES]})
            self.setup_geometry(panes[-1], pw)
            self.setup_effects(panes[-1], pw)
        if sync == "freeze":
            missing = [p["index"] + 1 for p in panes if not p["freezes"]]
            if missing:
                raise SpecError(f'{where}: sync "freeze" needs a freeze in every pane (missing in pane '
                                f'{", ".join(map(str, missing))}); add one or set "sync": "none"')
            lead = min(p["freezes"][0][0] - p["in"] for p in panes)          # shortest run-in to the freeze
            hold = max(p["freezes"][0][1] for p in panes)
            for p in panes:
                at = p["freezes"][0][0]
                p["in"] = round(at - lead, 4)                                    # trim the longer run-ins
                p["freezes"] = [(at, hold)] + p["freezes"][1:]
        for p in panes:
            p["pieces"], lt = [], 0.0
            for kind, x, y in self.insert_freezes([["play", p["in"], p["out"]]], list(p["freezes"]), p["in"], p["out"]):
                dur = (y - x) if kind == "play" else y
                p["pieces"].append({"kind": kind, "a": x, "b": y if kind == "play" else x, "dur": dur, "lstart": lt})
                lt += dur
            p["dur"] = lt
        total = max(p["dur"] for p in panes)
        for p in panes:
            p["hold_end"] = round(total - p["dur"], 3)
            if p["spec"].get("label"):
                frozen = [(g["lstart"], g["lstart"] + g["dur"]) for g in p["pieces"] if g["kind"] == "freeze"]
                spans = [(0.0, total)] if c.get("label_always") or p["spec"].get("label_always") else frozen
                if not spans:
                    self.log(f"  WARNING {p['name']}: label {p['spec']['label']!r} has no freeze to show on; "
                             f'set "label_always": true to show it throughout')
                style = dict(self.brand.styles["headline"])
                if p["spec"].get("label_color"):
                    style["color"] = p["spec"]["label_color"]
                for k0, k1 in spans:
                    self.labels.append({"clip": ci, "pane": p["index"], "region": (ci, p["index"]),
                                        "text": str(p["spec"]["label"]), "style": style,
                                        "start": round(t + k0, 4), "end": round(t + k1, 4)})
        for lb in self.labels:                      # fit each label on one line in its pane if possible
            if lb["clip"] != ci:
                continue
            pw = boxes[lb["pane"]][2]
            pad = (lb["style"].get("box") or {}).get("padX", 0) * self.text.s
            lb["max_w"] = max(40.0, pw - 2 * pad - 2 * TEXT_GAP * self.W)
            lb["scale"] = 1.0
            while lb["scale"] > 0.6 and self.text.width(lb["text"], lb["style"], lb["scale"]) > lb["max_w"]:
                lb["scale"] = round(lb["scale"] - 0.05, 2)
            lb["half_w"] = self.text.width(lb["text"], lb["style"], lb["scale"], lb["max_w"]) / 2 + pad
        msg = f"  {where}: {layout}, {len(panes)} panes, {total:.2f} s"
        if sync == "freeze":
            msg += f"; freezes aligned at {lead:.2f} s into the split, held {hold:.2f} s together"
            trims = [f"pane {p['index'] + 1} {p['in'] - p['in_spec']:.2f} s" for p in panes if p["in"] - p["in_spec"] > 0.001]
            if trims:
                msg += f" (run-in trimmed: {', '.join(trims)})"
        self.log(msg)
        holds = [f"pane {p['index'] + 1} {p['hold_end']:.2f} s" for p in panes if p["hold_end"] > 0.01]
        if holds:
            self.log(f"  {where}: shorter panes hold their last frame: {', '.join(holds)}")
        return {"index": ci, "type": "split", "src": None, "spec": c, "view": {}, "pose": [], "color": None,
                "layout": layout, "panes": panes, "sync": sync, "dur": total, "start": t,
                "divider": {"width": dw, "color": dcol}, "match_scale": c.get("match_scale", True) is not False,
                "audio_pane": None if audio in ("none", None) else panes[audio]}

    @staticmethod
    def pane_at(p, lt):
        """Source time shown by pane `p` at split-local time `lt` (holding the last frame after its end)."""
        for g in p["pieces"]:
            if lt < g["lstart"] + g["dur"]:
                return g["a"] + (max(0.0, lt - g["lstart"]) if g["kind"] == "play" else 0.0)
        g = p["pieces"][-1]
        return g["a"] if g["kind"] == "freeze" else max(g["a"], g["b"] - 1.0 / FPS)

    def pane_pose(self, p, why, required=False):
        return self.levelled(p, self.source_pose(p["src"], p["in"], p["out"], required=required, why=why,
                                                 turn=p.get("turn", 0)))

    def pane_box(self, p, lt):
        """Occupied body box and face box (output pixels) of pane `p` at split-local time `lt`."""
        data = self.pane_pose(p, " for text placement")
        if not data:
            return None
        sw, sh = p["info"]["width"], p["info"]["height"]
        bb = pose.body_box(pose.at(data, self.pane_at(p, lt)), aspect=sw / sh)
        if not bb:
            return None
        x0, y0, pw, ph = p["box"]
        (dx, dy, dw, dh), _ = frame_rect(p["view"], sw, sh, pw, ph)
        px = lambda b: (x0 + max(0, min(pw, dx + b[0] * dw)), y0 + max(0, min(ph, dy + b[1] * dh)),
                        x0 + max(0, min(pw, dx + b[2] * dw)), y0 + max(0, min(ph, dy + b[3] * dh)))
        return px(bb["occupied"]), px(bb["face"]) if bb.get("face") else None

    def frame_split(self, clip):
        """auto_frame for each pane: the whole body (hands included) fits the pane's own box, about
        80 % of its height, never upscaling more than 1.5x. match_scale: one source-to-output scale
        for every auto-framed pane, so bodies filmed from the same spot are the same size."""
        afs = []
        for p in clip["panes"]:
            if not p["spec"].get("auto_frame"):
                continue
            data = self.pane_pose(p, " for auto framing")
            boxes = []
            for i, fr in enumerate((data or {}).get("frames", [])):
                t = data["start"] + i / data["fps"]
                bb = pose.body_box(fr) if p["in"] <= t <= p["out"] else None
                if bb:
                    boxes.append((bb["body"], bb["occupied"]))
            if len(boxes) < 3:
                self.log(f"  WARNING {p['name']}: auto_frame found no body; keeping the pane's own framing")
                continue
            pct = lambda v, q: sorted(v)[min(len(v) - 1, int(q * len(v)))]
            top = pct([b[1] for b, _ in boxes], 0.05)
            bottom = min(1.0, pct([b[3] for b, _ in boxes], 0.95) + 0.012)
            left = pct([o[0] for _, o in boxes], 0.05)
            right = pct([o[2] for _, o in boxes], 0.95)
            xc = statistics.median((b[0] + b[2]) / 2 for b, _ in boxes)
            sw, sh = p["info"]["width"], p["info"]["height"]
            _, _, pw, ph = p["box"]
            s0 = max(pw / sw, ph / sh)
            zh = 0.8 * ph / max(1.0, (bottom - top) * sh * s0)
            zw = 0.9 * pw / max(1.0, (right - left) * sw * s0)
            zoom, cap = min(zh, zw), max(1.0, 1.5 / s0)
            if zoom > cap:
                self.log(f"  WARNING {p['name']}: auto_frame wanted {zoom:.2f}x zoom; capped at {cap:.2f}x so the "
                         f"source isn't upscaled more than 1.5x")
                zoom = cap
            p["af"] = {"top": top, "bottom": bottom, "xc": xc, "s0": s0, "zoom": max(1.0, zoom),
                       "limit": "width" if zw < zh else "height"}
            afs.append(p)
        if clip["match_scale"] and len(afs) > 1:
            scale = min(p["af"]["s0"] * p["af"]["zoom"] for p in afs)
            for p in afs:
                p["af"]["zoom"] = max(1.0, scale / p["af"]["s0"])
            self.log(f"  clip {clip['index'] + 1}: match_scale: auto-framed panes share one scale "
                     f"({scale:.3f} output px per source px)")
        lo_safe, _ = self.safe_band()
        for p in afs:
            self.set_frame(p, p["af"]["zoom"])
            v, sh, (_, y0, _, ph) = p["view"], p["info"]["height"], p["box"]
            h2 = max(ph, round(sh * p["af"]["s0"] * v["zoom"] / 2) * 2)
            cy = round((h2 - ph) * v["focus_y"])
            p["af"]["feet_at"] = (p["af"]["bottom"] * h2 - cy) / ph
            # A label goes above the head: if the centred body leaves too little room under the
            # top safe zone, move the body down (feet stay in the pane) before anything is zoomed.
            tall = max((sum(self.text.extent(lb["text"], lb["style"], lb["scale"], lb["max_w"]))
                        for lb in self.labels if lb["region"] == (clip["index"], p["index"])), default=0)
            if tall and h2 > ph:
                limit = max(lo_safe, y0 + TEXT_GAP * self.H if y0 > 0 else 0) - y0
                need = limit + tall + HEAD_MARGIN * self.H - (p["af"]["top"] * h2 - cy)
                shift = min(need, 0.97 * ph - p["af"]["bottom"] * h2 + cy, cy)
                if need > 1 and shift >= need:              # only when it opens the whole room
                    p["af"]["feet_at"] = (p["af"]["bottom"] * h2 - cy + shift) / ph
                    self.set_frame(p, p["af"]["zoom"], keep_feet=True)
                    self.log(f"  {p['name']}: body moved down {shift:.0f} px to open room for its label")
            self.log(f"  {p['name']}: auto_frame zoom {v['zoom']}x, focus ({v['focus_x']}, {v['focus_y']})"
                     f"{' (body width sets the zoom)' if p['af']['limit'] == 'width' else ''}")

    def correction_info(self, c):
        """Dry-run detail for a clip or pane that was turned, levelled or centred (nothing otherwise)."""
        if not (c.get("fix") or c.get("turn") or c["view"].get("tilt")):
            return {}
        W, H = c["box"][2:] if c.get("box") else (self.W, self.H)
        sw, sh = c["info"]["width"], c["info"]["height"]
        (_, _, dw, _), _ = frame_rect(c["view"], sw, sh, W, H)
        return {"correction": {"turn": c.get("turn", 0), "tilt": c["view"].get("tilt") or 0.0,
                               "applied": c.get("fixes", {}),
                               "effective_zoom": round(dw / (sw * max(W / sw, H / sh)), 3)}}

    # ---- cover image ----------------------------------------------------------------------------
    COVER_SHOW = ("lines", "labels", "overlays", "captions")

    def cover_opts(self, cover_only=False):
        """The spec's "cover" settings, checked and filled in; None when the spec asks for no cover."""
        cv = self.spec.get("cover")
        if cv is None or cv is False:
            if not cover_only:
                return None
            cv = {}
        if cv is True:
            cv = {}
        if not isinstance(cv, dict):
            raise SpecError('cover must be true or an object like {"from": "frame", "title": "..."}')
        cv = dict(cv)
        src = cv.setdefault("from", "image" if cv.get("image") else "frame")
        if src not in ("frame", "logo", "image"):
            raise SpecError('cover "from" must be "frame", "logo" or "image"')
        if src == "image" and not cv.get("image"):
            raise SpecError('cover "from": "image" needs "image": "path/to/still.jpg"')
        if src == "logo" and not self.brand.get("logo"):
            raise SpecError("cover from the logo: the brand has no logo")
        at = cv.setdefault("at", "auto")
        if at != "auto" and (not isinstance(at, (int, float)) or isinstance(at, bool) or at < 0):
            raise SpecError('cover "at" must be "auto" or seconds on the finished timeline')
        show = cv.setdefault("show", ["lines", "labels"])
        if not isinstance(show, list) or set(show) - set(self.COVER_SHOW):
            raise SpecError(f'cover "show" is a list of: {", ".join(self.COVER_SHOW)}')
        ty = cv.setdefault("title_y", "auto")
        if ty != "auto" and (not isinstance(ty, (int, float)) or isinstance(ty, bool) or not 0 <= ty <= 1):
            raise SpecError('cover "title_y" must be "auto" or 0..1')
        for k, d in (("title_style", "title"), ("subtitle_style", "header")):
            if cv.setdefault(k, d) not in self.brand.styles:
                raise SpecError(f"cover {k} {cv[k]!r}: brand has {', '.join(self.brand.styles)}")
        if cv.setdefault("background", "canvas") not in ("canvas", "frame"):
            raise SpecError('cover "background" (logo covers) must be "canvas" or "frame"')
        return cv

    def cover_path(self, cv, explicit=None):
        if explicit:
            return Path(explicit)
        if cv.get("output"):
            p = Path(cv["output"])
            return p if p.is_absolute() else self.out.parent / p
        return self.out.with_name(self.out.stem + ".cover.jpg")

    def cover_time(self, cv):
        """The moment on the finished timeline the cover is taken from: "at", else the first freeze
        (just after any pane labels have slid in), else the best frame: sharp, the whole body visible,
        preferring the bottom of a rep."""
        if cv["at"] != "auto":
            return min(float(cv["at"]), max(0.0, self.main_dur - 0.05))
        for g in self.segs:
            if g["kind"] == "freeze":
                return round(g["start"] + min(0.3, g["dur"] / 2), 3)
            if g["kind"] == "split":
                p = self.clips[g["clip"]]["panes"][0]
                f = next((x for x in p["pieces"] if x["kind"] == "freeze"), None)
                return round(g["start"] + (f["lstart"] + min(0.3, f["dur"] / 2) if f else g["dur"] / 2), 3)
        cand = []
        for g in (g for g in self.segs if g["kind"] == "play"):
            n = max(1, min(12, int(g["dur"] / 0.5)))
            cand += [(g, g["start"] + g["dur"] * (k + 0.5) / n, 1.0) for k in range(n)]
        cand = cand[:: max(1, len(cand) // 30)]
        for clip in (c for c in self.clips if c.get("type") != "split"):    # rep bottoms score higher
            data = self.clip_pose(clip, required=False, why=" for the cover")
            for r in (reps.find_reps(data, clip["in"], clip["out"]) if data else []):
                for g in (g for g in self.segs if g["clip"] == clip["index"] and g["kind"] == "play"):
                    if g["a"] <= r["bottom"] + 0.1 < g["b"]:
                        cand.append((g, g["start"] + self.seg_out(g, r["bottom"] + 0.1 - g["a"]), 1.3))
        best, best_score = (cand[0][1] if cand else 0.0), -1.0
        for g, t, bonus in cand:
            clip = self.clips[g["clip"]]
            src_t = g["a"] + self.seg_src(g, t - g["start"])
            rgb = geometry.grab(clip["src"], src_t, 360, clip.get("turn", 0))
            if rgb is None:
                continue
            lm = pose.at(self.clip_pose(clip, required=False, why=" for the cover"), src_t) or {}
            vis = [lm[k][2] for k in ("nose", "lShoulder", "rShoulder", "lHip", "rHip", "lKnee", "rKnee",
                                      "lAnkle", "rAnkle") if k in lm]
            sc = bonus * cover.score(sum(vis) / 9 if vis else 0.0, cover.sharpness(rgb))
            if sc > best_score:
                best, best_score = t, sc
        return round(best, 3)

    def cover_person(self, t):
        """Head top, chin and feet (output px) of the person on screen at timeline time t."""
        sg = next((g for g in self.segs if g["start"] <= t < g["start"] + g["dur"]), None)
        if not sg:
            return None
        clip = self.clips[sg["clip"]]
        parts = clip["panes"] if clip.get("type") == "split" else [clip]
        found = []
        for c in parts:
            if c.get("box"):
                lt = t - sg["start"]
                data, src_t, (x0, y0, W, H) = self.pane_pose(c, " for the cover"), self.pane_at(c, lt), c["box"]
            else:
                data = self.clip_pose(c, required=False, why=" for the cover")
                src_t, (x0, y0, W, H) = sg["a"] + (self.seg_src(sg, t - sg["start"]) if sg["kind"] == "play" else 0), (0, 0, self.W, self.H)
            sw, sh = c["info"]["width"], c["info"]["height"]
            pl = cover.person_lines(pose.at(data, src_t) if data else None, sw / sh)
            if pl:
                (_, dy, _, dh), _ = frame_rect(c["view"], sw, sh, W, H)
                py = lambda v: None if v is None else y0 + dy + v * dh
                found.append({k: py(v) for k, v in pl.items()})
        if not found:
            return None
        return {"head": min(f["head"] for f in found), "feet": max(f["feet"] for f in found),
                "chin": found[0]["chin"] if len(found) == 1 else None}

    def plan_cover_text(self, cv):
        """Plan the video's text plus the cover's title and subtitle as auto text at the cover moment, so
        they go above the head (clear of pane labels), and auto-framed clips and panes zoom out to make
        room. Tries the title at 100 %, 90 % and 80 % size. Sets self._cover_planned (or None)."""
        t, items = self._cover_t, self.cover_text(cv)
        self._cover_ovs, self._cover_planned = [], None
        if not items or cv["title_y"] != "auto":
            return self.plan_text()
        t0, t1 = max(0.0, t - 0.02), min(self.main_dur, t + 0.02)
        for sc in (1.0, 0.9, 0.8):
            # nearest the head first: the subtitle, then the title above it
            self._cover_ovs = [{"type": cv[f"{key}_style"], "text": text, "y": "auto", "start": t0, "end": t1,
                                "scale": scale * sc, "anim": "cut", "_cover": True}
                               for key, (text, style, scale, *_) in reversed(list(zip(
                                   [k for k in ("title", "subtitle") if cv.get(k)], items)))]
            self._trial = True                      # a size that doesn't fit isn't worth a warning
            oy = self.plan_text()
            self._trial = False
            mine = {repr(o["text"]) for o in self._cover_ovs}
            if not any(f["label"] in mine for f in self._failed):
                n = len(self.overlay_list())
                ys = {o["text"]: oy[n - len(self._cover_ovs) + i] for i, o in enumerate(self._cover_ovs)}
                self._cover_planned = [(text, style, scale * sc, ys[text]) for text, style, scale, *_ in items]
                return oy
        self._cover_ovs = []                        # no clear band: the cover places its text itself
        return self.plan_text()

    def cover_text(self, cv, sc=1.0):
        items = []
        for key in ("title", "subtitle"):
            if cv.get(key):
                style = self.brand.styles[cv[f"{key}_style"]]
                scale = float(cv.get(f"{key}_scale", 1)) * sc
                up, down = self.text.extent(str(cv[key]), style, scale)
                items.append((str(cv[key]), style, scale, up, down))
        return items

    def cover_plan(self, cv, t, path):
        plan = {k: cv[k] for k in ("from", "title", "subtitle", "title_y") if cv.get(k) is not None}
        if cv["from"] == "frame" or cv.get("background") == "frame":
            plan["at"] = t
        if cv["from"] == "frame":
            plan["show"] = cv["show"]
        if cv["from"] == "image":
            plan["image"] = str(self.spec_dir / cv["image"])
        plan["output"] = str(path)
        return plan

    def still(self, work, named, ovs, show, t):
        """One frame of the finished timeline at t with only the layers in `show`, as an RGBA image."""
        png = work / f"cover_{t:.3f}.png"
        layers = [named[k] for k in ("lines", "captions") if k in show and k in named]
        sel = [o for o in ovs if ("labels" if o[0].get("_label") else "overlays") in show]
        args, _ = self.command(work, layers, sel, still=(t, png))
        proc = subprocess.run([media.ffmpeg(), *args], capture_output=True, text=True)
        if proc.returncode != 0 or not png.exists():
            raise RuntimeError("ffmpeg failed making the cover frame:\n" + "\n".join(proc.stderr.strip().splitlines()[-10:]))
        return Image.open(png).convert("RGBA")

    def make_cover(self, work, named, ovs, cv, t, path):
        W, H = self.W, self.H
        items, person, under = self.cover_text(cv), None, None
        if cv["from"] == "frame":
            img = self.still(work, named, ovs, cv["show"], t)
            person = self.cover_person(t)
            what = f"frame at {t:.2f} s"
            planned = getattr(self, "_cover_planned", None)
            if planned:                               # placed above the head by the text planner
                for text, style, scale, y in planned:
                    self.text.draw(img, text, style, y, scale)
                return self.finish_cover(img, cv, [], person, None, what + "; text above the head", path)
        else:
            img = self.cover_base(cv, work, named, ovs, t)
            person = getattr(self, "_still_person", None)
            what = "logo" if cv["from"] == "logo" else f"image {cv['image']}"
        if cv["from"] == "logo":
            under = self.place_logo(img, bool(items))
        return self.finish_cover(img, cv, items, person, under, what, path)

    def cover_base(self, cv, work=None, named=None, ovs=None, t=None):
        W, H = self.W, self.H
        if cv["from"] == "image":
            p = Path(cv["image"])
            p = p if p.is_absolute() else self.spec_dir / p
            if not p.exists():
                raise FileNotFoundError(f"cover image not found: {p}")
            img = cover.fill(Image.open(p), W, H, float(cv.get("focus_x", 0.5)), float(cv.get("focus_y", 0.5)))
            self._still_person = None
            model = self.pose_model(required=False)
            if model:
                lm = self.quiet(cover.still_pose, np.asarray(img), model)
                pl = cover.person_lines(lm, W / H)
                self._still_person = {k: None if v is None else v * H for k, v in pl.items()} if pl else None
            return img.convert("RGBA")
        if cv.get("background") == "frame":           # logo over a blurred, darkened frame of the reel
            return cover.backdrop(self.still(work, named, ovs, [], t)).convert("RGBA")
        return Image.new("RGBA", (W, H), self.text.color(self.brand.colors.get("canvas", "#000000")))

    def place_logo(self, img, with_text):
        """Draw the logo centred (higher up when a title follows); returns its bottom edge (px)."""
        W, H = img.size
        lo, hi = cover.text_zone(W, H)
        logo = cover.logo_image(self.brand)
        w = min(0.62 * W, (0.42 if with_text else 0.6) * (hi - lo) * logo.width / logo.height)
        logo = logo.resize((round(w), round(w * logo.height / logo.width)), Image.LANCZOS)
        cy = lo + (hi - lo) * (0.36 if with_text else 0.5)
        y = round(cy - logo.height / 2)
        img.alpha_composite(logo, (round((W - logo.width) / 2), y))
        return y + logo.height

    def finish_cover(self, img, cv, items, person, under, what, path):
        W, H = img.size
        how = ""
        if items:
            fixed = None if cv["title_y"] == "auto" else float(cv["title_y"])
            heights = lambda its: [u + d for *_, u, d in its]
            top, how = cover.place_stack(heights(items), W, H, person, fixed, under)
            if how in ("below the chin", "below the feet") or how.startswith("top of the safe area"):
                for sc in (0.9, 0.8):               # a smaller title above the head beats a full one below
                    smaller = self.cover_text(cv, sc)
                    t2, h2 = cover.place_stack(heights(smaller), W, H, person, fixed, under)
                    if h2 == "above the head":
                        items, top, how = smaller, t2, f"above the head (at {round(sc * 100)}% size)"
                        break
            cover.draw_stack(img, self.text, items, top)
            how = f"; text {how}"
            if how.startswith("; text top of the safe area"):
                self.log("  WARNING cover: no clear space for the title; it overlaps the person "
                         '(set "title_y", or pick another frame with "at")')
        if cv.get("logo") and cv["from"] != "logo" and self.brand.get("logo"):
            cover.badge(img, self.brand, self.text.s)
        cover.save(img, Path(path), int(cv.get("quality", 92)))
        self.log(f"  cover: {what}{how} -> {path}")
        return Path(path)

    def cover_without_video(self, cv, cover_out, dry_run):
        """`reel-engine cover` for a logo or still-image cover: no timeline, no video work."""
        path = self.cover_path(cv, cover_out)
        if dry_run:
            print(json.dumps({"cover": self.cover_plan(cv, None, path)}, indent=2, default=str))
            return None
        img = self.cover_base(cv)
        items = self.cover_text(cv)
        under = self.place_logo(img, bool(items)) if cv["from"] == "logo" else None
        what = "logo" if cv["from"] == "logo" else f"image {cv['image']}"
        return self.finish_cover(img, cv, items, getattr(self, "_still_person", None), under, what, path)

    def split_framing(self, clip):
        """Dry-run detail: each pane's box, zoom, focus, visible source crop and freeze alignment."""
        out = []
        for p in clip["panes"]:
            sw, sh = p["info"]["width"], p["info"]["height"]
            x0, y0, pw, ph = p["box"]
            (dx, dy, dw, dh), _ = frame_rect(p["view"], sw, sh, pw, ph)
            fr = next((g for g in p["pieces"] if g["kind"] == "freeze"), None)
            out.append({"pane": p["index"] + 1, "source": p["src"].name, "box": [x0, y0, pw, ph],
                        **{k: p["view"].get(k) for k in ("fit", "zoom", "focus_x", "focus_y")},
                        "crop": {"x": round(-dx / dw * sw), "y": round(-dy / dh * sh),
                                 "w": round(min(pw, dw) / dw * sw), "h": round(min(ph, dh) / dh * sh)},
                        "in": p["in"], "out": p["out"], "trimmed_start": round(p["in"] - p["in_spec"], 3),
                        "freeze_at": fr["a"] if fr else None,
                        "freeze_on_timeline": round(clip["start"] + fr["lstart"], 3) if fr else None,
                        "freeze_hold": fr["dur"] if fr else None, "holds_last_frame": p["hold_end"],
                        **self.correction_info(p)})
        return {"clip": clip["index"] + 1, "type": "split", "layout": clip["layout"], "sync": clip["sync"],
                "match_scale": clip["match_scale"], "duration": round(clip["dur"], 3), "panes": out}

    # ---- auto framing -----------------------------------------------------------------------
    def apply_auto_frame(self):
        """Clips with "auto_frame": true get one steady zoom + focus that makes the body about
        80 % of the frame height, centred (≈10 % headroom, feet in frame), never upscaling the
        source more than 1.5x."""
        for clip in self.clips:
            if clip.get("type") == "split":
                self.frame_split(clip)
                continue
            if not clip["spec"].get("auto_frame"):
                continue
            n = clip["index"] + 1
            data = self.clip_pose(clip, required=False, why=" for auto framing")
            boxes = []
            for i, fr in enumerate((data or {}).get("frames", [])):
                t = data["start"] + i / data["fps"]
                bb = pose.body_box(fr) if clip["in"] <= t <= clip["out"] else None
                if bb:
                    boxes.append(bb["body"])
            if len(boxes) < 3:
                self.log(f"  WARNING clip {n}: auto_frame found no body; keeping the clip's own framing")
                continue
            pct = lambda v, q: sorted(v)[min(len(v) - 1, int(q * len(v)))]
            top = pct([b[1] for b in boxes], 0.05)
            bottom = min(1.0, pct([b[3] for b in boxes], 0.95) + 0.012)          # soles below the toe/heel points
            xc = statistics.median((b[0] + b[2]) / 2 for b in boxes)
            sw, sh = clip["info"]["width"], clip["info"]["height"]
            s0 = max(self.W / sw, self.H / sh)
            zoom = 0.8 * self.H / max(1.0, (bottom - top) * sh * s0)
            cap = max(1.0, 1.5 / s0)
            if zoom > cap:
                self.log(f"  WARNING clip {n}: auto_frame wanted {zoom:.2f}x zoom; capped at {cap:.2f}x so the "
                         f"source isn't upscaled more than 1.5x (body fills {0.8 * cap / zoom:.0%} of the height)")
                zoom = cap
            zoom = max(1.0, zoom)
            clip["af"] = {"top": top, "bottom": bottom, "xc": xc, "s0": s0, "zoom": zoom}
            self.set_frame(clip, zoom)
            # Where the soles sit in this framing (fraction of frame height): kept if text later
            # needs the clip zoomed out, so the space opens above the head.
            v = clip["view"]
            h2 = max(self.H, round(sh * s0 * v["zoom"] / 2) * 2)
            clip["af"]["feet_at"] = (bottom * h2 - round((h2 - self.H) * v["focus_y"])) / self.H
            self.log(f"  clip {n}: auto_frame zoom {clip['view']['zoom']}x, focus "
                     f"({clip['view']['focus_x']}, {clip['view']['focus_y']})")

    def set_frame(self, clip, zoom, keep_feet=False):
        """Steady fill framing for an auto-framed clip at `zoom`: body centred, or with the soles
        kept where they were (keep_feet) so a smaller zoom adds room above the head."""
        af = clip["af"]
        af["cur"], af["keep_feet"] = zoom, keep_feet
        sw, sh = clip["info"]["width"], clip["info"]["height"]
        W, H = clip["box"][2:] if clip.get("box") else (self.W, self.H)      # a split pane frames its own box
        s = af["s0"] * zoom
        w2, h2 = max(W, round(sw * s / 2) * 2), max(H, round(sh * s / 2) * 2)
        if h2 <= H:
            fy = 0.5
        elif keep_feet:
            fy = (af["bottom"] * h2 - af["feet_at"] * H) / (h2 - H)
        else:
            fy = ((af["top"] + af["bottom"]) / 2 * h2 - H / 2) / (h2 - H)
        fx = (af["xc"] * w2 - W / 2) / (w2 - W) if w2 > W else 0.5
        clip["view"].update(fit="fill", zoom=round(zoom, 3),
                            focus_x=round(min(1, max(0, fx)), 3), focus_y=round(min(1, max(0, fy)), 3))

    # ---- text placement ---------------------------------------------------------------------
    def safe_band(self):
        """Vertical area text may use: below the app's top bar and above its bottom caption block
        (same zones as Reel Studio's preview: 210 px top / 420 px bottom of 1920). While a cover is planned,
        the cover's own zone (also inside the profile grid's 3:4 crop)."""
        if getattr(self, "_cover_mode", False):
            return cover.text_zone(self.W, self.H)
        if self.H / self.W >= 1.5:
            return 210 / 1920 * self.H, self.H - 420 / 1920 * self.H
        return 0.06 * self.H, self.H - 0.10 * self.H

    def body_zones(self, t0, t1, region=None):
        """Where the person is (output pixels) during [t0, t1]: the union of the whole body box
        (head top to feet, arms and hands included); during a split, the bodies in every pane, or
        only pane region=(clip, pane). None without pose data."""
        times = [t0 + k * 0.2 for k in range(int(max(0.0, t1 - t0) / 0.2) + 1)] + [max(t0, t1 - 0.02)]
        body, face = None, None
        for t in times:
            sg = next((g for g in self.segs if g["start"] <= t < g["start"] + g["dur"]), None)
            if not sg:
                continue
            clip = self.clips[sg["clip"]]
            if clip.get("type") == "split" or region:
                if clip.get("type") != "split" or (region and region[0] != clip["index"]):
                    continue
                for p in clip["panes"] if region is None else [clip["panes"][region[1]]]:
                    r = self.pane_box(p, t - sg["start"])
                    if not r:
                        continue
                    b, f = r
                    body = b if body is None else (min(body[0], b[0]), min(body[1], b[1]), max(body[2], b[2]), max(body[3], b[3]))
                    if f:
                        face = f if face is None else (min(face[0], f[0]), min(face[1], f[1]), max(face[2], f[2]), max(face[3], f[3]))
                continue
            data = self.clip_pose(clip, required=False, why=" for text placement")
            if not data:
                continue
            src_t = sg["a"] + (self.seg_src(sg, t - sg["start"]) if sg["kind"] == "play" else 0)
            bb = pose.body_box(pose.at(data, src_t), aspect=clip["info"]["width"] / clip["info"]["height"])
            if not bb:
                continue
            (dx, dy, dw, dh), _ = frame_rect(self.seg_view(sg), clip["info"]["width"], clip["info"]["height"], self.W, self.H)
            px = lambda b: (dx + b[0] * dw, dy + b[1] * dh, dx + b[2] * dw, dy + b[3] * dh)
            b = px(bb["occupied"])
            body = b if body is None else (min(body[0], b[0]), min(body[1], b[1]), max(body[2], b[2]), max(body[3], b[3]))
            if bb.get("face"):
                f = px(bb["face"])
                face = f if face is None else (min(face[0], f[0]), min(face[1], f[1]), max(face[2], f[2]), max(face[3], f[3]))
        if body is None:
            return None
        return {"body": body, "face": face}

    def place(self, up, down, t0, t1, default_y, label="text", region=None, half_w=None):
        """Centre y (0..1) for a text block reaching `up`/`down` px from its centre, in the free band
        above the head, else below the feet. The whole body (head top plus a margin, to the feet,
        arms and hands included) is occupied; so are the safe zones and other text on screen.
        No fit: recorded as failed (plan_text may zoom out) and placed at least overlap. (Auto
        captions are placed a clip at a time by place_captions.)"""
        lo_safe, hi_safe = self.safe_band()
        m = TEXT_GAP * self.H
        self.how, self.x = "band", None
        if region:                                  # a split pane's label: stays inside that pane
            _, y0, _, ph = self.clips[region[0]]["panes"][region[1]]["box"]
            lo_safe, hi_safe = max(lo_safe, y0 + (m if y0 > 0 else 0)), min(hi_safe, y0 + ph - m)
            default_y = (lo_safe + up) / self.H
        z = self.body_zones(t0, t1, region)
        if not z:
            return round(default_y, 4) if region else default_y
        # Text in another pane doesn't collide with this pane's label (full-frame text collides with all).
        taken = [o for o in self.__dict__.setdefault("_placed", []) if o[0] < t1 and t0 < o[1]
                 and (o[4] != "captions" if region is None else o[4] in (None, "captions", region))]
        body = (z["body"][1] - HEAD_MARGIN * self.H, z["body"][3])   # margin above the head
        blocks = [body] + [(o[2], o[3]) for o in taken]
        free = lambda c: all(c + down + (0 if i == 0 else m) <= b0 or c - up - m >= b1
                             for i, (b0, b1) in enumerate(blocks)) \
            and lo_safe <= c - up and c + down <= hi_safe
        bands = [(lo_safe, body[0]),                        # above the head (margin already in body[0])
                 (body[1] + m, hi_safe)]                    # below the feet
        # Above the head, text sits at the bottom of the band: just over the head, HEAD_MARGIN clear.
        # Below the feet it is centred in the band.
        for bi, (b0, b1) in enumerate(bands):
            c_lo, c_hi = b0 + up, b1 - down
            if c_lo > c_hi:
                continue
            mid, step = (c_lo + c_hi) / 2, 0.005 * self.H
            n = int((c_hi - c_lo) / 2 / step) + 1
            anchor = c_hi if bi == 0 else mid
            for c in sorted([mid + k * step for k in range(-n, n + 1)] + [c_lo, c_hi], key=lambda c: abs(c - anchor)):
                if c_lo <= c <= c_hi and free(c):            # middle of the band first, then outward
                    self._placed.append((t0, t1, c - up, c + down, region))
                    return round(c / self.H, 4)
        if region and half_w:
            # A wide pane (stacked, grid): beside the body, level with the head, on the roomier side.
            x0, _, pw, _ = self.clips[region[0]]["panes"][region[1]]["box"]
            mx = TEXT_GAP * self.W
            sides = sorted([(z["body"][0] - mx - (x0 + mx), (x0 + mx + z["body"][0] - mx) / 2),
                            (x0 + pw - mx - (z["body"][2] + mx), (z["body"][2] + mx + x0 + pw - mx) / 2)], reverse=True)
            room, cx = sides[0]
            text_free = lambda c: all(c + down + m <= b0 or c - up - m >= b1 for b0, b1 in blocks[1:])
            if room >= 2 * half_w:
                c_lo, c_hi = lo_safe + up, hi_safe - down
                anchor = min(max(z["body"][1] + up, c_lo), c_hi)
                for c in sorted([c_lo + k * 0.005 * self.H for k in range(int((c_hi - c_lo) / (0.005 * self.H)) + 1)],
                                key=lambda c: abs(c - anchor)):
                    if text_free(c):
                        self.how, self.x = "side", round(cx, 1)
                        self._placed.append((t0, t1, c - up, c + down, region))
                        return round(c / self.H, 4)
        # Nothing clear: the spot inside the safe band that overlaps the body and other text least.
        best, best_cost = default_y * self.H, float("inf")
        c = lo_safe + up
        while c <= hi_safe - down:
            # Covering the face or other text is worst (weight 10), the rest of the body less (1).
            over = lambda b0, b1: max(0.0, min(c + down, b1) - max(c - up, b0))
            cost = sum(over(b0, b1) * (1 if i == 0 else 10) for i, (b0, b1) in enumerate(blocks))
            if z.get("face"):
                cost += 9 * over(z["face"][1] - 0.02 * self.H, z["face"][3])
            if cost < best_cost:
                best, best_cost = c, cost
            c += 0.005 * self.H
        self.how = "fallback"
        self._failed.append({"t0": t0, "t1": t1, "up": up, "down": down, "label": label, "region": region})
        self._placed.append((t0, t1, best - up, best + down, region))
        return round(best / self.H, 4)

    def place_captions(self, group, ci, style, default_y):
        """Auto captions of one clip, all at ONE steady height. Above the head when every caption fits
        there (bottom edges in line, HEAD_MARGIN over the highest head during any of them); otherwise
        just below the chin (top edges in line, one height for the clip). Other text on screen is kept
        clear. In a vertical frame no caption's bottom edge goes below CAPTION_LIMIT."""
        lo, hi = self.safe_band()
        if self.H / self.W >= 1.5:
            hi = min(hi, CAPTION_LIMIT * self.H)
        m, step = TEXT_GAP * self.H, 0.005 * self.H
        ext = [self.text.extent(c["text"], style) for c in group]
        tall = max(u + d for u, d in ext)
        t0, t1 = min(c["start"] for c in group), max(c["end"] for c in group)
        texts = []
        for c in group:
            texts.append([(o[2], o[3]) for o in self.__dict__.setdefault("_placed", [])
                          if o[0] < c["end"] and c["start"] < o[1] and o[4] != "captions"])
        def clear(edge, top):                               # every caption clear of its own other texts
            for (u, d), tx in zip(ext, texts):
                y0 = edge if top else edge - (u + d)
                if any(not (y0 + u + d + m <= b0 or y0 - m >= b1) for b0, b1 in tx):
                    return False
            return True

        def put(edge, top, how):
            for c, (u, d) in zip(group, ext):
                y0 = edge if top else edge - (u + d)        # top edge of this caption
                c["y"] = round((y0 + u) / self.H, 4)
                self._placed.append((c["start"], c["end"], y0, y0 + u + d, None))
            self.placements.append({"captions": ci + 1, "count": len(group), "band": how,
                                    ("top_edge" if top else "bottom_edge"): round(edge / self.H, 4)})

        heads = [z["body"][1] for z in (self.body_zones(c["start"], c["end"]) for c in group) if z]
        if not heads:                                       # no pose data: the style's height, clamped
            y = min(default_y * self.H, hi - max(d for _, d in ext))
            for c in group:
                c["y"] = round(y / self.H, 4)
            return
        # 1. above the head: bottom edges in line, just over the highest head of the clip's caption times
        b_hi = min(heads) - HEAD_MARGIN * self.H
        b_lo = lo + tall
        b = b_hi
        while b >= b_lo:
            if clear(b, False):
                return put(b, False, "above the head")
            b -= step
        # No band above the head for all of them: recorded once for the clip (an auto-framed clip may
        # zoom out to make room), then the fallback below the chin.
        label = f"captions in clip {ci + 1}"
        chin = self.chin(t0, t1)
        top_hi = hi - tall
        want = min(max(chin + m if chin is not None else CAPTION_FALLBACK * self.H - tall / 2, lo), top_hi)
        spots = [want] + sorted((x for k in range(1, 400) for x in (want + k * step, want - k * step)
                                 if lo <= x <= top_hi), key=lambda x: (abs(x - want), x < want))
        top = next((x for x in spots if clear(x, True)), want)
        self._failed.append({"t0": t0, "t1": t1, "up": 0, "down": 0, "label": label, "region": None,
                             "spot": (f"all {len(group)} just below the chin (top edge at {top / self.H:.3f})"
                                      if chin is not None else
                                      f"all {len(group)} at one height (top edge at {top / self.H:.3f}; no face found)")})
        put(top, True, "below the chin" if chin is not None else "fixed (no face found)")

    def chin(self, t0, t1):
        """Chin height (output px) for the clip under [t0, t1]: the median over that whole clip, so
        fallback captions stay at one height. During a split, the chin of the pane with the audio."""
        mid = (t0 + t1) / 2
        sg = next((g for g in self.segs if g["start"] <= mid < g["start"] + g["dur"]), None)
        if not sg:
            return None
        clip = self.clips[sg["clip"]]
        if clip.get("type") == "split":
            c, (x0, y0, W, H) = clip["audio_pane"], (clip["audio_pane"] or {}).get("box", (0, 0, 0, 0))
            if c is None:
                return None
        else:
            c, (x0, y0, W, H) = clip, (0, 0, self.W, self.H)
        key = (id(c), tuple(sorted((k, str(v)) for k, v in c["view"].items())))
        memo = self.__dict__.setdefault("_chin_memo", {})
        if key in memo:
            return memo[key]
        data = self.pane_pose(c, " for caption placement") if c.get("box") else \
            self.clip_pose(c, required=False, why=" for caption placement")
        ys = []
        if data:
            sw, sh = c["info"]["width"], c["info"]["height"]
            (_, dy, _, dh), _ = frame_rect(c["view"], sw, sh, W, H)
            if c.get("box"):
                times = [c["in"] + k * 0.2 for k in range(int((c["out"] - c["in"]) / 0.2) + 1)]
            else:
                times = [g["a"] + k * 0.2 for g in self.segs if g["clip"] == clip["index"] and g["kind"] == "play"
                         for k in range(int((g["b"] - g["a"]) / 0.2) + 1)]
            for t in times:
                lm = pose.at(data, t)
                vis = {k: v for k, v in (lm or {}).items() if v[2] > 0.5}
                if all(k in vis for k in ("nose", "lEar", "rEar")):
                    # front view: the chin sits about 0.55 ear-widths below the nose
                    y = vis["nose"][1] + CHIN_BELOW_NOSE * abs(vis["lEar"][0] - vis["rEar"][0]) * sw / sh
                else:
                    bb = pose.body_box(lm, aspect=sw / sh)
                    y = bb["face"][3] if bb and bb.get("face") else None
                if y is not None:
                    ys.append(y0 + dy + y * dh)
        memo[key] = statistics.median(ys) if ys else None
        return memo[key]

    def reserve(self, t0, t1, y, up, down):
        """Record text placed at a fixed y so auto-placed text keeps clear of it."""
        c = y * self.H
        self.__dict__.setdefault("_placed", []).append((t0, t1, c - up, c + down, None))
        self.__dict__.setdefault("_fixed", []).append((t0, t1, c - up, c + down))

    # ---- layers -----------------------------------------------------------------------------
    def caption_chunks(self):
        """Transcribe and chunk captions (no drawing yet): sets self.captions."""
        self.captions = []
        cap = self.spec.get("captions")
        if not cap:
            return
        opt = cap if isinstance(cap, dict) else {}
        style = self.brand.caption_style
        model = self.model(os.environ.get("REEL_ENGINE_WHISPER_NAME", "ggml-small.en.bin"), "REEL_ENGINE_WHISPER_MODEL")
        timed = []
        for clip in self.clips:
            if clip["spec"].get("captions") is False:   # captions off for this clip only
                continue
            if clip.get("type") == "split":         # captions only from the pane whose audio plays
                p = clip["audio_pane"]
                if p is None or p["spec"].get("muted"):
                    continue
                self.log(f"  transcribing {p['name']}…")
                words = self.cached("words", p["src"], model.name, lambda: self.quiet(speech.transcribe, p["src"], model))
                for g in (g for g in p["pieces"] if g["kind"] == "play"):
                    s0 = clip["start"] + g["lstart"]
                    for w in words:
                        if g["a"] - 0.05 <= w["s"] < g["b"]:
                            timed.append({"text": w["w"].strip(), "group": clip["index"], "group_end": clip["end"],
                                          "t0": s0 + max(0.0, w["s"] - g["a"]),
                                          "t1": min(s0 + g["dur"], s0 + (w["e"] - g["a"]))})
                continue
            self.log(f"  transcribing clip {clip['index'] + 1}…")
            words = self.cached("words", clip["src"], model.name,
                                lambda: self.quiet(speech.transcribe, clip["src"], model))
            for sg in (s for s in self.segs if s["clip"] == clip["index"] and s["kind"] == "play"):
                for w in words:
                    if sg["a"] - 0.05 <= w["s"] < sg["b"]:
                        timed.append({"text": w["w"].strip(), "group": clip["index"], "group_end": clip["end"],
                                      "t0": sg["start"] + self.seg_out(sg, max(0.0, w["s"] - sg["a"])),
                                      "t1": min(sg["start"] + sg["dur"], sg["start"] + self.seg_out(sg, w["e"] - sg["a"]))})
        vo = getattr(self, "vo_lines", [])
        if vo:                                       # while a voiceover line plays, it is what's captioned
            busy = [(ln["t0"] - 0.1, ln["t0"] + ln["dur"] + 0.1) for ln in vo if ln["captions"]]
            timed = [w for w in timed if not any(a0 <= w["t0"] < b0 for a0, b0 in busy)]
        for k, ln in enumerate(vo):                   # voiceover: timed from its own script
            if not ln["captions"]:
                continue
            for w in ln["words"]:
                timed.append({"text": w["w"].strip(), "group": f"vo{k}", "group_end": ln["t0"] + ln["dur"],
                              "t0": ln["t0"] + w["s"], "t1": ln["t0"] + w["e"]})
        timed.sort(key=lambda w: w["t0"])
        ch = speech.chunks(timed, int(opt.get("max_words", style.get("maxWords", 3))),
                           int(opt.get("max_chars", style.get("maxChars", 18))))
        self.captions = ch

    def plan_text(self):
        """Work out every text position before anything is drawn. If auto-placed text finds no
        free band, the auto-framed clips under it are zoomed out step by step (feet kept in place,
        down to 1.0x) and all text is placed again, until that text fits."""
        cap = self.spec.get("captions")
        opt = cap if isinstance(cap, dict) else {}
        cstyle = self.brand.caption_style
        cauto = opt.get("y") == "auto"
        cy = float(cstyle.get("y", 0.6)) if cauto else float(opt.get("y", cstyle.get("y", 0.6)))
        self._caption_y = cy
        ovs = list(enumerate(self.overlay_list()))
        if any(o.get("y") == "auto" for _, o in ovs) or cauto or self.labels:
            lo_safe, hi_safe = self.safe_band()
            self.log(f"  text placement margins: top safe zone {lo_safe:.0f} px ({lo_safe / self.H:.1%}), bottom safe zone "
                     f"{self.H - hi_safe:.0f} px ({1 - hi_safe / self.H:.1%}), head margin {HEAD_MARGIN * self.H:.0f} px "
                     f"({HEAD_MARGIN:.1%}), text spacing {TEXT_GAP * self.H:.0f} px ({TEXT_GAP:.1%})")

        def layout():
            self._placed, self._fixed, self._failed, self.placements = [], [], [], []
            oy = {}
            fixed = [kv for kv in ovs if kv[1].get("y") != "auto"]
            for k, ov in fixed:
                style = self.ov_style(ov)
                up, down = self.text.extent(ov.get("text", ""), style, self.ov_scale(ov, style))
                t0 = max(0.0, float(ov.get("start", 0)))
                t1 = min(self.main_dur, float(ov.get("end", self.main_dur)))
                self.reserve(t0, t1, float(style.get("y", 0.5) if ov.get("y") is None else ov["y"]), up, down)
                oy[k] = ov.get("y")
            if self.labels and not cauto:           # labels also keep clear of captions at a fixed height
                for c in self.captions:
                    up, down = self.text.extent(c["text"], cstyle)
                    self._placed.append((c["start"], c["end"], cy * self.H - up, cy * self.H + down, "captions"))
            for lb in self.labels:                  # split-pane labels: after fixed text, before auto text
                up, down = self.text.extent(lb["text"], lb["style"], lb["scale"], lb["max_w"])
                lb["y"] = self.place(up, down, lb["start"], lb["end"], None, label=f"pane label {lb['text']!r}",
                                     region=lb["region"], half_w=lb["half_w"])
                lb["how"], lb["x"] = self.how, self.x
            for k, ov in [kv for kv in ovs if kv[1].get("y") == "auto"]:
                style = self.ov_style(ov)
                scale = self.ov_scale(ov, style)
                t0 = max(0.0, float(ov.get("start", 0)))
                t1 = min(self.main_dur, float(ov.get("end", self.main_dur)))
                up, down = self.text.extent(ov.get("text", ""), style, scale)
                # (The slide-in's 48 px rise happens inside the head margin, so it isn't reserved.)
                oy[k] = self.place(up, down, t0, t1, float(style.get("y", 0.5)), label=repr(ov.get("text", "")))
                self.placements.append({"overlay": k, "text": ov.get("text", ""), "y": oy[k]})
            for c in self.captions:
                c.pop("y", None)
            if cauto:                               # one steady height per clip
                groups = {}
                for c in self.captions:
                    mid = (c["start"] + c["end"]) / 2
                    sg = next((g for g in self.segs if g["start"] <= mid < g["start"] + g["dur"]), self.segs[-1])
                    groups.setdefault(sg["clip"], []).append(c)
                for ci, g in groups.items():
                    self.place_captions(g, ci, cstyle, cy)
            rows = {}                               # labels side by side in one row line up at one height
            for lb in (lb for lb in self.labels if lb["how"] == "band"):
                box = self.clips[lb["clip"]]["panes"][lb["pane"]]["box"]
                rows.setdefault((lb["clip"], box[1], lb["start"], lb["end"]), []).append(lb)
            for row in rows.values():
                y = min(lb["y"] for lb in row)
                for lb in row:
                    lb["y"] = y
            for lb in self.labels:
                self.placements.append({"label": lb["text"], "clip": lb["clip"] + 1, "pane": lb["pane"] + 1,
                                        "start": lb["start"], "end": lb["end"], "y": lb["y"],
                                        **({"x": round(lb["x"] / self.W, 4)} if lb["x"] is not None else {})})
            return oy, [(f["t0"], f["t1"], f["label"], f["region"]) for f in self._failed]   # in placement order

        oy, failed = layout()
        given_up = set()
        while any(f not in given_up for f in failed):
            key = next(f for f in failed if f not in given_up)                   # first text that failed
            t0, t1, label, region = key
            clips = self.zoomables(t0, t1, region)
            start = {id(c): (c["af"]["cur"], c["af"]["keep_feet"]) for c in clips}
            fixed = False

            def try_out(d):                         # zoom every clip under the text out by d
                for c in clips:
                    self.set_frame(c, max(1.0, start[id(c)][0] - d), keep_feet=True)
                return layout()

            k = 0
            while clips:
                k += 1
                zooms = {i: max(1.0, z - 0.02 * k) for i, (z, _) in start.items()}
                oy, failed = try_out(0.02 * k)
                if key not in failed:
                    # Coarse step found a fit; narrow it down to the least zoom-out that still fits,
                    # so the band above the head is just the text plus its margin.
                    lo, hi = 0.02 * (k - 1), 0.02 * k
                    while hi - lo > 0.0005:
                        mid = (lo + hi) / 2
                        if key in try_out(mid)[1]:
                            lo = mid
                        else:
                            hi = mid
                    oy, failed = try_out(hi)
                    for c in clips:
                        self.log(f"  {c.get('name') or 'clip %d' % (c['index'] + 1)}: zoomed out {start[id(c)][0]:.3f}x -> "
                                 f"{c['view']['zoom']:.3f}x so {label} ({t0:.1f}-{t1:.1f} s) has a clear band")
                    fixed = True
                    break
                if all(z <= 1.0 for z in zooms.values()):
                    break
            if not fixed:
                if clips:
                    self.log(f"  {label} ({t0:.1f}-{t1:.1f} s): zooming out to 1.0x still leaves no clear band; "
                             f"framing unchanged")
                    for c in clips:
                        self.set_frame(c, *start[id(c)])
                    oy, failed = layout()
                given_up.add(key)
        for f in ([] if getattr(self, "_trial", False) else self._failed):
            if f.get("spot"):
                self.log(f"  WARNING: no free band above the head for {f['label']} at {f['t0']:.1f}-{f['t1']:.1f} s; "
                         f"placed {f['spot']}")
            else:
                self.log(f"  WARNING: no free band for {f['label']} at {f['t0']:.1f}-{f['t1']:.1f} s; "
                         f"placed where it overlaps the body least")
        return oy

    def zoomables(self, t0, t1, region=None):
        """Auto-framed clips (and split panes) under text at [t0, t1] that can still zoom out.
        A pane label zooms out its own pane, or every auto-framed pane of the split with match_scale."""
        over = lambda c: any(g["clip"] == c["index"] and g["start"] < t1 and t0 < g["start"] + g["dur"]
                             for g in self.segs)
        out = [] if region else [c for c in self.clips if c.get("af") and c["af"]["cur"] > 1.0 and over(c)]
        for c in self.clips:
            if c.get("type") != "split" or not over(c) or (region and region[0] != c["index"]):
                continue
            panes = c["panes"] if not region or c["match_scale"] else [c["panes"][region[1]]]
            out += [p for p in panes if p.get("af") and p["af"]["cur"] > 1.0]
        return out

    def caption_frames(self, work):
        style = self.brand.caption_style
        out = []
        for k, c in enumerate(getattr(self, "captions", [])):
            png = work / f"cap{k:04d}.png"
            self.text.png(png, c["text"], style, c.get("y", self._caption_y))
            out.append({"start": c["start"], "end": c["end"], "png": png})
        return out

    def pose_frames(self, work):
        out = []
        model = None
        for clip in self.clips:
            if clip.get("type") == "split":
                out += self.split_pose_frames(clip, work)
                continue
            if not clip["pose"] and not clip["spec"].get("knee_marker"):
                continue
            same = [c for c in self.clips if c["src"] == clip["src"]]
            data = self.clip_pose(clip, why=" for pose lines")
            setup = pose.at(data, min(c["in"] for c in same))
            first = next(g for g in self.segs if g["clip"] == clip["index"])
            rect, _ = frame_rect(self.seg_view(first), clip["info"]["width"], clip["info"]["height"], self.W, self.H)
            opts = {k: clip["spec"][k] for k in ("toe_offset", "toe_offset_left", "toe_offset_right", "toe_points")
                    if clip["spec"].get(k) is not None}
            if opts.get("toe_points"):
                opts["toe_points"] = self.level_toes(clip, data)
            opts["knee_marker"] = clip["spec"].get("knee_marker", False)
            n = 0
            for sg in (s for s in self.segs if s["clip"] == clip["index"]):
                steps = [0.0] if sg["kind"] == "freeze" else \
                    [i / pose.FPS for i in range(max(1, math.ceil(sg["dur"] * pose.FPS - 1e-6)))]
                for k, dt in enumerate(steps):
                    st = sg["a"] + self.seg_src(sg, dt)
                    img = pose.frame(pose.at(data, st), setup, rect, clip["pose"], self.brand, self.W, self.H,
                                     data, st, opts)
                    if img is None:
                        continue
                    png = work / f"pose{clip['index']:02d}_{n:05d}.png"; n += 1
                    img.save(png, compress_level=1)
                    end = sg["start"] + (steps[k + 1] if k + 1 < len(steps) else sg["dur"])
                    out.append({"start": sg["start"] + dt, "end": end, "png": png})
        return out

    def split_pose_frames(self, clip, work):
        """Pose lines for every pane, drawn in the pane's own box (clipped to it) at the frame's scale."""
        panes = []
        for p in clip["panes"]:
            if not p["pose"] and not p["spec"].get("knee_marker"):
                continue
            data = self.pane_pose(p, " for pose lines", required=True)
            _, _, pw, ph = p["box"]
            rect, _ = frame_rect(p["view"], p["info"]["width"], p["info"]["height"], pw, ph)
            opts = {k: p["spec"][k] for k in ("toe_offset", "toe_offset_left", "toe_offset_right", "toe_points")
                    if p["spec"].get(k) is not None}
            if opts.get("toe_points"):
                opts["toe_points"] = self.level_toes(p, data)
            opts["knee_marker"] = p["spec"].get("knee_marker", False)
            opts["px_scale"] = min(self.W, self.H) / 1080
            panes.append((p, data, pose.at(data, p["in"]), rect, opts))
        if not panes:
            return []
        sg = next(g for g in self.segs if g["clip"] == clip["index"])
        steps = [i / pose.FPS for i in range(max(1, math.ceil(sg["dur"] * pose.FPS - 1e-6)))]
        out, last, n = [], None, 0
        for k, lt in enumerate(steps):
            end = sg["start"] + (steps[k + 1] if k + 1 < len(steps) else sg["dur"])
            times = tuple(round(self.pane_at(p, lt), 4) for p, *_ in panes)
            if times == last:                       # every pane still frozen on the same frame
                out[-1]["end"] = end
                continue
            img, drew = Image.new("RGBA", (self.W, self.H), (0, 0, 0, 0)), False
            for (p, data, setup, rect, opts), st in zip(panes, times):
                x0, y0, pw, ph = p["box"]
                im = pose.frame(pose.at(data, st), setup, rect, p["pose"], self.brand, pw, ph, data, st, opts)
                if im is not None:
                    img.alpha_composite(im, (x0, y0)); drew = True
            last = times if drew else None
            if not drew:
                continue
            png = work / f"pose{clip['index']:02d}_{n:05d}.png"; n += 1
            img.save(png, compress_level=1)
            out.append({"start": sg["start"] + lt, "end": end, "png": png})
        return out

    def effect_segment(self, i, sg, clip, inp, graph, fx_audio, silence, grade):
        """A play segment with speed, a voice effect or hype: exact output length either way."""
        c, info = clip["spec"], clip["info"]
        W, H = self.W, self.H
        dur, span = sg["dur"], sg["b"] - sg["a"]
        vi = inp("-ss", f"{sg['a']:.3f}", "-t", f"{span:.3f}", "-i", str(clip["src"]))
        hype = c.get("hype") or {}
        view = self.seg_view(sg)
        pre = geometry.pre_filter(clip.get("turn", 0), view.get("tilt") or 0)
        speed = (fx.setpts(sg["v0"], sg["k"]) + ",") if "v0" in sg else ""
        punch, shake, flash = hype.get("punch_in"), hype.get("shake"), hype.get("flash")
        steps = self.seg_cues(sg, clip, punch.get("on", "clip")) if punch and punch.get("step") else []
        if punch and punch.get("on", "clip") == "clip":
            steps = []                               # one steady punch-in, no steps
        zp = ""
        if steps or shake:
            sp = self.text.s
            base = fx.shake_margin(shake, sp, W)
            step = float(punch.get("step", 0)) if punch else 0.0
            sw, sh = info["width"], info["height"]
            s0 = max(W / sw, H / sh)
            allowed = max(1.0, 1.5 / (s0 * float(view.get("zoom", 1))))       # 1.5x upscale cap
            want = fx.max_zoom(base, steps, step)
            if want > allowed + 1e-6:
                if steps:
                    step = max(0.0, (allowed / base - 1) / len(steps))
                self.log(f"  WARNING clip {clip['index'] + 1}: punch-in steps capped at {allowed:.2f}x "
                         f"so the source isn't upscaled more than 1.5x")
            m = min(fx.max_zoom(base, steps, step), allowed)          # render the frame m x larger
            Wm, Hm = round(W * m / 2) * 2, round(H * m / 2) * 2
            _, frame = frame_rect(view, info["width"], info["height"], Wm, Hm, f"bl{i}")
            shake_on = (shake or {}).get("on", "clip")
            zp = fx.zoompan(W, H, base, steps, step, shake,
                            None if shake_on == "clip" else self.seg_cues(sg, clip, "fx_words"), sp)
        else:
            _, frame = frame_rect(view, info["width"], info["height"], W, H, f"bl{i}")
        fl = ""
        if flash:
            cues = self.seg_cues(sg, clip, flash.get("on", "clip"))
            fl = fx.flash_filters(flash, cues, W, H) if cues else ""
        exact = f",tpad=stop_mode=clone:stop_duration=1,trim=duration={dur:.4f}" if "v0" in sg else ""
        graph.append(f"[{vi}:v]{speed}{pre}{frame},setsar=1,fps={FPS}{zp}{grade}{fl},format=yuv420p{exact},"
                     f"setpts=PTS-STARTPTS[v{i}]")
        vol = 0.0 if c.get("muted") else float(c.get("volume", 1))
        if info["has_audio"]:
            fx_audio(f"{vi}:a", clip, sg, dur, vol, f"a{i}")
        else:
            silence(dur, f"a{i}")

    def uses_effects(self):
        """Whether any parody effect (speed, voice effect, hype, sound effects) is in the spec."""
        if getattr(self, "vo_lines", None) or any(cw["volume"] > 0 for cw in getattr(self, "cutaway_list", [])):
            return True
        return bool(self.spec.get("sfx") or self.spec.get("sfx_on") or any(
            c.get("speed") or c.get("fx") or c["spec"].get("hype") or c["spec"].get("sfx")
            for clip in self.clips for c in (clip["panes"] if clip.get("type") == "split" else [clip])))

    def measure_loudness(self, work, layers, ovs):
        """Two-pass loudness for specs with effects: one-pass loudnorm only estimates, and booms, echoes
        and level jumps pull it off -14 LUFS. Pass 1 measures the finished mix; pass 2 applies it exactly."""
        args, _ = self.command(work, layers, ovs, loud="measure")
        self.log("  measuring loudness (two-pass, because of the effects)…")
        err = subprocess.run([media.ffmpeg(), *args], capture_output=True, text=True).stderr
        m = re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", err)
        if not m:
            self.log("  WARNING: loudness measurement failed; using one-pass loudness")
            return None
        vals = json.loads(m.group(0))
        if any(vals.get(k) in (None, "-inf", "inf") for k in ("input_i", "input_tp", "input_lra", "input_thresh")):
            return None
        return vals

    # ---- voiceover --------------------------------------------------------------------------------
    VO_KEYS = {"text", "file", "at", "clip", "offset", "voice", "gain_db", "duck_db", "captions", "fit"}

    def prepare_voiceover(self, dry_run=False):
        """Place every voiceover line on the timeline and get its speech (cached; a dry run never pays for
        speech, it estimates lines that haven't been generated). "fit": "hold" on a clip's voiceover holds
        the clip's last frame until the line has finished."""
        self.vo_lines = []
        raw = []
        for e in self.spec.get("voiceover") or []:
            raw.append((e, None))
        for clip in self.clips:
            v = clip["spec"].get("voiceover")
            for e in ([v] if isinstance(v, dict) else v or []):
                raw.append((e, clip))
        if not raw:
            return
        voices = {**voice.load_voices(self.brand.dir), **(self.spec.get("voices") or {})}
        model = None

        def transcribe(wav):
            nonlocal model
            model = model or self.model(os.environ.get("REEL_ENGINE_WHISPER_NAME", "ggml-small.en.bin"),
                                        "REEL_ENGINE_WHISPER_MODEL")
            return self.quiet(speech.transcribe, wav, model)

        for k, (e, clip) in enumerate(raw):
            where = f"voiceover {k + 1}"
            if not isinstance(e, dict) or set(e) - self.VO_KEYS or not (
                    str(e.get("text", "")).strip() or e.get("file")):
                raise SpecError(f'{where}: an object with "text" and/or "file" (and optional '
                                f'{", ".join(sorted(self.VO_KEYS - {"text", "file"}))})')
            if e.get("file"):                         # a ready-made recording: Artlist, ElevenLabs, your phone
                name, out = "file", self.voiceover_file(e, where, transcribe)
            else:
                try:
                    name, cfg = voice.resolve(voices, e.get("voice") or self.spec.get("voice"))
                    out = voice.speak(e["text"], cfg, self.cache, transcribe, allow_generate=not dry_run)
                except voice.VoiceError as err:
                    raise SpecError(f"{where}: {err}")
            if clip is None and e.get("clip") is not None:
                if not isinstance(e["clip"], int) or not 1 <= e["clip"] <= len(self.clips):
                    raise SpecError(f"{where}: clip is a clip number from 1 to {len(self.clips)}")
                clip = self.clips[e["clip"] - 1]
            if clip is not None:
                t0 = clip["start"] + float(e.get("offset", 0.0))
            elif isinstance(e.get("at"), (int, float)):
                t0 = float(e["at"])
            else:
                raise SpecError(f'{where}: give "at" (seconds on the finished timeline) or "clip" (number)')
            line = {"t0": t0, "dur": out["duration"], "wav": out["wav"], "words": out["words"], "voice": name,
                    "text": " ".join(str(e.get("text") or " ".join(w["w"] for w in out["words"])).split()),
                    "gain": float(e.get("gain_db", 0)), "file": out.get("file"),
                    "duck": None if e.get("duck_db", -15) is None else float(e.get("duck_db", -15)),
                    "captions": e.get("captions", True) is not False, "cached": out["cached"],
                    "estimated": out["estimated"], "clip": clip}
            if e.get("fit", "none") not in ("none", "hold"):
                raise SpecError(f'{where}: fit is "none" or "hold"')
            if e.get("fit") == "hold":
                if clip is None or clip.get("type") == "split":
                    raise SpecError(f'{where}: "fit": "hold" needs a normal clip (give it on the clip, or "clip": n)')
                line["hold"] = self.hold_clip(clip, t0 + line["dur"] + 0.3)
            self.vo_lines.append(line)
            note = (f" from {out['file']}" if out.get("file") else " (estimated: not generated yet)"
                    if out["estimated"] else " (cached)" if out["cached"] else "")
            if line.get("hold"):
                note += f"; clip {clip['index'] + 1} held {line['hold']:.2f} s longer to fit it"
            self.log(f"  voiceover {k + 1}: {name}, {line['dur']:.2f} s at {t0:.2f} s{note}")
        for ln in self.vo_lines:
            if ln["t0"] + ln["dur"] > self.main_dur + 0.05:
                self.log(f"  WARNING: voiceover {ln['text'][:30]!r} runs past the end of the reel; it is cut off "
                         f'(use "fit": "hold" on its clip, or move it)')

    def voiceover_file(self, e, where, transcribe):
        """A voiceover line from an audio file. Captions: the line's "text" with timings from a transcription
        of the recording (cached), or, without "text", the words the transcription hears."""
        p = Path(e["file"])
        p = p if p.is_absolute() else self.spec_dir / p
        if not p.exists():
            raise FileNotFoundError(f"{where}: voiceover file not found: {p}")
        try:
            dur = media.audio_duration(p)
        except ValueError:
            raise SpecError(f"{where}: can't read {p.name} as audio")
        words = []
        if e.get("captions", True) is not False and (self.spec.get("captions") or e.get("text")):
            model = self.model(os.environ.get("REEL_ENGINE_WHISPER_NAME", "ggml-small.en.bin"), "REEL_ENGINE_WHISPER_MODEL")
            heard = self.cached("words", p, model.name, lambda: transcribe(p))
            words = voice.align_script(" ".join(str(e["text"]).split()), heard) if e.get("text") else \
                [{"w": w["w"].strip(), "s": w["s"], "e": w["e"]} for w in heard if w["w"].strip()]
        return {"wav": p, "words": words, "duration": dur, "cached": True, "estimated": False, "file": p.name}

    def hold_clip(self, clip, until):
        """Extend a clip with a freeze of its last frame so it lasts until `until` (timeline seconds);
        everything after it moves later. -> seconds added."""
        need = until - clip["end"]
        if need <= 0.05:
            return 0.0
        idx = max(i for i, g in enumerate(self.segs) if g["clip"] == clip["index"])
        last = self.segs[idx]
        at = (last["b"] - 0.05) if last["kind"] == "play" else last["a"]
        self.segs.insert(idx + 1, {"clip": clip["index"], "kind": "freeze", "a": at, "b": at, "dur": need,
                                   "start": clip["end"]})
        t = 0.0
        for g in self.segs:
            g["start"] = t
            t += g["dur"]
        for c in self.clips:
            segs = [g for g in self.segs if g["clip"] == c["index"]]
            c["start"], c["end"] = segs[0]["start"], segs[-1]["start"] + segs[-1]["dur"]
        for ln in getattr(self, "vo_lines", []):     # lines already placed after this clip move with it
            if ln["clip"] is not None and ln["clip"]["index"] > clip["index"]:
                ln["t0"] += need
        self.main_dur = t
        return round(need, 3)

    def cutaway_audio(self, am, inp, graph):
        """Cutaways with "volume" mix their own sound in under the reel's (default: picture only)."""
        cws = [cw for cw in getattr(self, "cutaway_list", []) if cw["volume"] > 0 and cw["info"]["has_audio"]]
        if not cws:
            return am
        labs = []
        for k, cw in enumerate(cws):
            ai = inp("-ss", f"{cw['in']:.3f}", "-t", f"{cw['dur']:.3f}", "-i", str(cw["src"]))
            graph.append(f"[{ai}:a]aresample={fx.SR},aformat=sample_fmts=fltp:channel_layouts=stereo,"
                         f"volume={cw['volume']:.3f},apad,atrim=0:{cw['dur']:.3f},"
                         f"adelay=delays={round(cw['t0'] * 1000)}:all=1[cwa{k}]")
            labs.append(f"[cwa{k}]")
        graph.append(f"[{am}]{''.join(labs)}amix=inputs={len(labs) + 1}:normalize=0:duration=first[cwmix]")
        return "cwmix"

    def voiceover_graph(self, am, inp, graph):
        """Mix the voiceover over the reel's sound, lowering the reel's sound (duck_db) while each line plays."""
        lines = [ln for ln in getattr(self, "vo_lines", []) if ln["wav"]]
        if not lines:
            return am
        ducks = [(ln, 1 - 10 ** (ln["duck"] / 20)) for ln in lines if ln["duck"] is not None and ln["duck"] < 0]
        if ducks:
            terms = [f"{depth:.4f}*{fx.gate([(ln['t0'], ln['t0'] + ln['dur'])], xfade=0.15)}" for ln, depth in ducks]
            expr = terms[0]
            for t in terms[1:]:
                expr = f"max({expr},{t})"
            graph.append(f"[{am}]volume='1-({expr})':eval=frame[duck]")
            am = "duck"
        labs = []
        for k, ln in enumerate(lines):
            vi = inp("-i", str(ln["wav"]))
            graph.append(f"[{vi}:a]aresample={fx.SR},aformat=sample_fmts=fltp:channel_layouts=stereo,"
                         f"volume={ln['gain']:.2f}dB,adelay=delays={round(ln['t0'] * 1000)}:all=1[vo{k}]")
            labs.append(f"[vo{k}]")
        graph.append(f"[{am}]{''.join(labs)}amix=inputs={len(labs) + 1}:normalize=0:duration=first[vomix]")
        return "vomix"

    # ---- cutaways -----------------------------------------------------------------------------------
    CUT_KEYS = {"source", "at", "in", "duration", "mode", "pip", "zoom", "focus_x", "focus_y", "alpha", "fade",
                "volume", "fit", "backdrop"}
    BACKDROPS = {"dim": "boxblur=24:2,eq=brightness=-0.32:saturation=0.6",   # the reel, blurred and darkened
                 "dark": "drawbox=x=0:y=0:w=iw:h=ih:color=0x0d0d0d@0.92:t=fill"}   # near-black, a hint of the reel

    def prepare_cutaways(self):
        """B-roll over the reel: full frame or picture-in-picture, while the reel's own sound carries on.
        Top-level "at" is finished-timeline seconds; on a clip, that clip's source seconds."""
        self.cutaway_list = []
        raw = [(e, None) for e in self.spec.get("cutaways") or []]
        for clip in self.clips:
            raw += [(e, clip) for e in clip["spec"].get("cutaways") or []]
        for k, (e, clip) in enumerate(raw):
            where = f"cutaway {k + 1}"
            if not isinstance(e, dict) or set(e) - self.CUT_KEYS or not e.get("source"):
                raise SpecError(f'{where}: an object with "source" and "at" (and optional '
                                f'{", ".join(sorted(self.CUT_KEYS - {"source", "at"}))})')
            if not isinstance(e.get("at"), (int, float)):
                raise SpecError(f'{where}: "at" is seconds ({"the clip's source" if clip else "finished timeline"})')
            src = self.source(e)
            info = media.probe(src)
            if clip is not None:
                t0 = self.tl_time(clip, float(e["at"]))
                if t0 is None:
                    raise SpecError(f"{where}: at {e['at']} s isn't in clip {clip['index'] + 1}'s kept footage")
                limit = clip["end"]
            else:
                t0, limit = float(e["at"]), self.main_dur
            a = max(0.0, float(e.get("in", 0)))
            dur = float(e["duration"]) if e.get("duration") is not None else info["duration"] - a
            dur = min(dur, info["duration"] - a, limit - t0)
            if dur < 0.1:
                raise SpecError(f"{where}: less than 0.1 s to show (check at / in / duration)")
            mode = e.get("mode", "full")
            if mode not in ("full", "pip"):
                raise SpecError(f'{where}: mode is "full" or "pip"')
            alpha = bool(e.get("alpha", False))
            backdrop = e.get("backdrop")
            if backdrop is not None and (not alpha or backdrop not in self.BACKDROPS):
                raise SpecError(f'{where}: "backdrop" is "dim" or "dark", for a transparent ("alpha": true) cutaway')
            cw = {"src": src, "info": info, "t0": t0, "dur": dur, "in": a, "mode": mode, "alpha": alpha,
                  "backdrop": backdrop,
                  "fade": float(e.get("fade", 0.12)), "volume": float(e.get("volume", 0)),
                  "view": {k: e[k] for k in ("zoom", "focus_x", "focus_y") if e.get(k) is not None},
                  "fit": e.get("fit", "fit" if alpha else "fill")}
            cw["box"] = self.cutaway_box(cw, e.get("pip") or {}, where)
            self.cutaway_list.append(cw)
            self.log(f"  {where}: {src.name} {mode} at {t0:.2f}-{t0 + dur:.2f} s"
                     f"{' (transparent)' if alpha else ''}")

    def cutaway_box(self, cw, pip, where):
        """Where a cutaway sits: [x, y, w, h] in output pixels (even)."""
        W, H = self.W, self.H
        if cw["mode"] == "full":
            return [0, 0, W, H]
        if set(pip) - {"corner", "width", "margin", "border", "border_color"}:
            raise SpecError(f'{where}: pip is {{"corner", "width", "margin", "border", "border_color"}}')
        sw, sh = cw["info"]["width"], cw["info"]["height"]
        w = float(pip.get("width", 0.42)) * W
        h = w * sh / sw
        if h > 0.42 * H:                               # a tall clip in a tall frame: limit the height
            h = 0.42 * H; w = h * sw / sh
        w, h = round(w / 2) * 2, round(h / 2) * 2
        m = round(float(pip.get("margin", 0.04)) * W)
        lo, hi = self.safe_band()
        corner = pip.get("corner", "top-left")
        if corner not in ("top-left", "top-right", "bottom-left", "bottom-right", "center"):
            raise SpecError(f"{where}: pip corner is top-left, top-right, bottom-left, bottom-right or center")
        x = m if "left" in corner else W - w - m if "right" in corner else (W - w) // 2
        y = round(lo) + m // 2 if "top" in corner else round(hi - h) - m // 2 if "bottom" in corner else (H - h) // 2
        cw["border"] = 0 if cw["alpha"] else round(float(pip.get("border", 6)) * self.text.s)
        cw["border_color"] = self.text.color(pip.get("border_color", "accent"))
        return [int(x) - int(x) % 2, int(y) - int(y) % 2, int(w), int(h)]

    def cutaway_graph(self, k, cw, cur, inp, graph):
        """Overlay one cutaway on the picture (its own sound is mixed separately, if any)."""
        x, y, w, h = cw["box"]
        dec = ["-c:v", "libvpx-vp9"] if cw["alpha"] and cw["src"].suffix.lower() == ".webm" else []
        vi = inp("-ss", f"{cw['in']:.3f}", "-t", f"{cw['dur']:.3f}", *dec, "-i", str(cw["src"]))
        cw["input"] = vi
        sw, sh = cw["info"]["width"], cw["info"]["height"]
        b = cw.get("border", 0)
        if cw["fit"] == "fit":                         # whole picture inside the box (transparent renders)
            chain = (f"scale={w}:{h}:force_original_aspect_ratio=decrease,format=rgba")
            xo, yo = f"{x}+({w}-overlay_w)/2", f"{y}+({h}-overlay_h)/2"
        else:
            _, frame = frame_rect({"fit": "fill", **cw["view"]}, sw, sh, w - 2 * b, h - 2 * b)
            chain = f"{frame},setsar=1"
            if b:
                chain += f",pad={w}:{h}:{b}:{b}:color={cw['border_color']}"
            chain += ",format=rgba"
            xo, yo = str(x), str(y)
        f = min(cw["fade"], cw["dur"] / 3)
        if f > 0:
            chain += f",fade=t=in:st=0:d={f:.3f}:alpha=1,fade=t=out:st={cw['dur'] - f:.3f}:d={f:.3f}:alpha=1"
        graph.append(f"[{vi}:v]fps={FPS},{chain},setpts=PTS-STARTPTS+{cw['t0']:.3f}/TB[cw{k}]")
        if cw.get("backdrop"):                         # blur / darken the reel inside the box while the cutaway shows
            on = f"enable='between(t,{cw['t0']:.3f},{cw['t0'] + cw['dur']:.3f})'"
            graph.append(f"[{cur}]split[cwa{k}][cwb{k}]")
            graph.append(f"[cwb{k}]crop={w}:{h}:{x}:{y},{self.BACKDROPS[cw['backdrop']]}[cwd{k}]")
            graph.append(f"[cwa{k}][cwd{k}]overlay=x={x}:y={y}:{on}[cwbg{k}]")
            cur = f"cwbg{k}"
        graph.append(f"[{cur}][cw{k}]overlay=x={xo}:y={yo}:eof_action=pass[cwo{k}]")
        return f"cwo{k}"

    def effects_report(self):
        """Dry-run detail for the parody effects: per-clip speed and output length, the audio filter
        chain and its ranges, hype, and sound-effect placements. Empty when no effect is used."""
        out = {}
        rb = media.has_filter("rubberband")
        speed, audio = [], []
        for clip in self.clips:
            for c in clip["panes"] if clip.get("type") == "split" else [clip]:
                where = c.get("name") or f"clip {c['index'] + 1}"
                if c.get("speed"):
                    segs = [g for g in self.segs if g["clip"] == clip["index"]]
                    speed.append({"clip": where, "speed": c["spec"]["speed"], "keep_pitch": not c["spec"].get("speed_pitch"),
                                  "source_seconds": round(sum(g["b"] - g["a"] for g in segs if g["kind"] == "play"), 3),
                                  "output_seconds": round(sum(g["dur"] for g in segs), 3),
                                  "segments": [{"kind": g["kind"], "start": round(g["start"], 3), "dur": round(g["dur"], 3),
                                                "source": [round(g["a"], 3), round(g["b"], 3)]} for g in segs]})
                if c.get("fx"):
                    rs = self.fx_ranges(c)
                    audio.append({"clip": where, "chain": fx.chain(c["fx"], rb),
                                  "pitch_engine": "rubberband" if rb else "asetrate+atempo",
                                  "ranges": [[round(a, 3), round(b, 3)] for a, b in rs] if rs else "whole clip",
                                  "fx_words": [{"phrase": ph, "source": [round(a, 3), round(b, 3)]}
                                               for a, b, ph in (c.get("phrases") or [])]})
        if speed:
            out["speed"] = speed
        if audio:
            out["audio_fx"] = audio
        hype = [{"clip": c["index"] + 1, **c["spec"]["hype"]} for c in self.clips if c["spec"].get("hype")]
        if hype:
            out["hype"] = hype
        ev = self.sfx_events()
        if ev:
            out["sfx"] = [{"at": t, "sound": n, "gain_db": g} for t, n, g in ev]
        if getattr(self, "vo_lines", None):
            out["voiceover"] = [{"at": round(ln["t0"], 3), "duration": round(ln["dur"], 3), "voice": ln["voice"],
                                 "text": ln["text"], "duck_db": ln["duck"], "captions": ln["captions"],
                                 "audio": f"file {ln['file']}" if ln.get("file") else "cached" if ln["cached"] else
                                 ("estimated (not generated yet)" if ln["estimated"] else "generated"),
                                 **({"held_clip_seconds": ln["hold"]} if ln.get("hold") else {})}
                                for ln in self.vo_lines]
        if getattr(self, "sequence_info", None):
            out["sequences"] = self.sequence_info
        if getattr(self, "cutaway_list", None):
            out["cutaways"] = [{"at": round(cw["t0"], 3), "duration": round(cw["dur"], 3), "source": cw["src"].name,
                                "in": cw["in"], "mode": cw["mode"], "box": cw["box"], "alpha": cw["alpha"],
                                "backdrop": cw.get("backdrop"), "volume": cw["volume"]} for cw in self.cutaway_list]
        return out

    def seg_view(self, sg):
        """The framing of a segment: the clip's, with a hype punch-in on top (focus_y if given)."""
        clip = self.clips[sg["clip"]]
        punch = (clip["spec"].get("hype") or {}).get("punch_in")
        if not punch:
            return clip["view"]
        v = dict(clip["view"])
        sw, sh = clip["info"]["width"], clip["info"]["height"]
        s0 = max(self.W / sw, self.H / sh)
        cap = max(1.0, 1.5 / s0)
        z = float(v.get("zoom", 1)) * float(punch.get("zoom", 1))
        if z > cap + 1e-6:
            z = cap
        v["zoom"] = round(z, 4)
        if punch.get("focus_y") is not None:
            v["focus_y"] = float(punch["focus_y"])
        return v

    def write_layer(self, work, name, frames):
        folder = work / name
        folder.mkdir()
        blank = folder / "blank.png"
        Image.new("RGBA", (self.W, self.H), (0, 0, 0, 0)).save(blank)
        lines, cur = ["ffconcat version 1.0"], 0.0
        for fr in sorted(frames, key=lambda f: f["start"]):
            start, end = max(fr["start"], cur), min(fr["end"], self.main_dur)
            if end - start < 0.01:
                continue
            if start - cur > 0.005:
                lines += [f"file '{blank.resolve()}'", f"duration {start - cur:.4f}"]
            lines += [f"file '{Path(fr['png']).resolve()}'", f"duration {end - start:.4f}"]
            cur = end
        if self.main_dur - cur > 0.005:
            lines += [f"file '{blank.resolve()}'", f"duration {self.main_dur - cur:.4f}"]
        lines.append(f"file '{blank.resolve()}'")
        listing = folder / "layer.ffconcat"
        listing.write_text("\n".join(lines) + "\n")
        return listing

    def frame_listing(self, listing, empty, pick, compose):
        """One PNG per output frame (1 / FPS each, repeats merged), written as the ffconcat `listing`, for layers
        placed by source time. An output frame's source time is the segment's a for a freeze and a + seg_src for
        play; pick(src, clip_index) -> a sample path, or None for `empty` (clip_index is the segment's clip);
        split segments are `empty`. compose(sample, rect,
        out) draws a sample into the segment's frame_rect (dx, dy, dw, dh, rounded) as the PNG out, once per
        (sample, rect). Returns how many output frames showed a sample."""
        made, shown, entries = {}, 0, []                 # entries: [png, frame count]
        for n in range(max(1, round(self.main_dur * FPS))):
            t = n / FPS
            sg = next((g for g in reversed(self.segs) if g["start"] <= t + 1e-9), self.segs[0])
            png = empty
            hit = None if sg["kind"] == "split" else \
                pick(sg["a"] + (self.seg_src(sg, t - sg["start"]) if sg["kind"] == "play" else 0), sg["clip"])
            if hit is not None:
                clip = self.clips[sg["clip"]]
                rect, _ = frame_rect(self.seg_view(sg), clip["info"]["width"], clip["info"]["height"], self.W, self.H)
                key = (str(hit), tuple(round(v) for v in rect))
                if key not in made:
                    made[key] = listing.parent / f"f{len(made):05d}.png"
                    compose(hit, key[1], made[key])
                png = made[key]
                shown += 1
            if entries and entries[-1][0] == png:
                entries[-1][1] += 1
            else:
                entries.append([png, 1])
        lines = ["ffconcat version 1.0"]
        for png, c in entries:
            lines += [f"file '{png.resolve()}'", f"duration {c / FPS:.4f}"]
        lines.append(f"file '{entries[-1][0].resolve()}'")
        listing.write_text("\n".join(lines) + "\n")
        return shown

    def sequence_listing(self, work, k, seq):
        """An image-sequence layer ("sequences" entry k) -> an ffconcat of one full-frame PNG per output frame
        (see frame_listing). Manifest stretch j belongs to output clip j (one stretch per clip, else SpecError),
        so two clips over the same source seconds each show their own frames. Each output frame shows its clip's
        stretch frame held at its source time: frame i is a hold over [t_i, t_i + step), not a nearest-frame
        pick; blank before the stretch's first frame, from its last frame + step on, and in split segments. PNGs are in source pixels, scaled and offset to the frame_rect."""
        if not isinstance(seq, dict) or not seq.get("frames") or seq.get("z") not in ("under", "over"):
            raise SpecError(f'sequence {k + 1}: {{"frames": "<zip or folder>", "z": "under" | "over"}}')
        p = Path(seq["frames"])
        frames = read_sequence(p if p.is_absolute() else self.spec_dir / p, work)
        if len(frames) != len(self.clips):
            raise SpecError(f"sequence {k + 1}: {len(frames)} stretches for {len(self.clips)} clips")
        times = [[t for t, _, _ in st] for st in frames]
        folder = work / f"seq{k:02d}"
        folder.mkdir()
        blank = folder / "blank.png"
        Image.new("RGBA", (self.W, self.H), (0, 0, 0, 0)).save(blank)

        def pick(src, clip_index):
            st, ts = frames[clip_index], times[clip_index]
            src += 1e-6
            j = bisect.bisect_right(ts, src) - 1
            return st[j][1] if j >= 0 and src < st[j][0] + st[j][2] else None

        def compose(png, rect, out):
            dx, dy, dw, dh = rect
            im = Image.new("RGBA", (self.W, self.H), (0, 0, 0, 0))
            with Image.open(png) as f:
                im.paste(f.convert("RGBA").resize((dw, dh)), (dx, dy))
            im.save(out, compress_level=1)

        listing = folder / "layer.ffconcat"
        shown = self.frame_listing(listing, blank, pick, compose)
        self.sequence_info.append({"frames": str(seq["frames"]), "z": seq["z"], "sequence_frames": sum(len(st) for st in frames),
                                   "output_frames_shown": shown})
        return listing

    def mask_listing(self, work, dim):
        """The "dim" spec -> an ffconcat of one grey RGB PNG per output frame (see frame_listing): white keeps
        the picture, black dims it. Each output frame takes the mask sample nearest its source time within
        1 / 15 s, else a white frame; the sample is scaled into the segment's frame_rect on a white canvas, so
        nothing outside the source dims, and blurred by feather / 2. Split segments stay white."""
        from PIL import ImageFilter
        from .body import masks
        if not isinstance(dim, dict) or not dim.get("masks"):
            raise SpecError('dim: {"masks": "<zip>", "level": 0.45, "saturation": 0.3, "feather": 6}')
        p = Path(dim["masks"])
        samples = masks.load(p if p.is_absolute() else self.spec_dir / p, work)
        times = [t for t, _ in samples]
        feather = float(dim.get("feather", 6))
        folder = work / "dim"
        folder.mkdir()
        white = folder / "white.png"
        Image.new("RGB", (self.W, self.H), (255, 255, 255)).save(white)

        def pick(src, _clip_index=None):
            if not samples:
                return None
            j = bisect.bisect_left(times, src)
            j = min((i for i in (j - 1, j) if 0 <= i < len(times)), key=lambda i: abs(times[i] - src))
            return samples[j][1] if abs(times[j] - src) <= 1 / 15 + 1e-6 else None

        def compose(png, rect, out):
            dx, dy, dw, dh = rect
            im = Image.new("L", (self.W, self.H), 255)
            with Image.open(png) as f:
                im.paste(f.convert("L").resize((dw, dh)), (dx, dy))
            if feather > 0:
                im = im.filter(ImageFilter.GaussianBlur(feather / 2))
            im.convert("RGB").save(out, compress_level=1)

        listing = folder / "mask.ffconcat"
        self.frame_listing(listing, white, pick, compose)
        return listing

    def audible(self, events):
        """Whether anything in the mix makes a sound (loudnorm turns pure digital silence into NaN)."""
        if events or getattr(self, "vo_lines", None) or any(cw["volume"] > 0 for cw in getattr(self, "cutaway_list", [])):
            return True
        return any(c["info"]["has_audio"] and not c["spec"].get("muted") and float(c["spec"].get("volume", 1)) > 0
                   for clip in self.clips for c in (clip["panes"] if clip.get("type") == "split" else [clip]))

    def overlay_list(self):
        ovs = []
        header = self.spec.get("header")
        if header:
            h = header if isinstance(header, dict) else {"text": header}
            ovs.append({"type": self.brand.get("plan", {}).get("headerStyle", "header"), "anim": "cut",
                        "start": 0, "end": self.main_dur, **h})
        ovs += self.spec.get("overlays", [])
        ovs += getattr(self, "_cover_ovs", [])          # cover text being planned (cover-only runs)
        for o in ovs:
            if o.get("type", "headline") not in self.brand.styles and o.get("type") != "impact":
                raise SpecError(f"overlay type {o.get('type')!r}: brand has {', '.join(self.brand.styles)}")
            if o.get("x") is not None and not (isinstance(o["x"], (int, float)) and 0 <= o["x"] <= 1):
                raise SpecError("overlay x is the horizontal centre, 0..1")
            if o.get("anim", "slide") not in ("slide", "fade", "cut", "slam"):
                raise SpecError('overlay anim is "slide", "fade", "cut" or "slam"')
            mh = o.get("max_h")
            if mh is not None and not (isinstance(mh, (int, float)) and not isinstance(mh, bool) and 0 < mh <= 1):
                raise SpecError("overlay max_h is the tallest the block may be, a share of the frame height in (0, 1]")
        return ovs

    def ov_style(self, ov):
        """An overlay's style; "impact" falls back to a bigger, heavier title when the brand has none."""
        name = ov.get("type", "headline")
        if name in self.brand.styles:
            return self.brand.styles[name]
        base = dict(self.brand.styles.get("title") or next(iter(self.brand.styles.values())))
        base.update(size=round(base.get("size", 150) * 1.3), lineHeight=0.9, caps=True,
                    stroke={"width": 7, "color": "#000000"}, shadow={"x": 10, "y": 10, "color": "#000000"})
        return base

    def ov_scale(self, ov, style):
        """An overlay's scale; with "max_h", shrunk in 0.05 steps (not below 0.6) until the block fits that
        share of the frame height."""
        scale = float(ov.get("scale", 1))
        if ov.get("max_h") is not None:
            limit = float(ov["max_h"]) * self.H
            while scale > 0.6 and sum(self.text.extent(ov.get("text", ""), style, scale)) > limit:
                scale = max(0.6, round(scale - 0.05, 2))
        return scale

    def slam_frames(self, work, k, ov, style, y, scale):
        """An "anim": "slam" overlay: scales in from 130 % over 6 frames with a little shake, then holds.
        -> an ffconcat listing of full-frame PNGs."""
        steps = [(1.30, 0, 0), (1.18, 9, -6), (1.10, -8, 5), (1.05, 6, -3), (1.02, -3, 2), (1.0, 0, 0)]
        x0 = None if ov.get("x") is None else float(ov["x"]) * self.W
        s = self.text.s
        start, end = max(0.0, float(ov.get("start", 0))), min(self.main_dur, float(ov.get("end", self.main_dur)))
        lines, used = ["ffconcat version 1.0"], 0.0
        for n, (f, dx, dy) in enumerate(steps):
            img = Image.new("RGBA", (self.W, self.H), (0, 0, 0, 0))
            self.text.draw(img, ov.get("text", ""), style, y + dy * s / self.H, scale * f,
                           (self.W / 2 if x0 is None else x0) + dx * s)
            png = work / f"slam{k:03d}_{n}.png"
            img.save(png, compress_level=1)
            d = (end - start - used) if n == len(steps) - 1 else 1 / FPS
            lines += [f"file '{png.resolve()}'", f"duration {max(d, 1 / FPS):.4f}"]
            used += d
        lines.append(f"file '{png.resolve()}'")
        listing = work / f"slam{k:03d}.ffconcat"
        listing.write_text("\n".join(lines) + "\n")
        return listing

    # ---- ffmpeg -----------------------------------------------------------------------------
    def command(self, work, layers, overlay_pngs, still=None, loud=None):
        """The ffmpeg command for the reel; still=(t, path): one frame of the timeline at t instead
        (no end card, no watermark, no audio), for a cover."""
        args = ["-y", "-hide_banner", "-nostats", "-progress", "pipe:1"]
        graph, n = [], 0
        W, H = self.W, self.H

        def inp(*a):
            nonlocal n
            args.extend(a); n += 1
            return n - 1

        def level(label, dur, vol, out):
            graph.append(f"[{label}]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,"
                         f"volume={vol:.3f},asetpts=PTS-STARTPTS,apad,atrim=0:{dur:.3f}[{out}]")

        def fx_audio(label, c, sg, dur, vol, out):
            """Audio of one play segment with speed and the clip's voice effect (whole, or gated to
            its ranges with 30 ms ramps), trimmed or padded to exactly the segment's duration."""
            pre = f"[{label}]aresample={fx.SR},aformat=sample_fmts=fltp:channel_layouts=stereo,asetpts=PTS-STARTPTS"
            keep_pitch = not c["spec"].get("speed_pitch")
            if "v0" in sg and abs(sg["k"]) < 1e-12:
                pre += "," + fx.speed_audio(sg["v0"], keep_pitch)
            elif "v0" in sg:                          # a ramp: 0.25 s source chunks, each at its own rate
                span, n = sg["b"] - sg["a"], max(1, math.ceil((sg["b"] - sg["a"]) / 0.25))
                graph.append(pre + f",asplit={n}" + "".join(f"[{out}r{j}]" for j in range(n)))
                parts = []
                for j in range(n):
                    x0, x1 = span * j / n, span * (j + 1) / n
                    o0, o1 = self.seg_out(sg, x0), self.seg_out(sg, x1)
                    graph.append(f"[{out}r{j}]atrim={x0:.4f}:{x1:.4f},asetpts=PTS-STARTPTS,"
                                 f"{fx.speed_audio((x1 - x0) / (o1 - o0), keep_pitch)},"
                                 f"apad,atrim=0:{o1 - o0:.4f}[{out}q{j}]")
                    parts.append(f"[{out}q{j}]")
                graph.append("".join(parts) + f"concat=n={n}:v=0:a=1[{out}sp]")
                pre = f"[{out}sp]asetpts=PTS-STARTPTS"
            params = c.get("fx")
            ranges = self.fx_ranges(c) if params else None
            rb = media.has_filter("rubberband")
            if params and ranges:                    # effect only inside the ranges
                local = [(self.seg_out(sg, max(0.0, s0 - sg["a"])), self.seg_out(sg, min(sg["b"], e0) - sg["a"]))
                         for s0, e0 in ranges if s0 < sg["b"] and e0 > sg["a"]]
                if local:
                    g = fx.gate(local)
                    graph.append(pre + f",asplit=2[{out}d][{out}w]")
                    graph.append(f"[{out}w]{fx.chain(params, rb)},volume='{g}':eval=frame[{out}wg]")
                    graph.append(f"[{out}d]volume='1-({g})':eval=frame[{out}dg]")
                    graph.append(f"[{out}dg][{out}wg]amix=inputs=2:normalize=0:duration=first[{out}m]")
                    pre = f"[{out}m]anull"
            elif params:
                pre += "," + fx.chain(params, rb)
            graph.append(pre + f",volume={vol:.3f},apad,atrim=0:{dur:.3f}[{out}]")

        def silence(dur, out):
            si = inp("-f", "lavfi", "-t", f"{dur:.3f}", "-i", "anullsrc=r=48000:cl=stereo")
            level(f"{si}:a", dur, 0, out)

        def hexcol(c):
            c = c.lstrip("#")
            c = "".join(ch * 2 for ch in c) if len(c) == 3 else c[:6]
            return f"0x{c.upper()}"

        def piece(src, info, kind, a, dur, frame, grade, out):
            if kind == "play":
                vi = inp("-ss", f"{a:.3f}", "-t", f"{dur:.3f}", "-i", str(src))
                graph.append(f"[{vi}:v]{frame},setsar=1,fps={FPS}{grade},format=yuv420p,setpts=PTS-STARTPTS[{out}]")
            else:
                at = min(a, max(0.0, info["duration"] - 0.15))
                nf = max(1, round(dur * FPS))
                vi = inp("-ss", f"{at:.3f}", "-t", "1", "-i", str(src))
                graph.append(f"[{vi}:v]trim=end_frame=1,setpts=PTS-STARTPTS,{frame},setsar=1{grade},"
                             f"loop=loop={nf - 1}:size=1:start=0,setpts=N/{FPS}/TB,format=yuv420p[{out}]")
            return vi

        def split(i, sg, clip):
            total = sg["dur"]
            graph.append(f"color=c={hexcol(clip['divider']['color'])}:s={W}x{H}:r={FPS}:d={total:.3f},"
                         f"format=yuv420p,setsar=1[s{i}bg]")
            cur = f"s{i}bg"
            boxes = split_boxes(clip["layout"], 4, W, H, clip["divider"]["width"]) if clip["layout"] == "grid" else []
            for k, (x0, y0, pw, ph) in enumerate(boxes[len(clip["panes"]):]):      # empty grid cell
                graph.append(f"[{cur}]drawbox=x={x0}:y={y0}:w={pw}:h={ph}:t=fill:"
                             f"color={hexcol(self.brand.colors.get('canvas', '#000000'))}[s{i}e{k}]")
                cur = f"s{i}e{k}"
            for j, p in enumerate(clip["panes"]):
                x0, y0, pw, ph = p["box"]
                pre = geometry.pre_filter(p.get("turn", 0), p["view"].get("tilt") or 0)
                grade = color.ffmpeg_filter(p["color"])
                labels, audio = [], []
                for m, g in enumerate(p["pieces"]):
                    frame = pre + frame_rect(p["view"], p["info"]["width"], p["info"]["height"], pw, ph,
                                             f"bl{i}p{j}k{m}")[1]
                    vi = piece(p["src"], p["info"], g["kind"], g["a"], g["dur"], frame, grade, f"s{i}p{j}k{m}")
                    labels.append(f"[s{i}p{j}k{m}]")
                    if p is clip["audio_pane"]:
                        lab = f"s{i}a{m}"
                        vol = 0.0 if p["spec"].get("muted") else float(p["spec"].get("volume", 1))
                        if g["kind"] == "play" and p["info"]["has_audio"] and p.get("fx"):
                            fx_audio(f"{vi}:a", p, g, g["dur"], vol, lab)
                        elif g["kind"] == "play" and p["info"]["has_audio"]:
                            level(f"{vi}:a", g["dur"], vol, lab)
                        else:
                            silence(g["dur"], lab)
                        audio.append(f"[{lab}]")
                graph.append(f"{''.join(labels)}concat=n={len(labels)}:v=1:a=0,"
                             f"tpad=stop_mode=clone:stop_duration={total:.3f},trim=duration={total:.3f},"
                             f"setpts=PTS-STARTPTS[s{i}p{j}]")
                graph.append(f"[{cur}][s{i}p{j}]overlay=x={x0}:y={y0}:eof_action=pass[s{i}c{j}]")
                cur = f"s{i}c{j}"
                if audio:
                    graph.append(f"{''.join(audio)}concat=n={len(audio)}:v=0:a=1,apad,atrim=0:{total:.3f}[a{i}]")
            graph.append(f"[{cur}]trim=duration={total:.3f},setpts=PTS-STARTPTS,format=yuv420p[v{i}]")
            if clip["audio_pane"] is None:
                silence(total, f"a{i}")

        for i, sg in enumerate(self.segs):
            clip = self.clips[sg["clip"]]
            if sg["kind"] == "split":
                split(i, sg, clip)
                continue
            c, info = clip["spec"], clip["info"]
            _, frame = frame_rect(self.seg_view(sg), info["width"], info["height"], W, H, f"bl{i}")
            frame = geometry.pre_filter(clip.get("turn", 0), clip["view"].get("tilt") or 0) + frame
            grade = color.ffmpeg_filter(clip["color"])
            hype = c.get("hype")
            if hype and hype.get("grade") is not None:
                grade = fx.HYPE_GRADE if hype["grade"] == "hype" else color.ffmpeg_filter(hype["grade"])
            if sg["kind"] == "play" and ("v0" in sg or clip.get("fx") or hype):
                self.effect_segment(i, sg, clip, inp, graph, fx_audio, silence, grade)
                continue
            if sg["kind"] == "play":
                vi = inp("-ss", f"{sg['a']:.3f}", "-t", f"{sg['dur']:.3f}", "-i", str(clip["src"]))
                graph.append(f"[{vi}:v]{frame},setsar=1,fps={FPS}{grade},format=yuv420p,setpts=PTS-STARTPTS[v{i}]")
                vol = 0.0 if c.get("muted") else float(c.get("volume", 1))
                if info["has_audio"]:
                    level(f"{vi}:a", sg["dur"], vol, f"a{i}")
                else:
                    silence(sg["dur"], f"a{i}")
            else:
                at = min(sg["a"], max(0.0, info["duration"] - 0.15))
                nf = max(1, round(sg["dur"] * FPS))
                vi = inp("-ss", f"{at:.3f}", "-t", "1", "-i", str(clip["src"]))
                graph.append(f"[{vi}:v]trim=end_frame=1,setpts=PTS-STARTPTS,{frame},setsar=1{grade},"
                             f"loop=loop={nf - 1}:size=1:start=0,setpts=N/{FPS}/TB,format=yuv420p[v{i}]")
                silence(sg["dur"], f"a{i}")

        pairs = "".join(f"[v{i}][a{i}]" for i in range(len(self.segs)))
        graph.append(f"{pairs}concat=n={len(self.segs)}:v=1:a=1[vcat][amain]")
        cur, am = "vcat", "amain"
        dim = self.spec.get("dim")
        if dim and getattr(self, "dim_listing", None):      # everything but the person dimmed and desaturated
            lv, sat = float(dim.get("level", 0.45)), float(dim.get("saturation", 0.3))
            mi = inp("-f", "concat", "-safe", "0", "-i", str(self.dim_listing))
            graph.append(f"[{cur}]split=2[dimsrc][dimorig]")
            graph.append(f"[dimsrc]hue=s={sat:.3f},lutrgb=r=val*{lv:.3f}:g=val*{lv:.3f}:b=val*{lv:.3f},format=gbrp[dimdark]")
            graph.append("[dimorig]format=gbrp[dimkeep]")
            # trimmed to the listing's frame count: the concat demuxer holds the last entry past it, and
            # maskedmerge runs until its longest input ends (a reel ending on a long freeze grew by that freeze)
            mask_frames = max(1, round(self.main_dur * FPS))
            graph.append(f"[{mi}:v]fps={FPS},format=gbrp,setpts=PTS-STARTPTS,trim=end_frame={mask_frames}[dimmask]")
            graph.append("[dimdark][dimkeep][dimmask]maskedmerge,format=yuv420p[dimmed]")
            cur = "dimmed"
        events = self.sfx_events() if still is None else []
        if events:                                   # sound effects under the voice, on the finished timeline
            labs = []
            for k, (t, name, gain) in enumerate(events):
                if name in fx.SYNTH:
                    src_args, post = fx.synth_input(name)
                    si = inp(*src_args)
                else:
                    p = Path(name)
                    si, post = inp("-i", str(p if p.is_absolute() else self.spec_dir / p)), "anull"
                graph.append(f"[{si}:a]aresample={fx.SR},aformat=sample_fmts=fltp:channel_layouts=stereo,{post},"
                             f"volume={gain:.2f}dB,adelay=delays={round(t * 1000)}:all=1[sfx{k}]")
                labs.append(f"[sfx{k}]")
            graph.append(f"[amain]{''.join(labs)}amix=inputs={len(labs) + 1}:normalize=0:duration=first[amix]")
            am = "amix"
        if still is None:
            am = self.cutaway_audio(am, inp, graph)
            am = self.voiceover_graph(am, inp, graph)

        def add_layers(z):
            nonlocal cur
            for k, (listing, where) in enumerate(layers):
                if where != z:
                    continue
                li = inp("-f", "concat", "-safe", "0", "-i", str(listing))
                graph.append(f"[{li}:v]fps={FPS},format=rgba,setpts=PTS-STARTPTS[ly{k}]")
                graph.append(f"[{cur}][ly{k}]overlay=0:0:eof_action=pass[lo{k}]")
                cur = f"lo{k}"

        add_layers("under")
        for k, cw in enumerate(getattr(self, "cutaway_list", [])):
            cur = self.cutaway_graph(k, cw, cur, inp, graph)
        motion = self.brand.motion
        rise = 48 * self.text.s
        for k, (ov, png) in enumerate(overlay_pngs):
            start, end = max(0.0, float(ov.get("start", 0))), min(self.main_dur, float(ov.get("end", self.main_dur)))
            if end - start < 0.05:
                continue
            dur = end - start
            anim = ov.get("anim", "slide")
            if anim == "slam":                       # pre-drawn frames: hard cut in, scale-in, shake
                oi = inp("-f", "concat", "-safe", "0", "-i", str(png))
                graph.append(f"[{oi}:v]fps={FPS},format=rgba,setpts=PTS-STARTPTS+{start:.3f}/TB[o{k}]")
                graph.append(f"[{cur}][o{k}]overlay=x=0:y=0:eof_action=pass[t{k}]")
                cur = f"t{k}"
                continue
            oi = inp("-loop", "1", "-framerate", str(FPS), "-t", f"{dur:.3f}", "-i", str(png))
            a = min(motion, dur / 3)
            chain = f"[{oi}:v]format=rgba"
            if anim != "cut":
                chain += f",fade=t=in:st=0:d={a:.3f}:alpha=1,fade=t=out:st={dur - a:.3f}:d={a:.3f}:alpha=1"
            graph.append(chain + f",setpts=PTS-STARTPTS+{start:.3f}/TB[o{k}]")
            y = "0"
            if anim == "slide":
                y = f"'if(lt(t-{start:.3f},{a:.3f}),{rise:.1f}*(1-(t-{start:.3f})/{a:.3f}),0)'"
            graph.append(f"[{cur}][o{k}]overlay=x=0:y={y}:eval=frame:eof_action=pass[t{k}]")
            cur = f"t{k}"
        add_layers("over")

        wm = self.brand.watermark
        if self.spec.get("watermark", wm.get("enabled", False)) and self.brand.get("logo") and still is None:
            li = inp("-loop", "1", "-framerate", str(FPS), "-i", str(self.brand.asset("logo")))
            s = self.text.s
            width, margin = round(int(wm.get("width", 150)) * s), round(int(wm.get("margin", 48)) * s)
            corner = wm.get("corner", "top-right")
            x = f"{margin}" if "left" in corner else f"W-w-{margin}"
            y = f"{margin}" if "top" in corner else f"H-h-{margin}"
            graph.append(f"[{li}:v]scale={width}:-1,format=rgba,colorchannelmixer=aa={float(wm.get('opacity', 0.9)):.2f}[logo]")
            graph.append(f"[{cur}][logo]overlay=x={x}:y={y}:shortest=1[wm]")
            cur = "wm"

        total = self.main_dur
        sound = still is not None or self.audible(events)
        if self.spec.get("endcard", True) and self.brand.get("endcard") and still is None:
            card = self.brand.asset("endcard")
            info = media.probe(card)
            same_shape = abs(info["width"] / info["height"] - W / H) < 0.02
            _, frame = frame_rect({"fit": "fill" if same_shape else "fit"}, info["width"], info["height"], W, H)
            ei = inp("-i", str(card))
            graph.append(f"[{ei}:v]{frame},setsar=1,fps={FPS},format=yuv420p,setpts=PTS-STARTPTS[vend]")
            if info["has_audio"]:
                level(f"{ei}:a", info["duration"], 1, "aend")
            else:
                silence(info["duration"], "aend")
            graph.append(f"[{cur}][{am}][vend][aend]concat=n=2:v=1:a=1[vout][araw]")
            total += info["duration"]
            sound = sound or info["has_audio"]
        else:
            graph.append(f"[{cur}]null[vout]")
            graph.append(f"[{am}]anull[araw]")
        if still is not None:
            graph.append("[araw]anullsink")
            return args + ["-filter_complex", ";".join(graph), "-map", "[vout]", "-ss", f"{still[0]:.3f}",
                           "-frames:v", "1", "-update", "1", str(still[1])], total
        mixed = "araw"
        mu = music.parse(self.spec.get("music"), self.spec_dir)
        if mu:
            mi = inp(*music.input_args(mu))
            graph += music.audio_filters(mu, "araw", mi, total, "amusic")
            mixed = "amusic"
        if loud == "measure":                        # pass 1 of 2: measure the finished mix, render nothing
            graph.append("[vout]nullsink")
            graph.append(f"[{mixed}]loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json[aout]")
            return args + ["-filter_complex", ";".join(graph), "-map", "[aout]", "-f", "null", "-"], total
        if loud:                                     # pass 2 of 2: exact, linear gain to -14 LUFS
            graph.append(f"[{mixed}]loudnorm=I=-14:TP=-1.5:LRA=11:measured_I={loud['input_i']}:"
                         f"measured_TP={loud['input_tp']}:measured_LRA={loud['input_lra']}:"
                         f"measured_thresh={loud['input_thresh']}:offset={loud['target_offset']}:linear=true,"
                         f"aresample=48000[aout]")
        elif self.spec.get("loudnorm", True) and (sound or mu):
            graph.append(f"[{mixed}]loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[aout]")
        else:
            graph.append(f"[{mixed}]anull[aout]")
        crf = self.spec.get("crf", 18)
        if not isinstance(crf, (int, float)) or not 0 <= crf <= 51:
            raise SpecError("crf must be a number from 0 (lossless) to 51; 18 is the default, 14-16 for archive quality")
        crf = str(int(crf))
        args += ["-filter_complex", ";".join(graph), "-map", "[vout]", "-map", "[aout]",
                 "-c:v", "libx264", "-preset", self.spec.get("preset", "medium"), "-crf", crf,
                 "-pix_fmt", "yuv420p", "-r", str(FPS), "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
                 "-movflags", "+faststart", str(self.out)]
        return args, total

    def run(self, keep_work=False, dry_run=False, cover_only=False, cover_out=None):
        self.log(f"Reel Engine: {self.W}x{self.H}, brand {self.brand.get('name')}")
        cv = self.cover_opts(cover_only)
        if cover_only and not cover.needs_video(cv):
            return self.cover_without_video(cv, cover_out, dry_run)
        mu = None if cover_only else music.parse(self.spec.get("music"), self.spec_dir)   # fail fast on a bad track
        if mu:
            self.log(f"  music: {mu['file'].name} at volume {mu['volume']:g}")
        self.build_timeline()
        self.log(f"  timeline: {len(self.segs)} segments, {self.main_dur:.2f} s before end card")
        self.resolve_words()
        self.prepare_voiceover(dry_run)
        self.prepare_cutaways()
        self.apply_corrections()
        self.apply_auto_frame()
        if cover_only:
            self._cover_t = self.cover_time(cv)
            self._cover_mode = True
        work = Path(tempfile.mkdtemp(prefix="reel-engine-"))
        try:
            layers, named = [], {}
            if cover_only and "captions" not in cv["show"]:
                self.captions = []                    # a cover without captions needs no transcript
            else:
                self.caption_chunks()
            oy = self.plan_cover_text(cv) if cover_only else self.plan_text()   # may zoom clips out: before drawing
            pf = self.pose_frames(work)
            if pf:
                layers.append((self.write_layer(work, "pose", pf), "under"))
                named["lines"] = layers[-1]
            self.sequence_info = []
            if not cover_only:
                if self.spec.get("dim"):
                    self.dim_listing = self.mask_listing(work, self.spec["dim"])
                for k, seq in enumerate(self.spec.get("sequences") or []):
                    layers.append((self.sequence_listing(work, k, seq), seq["z"]))
            ovs = []
            for k, ov in enumerate(self.overlay_list()):
                if ov.get("_cover"):
                    continue
                style = self.ov_style(ov)
                if ov.get("anim") == "slam":
                    ovs.append((ov, self.slam_frames(work, k, ov, style, oy[k] if oy[k] is not None else
                                                     float(style.get("y", 0.5)), self.ov_scale(ov, style))))
                    continue
                png = work / f"ov{k:03d}.png"
                self.text.png(png, ov.get("text", ""), style, oy[k], self.ov_scale(ov, style),
                              None if ov.get("x") is None else float(ov["x"]) * self.W)
                ovs.append((ov, png))
            for k, lb in enumerate(self.labels):      # split-pane labels, centred in their pane
                x0, _, pw, _ = self.clips[lb["clip"]]["panes"][lb["pane"]]["box"]
                png = work / f"label{k:03d}.png"
                self.text.png(png, lb["text"], lb["style"], lb["y"], lb["scale"],
                              lb["x"] if lb["x"] is not None else x0 + pw / 2, lb["max_w"])
                ovs.append(({"start": lb["start"], "end": lb["end"], "anim": "slide", "_label": True}, png))
            cf = self.caption_frames(work)
            if cf:
                layers.append((self.write_layer(work, "captions", cf), "over"))
                named["captions"] = layers[-1]
                self.log(f"  captions: {len(cf)} chunks")
            if cover_only:
                t, path = self._cover_t, self.cover_path(cv, cover_out)
                if dry_run:
                    print(json.dumps({"cover": self.cover_plan(cv, t, path)}, indent=2, default=str))
                    return None
                return self.make_cover(work, named, ovs, cv, t, path)
            loud = None
            if self.uses_effects() and self.spec.get("loudnorm", True) and not dry_run:
                loud = self.measure_loudness(work, layers, ovs)
            args, total = self.command(work, layers, ovs, loud=loud)
            if dry_run:
                extra = {"cover": self.cover_plan(cv, self.cover_time(cv), self.cover_path(cv))} if cv else {}
                extra.update(self.effects_report())
                print(json.dumps({"segments": self.segs, "captions": getattr(self, "captions", []),
                                  "framing": [self.split_framing(c) if c.get("type") == "split" else
                                              {"clip": c["index"] + 1, **{k: c["view"].get(k) for k in
                                               ("fit", "zoom", "focus_x", "focus_y")}, **self.correction_info(c)}
                                              for c in self.clips],
                                  "placements": self.placements,
                                  "duration": round(total, 3), "ffmpeg": [media.ffmpeg(), *args], **extra},
                                 indent=2, default=str))
                return None
            self.out.parent.mkdir(parents=True, exist_ok=True)
            (work / "command.txt").write_text(" ".join([media.ffmpeg(), *args]))
            self.log(f"  rendering {total:.1f} s…")
            with subprocess.Popen([media.ffmpeg(), *args], stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                  text=True) as proc:
                last = -10
                for line in proc.stdout:
                    if line.startswith("out_time_us="):
                        try:
                            pct = int(int(line.split("=")[1]) / 1e6 / total * 100)
                        except ValueError:
                            continue
                        if pct >= last + 10:
                            self.log(f"  {min(pct, 100)}%"); last = pct
                err = proc.stderr.read()
            if proc.wait() != 0:
                raise RuntimeError("ffmpeg failed:\n" + "\n".join(err.strip().splitlines()[-15:]))
            self.log(f"Done: {self.out} ({total:.1f} s)")
            if cv:                                    # its own pass: the cover's framing never changes the video
                Job(self.spec, self.input, self.out, self.assets, self.spec_dir, self.cache, self.log).run(
                    keep_work=keep_work, cover_only=True, cover_out=self.cover_path(cv))
            return self.out
        finally:
            if keep_work:
                self.log(f"  work files kept in {work}")
            else:
                shutil.rmtree(work, ignore_errors=True)
