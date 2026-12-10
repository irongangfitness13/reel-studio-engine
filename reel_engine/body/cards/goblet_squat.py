"""Goblet squat card: constants, the reads for the front and side views, their summary, the pattern
rules and the Studio settings.

Each read is a small function in FRONT_READS / SIDE_READS keyed by
the id of its ReadSpec in VIEWS (checked at import). A read function takes a Ctx (and "l" / "r" for
per_side reads) and returns a number, raising reads.Missing when a landmark is not seen (value None).
Landmark x is image x; "left" is the subject's left (image-right in a front view).
"""
import math
import statistics

from ... import pose
from .. import geometry as g
from .. import reads as R

ID = "goblet-squat"
NAME = "Goblet squat"

_FRONT_FILM = ("Film from the front, phone at hip height, whole body in frame including the feet. "
               "Wear something that shows the knees. One set.")
_SIDE_FILM = ("Film from the side, phone at hip height, whole body in frame including the feet. "
              "Either side is fine. One set.")


def _read(id, label, unit, tag, per_side=False):
    return {"id": id, "label": label, "unit": unit, "tag": tag, "per_side": per_side}


VIEWS = {
    "front": {
        "film": _FRONT_FILM,
        "reads": [
            _read("knee_vs_toe_line", "Knee vs toe line", "cm", "measured", per_side=True),
            _read("pelvis_drop", "Pelvis drop", "deg", "measured"),
            _read("lateral_shift", "Lateral shift", "cm", "measured"),
            _read("stance_half", "Stance half-width", "m", "measured"),
            _read("toe_out", "Toe out", "deg", "measured"),
            _read("pronation", "Foot pronation", "", "inferred", per_side=True),
            _read("load_drift", "Load drift", "cm", "measured"),
        ],
        "rep_signal": "hip_height",
    },
    "side": {
        "film": _SIDE_FILM,
        "reads": [
            _read("hip_drop", "Hip drop", "m", "measured"),
            _read("hip_below_knee", "Hip below knee", "cm", "measured"),
            _read("trunk_angle", "Trunk angle", "deg", "measured"),
            _read("shin_angle", "Shin angle", "deg", "measured"),
            _read("trunk_minus_shin", "Trunk minus shin", "deg", "measured"),
            _read("load_over_midfoot", "Load over midfoot", "cm", "measured"),
            _read("heel_lift", "Heel lift", "cm", "measured", per_side=True),
            _read("knee_travel", "Knee travel", "cm", "inferred"),
            _read("bottom_tuck", "Bottom tuck", "", "inferred"),
        ],
        "rep_signal": "hip_height",
    },
}

# The Studio's Lower preset names, in order.
PATTERNS = ["Ideal", "Knees caving", "Knees shoved out", "Weight on the toes", "Weak glute medius"]

LOAD = {"kind": "goblet", "entry": "kg"}

STUDIO = {"uPosition": "Goblet"}


# ---- reads -------------------------------------------------------------------------------------

TOE_LINE_SHIFT = 0.15      # big-toe line: foot-index x shifted this share of the foot length toward the midline
FOOT_LEN = 0.152           # foot length / height
PRONATION_FULL_CM = 2.0    # 2 cm of ankle drift toward the midline reads as 1
TUCK_FULL_DEG_S = 20.0     # 20 deg/s extra hip-angle speed at the bottom reads as 1
UNSIGNED = {"pronation", "bottom_tuck"}   # 0..1 reads: worst = max

SIDES = (("left", "l"), ("right", "r"))


class Ctx:
    """What a read needs for one rep: bottom (hold-averaged) and standing landmarks, scale, frame.
    `overlap` (a side view): the left/right pairs line up, so a midpoint takes whichever of the two is seen
    (the far knee, ankle and foot usually hide behind the near leg)."""

    def __init__(self, data, fit, rep, found_reps, size, overlap=False):
        self.data, self.fit, self.rep, self.size, self.overlap = data, fit, rep, size, overlap
        self.W, self.H = size
        self.ppm = fit["px_per_m"]
        self.b = R.hold_mean(data, rep)
        self.s = R.standing(data, found_reps)

    def xy(self, lm, name):
        q = R.pt(lm, name)
        return q[0] * self.W, q[1] * self.H

    def mid_xy(self, lm, a, b):
        pts = []
        for name in (a, b):
            try:
                pts.append(self.xy(lm, name))
            except R.Missing:
                if not self.overlap:
                    raise
        if not pts:
            raise R.Missing(f"{a}/{b}")
        return sum(x for x, _ in pts) / len(pts), sum(y for _, y in pts) / len(pts)

    def out(self, lm, s):
        """+1 / -1: which image side is away from the body midline for leg s (from the hips)."""
        d = self.xy(lm, s + "Hip")[0] - self.mid_xy(lm, "lHip", "rHip")[0]
        return 1.0 if d >= 0 else -1.0

    def toward_toes(self):
        """+1 if the feet point to image +x, else -1, from heel -> foot index while standing."""
        d, seen = 0.0, 0
        for s in "lr":
            try:
                d += self.xy(self.s, s + "Foot")[0] - self.xy(self.s, s + "Heel")[0]; seen += 1
            except R.Missing:
                if not self.overlap:
                    raise
        if not seen:
            raise R.Missing("feet")
        return 1.0 if d >= 0 else -1.0


# front view
def _toe_line_x(c, lm, s):
    shift = TOE_LINE_SHIFT * FOOT_LEN * c.fit["height_m"] * c.ppm
    return c.xy(lm, s + "Foot")[0] - c.out(lm, s) * shift


def _knee_vs_toe_line(c, s):
    return R.cm((c.xy(c.b, s + "Knee")[0] - _toe_line_x(c, c.b, s)) * c.out(c.b, s), c.ppm)


def _pelvis_drop(c):
    (lx, ly), (rx, ry) = c.xy(c.b, "lHip"), c.xy(c.b, "rHip")
    return math.degrees(math.atan2(ly - ry, abs(lx - rx)))     # left lower (larger y) = positive


def _lateral_shift(c):
    return R.cm(c.mid_xy(c.b, "lHip", "rHip")[0] - c.mid_xy(c.b, "lAnkle", "rAnkle")[0], c.ppm)


def _fit_value(c, key):
    v = c.fit[key]
    if v is None:
        raise R.Missing(key)
    return v


def _stance_half(c):
    return _fit_value(c, "stance_half_m")


def _toe_out(c):
    return _fit_value(c, "toe_out_deg")


def _medial_ankle(c, lm, s):
    """How far the ankle sits inside the knee-foot midpoint (cm, + toward the midline)."""
    knee_foot = (c.xy(lm, s + "Knee")[0] + c.xy(lm, s + "Foot")[0]) / 2
    return R.cm((knee_foot - c.xy(lm, s + "Ankle")[0]) * c.out(lm, s), c.ppm)


def _pronation(c, s):
    drift = _medial_ankle(c, c.b, s) - _medial_ankle(c, c.s, s)
    return max(0.0, min(1.0, drift / PRONATION_FULL_CM))


def _load_drift(c):
    return R.cm(c.mid_xy(c.b, "lWrist", "rWrist")[0] - c.mid_xy(c.b, "lHip", "rHip")[0], c.ppm)


# side view (both sides averaged: they overlap in a side view)
def _hip_drop(c):
    return R.cm(c.mid_xy(c.b, "lHip", "rHip")[1] - c.mid_xy(c.s, "lHip", "rHip")[1], c.ppm) / 100.0


def _hip_below_knee(c):
    return R.cm(c.mid_xy(c.b, "lHip", "rHip")[1] - c.mid_xy(c.b, "lKnee", "rKnee")[1], c.ppm)


def _trunk_angle(c):
    (sx, sy), (hx, hy) = c.mid_xy(c.b, "lShoulder", "rShoulder"), c.mid_xy(c.b, "lHip", "rHip")
    return math.degrees(math.atan2((sx - hx) * c.toward_toes(), hy - sy))


def _shin_angle(c):
    (kx, ky), (ax, ay) = c.mid_xy(c.b, "lKnee", "rKnee"), c.mid_xy(c.b, "lAnkle", "rAnkle")
    return math.degrees(math.atan2((kx - ax) * c.toward_toes(), ay - ky))


def _trunk_minus_shin(c):
    return _trunk_angle(c) - _shin_angle(c)


def _load_over_midfoot(c):
    foot = (c.mid_xy(c.b, "lHeel", "rHeel")[0] + c.mid_xy(c.b, "lFoot", "rFoot")[0]) / 2
    return R.cm((c.mid_xy(c.b, "lWrist", "rWrist")[0] - foot) * c.toward_toes(), c.ppm)


def _heel_lift(c, s):
    return R.cm(c.xy(c.s, s + "Heel")[1] - c.xy(c.b, s + "Heel")[1], c.ppm)


def _knee_travel(c):
    return R.cm((c.mid_xy(c.b, "lKnee", "rKnee")[0] - c.mid_xy(c.b, "lAnkle", "rAnkle")[0]) * c.toward_toes(), c.ppm)


def _hip_angle(c, t):
    """Shoulder-hip-knee angle at time t (both sides averaged), degrees."""
    lm = pose.at(c.data, t)
    xy = lambda a, b: c.mid_xy(lm, a, b)
    return g.angle_deg(xy("lShoulder", "rShoulder"), xy("lHip", "rHip"), xy("lKnee", "rKnee"))


def _bottom_tuck(c):
    """Hip angle's speed over the last 15 % of the descent minus its speed mid-descent, 20 deg/s = 1."""
    t0, t1 = c.rep["start"], c.rep["hold"][0]
    if t1 <= t0:
        raise R.Missing("descent")
    d = t1 - t0
    rate = lambda a, b: abs(_hip_angle(c, b) - _hip_angle(c, a)) / (b - a)
    late, middle = rate(t1 - 0.15 * d, t1), rate(t0 + 0.4 * d, t0 + 0.6 * d)
    return max(0.0, min(1.0, (late - middle) / TUCK_FULL_DEG_S))


FRONT_READS = {"knee_vs_toe_line": _knee_vs_toe_line, "pelvis_drop": _pelvis_drop, "lateral_shift": _lateral_shift,
               "stance_half": _stance_half, "toe_out": _toe_out, "pronation": _pronation, "load_drift": _load_drift}
SIDE_READS = {"hip_drop": _hip_drop, "hip_below_knee": _hip_below_knee, "trunk_angle": _trunk_angle,
              "shin_angle": _shin_angle, "trunk_minus_shin": _trunk_minus_shin,
              "load_over_midfoot": _load_over_midfoot, "heel_lift": _heel_lift, "knee_travel": _knee_travel,
              "bottom_tuck": _bottom_tuck}
SET_READS = {"stance_half", "toe_out"}      # from the fit, not the bottom frames

for _view, _fns in (("front", FRONT_READS), ("side", SIDE_READS)):
    assert set(_fns) == {r["id"] for r in VIEWS[_view]["reads"]}, f"{_view} reads and ReadSpecs differ"


def _one(spec, fn, c, *args):
    try:
        v = fn(c, *args)
    except R.Missing:
        v = None
    if v is not None and (math.isnan(v) or math.isinf(v)):
        v = None
    return {"value": None if v is None else round(float(v), 3), "unit": spec["unit"], "tag": spec["tag"],
            "at": "set" if spec["id"] in SET_READS else "bottom"}


def _reads(view, fns, data, fit, found_reps, size):
    out = []
    for rep in found_reps:
        c = Ctx(data, fit, rep, found_reps, size, overlap=(view == "side"))
        row = {}
        for spec in VIEWS[view]["reads"]:
            fn = fns[spec["id"]]
            row[spec["id"]] = ({name: _one(spec, fn, c, s) for name, s in SIDES} if spec["per_side"]
                               else _one(spec, fn, c))
        out.append(row)
    return out


def reads_front(data, fit, found_reps, size):
    """One {read_id: Read} per rep for a front-view set (per-side reads are {"left", "right"})."""
    return _reads("front", FRONT_READS, data, fit, found_reps, size)


def reads_side(data, fit, found_reps, size):
    """One {read_id: Read} per rep for a side-view set."""
    return _reads("side", SIDE_READS, data, fit, found_reps, size)


def _stats(read_id, reads):
    vals = [r["value"] for r in reads if r["value"] is not None]
    ref = reads[0] if reads else {"unit": "", "tag": "measured"}
    out = {"mean": None, "worst": None, "trend": None, "unit": ref["unit"], "tag": ref["tag"]}
    if vals:
        out["mean"] = round(statistics.fmean(vals), 3)
        out["worst"] = max(vals) if read_id in UNSIGNED else max(vals, key=abs)
        out["trend"] = round(vals[-1] - vals[0], 3)
    return out


def summarise(per_rep):
    """{read_id: {mean, worst, trend, unit, tag}} (per side for per-side reads) over the reps' values
    that are not None. worst = the value furthest from 0 (max for the unsigned 0..1 reads); trend =
    last rep's value minus the first's."""
    specs = {r["id"]: r for v in VIEWS.values() for r in v["reads"]}
    out = {}
    for rid, spec in specs.items():
        rows = [rep[rid] for rep in per_rep if rid in rep]
        if not rows:
            continue
        out[rid] = ({name: _stats(rid, [row[name] for row in rows]) for name, _ in SIDES} if spec["per_side"]
                    else _stats(rid, rows))
    return out


# ---- pattern rules and Studio settings ---------------------------------------------------------

# The difference bands, same units as the reads: a change smaller than this is not a real change.
THRESHOLDS = {"knee_vs_toe_line": 1.5, "trunk_angle": 5.0, "load_over_midfoot": 4.0, "heel_lift": 1.0,
              "pelvis_drop": 4.0, "lateral_shift": 4.0}

# Copied from tools/anatomy-studio/lower/model.js PRESETS (Python does not read JS); keep in step.
STUDIO_PRESETS = {
    "Ideal":              {"pronation": 0.3, "gluteMed": 0,   "knee": 0,    "heel": 0.42, "big": 0.42, "little": 0.16, "lean": 0, "hipShift": 0, "hipDrop": 0},
    "Knees caving":       {"pronation": 0.8, "gluteMed": 0.2, "knee": -0.3, "heel": 0.25, "big": 0.50, "little": 0.10, "lean": 0, "hipShift": 0, "hipDrop": 0},
    "Knees shoved out":   {"pronation": 0,   "gluteMed": 0,   "knee": 0.8,  "heel": 0.45, "big": 0.30, "little": 0.25, "lean": 0, "hipShift": 0, "hipDrop": 0},
    "Weight on the toes": {"pronation": 0.2, "gluteMed": 0,   "knee": 0.1,  "heel": 0.08, "big": 0.55, "little": 0.37, "lean": -6, "hipShift": 0, "hipDrop": 0},
    "Weak glute medius":  {"pronation": 0.2, "gluteMed": 0.9, "knee": 0,    "heel": 0.40, "big": 0.40, "little": 0.20, "lean": 0, "hipShift": 0, "hipDrop": 0},
}


def _vals(summary, rid, key):
    """The `key` stat of read `rid` (both sides for a per-side read), None values dropped."""
    r = summary.get(rid)
    if r is None:
        return []
    rows = [r["left"], r["right"]] if "left" in r else [r]
    return [row[key] for row in rows if row.get(key) is not None]


def _scaled(x, start, full):
    """0 below `start`, then x / full, capped at 1."""
    return min(1.0, x / full) if x >= start else 0.0


def _caving(s):
    v = _vals(s, "knee_vs_toe_line", "worst")
    return _scaled(-min(v), 1.5, 5.0) if v else 0.0


def _shoved(s):
    v = _vals(s, "knee_vs_toe_line", "worst")
    return _scaled(max(v), 3.0, 8.0) if v else 0.0


def _on_toes(s):
    heel, load = _vals(s, "heel_lift", "worst"), _vals(s, "load_over_midfoot", "mean")
    return max(_scaled(max(heel), 1.0, 3.0) if heel else 0.0, _scaled(max(load), 6.0, 12.0) if load else 0.0)


def _glute(s):
    drop, shift = _vals(s, "pelvis_drop", "worst"), _vals(s, "lateral_shift", "worst")
    return max(_scaled(max(map(abs, drop)), 4.0, 10.0) if drop else 0.0,
               _scaled(max(map(abs, shift)), 4.0, 10.0) if shift else 0.0)


# (pattern, fn(summary) -> 0..1); a rule whose reads are absent (the other view) scores 0. "Ideal" is
# not here: suggest.rank scores it 1 - the best of these.
RULES = [("Knees caving", _caving), ("Knees shoved out", _shoved),
         ("Weight on the toes", _on_toes), ("Weak glute medius", _glute)]

STANDARD_LEG = 0.491 * 1.78      # thigh + shank of the Studio's standard figure (height 1.78 m), metres
STUDIO_DEPTH_HIP_DROP = 0.47     # hip drop (m) of the standard figure at full depth


def _clamp(x, lo, hi):
    return max(lo, min(hi, x))


def studio_settings(pattern, summary, fit, load_kg):
    """Flat dict of the Studio's Lower settings that reproduce `pattern` for this client and set.

    Stance, toe-out, depth and load are the client's for every pattern. The measured knee line and trunk
    lean only set a fault pattern's `knee` / `lean` (to show the client's degree of it); "Ideal" keeps its
    preset's, so the Ideal does not mirror the client and the differences against it stay visible.
    suggest.suggest calls it twice: for "Ideal" (the figure the page draws) and for the suggested fault pattern."""
    out = {"uPosition": STUDIO["uPosition"], "preset": pattern}
    fault = pattern != "Ideal"
    out.update(STUDIO_PRESETS[pattern])
    out["stance"] = fit.get("stance_half_m") or 0.12
    out["toeOut"] = fit.get("toe_out_deg") or 15
    knees = _vals(summary, "knee_vs_toe_line", "mean")
    if knees and fault:
        out["knee"] = _clamp(sum(knees) / len(knees) / 5.0, -1.0, 1.0)
    seg = fit.get("segments_m") or {}
    leg = (seg.get("thigh") + seg.get("shank")) / STANDARD_LEG if seg.get("thigh") and seg.get("shank") else 1.0
    drop = _vals(summary, "hip_drop", "mean")
    out["uDepthMax"] = _clamp(drop[0] / (STUDIO_DEPTH_HIP_DROP * leg), 0.0, 1.0) if drop else 0.85
    weight = fit.get("weight_kg")
    out["uLoad"] = min(0.6, load_kg / weight) if load_kg and weight else 0
    trunk = _vals(summary, "trunk_angle", "mean")
    if trunk and fault:
        out["lean"] = _clamp(trunk[0] - (8 + 38 * out["uDepthMax"]), -15, 25)
    keys = ("uPosition", "preset", "stance", "toeOut", "pronation", "gluteMed", "knee", "heel", "big", "little",
            "lean", "hipShift", "hipDrop", "uDepthMax", "uLoad")
    return {k: (round(float(out[k]), 3) if k != "uPosition" and k != "preset" else out[k]) for k in keys}
