"""Finding ffmpeg and reading basic facts about a video file.

ffmpeg comes from (in order): $REEL_ENGINE_FFMPEG, an `ffmpeg` on PATH, or the static build that
ships inside the imageio-ffmpeg pip package, so a bare Linux container needs no apt installs.
ffprobe isn't required: probe() reads `ffmpeg -i` output.
"""
import os
import re
import shutil
import subprocess
from contextlib import contextmanager
from functools import lru_cache
from pathlib import Path


@lru_cache(maxsize=1)
def ffmpeg():
    env = os.environ.get("REEL_ENGINE_FFMPEG")
    if env:
        return env
    if shutil.which("ffmpeg"):
        return shutil.which("ffmpeg")
    import imageio_ffmpeg
    return imageio_ffmpeg.get_ffmpeg_exe()


def run(args, **kw):
    """Run ffmpeg with args (no leading 'ffmpeg')."""
    return subprocess.run([ffmpeg(), *args], **kw)


@lru_cache(maxsize=64)
def probe(path):
    err = run(["-hide_banner", "-i", str(path)], capture_output=True, text=True).stderr
    m = re.search(r"Duration: (\d+):(\d+):([\d.]+)", err)
    if not m:
        raise ValueError(f"can't read {path}: {err.strip().splitlines()[-1] if err.strip() else 'unknown error'}")
    duration = int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3))
    video = re.search(r"Stream #\S+.*?: Video: .*?(\d{2,5})x(\d{2,5})", err)
    if not video:
        raise ValueError(f"{path} has no video stream")
    w, h = int(video.group(1)), int(video.group(2))
    rot = re.search(r"rotation of (-?[\d.]+) degrees", err) or re.search(r"rotate\s*:\s*(-?\d+)", err)
    if rot and abs(round(float(rot.group(1)))) % 180 == 90:
        w, h = h, w            # ffmpeg auto-rotates on decode, so report the displayed shape
    return {"width": w, "height": h, "duration": duration,
            "has_audio": bool(re.search(r"Stream #\S+.*?: Audio:", err))}


def audio_duration(path):
    """Length in seconds of an audio file (probe() wants a video stream)."""
    err = run(["-hide_banner", "-i", str(path)], capture_output=True, text=True).stderr
    m = re.search(r"Duration: (\d+):(\d+):([\d.]+)", err)
    if not m:
        raise ValueError(f"can't read {path}")
    return int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3))


@lru_cache(maxsize=64)
def has_filter(name):
    """Whether this ffmpeg build has a filter (rubberband, for example, is optional)."""
    out = run(["-hide_banner", "-filters"], capture_output=True, text=True).stdout
    return any(len(parts) > 1 and parts[1] == name for parts in (line.split() for line in out.splitlines()))


def audio_pcm(path, rate=16000):
    """Mono float32 samples, for whisper."""
    import numpy as np  # lazy: the phone's server installs the bare core, without numpy
    out = run(["-v", "error", "-i", str(path), "-vn", "-ac", "1", "-ar", str(rate), "-f", "f32le", "-"],
              capture_output=True, check=True).stdout
    return np.frombuffer(out, dtype=np.float32)


def frames_rgb(path, fps, width, start=None, end=None, turn=0):
    """Yield (time, HxWx3 uint8 array) at a fixed rate, scaled to `width` (height keeps aspect).
    turn: 90/180/270 turns the picture clockwise first."""
    import numpy as np  # lazy: the phone's server installs the bare core, without numpy
    info = probe(path)
    w, h = (info["height"], info["width"]) if turn in (90, 270) else (info["width"], info["height"])
    height = max(2, round(h * width / w / 2) * 2)
    pre = {90: "transpose=1,", 180: "hflip,vflip,", 270: "transpose=2,"}.get(turn, "")
    args = ["-v", "error"]
    if start:
        args += ["-ss", f"{start:.3f}"]
    args += ["-i", str(path)]
    if end is not None:
        args += ["-t", f"{end - (start or 0):.3f}"]
    args += ["-an", "-vf", f"{pre}fps={fps},scale={width}:{height}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]
    proc = subprocess.Popen([ffmpeg(), *args], stdout=subprocess.PIPE)
    size, i = width * height * 3, 0
    try:
        while True:
            buf = proc.stdout.read(size)
            if len(buf) < size:
                break
            yield (start or 0) + i / fps, np.frombuffer(buf, dtype=np.uint8).reshape(height, width, 3)
            i += 1
    finally:
        proc.stdout.close()
        proc.wait()


@contextmanager
def quiet_native_logs():
    """Silence the C++ chatter from whisper.cpp and MediaPipe (set REEL_ENGINE_VERBOSE=1 to see it)."""
    if os.environ.get("REEL_ENGINE_VERBOSE"):
        yield
        return
    import sys
    sys.stderr.flush()
    saved = os.dup(2)
    null = os.open(os.devnull, os.O_WRONLY)
    os.dup2(null, 2)
    try:
        yield
    finally:
        os.dup2(saved, 2)
        os.close(null); os.close(saved)


def alpha_clip(src, out, fps=30, loops=1):
    """PNG frames with transparency (a .zip, like the Anatomy Studio export, or a folder) -> a clip that keeps
    the transparency: ProRes 4444 for .mov, VP9 with alpha for .webm. Used as a cutaway with "alpha": true.
    -> {"frames", "seconds", "width", "height"}"""
    import tempfile
    import zipfile
    from PIL import Image
    src, out = Path(src), Path(out)
    if out.suffix.lower() not in (".mov", ".webm"):
        raise ValueError("alpha clip output must be .mov (ProRes 4444) or .webm (VP9 with alpha)")
    if loops < 1:
        raise ValueError("--loop must be 1 or more")
    tmp = Path(tempfile.mkdtemp(prefix="alpha-clip-"))
    try:
        if src.is_dir():
            pngs = sorted(src.glob("*.png"))
        elif zipfile.is_zipfile(src):
            with zipfile.ZipFile(src) as z:
                names = sorted(n for n in z.namelist() if n.lower().endswith(".png") and not n.startswith("__MACOSX"))
                pngs = []
                for i, n in enumerate(names):           # extract under our own names: never trust paths in a zip
                    p = tmp / f"in_{i:05d}.png"
                    p.write_bytes(z.read(n))
                    pngs.append(p)
        else:
            raise ValueError(f"{src}: expected a .zip of PNG frames or a folder of PNGs")
        if not pngs:
            raise ValueError(f"{src}: no PNG frames found")
        with Image.open(pngs[0]) as im:
            w, h = im.size
        seq = tmp / "seq"
        seq.mkdir()
        k = 0
        for _ in range(loops):
            for p in pngs:
                (seq / f"f_{k:06d}.png").symlink_to(p.resolve())
                k += 1
        codec = (["-c:v", "prores_ks", "-profile:v", "4444", "-pix_fmt", "yuva444p10le", "-vendor", "apl0"]
                 if out.suffix.lower() == ".mov" else
                 ["-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-b:v", "0", "-crf", "30", "-auto-alt-ref", "0"])
        vf = ["-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2:0:0:color=0x00000000"] if (w % 2 or h % 2) else []
        out.parent.mkdir(parents=True, exist_ok=True)
        run(["-v", "error", "-y", "-framerate", str(fps), "-i", str(seq / "f_%06d.png"), *vf, *codec, "-an", str(out)],
            check=True)
        return {"frames": k, "seconds": round(k / fps, 3), "width": w + w % 2, "height": h + h % 2}
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
