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

import numpy as np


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
    out = run(["-v", "error", "-i", str(path), "-vn", "-ac", "1", "-ar", str(rate), "-f", "f32le", "-"],
              capture_output=True, check=True).stdout
    return np.frombuffer(out, dtype=np.float32)


def frames_rgb(path, fps, width, start=None, end=None, turn=0):
    """Yield (time, HxWx3 uint8 array) at a fixed rate, scaled to `width` (height keeps aspect).
    turn: 90/180/270 turns the picture clockwise first."""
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
