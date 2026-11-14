"""Find the bottom of each squat rep from pose data (hip height over time).

For each rep:
  bottom      source time the hips first reach their lowest position (the start of the bottom
              position; freeze here to show the bottom of the rep)
  hold        [start, end] while the hips stay at the bottom (pause squats hold for a second or more)
  lowest      time of the single lowest hip sample (noisy within a hold; prefer `bottom`)
  start/end   when the descent begins and the ascent finishes
  depth       hip drop for this rep relative to the deepest rep in the range (0..1)
  confidence  0..1: hip visibility x how clearly the rep stands out x whether it is complete
"""
import statistics


def _series(data):
    """Mean hip height per sample (y grows downward), visibility, gaps interpolated."""
    ys, vis = [], []
    for fr in data["frames"]:
        if fr and fr.get("lHip") and fr.get("rHip"):
            ys.append((fr["lHip"][1] + fr["rHip"][1]) / 2)
            vis.append(min(fr["lHip"][2], fr["rHip"][2]))
        else:
            ys.append(None); vis.append(0.0)
    known = [i for i, y in enumerate(ys) if y is not None]
    if len(known) < 5:
        return None, None
    for i in range(len(ys)):
        if ys[i] is None:
            prev = max((k for k in known if k < i), default=None)
            nxt = min((k for k in known if k > i), default=None)
            if prev is None:
                ys[i] = ys[nxt]
            elif nxt is None:
                ys[i] = ys[prev]
            else:
                ys[i] = ys[prev] + (ys[nxt] - ys[prev]) * (i - prev) / (nxt - prev)
    return ys, vis


def _smooth(ys):
    med = [statistics.median(ys[max(0, i - 2):i + 3]) for i in range(len(ys))]   # kills glitches
    return [sum(med[max(0, i - 1):i + 2]) / len(med[max(0, i - 1):i + 2]) for i in range(len(med))]


def find_reps(data, a=None, b=None):
    """Reps across the whole analysis (so levels are judged on every rep), then only those whose
    bottom falls inside [a, b] are returned."""
    fps, t0 = data["fps"], data["start"]
    ys, vis = _series(data)
    if ys is None:
        return []
    s = _smooth(ys)
    lo, hi = 0, len(s)
    win = s
    if len(win) < 10:
        return []
    seen = [y for y, v in zip(win, vis[lo:hi]) if v > 0.5] or win      # ignore samples with no body
    ranked = sorted(seen)
    stand, deep = ranked[int(len(ranked) * 0.10)], ranked[int(len(ranked) * 0.90)]
    amp = deep - stand
    if amp < 0.02:                      # less than 2 % of the frame height: no squat movement
        return []
    mid = stand + 0.5 * amp
    runs, start = [], None
    for i in range(lo, hi + 1):
        above = i < hi and s[i] > mid
        if above and start is None:
            start = i
        elif not above and start is not None:
            if (i - start) / fps >= 0.4:
                runs.append((start, i - 1))
            start = None
    t = lambda i: round(t0 + i / fps, 3)
    reps = []
    for k, (r0, r1) in enumerate(runs):
        seg = s[r0:r1 + 1]
        peak = max(seg)
        lowest = r0 + seg.index(peak)
        # Arrival at the bottom: first sample within 1.5 % of the rep's drop from its lowest level.
        tol = 0.015 * amp
        level = statistics.median(sorted(seg)[-max(1, len(seg) // 4):])     # the bottom plateau
        arrive = next(i for i in range(r0, r1 + 1) if s[i] >= min(level, peak) - tol)
        leave = max(i for i in range(r0, r1 + 1) if s[i] >= min(level, peak) - tol)
        # Descent start / ascent end: where the hips are back near standing height.
        near = stand + 0.15 * amp
        d0 = r0
        while d0 > lo and s[d0 - 1] > near:
            d0 -= 1
        d1 = r1
        while d1 < hi - 1 and s[d1 + 1] > near:
            d1 += 1
        complete = d0 > lo and d1 < hi - 1
        before = min(s[max(lo, d0 - int(fps)):d0 + 1])
        after = min(s[d1:min(hi, d1 + int(fps) + 1)])
        prominence = peak - max(before, after)
        clarity = max(0.0, min(1.0, prominence / amp))
        v = statistics.mean(vis[d0:d1 + 1]) if d1 >= d0 else 0.0
        conf = v * clarity * (1.0 if complete else 0.5)
        reps.append({"index": k + 1, "bottom": t(arrive), "hold": [t(arrive), t(leave)], "lowest": t(lowest),
                     "start": t(d0), "end": t(d1), "drop": round(peak - stand, 4),
                     "confidence": round(max(0.0, min(1.0, conf)), 2)})
    # Drop artifacts: someone walking in or out of frame at the very start or end.
    reps = [r for r in reps if r["confidence"] >= 0.2 and r["end"] - r["start"] >= 1.0]
    for k, r in enumerate(reps):
        r["index"] = k + 1
    deepest = max((r["drop"] for r in reps), default=0) or 1
    for r in reps:
        r["depth"] = round(r.pop("drop") / deepest, 2)
    reps = [r for r in reps if (a is None or r["bottom"] >= a) and (b is None or r["bottom"] <= b)]
    for k, r in enumerate(reps):
        r["index"] = k + 1
    return reps
