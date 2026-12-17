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
import math
import statistics

from . import pose


def _pt(fr, *names):
    pts = [fr.get(n) for n in names]
    return pts if all(pts) else None


def _vis(pts):
    return min(p[2] for p in pts)


def _angle(a, b, c):
    """Angle at b in degrees between b->a and b->c."""
    v1, v2 = (a[0] - b[0], a[1] - b[1]), (c[0] - b[0], c[1] - b[1])
    n = math.hypot(*v1) * math.hypot(*v2)
    if n == 0:
        return None
    return math.degrees(math.acos(max(-1.0, min(1.0, (v1[0] * v2[0] + v1[1] * v2[1]) / n))))


def _hip_height(fr):
    p = _pt(fr, "lHip", "rHip")
    return ((p[0][1] + p[1][1]) / 2, _vis(p)) if p else None


def _wrist_height(fr):
    p = _pt(fr, "lWrist", "rWrist")
    return ((p[0][1] + p[1][1]) / 2, _vis(p)) if p else None


def _mean_angle(fr, joints):
    """Negated mean of the angle at the middle joint over both sides (so the rep's bottom is the largest)."""
    angs, vis = [], []
    for side in "lr":
        p = _pt(fr, *(side + j for j in joints))
        a = _angle(*p) if p else None
        if a is None:
            return None
        angs.append(a); vis.append(_vis(p))
    return -sum(angs) / 2, min(vis)


def _knee_angle(fr):
    return _mean_angle(fr, ("Hip", "Knee", "Ankle"))


def _elbow_angle(fr):
    return _mean_angle(fr, ("Shoulder", "Elbow", "Wrist"))


def _shoulder_hip_distance(fr):
    p = _pt(fr, "lShoulder", "rShoulder", "lHip", "rHip")
    if not p:
        return None
    sx, sy = (p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2
    hx, hy = (p[2][0] + p[3][0]) / 2, (p[2][1] + p[3][1]) / 2
    return -math.hypot(sx - hx, sy - hy), _vis(p)


def _wrist_x(fr):
    l, r = fr.get("lWrist"), fr.get("rWrist")
    if not l and not r:
        return None
    w = l if (not r or (l and l[2] >= r[2])) else r
    return w[0], w[2]


# name -> signal function (frame -> (value, visibility) | None); the value grows toward the rep's turn point.
SIGNALS = {"hip_height": _hip_height, "wrist_height": _wrist_height, "knee_angle": _knee_angle,
           "elbow_angle": _elbow_angle, "shoulder_hip_distance": _shoulder_hip_distance, "wrist_x": _wrist_x}
# Smallest 10th-90th percentile swing that counts as movement: 2 % of the frame, or 15 degrees.
MIN_AMPLITUDE = {"knee_angle": 15.0, "elbow_angle": 15.0}
DEFAULT_MIN_AMPLITUDE = 0.02


def _series(data, signal):
    """Signal value per sample (hip height: y grows downward), visibility, gaps interpolated."""
    ys, vis = [], []
    for fr in data["frames"]:
        r = signal(fr) if fr else None
        if r:
            ys.append(r[0]); vis.append(r[1])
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


def find_reps(data, a=None, b=None, signal="hip_height"):
    """Reps across the whole analysis (so levels are judged on every rep), then only those whose
    bottom falls inside [a, b] are returned. `signal` names an entry of SIGNALS."""
    if signal not in SIGNALS:
        raise ValueError(f"unknown rep signal {signal!r}; choose from {', '.join(SIGNALS)}")
    fps, t0 = data["fps"], data["start"]
    ys, vis = _series(data, SIGNALS[signal])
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
    if amp < MIN_AMPLITUDE.get(signal, DEFAULT_MIN_AMPLITUDE):    # no rep movement (2 % of the frame; 15 degrees)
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


def phase_at(rep, t):
    """0 at rep start, rising linearly to 1 at hold[0], 1 through the hold, falling to 0 at end; 0 outside."""
    h0, h1 = rep["hold"][0], rep["hold"][1]
    if t <= rep["start"] or t >= rep["end"]:
        return 0.0
    if t < h0:
        return (t - rep["start"]) / (h0 - rep["start"]) if h0 > rep["start"] else 1.0
    if t <= h1:
        return 1.0
    return (rep["end"] - t) / (rep["end"] - h1) if rep["end"] > h1 else 1.0


def _hip_y(data, t):
    """Normalised image y of the hip midpoint at source time t; None when a hip is unseen (visibility < 0.5)."""
    lm = pose.at(data, t)
    if not lm or "lHip" not in lm or "rHip" not in lm or min(lm["lHip"][2], lm["rHip"][2]) < 0.5:
        return None
    return (lm["lHip"][1] + lm["rHip"][1]) / 2


def hip_levels(data, found_reps, window):
    """The hip heights the page maps the client's depth onto: {"standing_y": median hip y over the standing
    window, "deepest_y": the largest hip y at any rep's `lowest`} (normalised image y; 0.0 when unseen)."""
    t0, t1 = window
    n = max(1, int(round((t1 - t0) * data["fps"])))
    ys = [y for y in (_hip_y(data, t0 + (t1 - t0) * k / n) for k in range(n + 1)) if y is not None]
    deep = [y for y in (_hip_y(data, r["lowest"]) for r in found_reps) if y is not None]
    return {"standing_y": statistics.median(ys) if ys else 0.0, "deepest_y": max(deep) if deep else 0.0}
