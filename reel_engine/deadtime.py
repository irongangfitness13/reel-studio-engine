"""Dead-time detection: silence (ffmpeg silencedetect) and stillness (frame-difference motion).
Same rules as Reel Studio's analysis.py."""
import re

from . import media


def silences(path, noise_db=-35, min_len=0.3):
    err = media.run(["-v", "info", "-nostats", "-i", str(path), "-vn", "-af",
                     f"silencedetect=noise={noise_db}dB:d={min_len}", "-f", "null", "-"],
                    capture_output=True, text=True).stderr
    out, start = [], None
    for line in err.splitlines():
        if m := re.search(r"silence_start: (-?[\d.]+)", line):
            start = max(0.0, float(m.group(1)))
        elif (m := re.search(r"silence_end: ([\d.]+)", line)) and start is not None:
            out.append([start, float(m.group(1))]); start = None
    if start is not None:
        out.append([start, float("inf")])
    return out


def motion(path):
    """Mean frame-to-frame change per 0.25 s."""
    out = media.run(["-v", "error", "-i", str(path), "-an", "-vf",
                     "fps=4,scale=96:-2,format=gray,tblend=all_mode=difference,signalstats,"
                     "metadata=print:key=lavfi.signalstats.YAVG:file=-", "-f", "null", "-"],
                    capture_output=True, text=True).stdout
    return {"step": 0.25, "scores": [float(v) for v in re.findall(r"YAVG=([\d.]+)", out)]}


def still_spans(mo, threshold_ratio=0.18):
    raw, step = mo["scores"], mo["step"]
    if not raw:
        return []
    scores = [max(raw[max(0, i - 1):i + 2]) for i in range(len(raw))]   # ignore duplicated frames
    ranked = sorted(scores)
    floor = max(0.15, (ranked[int(len(ranked) * 0.9)] or 0.0) * threshold_ratio)
    spans, start = [], None
    for i, v in enumerate(scores + [floor + 1]):
        if v < floor and start is None:
            start = i * step
        elif v >= floor and start is not None:
            spans.append([start, i * step]); start = None
    return spans


def _intersect(a, b):
    out, i, j = [], 0, 0
    while i < len(a) and j < len(b):
        lo, hi = max(a[i][0], b[j][0]), min(a[i][1], b[j][1])
        if hi > lo:
            out.append([lo, hi])
        if a[i][1] < b[j][1]:
            i += 1
        else:
            j += 1
    return out


def keep_segments(path, a, b, mode="both", min_gap=0.6, pad=0.12):
    """Parts of [a, b] to keep once dead stretches longer than min_gap are removed.
    mode: speech (cut pauses) | movement (cut stillness) | both (cut only silent AND still)."""
    info = media.probe(path)
    quiet = silences(path) if info["has_audio"] else []
    still = still_spans(motion(path)) if mode != "speech" else []
    if mode == "speech":
        dead = quiet if info["has_audio"] else []
    elif mode == "movement":
        dead = still
    else:
        dead = _intersect(quiet, still) if info["has_audio"] else still
    cuts = []
    for s, e in dead:
        s, e = max(s, a), min(e, b)
        if e - s < min_gap:
            continue
        s = a if s <= a + pad else s + pad
        e = b if e >= b - pad else e - pad
        if e > s:
            cuts.append([s, e])
    keep, cur = [], a
    for s, e in sorted(cuts):
        if s > cur:
            keep.append([cur, s])
        cur = max(cur, e)
    if b > cur:
        keep.append([cur, b])
    keep = [[round(x, 3), round(y, 3)] for x, y in keep if y - x >= 0.25]
    return keep or [[a, b]]
