"""JSON spec -> finished MP4, with one ffmpeg run.

Pipeline: build the timeline (clip trims, dead-time cuts, freeze frames) -> work out captions
(whisper words mapped through the timeline) and pose lines -> draw every text/pose layer as
transparent PNGs with Pillow -> one ffmpeg filter graph: per-segment frame + color grade, concat,
pose layer, text overlays (fade/slide), caption layer, watermark, end card, loudness to -14 LUFS,
H.264/AAC.
"""
import hashlib
import json
import math
import os
import shutil
import statistics
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image

from . import color, deadtime, media, pose, reps, speech
from .brand import Brand
from .text import TextRenderer

FPS = 30
HEAD_MARGIN = 0.03     # clear space between auto-placed text and the top of the head (fraction of height)
TEXT_GAP = 0.015       # space between two pieces of text, and between text and the feet (fraction of height)
SIZES = {"vertical": (1080, 1920), "9:16": (1080, 1920), "square": (1080, 1080), "1:1": (1080, 1080),
         "portrait": (1080, 1350), "4:5": (1080, 1350), "landscape": (1920, 1080), "16:9": (1920, 1080)}


class SpecError(ValueError):
    pass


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


def frame_rect(clip, sw, sh, W, H):
    """Where the source frame sits in the W x H output: (dx, dy, dw, dh) and the ffmpeg filter."""
    if clip.get("fit") == "fit":
        s = min(W / sw, H / sh)
        return ((W - sw * s) / 2, (H - sh * s) / 2, sw * s, sh * s), \
            f"scale={W}:{H}:force_original_aspect_ratio=decrease,pad={W}:{H}:(ow-iw)/2:(oh-ih)/2:black"
    zoom = max(1.0, float(clip.get("zoom", 1)))
    fx = min(1.0, max(0.0, float(clip.get("focus_x", 0.5))))
    fy = min(1.0, max(0.0, float(clip.get("focus_y", 0.5))))
    s = max(W / sw, H / sh) * zoom
    w2, h2 = max(W, round(sw * s / 2) * 2), max(H, round(sh * s / 2) * 2)
    cx, cy = round((w2 - W) * fx), round((h2 - H) * fy)
    return (-cx, -cy, w2, h2), f"scale={w2}:{h2},crop={W}:{H}:{cx}:{cy}"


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

    def source_pose(self, src, lo=None, hi=None, required=True, why=""):
        """Pose samples for a source file: a whole-file analysis if one is cached (e.g. from
        `reel-engine reps`), otherwise the [lo, hi] range, analyzed once and cached."""
        memo = self.__dict__.setdefault("_pose_memo", {})
        key = (str(src), lo, hi)
        if key in memo:
            return memo[key]
        model = self.pose_model(required)
        data = None
        if model:
            full = self.cache_file("pose", src, f"v{pose.VERSION}-full")
            if full.exists():
                data = json.loads(full.read_text())
            elif lo is None:
                self.log(f"  tracking pose in {Path(src).name}{why}…")
                data = self.cached("pose", src, f"v{pose.VERSION}-full", lambda: self.quiet(pose.analyze, src, model))
            else:
                if not self.cache_file("pose", src, f"v{pose.VERSION}-{lo:.3f}-{hi:.3f}").exists():
                    self.log(f"  tracking pose in {Path(src).name} {lo:.1f}-{hi:.1f} s{why}…")
                data = self.cached("pose", src, f"v{pose.VERSION}-{lo:.3f}-{hi:.3f}",
                                   lambda: self.quiet(pose.analyze, src, model, lo, hi))
        memo[key] = data
        return data

    def clip_pose(self, clip, required=True, why=""):
        same = [c for c in self.clips if c["src"] == clip["src"]]
        return self.source_pose(clip["src"], min(c["in"] for c in same), max(c["out"] for c in same), required, why)

    # ---- timeline ---------------------------------------------------------------------------
    def build_timeline(self):
        raw = self.spec.get("clips") or [{}]
        default_dead = self.spec.get("dead_time", False)
        default_color = self.spec.get("color", False)
        clips, segs, t = [], [], 0.0
        for ci, c in enumerate(raw):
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
            grade = c.get("color", default_color)
            if grade is True or grade == "auto":
                grade = color.auto(src, (a + b) / 2)
                self.log(f"  clip {ci + 1}: auto color {grade}")
            elif not isinstance(grade, dict):
                grade = None
            freezes = sorted((float(f["at"]), float(f.get("duration", 1.0))) for f in c.get("freeze", []))
            tp = c.get("toe_points")
            if tp is not None:
                if not isinstance(tp, dict) or not tp or set(tp) - {"left", "right"} or not all(
                        isinstance(v, (int, float)) and not isinstance(v, bool) and 0 <= v <= 1 for v in tp.values()):
                    raise SpecError(f'clip {ci + 1}: toe_points must be {{"left": X, "right": Y}} with X, Y '
                                    f'between 0 and 1 (fractions of the source frame width)')
            for k in ("toe_offset", "toe_offset_left", "toe_offset_right"):
                v = c.get(k)
                if v is not None and (not isinstance(v, (int, float)) or isinstance(v, bool) or abs(v) > 2):
                    raise SpecError(f"clip {ci + 1}: {k} must be a number of foot lengths between -2 and 2")
            clip = {"index": ci, "src": src, "info": info, "in": a, "out": b, "spec": c, "view": dict(c), "color": grade,
                    "pose": [x for x in (c.get("pose") or []) if x in pose.LINES], "start": t}
            pieces = []
            for x, y in keep:
                pieces.append(["play", x, y])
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
            for kind, x, y in pieces:
                dur = (y - x) if kind == "play" else y
                segs.append({"clip": ci, "kind": kind, "a": x, "b": y if kind == "play" else x,
                             "dur": dur, "start": t})
                t += dur
            clip["end"] = t
            clips.append(clip)
        self.clips, self.segs, self.main_dur = clips, segs, t
        return segs

    # ---- auto framing -----------------------------------------------------------------------
    def apply_auto_frame(self):
        """Clips with "auto_frame": true get one steady zoom + focus that makes the body about
        80 % of the frame height, centred (≈10 % headroom, feet in frame), never upscaling the
        source more than 1.5x."""
        for clip in self.clips:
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
        s = af["s0"] * zoom
        w2, h2 = max(self.W, round(sw * s / 2) * 2), max(self.H, round(sh * s / 2) * 2)
        if h2 <= self.H:
            fy = 0.5
        elif keep_feet:
            fy = (af["bottom"] * h2 - af["feet_at"] * self.H) / (h2 - self.H)
        else:
            fy = ((af["top"] + af["bottom"]) / 2 * h2 - self.H / 2) / (h2 - self.H)
        fx = (af["xc"] * w2 - self.W / 2) / (w2 - self.W) if w2 > self.W else 0.5
        clip["view"].update(fit="fill", zoom=round(zoom, 3),
                            focus_x=round(min(1, max(0, fx)), 3), focus_y=round(min(1, max(0, fy)), 3))

    # ---- text placement ---------------------------------------------------------------------
    def safe_band(self):
        """Vertical area text may use: below the app's top bar and above its bottom caption block
        (same zones as Reel Studio's preview: 210 px top / 420 px bottom of 1920)."""
        if self.H / self.W >= 1.5:
            return 210 / 1920 * self.H, self.H - 420 / 1920 * self.H
        return 0.06 * self.H, self.H - 0.10 * self.H

    def body_zones(self, t0, t1):
        """Where the person is (output pixels) during [t0, t1]: the union of the whole body box
        (head top to feet, arms and hands included). None without pose data."""
        times = [t0 + k * 0.2 for k in range(int(max(0.0, t1 - t0) / 0.2) + 1)] + [max(t0, t1 - 0.02)]
        body, face = None, None
        for t in times:
            sg = next((g for g in self.segs if g["start"] <= t < g["start"] + g["dur"]), None)
            if not sg:
                continue
            clip = self.clips[sg["clip"]]
            data = self.clip_pose(clip, required=False, why=" for text placement")
            if not data:
                continue
            src_t = sg["a"] + ((t - sg["start"]) if sg["kind"] == "play" else 0)
            bb = pose.body_box(pose.at(data, src_t), aspect=clip["info"]["width"] / clip["info"]["height"])
            if not bb:
                continue
            (dx, dy, dw, dh), _ = frame_rect(clip["view"], clip["info"]["width"], clip["info"]["height"], self.W, self.H)
            px = lambda b: (dx + b[0] * dw, dy + b[1] * dh, dx + b[2] * dw, dy + b[3] * dh)
            b = px(bb["occupied"])
            body = b if body is None else (min(body[0], b[0]), min(body[1], b[1]), max(body[2], b[2]), max(body[3], b[3]))
            if bb.get("face"):
                f = px(bb["face"])
                face = f if face is None else (min(face[0], f[0]), min(face[1], f[1]), max(face[2], f[2]), max(face[3], f[3]))
        if body is None:
            return None
        return {"body": body, "face": face}

    def place(self, up, down, t0, t1, default_y, label="text"):
        """Centre y (0..1) for a text block reaching `up`/`down` px from its centre, in the free band
        above the head, else below the feet. The whole body (head top plus a margin, to the feet,
        arms and hands included) is occupied; so are the safe zones and other text on screen.
        No fit: recorded as failed (plan_text may zoom out) and placed at least overlap."""
        z = self.body_zones(t0, t1)
        if not z:
            return default_y
        lo_safe, hi_safe = self.safe_band()
        m = TEXT_GAP * self.H
        taken = [o for o in self.__dict__.setdefault("_placed", []) if o[0] < t1 and t0 < o[1]]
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
                    self._placed.append((t0, t1, c - up, c + down))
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
        self._failed.append({"t0": t0, "t1": t1, "up": up, "down": down, "label": label})
        self._placed.append((t0, t1, best - up, best + down))
        return round(best / self.H, 4)

    def reserve(self, t0, t1, y, up, down):
        """Record text placed at a fixed y so auto-placed text keeps clear of it."""
        c = y * self.H
        self.__dict__.setdefault("_placed", []).append((t0, t1, c - up, c + down))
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
            self.log(f"  transcribing clip {clip['index'] + 1}…")
            words = self.cached("words", clip["src"], model.name,
                                lambda: self.quiet(speech.transcribe, clip["src"], model))
            for sg in (s for s in self.segs if s["clip"] == clip["index"] and s["kind"] == "play"):
                for w in words:
                    if sg["a"] - 0.05 <= w["s"] < sg["b"]:
                        timed.append({"text": w["w"].strip(), "group": clip["index"], "group_end": clip["end"],
                                      "t0": sg["start"] + max(0.0, w["s"] - sg["a"]),
                                      "t1": min(sg["start"] + sg["dur"], sg["start"] + (w["e"] - sg["a"]))})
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
        if any(o.get("y") == "auto" for _, o in ovs) or cauto:
            lo_safe, hi_safe = self.safe_band()
            self.log(f"  text placement margins: top safe zone {lo_safe:.0f} px ({lo_safe / self.H:.1%}), bottom safe zone "
                     f"{self.H - hi_safe:.0f} px ({1 - hi_safe / self.H:.1%}), head margin {HEAD_MARGIN * self.H:.0f} px "
                     f"({HEAD_MARGIN:.1%}), text spacing {TEXT_GAP * self.H:.0f} px ({TEXT_GAP:.1%})")

        def layout():
            self._placed, self._fixed, self._failed, self.placements = [], [], [], []
            oy = {}
            for k, ov in sorted(ovs, key=lambda kv: kv[1].get("y") == "auto"):   # fixed text first
                style = self.brand.styles[ov.get("type", "headline")]
                scale = float(ov.get("scale", 1))
                t0 = max(0.0, float(ov.get("start", 0)))
                t1 = min(self.main_dur, float(ov.get("end", self.main_dur)))
                up, down = self.text.extent(ov.get("text", ""), style, scale)
                y = ov.get("y")
                if y == "auto":
                    # (The slide-in's 48 px rise happens inside the head margin, so it isn't reserved.)
                    y = self.place(up, down, t0, t1, float(style.get("y", 0.5)), label=repr(ov.get("text", "")))
                    self.placements.append({"overlay": k, "text": ov.get("text", ""), "y": y})
                else:
                    self.reserve(t0, t1, float(style.get("y", 0.5) if y is None else y), up, down)
                oy[k] = y
            for c in self.captions:
                c.pop("y", None)
                if cauto:
                    up, down = self.text.extent(c["text"], cstyle)
                    c["y"] = self.place(up, down, c["start"], c["end"], cy, label=f"caption {c['text']!r}")
            return oy, [(f["t0"], f["t1"], f["label"]) for f in self._failed]     # in placement order

        oy, failed = layout()
        given_up = set()
        while any(f not in given_up for f in failed):
            key = next(f for f in failed if f not in given_up)                   # first text that failed
            t0, t1, label = key
            clips = [c for c in self.clips if c.get("af") and c["af"]["cur"] > 1.0 and any(
                g["clip"] == c["index"] and g["start"] < t1 and t0 < g["start"] + g["dur"] for g in self.segs)]
            start = {c["index"]: (c["af"]["cur"], c["af"]["keep_feet"]) for c in clips}
            fixed = False

            def try_out(d):                         # zoom every clip under the text out by d
                for c in clips:
                    self.set_frame(c, max(1.0, start[c["index"]][0] - d), keep_feet=True)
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
                        self.log(f"  clip {c['index'] + 1}: zoomed out {start[c['index']][0]:.3f}x -> "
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
                        self.set_frame(c, *start[c["index"]])
                    oy, failed = layout()
                given_up.add(key)
        for f in self._failed:
            self.log(f"  WARNING: no free band for {f['label']} at {f['t0']:.1f}-{f['t1']:.1f} s; "
                     f"placed where it overlaps the body least")
        return oy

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
            if not clip["pose"] and not clip["spec"].get("knee_marker"):
                continue
            same = [c for c in self.clips if c["src"] == clip["src"]]
            data = self.clip_pose(clip, why=" for pose lines")
            setup = pose.at(data, min(c["in"] for c in same))
            rect, _ = frame_rect(clip["view"], clip["info"]["width"], clip["info"]["height"], self.W, self.H)
            opts = {k: clip["spec"][k] for k in ("toe_offset", "toe_offset_left", "toe_offset_right", "toe_points")
                    if clip["spec"].get(k) is not None}
            opts["knee_marker"] = clip["spec"].get("knee_marker", False)
            n = 0
            for sg in (s for s in self.segs if s["clip"] == clip["index"]):
                steps = [0.0] if sg["kind"] == "freeze" else \
                    [i / pose.FPS for i in range(max(1, math.ceil(sg["dur"] * pose.FPS - 1e-6)))]
                for k, dt in enumerate(steps):
                    img = pose.frame(pose.at(data, sg["a"] + dt), setup, rect, clip["pose"], self.brand, self.W, self.H,
                                     data, sg["a"] + dt, opts)
                    if img is None:
                        continue
                    png = work / f"pose{clip['index']:02d}_{n:05d}.png"; n += 1
                    img.save(png, compress_level=1)
                    end = sg["start"] + (steps[k + 1] if k + 1 < len(steps) else sg["dur"])
                    out.append({"start": sg["start"] + dt, "end": end, "png": png})
        return out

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

    def overlay_list(self):
        ovs = []
        header = self.spec.get("header")
        if header:
            h = header if isinstance(header, dict) else {"text": header}
            ovs.append({"type": self.brand.get("plan", {}).get("headerStyle", "header"), "anim": "cut",
                        "start": 0, "end": self.main_dur, **h})
        ovs += self.spec.get("overlays", [])
        for o in ovs:
            if o.get("type", "headline") not in self.brand.styles:
                raise SpecError(f"overlay type {o.get('type')!r}: brand has {', '.join(self.brand.styles)}")
        return ovs

    # ---- ffmpeg -----------------------------------------------------------------------------
    def command(self, work, layers, overlay_pngs):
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

        def silence(dur, out):
            si = inp("-f", "lavfi", "-t", f"{dur:.3f}", "-i", "anullsrc=r=48000:cl=stereo")
            level(f"{si}:a", dur, 0, out)

        for i, sg in enumerate(self.segs):
            clip = self.clips[sg["clip"]]
            c, info = clip["spec"], clip["info"]
            _, frame = frame_rect(clip["view"], info["width"], info["height"], W, H)
            grade = color.ffmpeg_filter(clip["color"])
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
        cur = "vcat"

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
        motion = self.brand.motion
        rise = 48 * self.text.s
        for k, (ov, png) in enumerate(overlay_pngs):
            start, end = max(0.0, float(ov.get("start", 0))), min(self.main_dur, float(ov.get("end", self.main_dur)))
            if end - start < 0.05:
                continue
            dur = end - start
            oi = inp("-loop", "1", "-framerate", str(FPS), "-t", f"{dur:.3f}", "-i", str(png))
            anim = ov.get("anim", "slide")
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
        if self.spec.get("watermark", wm.get("enabled", False)) and self.brand.get("logo"):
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
        if self.spec.get("endcard", True) and self.brand.get("endcard"):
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
            graph.append(f"[{cur}][amain][vend][aend]concat=n=2:v=1:a=1[vout][araw]")
            total += info["duration"]
        else:
            graph.append(f"[{cur}]null[vout]")
            graph.append("[amain]anull[araw]")
        if self.spec.get("loudnorm", True):
            graph.append("[araw]loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[aout]")
        else:
            graph.append("[araw]anull[aout]")
        crf = self.spec.get("crf", 18)
        if not isinstance(crf, (int, float)) or not 0 <= crf <= 51:
            raise SpecError("crf must be a number from 0 (lossless) to 51; 18 is the default, 14-16 for archive quality")
        crf = str(int(crf))
        args += ["-filter_complex", ";".join(graph), "-map", "[vout]", "-map", "[aout]",
                 "-c:v", "libx264", "-preset", self.spec.get("preset", "medium"), "-crf", crf,
                 "-pix_fmt", "yuv420p", "-r", str(FPS), "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
                 "-movflags", "+faststart", str(self.out)]
        return args, total

    def run(self, keep_work=False, dry_run=False):
        self.log(f"Reel Engine: {self.W}x{self.H}, brand {self.brand.get('name')}")
        self.build_timeline()
        self.log(f"  timeline: {len(self.segs)} segments, {self.main_dur:.2f} s before end card")
        self.apply_auto_frame()
        work = Path(tempfile.mkdtemp(prefix="reel-engine-"))
        try:
            layers = []
            self.caption_chunks()
            oy = self.plan_text()                     # may zoom auto-framed clips out: before any drawing
            pf = self.pose_frames(work)
            if pf:
                layers.append((self.write_layer(work, "pose", pf), "under"))
            ovs = []
            for k, ov in enumerate(self.overlay_list()):
                style = self.brand.styles[ov.get("type", "headline")]
                png = work / f"ov{k:03d}.png"
                self.text.png(png, ov.get("text", ""), style, oy[k], float(ov.get("scale", 1)))
                ovs.append((ov, png))
            cf = self.caption_frames(work)
            if cf:
                layers.append((self.write_layer(work, "captions", cf), "over"))
                self.log(f"  captions: {len(cf)} chunks")
            args, total = self.command(work, layers, ovs)
            if dry_run:
                print(json.dumps({"segments": self.segs, "captions": getattr(self, "captions", []),
                                  "framing": [{"clip": c["index"] + 1, **{k: c["view"].get(k) for k in
                                               ("fit", "zoom", "focus_x", "focus_y")}} for c in self.clips],
                                  "placements": self.placements,
                                  "duration": round(total, 3), "ffmpeg": [media.ffmpeg(), *args]},
                                 indent=2, default=str))
                return None
            self.out.parent.mkdir(parents=True, exist_ok=True)
            (work / "command.txt").write_text(" ".join([media.ffmpeg(), *args]))
            self.log(f"  rendering {total:.1f} s…")
            proc = subprocess.Popen([media.ffmpeg(), *args], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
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
            return self.out
        finally:
            if keep_work:
                self.log(f"  work files kept in {work}")
            else:
                shutil.rmtree(work, ignore_errors=True)
