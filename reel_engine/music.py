"""Background music: a licensed track looped or trimmed under the whole reel, end card included.

Spec:
    "music": {
        "file": "track.mp3",      # required; relative to the spec's folder
        "volume": 0.15,           # track level before loudnorm; 0.10 to 0.15 under speech, 0.3 to 0.5 under muted clips
        "start": 0,               # seconds into the track to start from (skip a slow intro)
        "fade_in": 0.5,           # seconds
        "fade_out": 1.5           # seconds, ending at the last frame
    }
A plain string is the same as {"file": "<string>"}. A track shorter than the reel loops.
"""
from pathlib import Path

DEFAULTS = {"volume": 0.15, "start": 0.0, "fade_in": 0.5, "fade_out": 1.5}
KEYS = {"file", *DEFAULTS}


class MusicError(ValueError):
    pass


def parse(raw, spec_dir):
    """Validate the spec's "music" value. -> dict with an absolute path, or None."""
    if raw in (None, False, ""):
        return None
    mu = {"file": raw} if isinstance(raw, str) else raw
    if not isinstance(mu, dict) or not mu.get("file"):
        raise MusicError('music must be a file name or {"file": ...}')
    unknown = set(mu) - KEYS
    if unknown:
        raise MusicError(f"music: unknown setting(s) {sorted(unknown)}")
    out = {**DEFAULTS, **mu}
    for key, lo, hi in (("volume", 0, 2), ("start", 0, 3600), ("fade_in", 0, 10), ("fade_out", 0, 10)):
        v = out[key]
        if not isinstance(v, (int, float)) or isinstance(v, bool) or not lo <= v <= hi:
            raise MusicError(f"music: {key} must be a number from {lo} to {hi}")
        out[key] = float(v)
    p = Path(out["file"])
    p = p if p.is_absolute() else Path(spec_dir) / p
    if not p.exists():
        raise FileNotFoundError(f"music file not found: {p}")
    out["file"] = p
    return out


def input_args(mu):
    """ffmpeg input options: loop the track forever and skip to "start"; the filter trims it."""
    return ["-stream_loop", "-1", "-ss", f"{mu['start']:.3f}", "-i", str(mu["file"])]


def audio_filters(mu, in_label, music_input, total, out_label):
    """ffmpeg filtergraph pieces: shape the track to the reel's length and mix it under the reel's sound."""
    fi = min(mu["fade_in"], total / 4)
    fo = min(mu["fade_out"], total / 3)
    chain = (f"[{music_input}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,"
             f"atrim=0:{total:.3f},asetpts=PTS-STARTPTS,volume={mu['volume']:.3f}")
    if fi > 0:
        chain += f",afade=t=in:st=0:d={fi:.3f}"
    if fo > 0:
        chain += f",afade=t=out:st={total - fo:.3f}:d={fo:.3f}"
    return [chain + "[mu_bed]",
            f"[{in_label}][mu_bed]amix=inputs=2:normalize=0:duration=first[{out_label}]"]
