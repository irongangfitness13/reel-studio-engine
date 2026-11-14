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
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image

from . import color, deadtime, media, pose, speech
from .brand import Brand
from .text import TextRenderer

FPS = 30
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
        brand_dir = spec.get("brand") or "brand/iron-gang"
        bp = Path(brand_dir)
        self.brand = Brand(bp if bp.is_absolute() else (self.assets / bp if (self.assets / bp).exists() else self.spec_dir / bp))
        self.text = TextRenderer(self.brand, self.W, self.H)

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

    def cached(self, kind, path, extra, fn):
        st = Path(path).stat()
        key = hashlib.sha1(f"{Path(path).resolve()}|{st.st_size}|{st.st_mtime_ns}|{extra}".encode()).hexdigest()[:20]
        f = self.cache / f"{kind}-{key}.json"
        if f.exists():
            return json.loads(f.read_text())
        data = fn()
        f.write_text(json.dumps(data))
        return data

    @staticmethod
    def quiet(fn, *a):
        with media.quiet_native_logs():
            return fn(*a)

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
            clip = {"index": ci, "src": src, "info": info, "in": a, "out": b, "spec": c, "color": grade,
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

    # ---- layers -----------------------------------------------------------------------------
    def caption_frames(self, work):
        cap = self.spec.get("captions")
        if not cap:
            return []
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
        y = float(opt.get("y", style.get("y", 0.6)))
        out = []
        for k, c in enumerate(ch):
            png = work / f"cap{k:04d}.png"
            self.text.png(png, c["text"], style, y)
            out.append({"start": c["start"], "end": c["end"], "png": png})
        return out

    def pose_frames(self, work):
        out = []
        model = None
        for clip in self.clips:
            if not clip["pose"]:
                continue
            model = model or self.model("pose_landmarker_full.task", "REEL_ENGINE_POSE_MODEL")
            same = [c for c in self.clips if c["src"] == clip["src"]]
            lo, hi = min(c["in"] for c in same), max(c["out"] for c in same)
            self.log(f"  tracking pose in clip {clip['index'] + 1}…")
            data = self.cached("pose", clip["src"], f"{lo:.3f}-{hi:.3f}",
                               lambda: self.quiet(pose.analyze, clip["src"], model, lo, hi))
            setup = pose.at(data, min(c["in"] for c in same))
            rect, _ = frame_rect(clip["spec"], clip["info"]["width"], clip["info"]["height"], self.W, self.H)
            n = 0
            for sg in (s for s in self.segs if s["clip"] == clip["index"]):
                steps = [0.0] if sg["kind"] == "freeze" else \
                    [i / pose.FPS for i in range(max(1, math.ceil(sg["dur"] * pose.FPS - 1e-6)))]
                for k, dt in enumerate(steps):
                    img = pose.frame(pose.at(data, sg["a"] + dt), setup, rect, clip["pose"], self.brand, self.W, self.H)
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
            _, frame = frame_rect(c, info["width"], info["height"], W, H)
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
        crf = str(int(self.spec.get("crf", 18)))
        args += ["-filter_complex", ";".join(graph), "-map", "[vout]", "-map", "[aout]",
                 "-c:v", "libx264", "-preset", self.spec.get("preset", "medium"), "-crf", crf,
                 "-pix_fmt", "yuv420p", "-r", str(FPS), "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
                 "-movflags", "+faststart", str(self.out)]
        return args, total

    def run(self, keep_work=False, dry_run=False):
        self.log(f"Reel Engine: {self.W}x{self.H}, brand {self.brand.get('name')}")
        self.build_timeline()
        self.log(f"  timeline: {len(self.segs)} segments, {self.main_dur:.2f} s before end card")
        work = Path(tempfile.mkdtemp(prefix="reel-engine-"))
        try:
            layers = []
            pf = self.pose_frames(work)
            if pf:
                layers.append((self.write_layer(work, "pose", pf), "under"))
            cf = self.caption_frames(work)
            if cf:
                layers.append((self.write_layer(work, "captions", cf), "over"))
                self.log(f"  captions: {len(cf)} chunks")
            ovs = []
            for k, ov in enumerate(self.overlay_list()):
                style = self.brand.styles[ov.get("type", "headline")]
                png = work / f"ov{k:03d}.png"
                self.text.png(png, ov.get("text", ""), style, ov.get("y"), float(ov.get("scale", 1)))
                ovs.append((ov, png))
            args, total = self.command(work, layers, ovs)
            if dry_run:
                print(json.dumps({"segments": self.segs, "captions": getattr(self, "captions", []),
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
