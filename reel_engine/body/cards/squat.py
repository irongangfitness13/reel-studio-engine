"""Goblet squat card: constants, the reads for the front and side views, their summary, the pattern
rules and the Studio settings. The coaching copy (CUES) lives in goblet_squat_cues.py.

Each read is a small function in FRONT_READS / SIDE_READS keyed by
the id of its ReadSpec in VIEWS (checked at import). A read function takes a Ctx, the landmark sample it
reads (`lm`, a pose.at dict) and, for per_side reads, "l" / "r"; it returns a number, raising reads.Missing
when a landmark is not seen (value None). `value` is the read on the hold mean (Ctx.b); `worst` is the read
over every sample of the whole rep (Ctx.samples()), with the time it happened (`worst_t`).
Landmark x is image x with the camera's roll undone (Ctx.xy goes through the feet frame, frame.FootFrame), and
every pixel to centimetre conversion uses that frame's scale at the sample's time (Ctx.ppm_of); "left" is the
subject's left (image-right in a front view).
"""
import math
import statistics

from ... import pose
from .. import fit as fit_mod
from .. import footage as footage_mod
from .. import geometry as g
from .. import reads as R
from .. import reference as reference_mod
from ..frame import FootFrame
from .goblet_squat_cues import CUES as _CUES

ID = "squat"
NAME = "Squat"
KIND = "reps-on-feet"

FILM = {
    "front": "Film from the front, phone at hip height, whole body in frame including the feet. Stand still for a second before the first rep. Put the phone on something that does not move. Wear something that shows the knees. One set.",
    "side": "Film from the side, phone at hip height, whole body in frame including the feet. Either side is fine. Stand still for a second before the first rep. Put the phone on something that does not move. One set.",
}


def _read(id, label, unit, tag, per_side=False):
    return {"id": id, "label": label, "unit": unit, "tag": tag, "per_side": per_side}


VIEWS = {
    "front": {
        "film": FILM["front"],
        "reads": [
            _read("pelvis_lateral_tilt", "Pelvis lateral tilt", "deg", "measured"),
            _read("rib_lateral_tilt", "Rib lateral tilt", "deg", "measured"),
            _read("rib_twist", "Rib twist", "deg", "inferred"),
            _read("hip_twist", "Hip twist", "deg", "inferred"),
            _read("knee_vs_toe_line", "Knee vs toe line", "cm", "measured", per_side=True),
            _read("lateral_shift", "Lateral shift", "cm", "measured"),
            _read("stance_half", "Stance half-width", "m", "measured"),
            _read("toe_out", "Toe out", "deg", "measured"),
            _read("pronation", "Foot pronation", "", "inferred", per_side=True),
            _read("load_drift", "Load drift", "cm", "measured"),
        ],
        "rep_signal": "hip_height",
    },
    "side": {
        "film": FILM["side"],
        "reads": [
            _read("com_over_midfoot", "Centre of mass over midfoot", "cm", "inferred"),
            _read("rib_tilt", "Rib tilt", "deg", "measured"),
            _read("pelvis_tilt", "Pelvis tilt", "deg", "inferred"),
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

# The patterns, in order. Each fault pattern but Knees shoved out names a driver (the centre of mass, the rib
# cage or the pelvis: Knees caving is the pelvis tipping forward, the coach's chain); the distal reads are its evidence.
PATTERNS = ["Ideal", "Centre of mass drifts forward", "Rib cage tips forward", "Rib cage flares back",
            "Pelvis tucks at the bottom",
            "Pelvis drops to one side", "Rib cage leans or turns", "Knees caving", "Knees shoved out"]

DRIVER = {"Ideal": None, "Centre of mass drifts forward": "com", "Rib cage tips forward": "ribs",
          "Rib cage flares back": "ribs",
          "Pelvis tucks at the bottom": "pelvis", "Pelvis drops to one side": "pelvis",
          "Rib cage leans or turns": "ribs", "Knees caving": "pelvis", "Knees shoved out": None}

# Symptoms rank under their own driver group: when a pelvis pattern scores, it headlines and Knees caving is flagged
# as the runner-up (the coach's ruling, 2026-12-17: the cave is the symptom, the hip is closer to the root).
SYMPTOM = {"Knees caving": "pelvis"}

# The reads that show each pattern; the first is the primary read.
EVIDENCE = {
    "Ideal": [],
    "Centre of mass drifts forward": ["com_over_midfoot", "heel_lift", "shin_angle"],
    "Rib cage tips forward": ["rib_tilt", "trunk_minus_shin"],
    "Rib cage flares back": ["rib_tilt"],
    "Pelvis tucks at the bottom": ["bottom_tuck"],
    "Pelvis drops to one side": ["pelvis_lateral_tilt", "lateral_shift", "knee_vs_toe_line", "hip_twist"],
    "Rib cage leans or turns": ["rib_lateral_tilt", "rib_twist", "load_drift"],
    "Knees caving": ["knee_vs_toe_line"],
    "Knees shoved out": ["knee_vs_toe_line"],
}

# The Studio Lower preset that draws each pattern (the Studio has no rib presets: those draw Ideal). The Studio has a
# pelvis tilt driver but no pelvis presets: the pelvis patterns start from Ideal or Weak glute medius and
# studio_settings sets their pelvisTilt or hipDrop.
STUDIO_PRESET_OF = {"Ideal": "Ideal", "Centre of mass drifts forward": "Weight on the toes",
                    "Rib cage tips forward": "Ideal", "Rib cage flares back": "Ideal",
                    "Pelvis tucks at the bottom": "Ideal",
                    "Pelvis drops to one side": "Weak glute medius", "Rib cage leans or turns": "Ideal",
                    "Knees caving": "Knees caving", "Knees shoved out": "Knees shoved out"}

DRIVER_READS = {"com_over_midfoot", "rib_tilt", "pelvis_tilt", "rib_lateral_tilt", "pelvis_lateral_tilt",
                "rib_twist", "hip_twist"}
FREEZE_ALONE = DRIVER_READS - {"pelvis_tilt"}
# The figure segment each read lights; "{side}" is filled with "left" / "right" for a per-side read.
SEGMENT_OF = {**{r: "trunk" for r in DRIVER_READS}, "knee_vs_toe_line": "shin-{side}", "heel_lift": "foot-{side}",
              "shin_angle": "shin-left", "trunk_angle": "trunk", "load_over_midfoot": "trunk", "bottom_tuck": "trunk"}

# One-way reads: only a worst of this sign is a fault (a heel lower than standing is noise, not a lift).
FAULT_SIGN = {"heel_lift": +1, "com_over_midfoot": +1, "rib_tilt": +1}
# A read's fault direction under a pattern, where the pattern reads it one way only (as its rule does): the knee
# line under each knee headline (_caving, _shoved), and rib_tilt backward under "Rib cage flares back".
PATTERN_SIGN = {("Rib cage flares back", "rib_tilt"): -1,
                ("Knees caving", "knee_vs_toe_line"): -1, ("Knees shoved out", "knee_vs_toe_line"): +1}
# The knee line's sign under each knee headline (derived from PATTERN_SIGN; read by lesson._fault_way).
KNEE_SIGN = {p: sign for (p, rid), sign in PATTERN_SIGN.items() if rid == "knee_vs_toe_line"}
# A pattern's own difference band for a read, where it is not THRESHOLDS[read].
PATTERN_THRESHOLDS = {("Rib cage flares back", "rib_tilt"): 6.0}
# The per-rep (and summary) key a pattern reads for a read; "worst" when not listed.
WORST_KEY_OF = {("Rib cage flares back", "rib_tilt"): "worst_back"}

LOAD = {"kind": "hands", "entry": "lb", "optional": True}

STUDIO = {"region": "Lower", "exercise": "Squat", "uPosition": "Goblet"}


# ---- reads -------------------------------------------------------------------------------------

TOE_LINE_SHIFT = 0.15      # big-toe line: foot-index x shifted this share of the foot length toward the midline
FOOT_LEN = 0.152           # foot length / height
PRONATION_FULL_CM = 2.0    # 2 cm of ankle drift toward the midline reads as 1
TUCK_FULL_DEG_S = 20.0     # 20 deg/s extra hip-angle speed at the bottom reads as 1
SMOOTH_S = 0.2             # a rep's worst is the extreme of the read's centred running mean over this many seconds
UNSIGNED = {"pronation", "bottom_tuck"}   # 0..1 reads: worst = max
FORWARD_WORST = {"com_over_midfoot", "rib_tilt"}   # directional: worst = the most forward (signed max), not the furthest from 0
                                                    # (they also keep worst_back: the most backward, signed min)
REP_LEVEL = {"stance_half", "toe_out", "bottom_tuck"}   # one number per rep (or set): they ignore `lm`
YAW_COS_MIN = 0.2          # pelvis_tilt's yaw correction stops at a 78 deg turn (a front view is not a side view)
# Judged in the hold only: the depth reads (standing is always their "worst") and heel_lift (the heel landmark
# jumps as the body stands up; the heel's rise that matters is at the bottom).
COVERAGE = 0.75      # a read under this share of readable samples is dropped
HOLD_ONLY = {"hip_drop", "hip_below_knee", "heel_lift"}
SIDE_STANDING_RELATIVE = {"hip_drop", "heel_lift"}   # read against the standing frame: dropped when the side set moved

# Fractions of the way from the hip midpoint to the shoulder midpoint: the bottom of the rib cage, the top of
# the pelvis and the belly button.
RIB_BOTTOM, PELVIS_TOP, BELLY = 0.55, 0.20, 0.375

# Whole-body centre of mass (Winter / Dempster): (share of body mass, proximal, distal, COM fraction from the
# proximal end). Limb rows are one side's share; both sides count. The head is a point (the ears).
HEAD_MASS = 0.081
TRUNK_SEG = (0.497, "Shoulder", "Hip", 0.50)          # shoulder mid -> hip mid
LIMB_SEGS = ((0.028, "Shoulder", "Elbow", 0.436), (0.016, "Elbow", "Wrist", 0.430), (0.006, "Wrist", "Hand", 0.506),
             (0.100, "Hip", "Knee", 0.433), (0.0465, "Knee", "Ankle", 0.433), (0.0145, "Ankle", "Foot", 0.50))
HAND_LEN = 0.108                                      # hand length / height: the hand runs this far toward the index

SIDES = (("left", "l"), ("right", "r"))


class Ctx:
    """What a read needs for one rep: bottom (hold-averaged) and standing landmarks, scale, frame.
    `overlap` (a side view): the left/right pairs line up, so a midpoint takes whichever of the two is seen
    (the far knee, ankle and foot usually hide behind the near leg).
    `frame` (a frame.FootFrame): every landmark goes through it, so a tilted, zooming or drifting phone does
    not move a read (front view with a feet reference; a side view is read against its standing frame, see frame.FootFrame.per_frame). None builds one for the set (standing window, the view, fit["px_per_m"],
    fit["scale_from"]) and keeps it in cache["frame"]. `t` is the time of the sample a read is looking at
    (_one sets it; None on the hold mean); `ppm` stays the standing scale for callers outside the card."""

    def __init__(self, data, fit, rep, found_reps, size, overlap=False, cache=None, frame=None):
        self.data, self.fit, self.rep, self.size, self.overlap = data, fit, rep, size, overlap
        self.found_reps = found_reps
        self.cache = {} if cache is None else cache     # set-level values, shared by the set's Ctxs
        self.W, self.H = size
        self.ppm = fit["px_per_m"]
        self.t = None
        if frame is None:
            frame = self.cache.get("frame")
        if frame is None:
            frame = FootFrame(data, size, "side" if overlap else "front",
                              fit_mod.standing_window(data, found_reps), fit["px_per_m"],
                              fit.get("scale_from") or "feet")      # a fit without scale_from took it from the feet
        self.cache["frame"] = self.frame = frame
        self.height_m = fit.get("height_m") or 1.78
        self.weight_kg, self.load_kg = fit.get("weight_kg"), fit.get("load_kg")   # review.py adds load_kg
        self.b = R.hold_mean(data, rep)
        self.s = R.standing(data, found_reps)

    @property
    def moved(self):
        """Side view: did the phone (or the feet) move during the set (footage.moved), once per set."""
        if "moved" not in self.cache:
            self.cache["moved"] = bool(self.overlap and footage_mod.moved(self.frame, self.data, self.found_reps)["fired"])
        return self.cache["moved"]

    @property
    def near(self):
        """The side view's near foot ("l" or "r", the one the camera sees), from the frame; None without one."""
        return self.frame.near_side

    def samples(self):
        """(t, landmarks) for every pose sample across the whole rep (start..end, at the frame rate, plus the
        hold's own frames), so a read can be judged at its worst moment and not only at the bottom."""
        fps = self.data["fps"]
        t0, t1 = self.rep["start"], self.rep["end"]
        times = {round(t0 + k / fps, 6) for k in range(int((t1 - t0) * fps + 1e-9) + 1)}
        times |= {round(t, 6) for t in R.hold_times(self.data, self.rep) if t0 <= t <= t1}
        return [(t, pose.at(self.data, t) or {}) for t in sorted(times)]

    def yaw_cos(self):
        """cos of the camera's turn off a true side view, once per set: the thigh (hip -> knee) is near
        horizontal at the bottom, so it shrinks by cos(yaw) from standing in an oblique view and not at all
        in a true side view. Mean hold length / standing length per side seen, averaged over the sides."""
        if "yaw_cos" not in self.cache:
            holds = [R.hold_mean(self.data, rep) for rep in self.found_reps]
            ratios = []
            for s in "lr":
                try:
                    stand = self.seg_len(self.s, s + "Hip", s + "Knee")
                except R.Missing:
                    continue
                bent = []
                for lm in holds:
                    try:
                        bent.append(self.seg_len(lm, s + "Hip", s + "Knee"))
                    except R.Missing:
                        pass
                if bent and stand > 0:
                    ratios.append(statistics.fmean(bent) / stand)
            self.cache["yaw_cos"] = max(YAW_COS_MIN, min(1.0, statistics.fmean(ratios))) if ratios else 1.0
        return self.cache["yaw_cos"]

    def seg_len(self, lm, a, b):
        (ax, ay), (bx, by) = self.xy(lm, a), self.xy(lm, b)
        return math.hypot(bx - ax, by - ay)

    def when(self, lm):
        """"standing" for the standing landmarks (self.s), else the time of the sample being read (self.t)."""
        return "standing" if lm is self.s else self.t

    def _frame_t(self, lm):
        """The feet frame's time for lm: None (standing), the hold's midpoint for the hold mean, else self.t."""
        w = self.when(lm)
        if w == "standing":
            return None
        if lm is self.b or w is None:
            h0, h1 = self.rep["hold"]
            return (h0 + h1) / 2
        return w

    def xy(self, lm, name):
        """The landmark in pixels with the camera's roll undone (frame.FootFrame.xy)."""
        return self.frame.xy(lm, name, self._frame_t(lm))

    def ppm_of(self, lm):
        """Pixels per metre for lm: the standing scale for the standing landmarks, else the feet frame's
        scale at lm's time (it follows a phone that zooms or a client who steps toward it (front view with a feet reference; a side view is read against its standing frame, see frame.FootFrame.per_frame))."""
        t = self._frame_t(lm)
        return self.frame.px_per_m if t is None else self.frame.ppm_at(t)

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
    shift = TOE_LINE_SHIFT * FOOT_LEN * c.fit["height_m"] * c.ppm_of(lm)
    return c.xy(lm, s + "Foot")[0] - c.out(lm, s) * shift


def _knee_vs_toe_line(c, lm, s):
    return R.cm((c.xy(lm, s + "Knee")[0] - _toe_line_x(c, lm, s)) * c.out(lm, s), c.ppm_of(lm))


def _line_tilt(c, lm, a, b):
    """Angle of the a -> b line off level, degrees; left lower (larger y) = positive."""
    (lx, ly), (rx, ry) = c.xy(lm, a), c.xy(lm, b)
    return math.degrees(math.atan2(ly - ry, abs(lx - rx)))


def _pelvis_lateral_tilt(c, lm):
    """Hip line off level, relative to standing."""
    return _line_tilt(c, lm, "lHip", "rHip") - _line_tilt(c, c.s, "lHip", "rHip")


def _rib_lateral_tilt(c, lm):
    """Shoulder line off level, relative to standing."""
    return _line_tilt(c, lm, "lShoulder", "rShoulder") - _line_tilt(c, c.s, "lShoulder", "rShoulder")


def _yaw(lm, a, b):
    """Turn of the a (left) -> b (right) line about the vertical, degrees, from image x and landmark depth z
    (+ = the subject's left point nearer the camera). Missing when either landmark has no z."""
    (xl, _, _, *zl), (xr, _, _, *zr) = R.pt(lm, a), R.pt(lm, b)
    if not zl or not zr:
        raise R.Missing("z")
    return math.degrees(math.atan2(-(zl[0] - zr[0]), xl - xr))


def _rib_twist(c, lm):
    """Inferred: shoulders' yaw minus hips' yaw, relative to standing (the camera's own yaw cancels)."""
    rel = lambda m: _yaw(m, "lShoulder", "rShoulder") - _yaw(m, "lHip", "rHip")
    return rel(lm) - rel(c.s)


def _hip_twist(c, lm):
    """Inferred: the knees' yaw relative to standing (an unseen knee or no depth: Missing)."""
    return _yaw(lm, "lKnee", "rKnee") - _yaw(c.s, "lKnee", "rKnee")


def _lateral_shift(c, lm):
    return R.cm(c.mid_xy(lm, "lHip", "rHip")[0] - c.mid_xy(lm, "lAnkle", "rAnkle")[0], c.ppm_of(lm))


def _fit_value(c, key):
    v = c.fit[key]
    if v is None:
        raise R.Missing(key)
    return v


def _stance_half(c, lm):
    return _fit_value(c, "stance_half_m")


def _toe_out(c, lm):
    return _fit_value(c, "toe_out_deg")


def _medial_ankle(c, lm, s):
    """How far the ankle sits inside the knee-foot midpoint (cm, + toward the midline)."""
    knee_foot = (c.xy(lm, s + "Knee")[0] + c.xy(lm, s + "Foot")[0]) / 2
    return R.cm((knee_foot - c.xy(lm, s + "Ankle")[0]) * c.out(lm, s), c.ppm_of(lm))


def _pronation(c, lm, s):
    drift = _medial_ankle(c, lm, s) - _medial_ankle(c, c.s, s)
    return max(0.0, min(1.0, drift / PRONATION_FULL_CM))


def _load_drift(c, lm):
    return R.cm(c.mid_xy(lm, "lWrist", "rWrist")[0] - c.mid_xy(lm, "lHip", "rHip")[0], c.ppm_of(lm))


# side view (both sides averaged: they overlap in a side view)
def _hip_drop(c, lm):
    """How far the hips sink, metres, positive as the hips drop.
    Front view with a feet reference (c.frame.per_frame): the hip midpoint's height above the toes, standing minus
    now, each at its own frame's scale (anchored to the toes, so a phone that drifts or zooms does not move it);
    when the toes are not seen in either landmark set (feet cropped), the hip y difference alone.
    Side view (and no feet reference): the hip midpoint's y now minus standing, at the standing scale. Josh's
    ruling 2026-12-13: on his tripod side clip the foot index sinks about 2.5 cm in the image at the bottom of a
    rep, so the toes cannot anchor a side read; a side phone that moves (Ctx.moved, footage.MOVED_SIDE) drops this read to None.
    reads_side builds a side frame, which is never per_frame, so the toe anchored path runs only for a front FootFrame passed in by a caller."""
    hips = lambda: R.cm(c.mid_xy(lm, "lHip", "rHip")[1] - c.mid_xy(c.s, "lHip", "rHip")[1], c.ppm_of(lm)) / 100.0
    if not c.frame.per_frame:
        return hips()
    above = lambda m: R.cm(c.mid_xy(m, "lFoot", "rFoot")[1] - c.mid_xy(m, "lHip", "rHip")[1], c.ppm_of(m))
    try:
        return (above(c.s) - above(lm)) / 100.0
    except R.Missing:
        return hips()


def _hip_below_knee(c, lm):
    return R.cm(c.mid_xy(lm, "lHip", "rHip")[1] - c.mid_xy(lm, "lKnee", "rKnee")[1], c.ppm_of(lm))


def _trunk_angle(c, lm):
    (sx, sy), (hx, hy) = c.mid_xy(lm, "lShoulder", "rShoulder"), c.mid_xy(lm, "lHip", "rHip")
    return math.degrees(math.atan2((sx - hx) * c.toward_toes(), hy - sy))


def _shin_angle(c, lm):
    (kx, ky), (ax, ay) = c.mid_xy(lm, "lKnee", "rKnee"), c.mid_xy(lm, "lAnkle", "rAnkle")
    return math.degrees(math.atan2((kx - ax) * c.toward_toes(), ay - ky))


def _trunk_minus_shin(c, lm):
    return _trunk_angle(c, lm) - _shin_angle(c, lm)


def trunk_point(c, lm, frac):
    """Image pixels `frac` of the way along the hip-mid -> shoulder-mid line."""
    (hx, hy), (sx, sy) = c.mid_xy(lm, "lHip", "rHip"), c.mid_xy(lm, "lShoulder", "rShoulder")
    return hx + frac * (sx - hx), hy + frac * (sy - hy)


def _hand_end(c, lm, s):
    """A hand-length from the wrist toward the index landmark, or the wrist when the index is not seen."""
    wx, wy = c.xy(lm, s + "Wrist")
    try:
        ix, iy = c.xy(lm, s + "Index")
    except R.Missing:
        return wx, wy
    d = math.hypot(ix - wx, iy - wy)
    if d == 0:
        return wx, wy
    k = HAND_LEN * c.height_m * c.ppm_of(lm) / d
    return wx + k * (ix - wx), wy + k * (iy - wy)


def _limb_x(c, lm, prox, dist, frac):
    """x of a limb segment's COM: the mean over the sides seen (a side view often hides the far limb)."""
    xs = []
    for s in "lr":
        try:
            a = c.xy(lm, s + prox)
            b = _hand_end(c, lm, s) if dist == "Hand" else c.xy(lm, s + dist)
        except R.Missing:
            continue
        xs.append(a[0] + frac * (b[0] - a[0]))
    if not xs:
        raise R.Missing(f"{prox}/{dist}")
    return sum(xs) / len(xs)


def _body_com_x(c, lm):
    """Whole-body centre of mass x (image pixels) from the segment masses."""
    try:
        head = c.mid_xy(lm, "lEar", "rEar")[0]
    except R.Missing:
        head = c.xy(lm, "nose")[0]
    m, prox, dist, frac = TRUNK_SEG
    (sx, _), (hx, _) = c.mid_xy(lm, "l" + prox, "r" + prox), c.mid_xy(lm, "l" + dist, "r" + dist)
    total, moment = HEAD_MASS + m, HEAD_MASS * head + m * (sx + frac * (hx - sx))
    for m, prox, dist, frac in LIMB_SEGS:
        total += 2 * m
        moment += 2 * m * _limb_x(c, lm, prox, dist, frac)
    return moment / total


def _com_over_midfoot(c, lm):
    """Inferred: the whole-body centre of mass (segment masses, plus the load at the wrists when the body weight
    and the load are known) x minus the midfoot x (mean of the ankle and foot-index midpoints), + toward the toes.
    A body over its feet reads near 0."""
    x = _body_com_x(c, lm)
    if c.weight_kg and c.load_kg:
        x = (c.weight_kg * x + c.load_kg * c.mid_xy(lm, "lWrist", "rWrist")[0]) / (c.weight_kg + c.load_kg)
    foot = (c.mid_xy(lm, "lAnkle", "rAnkle")[0] + c.mid_xy(lm, "lFoot", "rFoot")[0]) / 2
    return R.cm((x - foot) * c.toward_toes(), c.ppm_of(lm))


def _lean(c, a, b):
    """Angle from vertical of the line a -> b (pixels, y down), + toward the toes."""
    return math.degrees(math.atan2((b[0] - a[0]) * c.toward_toes(), a[1] - b[1]))


def _rib_bend(c, lm):
    """Upper trunk (shoulder -> ear) lean minus lower trunk (hip -> shoulder) lean; + when the ribs tip forward."""
    hip, sh, ear = c.mid_xy(lm, "lHip", "rHip"), c.mid_xy(lm, "lShoulder", "rShoulder"), c.mid_xy(lm, "lEar", "rEar")
    return _lean(c, sh, ear) - _lean(c, hip, sh)


def _rib_tilt(c, lm):
    """_rib_bend relative to standing, as the front view's tilts are: a forward head while standing is the
    client's posture, not a squat fault."""
    return _rib_bend(c, lm) - _rib_bend(c, c.s)


def _trunk_len(c, lm):
    """Hip-mid to shoulder-mid length in metres (at lm's frame scale, so a zoom does not read as shortening)."""
    (hx, hy), (sx, sy) = c.mid_xy(lm, "lHip", "rHip"), c.mid_xy(lm, "lShoulder", "rShoulder")
    return math.hypot(sx - hx, sy - hy) / c.ppm_of(lm)


def _pelvis_tilt(c, lm):
    """Inferred: the trunk's projected length shortening past what a rigid trunk at this lean would show, degrees.
    A camera turned off the side view (Ctx.yaw_cos) foreshortens a forward-leaning trunk by itself, so the expected
    ratio for the apparent lean is divided out before the shortening counts. Sensitive: acos near 1 turns a 1 %
    chord error (camera pitch, landmark drift) into about 8 deg, so a clean squat can read several degrees. A hint
    for the coach, not evidence for a client: no rule scores it and no client label shows it."""
    (hx, hy), (sx, sy) = c.mid_xy(lm, "lHip", "rHip"), c.mid_xy(lm, "lShoulder", "rShoulder")
    k = c.yaw_cos()
    lean = math.atan2(abs(sx - hx), abs(sy - hy) * k)       # tan(true lean) = tan(apparent lean) / cos(yaw)
    expected = math.sqrt(math.cos(lean) ** 2 + (math.sin(lean) * k) ** 2)
    return math.degrees(math.acos(min(1.0, _trunk_len(c, lm) / _trunk_len(c, c.s) / expected)))


def _load_over_midfoot(c, lm):
    foot = (c.mid_xy(lm, "lHeel", "rHeel")[0] + c.mid_xy(lm, "lFoot", "rFoot")[0]) / 2
    return R.cm((c.mid_xy(lm, "lWrist", "rWrist")[0] - foot) * c.toward_toes(), c.ppm_of(lm))


def _heel_lift(c, lm, s):
    """How far the heel rises, cm, positive as it leaves the floor.
    Front view with a feet reference (c.frame.per_frame): the heel's rise against its own toe (foot index),
    relative to standing: a camera that drifts moves the heel and the toe together.
    Side view (and no feet reference): the heel's rise against its standing position, at the standing scale. The
    side foot index sinks about 2.5 cm in the image at the bottom of a rep (Josh's ruling 2026-12-13), so it
    cannot anchor the heel; a side phone that moves (Ctx.moved, footage.MOVED_SIDE) drops this read to None. With no standing feet reference (the
    feet never seen while standing, frame.FootFrame standing_anchor None) a heel landmark is an edge guess: Missing.
    reads_side builds a side frame, which is never per_frame, so the toe anchored path runs only for a front FootFrame passed in by a caller.
    The side view reads the near foot only: the far heel hides behind the near leg and the pose model guesses it."""
    if not c.frame.per_frame:
        if c.overlap and s != c.near:
            raise R.Missing("far heel")
        if c.frame.standing_anchor is None:
            raise R.Missing("feet")
        return R.cm(c.xy(c.s, s + "Heel")[1] - c.xy(lm, s + "Heel")[1], c.ppm_of(lm))
    rise = lambda m: c.xy(m, s + "Foot")[1] - c.xy(m, s + "Heel")[1]
    return R.cm(rise(lm) - rise(c.s), c.ppm_of(lm))


def _knee_travel(c, lm):
    return R.cm((c.mid_xy(lm, "lKnee", "rKnee")[0] - c.mid_xy(lm, "lAnkle", "rAnkle")[0]) * c.toward_toes(), c.ppm_of(lm))


def _hip_angle(c, t):
    """Shoulder-hip-knee angle at time t (both sides averaged), degrees."""
    lm = pose.at(c.data, t)
    xy = lambda a, b: c.mid_xy(lm, a, b)
    return g.angle_deg(xy("lShoulder", "rShoulder"), xy("lHip", "rHip"), xy("lKnee", "rKnee"))


def _bottom_tuck(c, lm):
    """Hip angle's speed over the last 15 % of the descent minus its speed mid-descent, 20 deg/s = 1."""
    t0, t1 = c.rep["start"], c.rep["hold"][0]
    if t1 <= t0:
        raise R.Missing("descent")
    d = t1 - t0
    rate = lambda a, b: abs(_hip_angle(c, b) - _hip_angle(c, a)) / (b - a)
    late, middle = rate(t1 - 0.15 * d, t1), rate(t0 + 0.4 * d, t0 + 0.6 * d)
    return max(0.0, min(1.0, (late - middle) / TUCK_FULL_DEG_S))


FRONT_READS = {"pelvis_lateral_tilt": _pelvis_lateral_tilt, "rib_lateral_tilt": _rib_lateral_tilt, "rib_twist": _rib_twist,
               "hip_twist": _hip_twist, "knee_vs_toe_line": _knee_vs_toe_line, "lateral_shift": _lateral_shift,
               "stance_half": _stance_half, "toe_out": _toe_out, "pronation": _pronation, "load_drift": _load_drift}
SIDE_READS = {"com_over_midfoot": _com_over_midfoot, "rib_tilt": _rib_tilt, "pelvis_tilt": _pelvis_tilt,
              "hip_drop": _hip_drop, "hip_below_knee": _hip_below_knee, "trunk_angle": _trunk_angle,
              "shin_angle": _shin_angle, "trunk_minus_shin": _trunk_minus_shin,
              "load_over_midfoot": _load_over_midfoot, "heel_lift": _heel_lift, "knee_travel": _knee_travel,
              "bottom_tuck": _bottom_tuck}
SET_READS = {"stance_half", "toe_out"}      # from the fit, not the bottom frames

for _view, _fns in (("front", FRONT_READS), ("side", SIDE_READS)):
    assert set(_fns) == {r["id"] for r in VIEWS[_view]["reads"]}, f"{_view} reads and ReadSpecs differ"


def _number(fn, c, lm, *args):
    """fn's value rounded to 3 places; None if a landmark is missing or the result is not finite."""
    try:
        v = fn(c, lm, *args)
    except R.Missing:
        return None
    if v is None or math.isnan(v) or math.isinf(v):
        return None
    return round(float(v), 3)


def _smoothed(series):
    """(t, v) samples -> (t, centred running mean over SMOOTH_S): each sample's window holds the samples within
    SMOOTH_S / 2 of it, so fewer at the series' edges. A rep's worst is picked from these, not from single samples."""
    half = SMOOTH_S / 2 + 1e-9
    out = []
    for t, _ in series:
        w = [v for u, v in series if abs(u - t) <= half]
        out.append((t, round(statistics.fmean(w), 3)))
    return out


def _one(spec, fn, c, *args):
    """{"value" (on the hold mean), "worst" and "worst_t" (over the whole rep, from the 0.2 s running mean; worst_t
    is the centre of the winning window), "unit", "tag", "at"}. The first and last SMOOTH_S / 2 of the rep are not
    searched for the worst (their window would be one-sided, and the client stands there), unless nothing else is.
    A FORWARD_WORST read also gets "worst_back" and "worst_back_t": the signed minimum, found the same way."""
    rid = spec["id"]
    if rid in SIDE_STANDING_RELATIVE and c.moved:
        return {"value": None, "worst": None, "worst_t": None, "unit": spec["unit"], "tag": spec["tag"], "at": "bottom"}
    c.t = None
    value = _number(fn, c, c.b, *args)
    worst, worst_t = value, None
    back, back_t = None, None
    if rid == "bottom_tuck" and value is not None:
        worst_t = c.rep["hold"][0]
    elif rid not in REP_LEVEL:
        further = (lambda a, b: a > b) if rid in UNSIGNED | FORWARD_WORST else (lambda a, b: abs(a) > abs(b))
        worst = None
        h0, h1 = c.rep["hold"]
        series, tried = [], 0
        for t, lm in c.samples():
            if rid in HOLD_ONLY and not h0 <= t <= h1:
                continue
            tried += 1
            c.t = t
            v = _number(fn, c, lm, *args)
            if v is not None:
                series.append((t, v))
        c.t = None
        if tried and len(series) < COVERAGE * tried - 1e-9:
            value = None                                  # tracking was lost for too much of the rep: no read
            series = []
        smooth = _smoothed(series)
        lo, hi = c.rep["start"] + SMOOTH_S / 2 - 1e-9, c.rep["end"] - SMOOTH_S / 2 + 1e-9
        smooth = [(t, v) for t, v in smooth if lo <= t <= hi] or smooth
        for t, v in smooth:
            if worst is None or further(v, worst):
                worst, worst_t = v, t
        if value is not None and (worst is None or further(value, worst)):
            worst, worst_t = value, c.rep["hold"][0]     # the hold mean itself is the furthest
        if rid in FORWARD_WORST:
            for t, v in smooth:
                if back is None or v < back:
                    back, back_t = v, t
            if value is not None and (back is None or value < back):
                back, back_t = value, c.rep["hold"][0]
    out = {"value": value, "worst": worst, "worst_t": worst_t, "unit": spec["unit"], "tag": spec["tag"],
           "at": "set" if rid in SET_READS else "bottom"}
    if rid in FORWARD_WORST:
        out["worst_back"], out["worst_back_t"] = back, back_t
    return out


def _reads(view, fns, data, fit, found_reps, size, frame=None):
    out, cache = [], {}
    for rep in found_reps:
        c = Ctx(data, fit, rep, found_reps, size, overlap=(view == "side"), cache=cache, frame=frame)
        row = {}
        for spec in VIEWS[view]["reads"]:
            if spec["id"] == "load_over_midfoot" and not c.load_kg:
                continue
            fn = fns[spec["id"]]
            row[spec["id"]] = ({name: _one(spec, fn, c, s) for name, s in SIDES} if spec["per_side"]
                               else _one(spec, fn, c))
        out.append(row)
    return out


def reads_front(data, fit, found_reps, size, frame=None):
    """One {read_id: Read} per rep for a front-view set (per-side reads are {"left", "right"}).
    `frame`: the set's frame.FootFrame; None builds one (Ctx)."""
    return _reads("front", FRONT_READS, data, fit, found_reps, size, frame)


def reads_side(data, fit, found_reps, size, frame=None):
    """One {read_id: Read} per rep for a side-view set. `frame` as reads_front."""
    return _reads("side", SIDE_READS, data, fit, found_reps, size, frame)


def _stats(read_id, reads):
    vals = [r["value"] for r in reads if r["value"] is not None]
    ref = reads[0] if reads else {"unit": "", "tag": "measured"}
    out = {"mean": None, "worst": None, "worst_t": None, "worst_rep": None, "trend": None,
           "unit": ref["unit"], "tag": ref["tag"]}
    if vals:
        out["mean"] = round(statistics.fmean(vals), 3)
        out["trend"] = round(vals[-1] - vals[0], 3)
    seen = [(i, r) for i, r in enumerate(reads, 1) if r.get("worst") is not None]
    if seen:
        key = (lambda ir: ir[1]["worst"]) if read_id in UNSIGNED | FORWARD_WORST else (lambda ir: abs(ir[1]["worst"]))
        i, r = max(seen, key=key)
        out["worst"], out["worst_t"], out["worst_rep"] = r["worst"], r.get("worst_t"), i
    if read_id in FORWARD_WORST:
        out["worst_back"] = out["worst_back_t"] = out["worst_back_rep"] = None
        back = [(i, r) for i, r in enumerate(reads, 1) if r.get("worst_back") is not None]
        if back:
            i, r = min(back, key=lambda ir: ir[1]["worst_back"])
            out["worst_back"], out["worst_back_t"], out["worst_back_rep"] = r["worst_back"], r.get("worst_back_t"), i
    return out


def summarise(per_rep):
    """{read_id: {mean, worst, worst_t, worst_rep, trend, unit, tag}} (per side for per-side reads) over
    the reps' reads that are not None. mean and trend use the hold values (trend = last rep's minus the
    first's); worst = the rep's worst sample furthest from 0 (max for the unsigned 0..1 reads) over all
    reps, worst_t its time and worst_rep that rep's 1-based index. FORWARD_WORST reads also carry worst_back,
    worst_back_t and worst_back_rep: the lowest per-rep worst_back (the most backward)."""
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
              "pelvis_lateral_tilt": 4.0, "rib_lateral_tilt": 4.0, "rib_twist": 15.0, "hip_twist": 15.0,
              "lateral_shift": 4.0, "com_over_midfoot": 5.08, "rib_tilt": 8.0, "pelvis_tilt": 10.0}

# Copied from tools/anatomy-studio/lower/model.js PRESETS (Python does not read JS); keep in step.
STUDIO_PRESETS = {
    "Ideal":              {"pronation": 0.3, "gluteMed": 0,   "knee": 0,    "heel": 0.42, "big": 0.42, "little": 0.16, "lean": 0, "hipShift": 0, "hipDrop": 0, "pelvisTilt": 0,  "femurBias": 0,  "cave": 0},
    "Knees caving":       {"pronation": 0.35, "gluteMed": 0.5, "knee": -0.4, "heel": 0.28, "big": 0.40, "little": 0.32, "lean": 0, "hipShift": 0, "hipDrop": 0, "pelvisTilt": 12, "femurBias": 15, "cave": 0.7},
    "Knees shoved out":   {"pronation": 0,   "gluteMed": 0,   "knee": 0.8,  "heel": 0.45, "big": 0.30, "little": 0.25, "lean": 0, "hipShift": 0, "hipDrop": 0, "pelvisTilt": 0,  "femurBias": 0,  "cave": 0},
    "Weight on the toes": {"pronation": 0.2, "gluteMed": 0,   "knee": 0.1,  "heel": 0.08, "big": 0.55, "little": 0.37, "lean": -6, "hipShift": 0, "hipDrop": 0, "pelvisTilt": 0,  "femurBias": 0,  "cave": 0},
    "Weak glute medius":  {"pronation": 0.2, "gluteMed": 0.9, "knee": 0,    "heel": 0.40, "big": 0.40, "little": 0.20, "lean": 0, "hipShift": 0, "hipDrop": 0, "pelvisTilt": 0,  "femurBias": 0,  "cave": 0},
}

# Copied from tools/anatomy-studio/lower/model.js CAVE_ROWS (Python does not read JS); keep in step. Knees caving's
# cave amount (0..1, how far along the coach's chain the rep goes) and the six foot and knee sliders it sets:
# exact at a row, linear between.
CAVE_ROWS = [
    (0.0, {"knee": 0,    "pronation": 0.3,  "gluteMed": 0,   "heel": 0.42, "big": 0.42, "little": 0.16}),
    (0.3, {"knee": -0.2, "pronation": 0.05, "gluteMed": 0.3, "heel": 0.30, "big": 0.25, "little": 0.45}),
    (0.7, {"knee": -0.4, "pronation": 0.35, "gluteMed": 0.5, "heel": 0.28, "big": 0.40, "little": 0.32}),
    (1.0, {"knee": -0.5, "pronation": 0.9,  "gluteMed": 0.6, "heel": 0.25, "big": 0.55, "little": 0.10}),
]


def cave_sliders(cave):
    """The six foot and knee sliders for a cave amount, as the Studio's caveSliders: clamped to 0..1, exact at a
    CAVE_ROWS row, linear between."""
    c = max(0.0, min(1.0, float(cave or 0)))
    for k, row in CAVE_ROWS:
        if k == c:
            return dict(row)
    i = next(i for i, (k, _) in enumerate(CAVE_ROWS) if k > c)
    (k0, a), (k1, b) = CAVE_ROWS[i - 1], CAVE_ROWS[i]
    t = (c - k0) / (k1 - k0)
    return {k: a[k] + (b[k] - a[k]) * t for k in a}


def cave_from_knee(knee):
    """The cave amount whose knee slider is `knee`: CAVE_ROWS' knee column read backwards from the 0.3 row on (a
    caving pattern is at least the 0.3 row), linear between rows, clamped to 0.3..1.0."""
    rows = [(k, row["knee"]) for k, row in CAVE_ROWS if k >= 0.3]
    if knee >= rows[0][1]:
        return rows[0][0]
    for (c0, k0), (c1, k1) in zip(rows, rows[1:]):
        if knee >= k1:
            return c0 + (c1 - c0) * (knee - k0) / (k1 - k0)
    return rows[-1][0]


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


def _worst_abs(s, rid):
    """The largest |worst| of read `rid` (either side), or None when the read is absent or None."""
    v = _vals(s, rid, "worst")
    return max(map(abs, v)) if v else None


def _sc(x, start, full):
    """_scaled for a read that may be missing (None scores 0)."""
    return _scaled(x, start, full) if x is not None else 0.0


def _com_forward(s):
    com = _vals(s, "com_over_midfoot", "worst")
    return max(_sc(max(com) if com else None, 5.08, 10.16), 0.5 * _on_toes(s))


def _rib_tips(s):
    """Forward only (FAULT_SIGN): a rib cage that flares back is not this pattern."""
    v = _vals(s, "rib_tilt", "worst")
    return _sc(max(v) if v else None, 8.0, 20.0)


def _rib_flares(s):
    """Backward only (PATTERN_SIGN): rib_tilt's most backward extreme per rep, so a rep that tips forward and
    flares back at the bottom scores both patterns."""
    v = _vals(s, "rib_tilt", "worst_back")
    return _sc(-min(v) if v else None, PATTERN_THRESHOLDS[("Rib cage flares back", "rib_tilt")], 15.0)


def _pelvis_tucks(s):
    """bottom_tuck's worst only: pelvis_tilt is too sensitive to score on (see _pelvis_tilt); it stays a coach hint."""
    tuck = _vals(s, "bottom_tuck", "worst")
    return min(1.0, max(tuck)) if tuck else 0.0


def _pelvis_drops(s):
    return max(_sc(_worst_abs(s, "pelvis_lateral_tilt"), 4.0, 10.0), _sc(_worst_abs(s, "lateral_shift"), 4.0, 10.0))


def _rib_leans(s):
    return max(_sc(_worst_abs(s, "rib_lateral_tilt"), 4.0, 10.0), _sc(_worst_abs(s, "rib_twist"), 15.0, 30.0))


def _caving(s):
    v = _vals(s, "knee_vs_toe_line", "worst")
    return _scaled(-min(v), 1.5, 5.0) if v else 0.0


def _shoved(s):
    v = _vals(s, "knee_vs_toe_line", "worst")
    return _scaled(max(v), 3.0, 8.0) if v else 0.0


def _on_toes(s):
    """Heel lift only (the bell sits ahead of midfoot in every goblet squat, so the load is no evidence)."""
    heel = _vals(s, "heel_lift", "worst")
    return _scaled(max(heel), 1.0, 3.0) if heel else 0.0


# (pattern, fn(summary) -> 0..1); a rule whose reads are absent (the other view) or None scores 0. "Ideal" is
# not here: suggest.rank scores it 1 - the best of these, and caps the knee patterns under a flagged driver.
RULES = [("Centre of mass drifts forward", _com_forward), ("Rib cage tips forward", _rib_tips),
         ("Rib cage flares back", _rib_flares),
         ("Pelvis tucks at the bottom", _pelvis_tucks), ("Pelvis drops to one side", _pelvis_drops),
         ("Rib cage leans or turns", _rib_leans), ("Knees caving", _caving), ("Knees shoved out", _shoved)]

CUES = _CUES


def freeze_line(read_id, pattern=None):
    """The freeze line template for `read_id`: `pattern`'s (the headline pattern) first, then every pattern's in
    PATTERNS order; None when no pattern has one."""
    # The headline pattern's line wins; otherwise the first PATTERNS entry that owns a line for this read
    # wins, so rib_tilt under a non-rib headline takes the first pattern's wording.
    for p in ([pattern] if pattern in CUES else []) + PATTERNS:
        line = CUES[p]["freeze"].get(read_id)
        if line is not None:
            return line
    return None

STANDARD_LEG = reference_mod.STANDARD_LEG


def _ref():
    """The coach's shipped reference for this card, or None (the built-in figure). One seam, so the review doc and
    studio_settings agree on which Ideal they judge against, and tests can patch it."""
    return reference_mod.load(ID)


def _clamp(x, lo, hi):
    return max(lo, min(hi, x))


def studio_settings(pattern, summary, fit, load_kg):
    """Flat dict of the Studio's Lower settings that reproduce `pattern` for this client and set.

    Stance, toe-out, depth and load are the client's for every pattern. The measured knee line and trunk
    lean only set a fault pattern's `knee` / `lean` (to show the client's degree of it); "Ideal" keeps its
    preset's, so the Ideal does not mirror the client and the differences against it stay visible.
    `preset` is the pattern's name; the sliders start from its Studio preset (STUDIO_PRESET_OF).
    Knees caving maps the knee line to `cave` (cave_from_knee, the preset's 0.7 without a knee read) and sets the six
    foot and knee sliders from it (cave_sliders); its `pelvisTilt` is this clip's pelvis tilt read clamped to -10..20
    when the read's mean is at or above THRESHOLDS["pelvis_tilt"], else the preset's 12, and its `femurBias` is the
    preset's 15. The read is unsigned (a tuck can read like a forward tip), so below the card's threshold it is noise
    and the pattern's 12 stands; Part 3's merged session must sign the read before relying on it. Builder's call: the
    spec wants the pelvis tilt from the session's side clip, but this function sees only the clip's own summary, so a
    side clip uses its own read and a front clip uses 12; reading the session's other clip waits for Part 3's session
    model (one merged fit).
    "Pelvis tucks at the bottom" draws a pelvis tipped back (`pelvisTilt` -10). "Pelvis drops to one side" sets
    `hipDrop` from the pelvis lateral tilt read (mean |deg| / 10, clamped to 0..1), else 0.6.
    Every other pattern keeps its preset's `pelvisTilt`, `femurBias` and `cave`.
    Depth and a fault's lean are judged against the Ideal the Studio draws: the coach's reference when one ships
    (_ref), where `uDepthMax` is the client's hip drop as a fraction of the coach's bottom scaled to the client's leg
    (thigh + shank, else 0.491 of the height) and may pass 1.0 up to reference.D_MAX, and 1.0 (the coach's bottom,
    as idealDepth()) with no depth read; else the built-in figure, as before (0.85 with no depth read). A fault's
    `lean` is the client's trunk angle less the Ideal's lean at that depth, and with a reference a fault's `knee` is
    the client's knee line less the coach's at that depth (the Studio draws his line under every figure).
    suggest.suggest calls it twice: for "Ideal" (the figure the page draws) and for the suggested fault pattern."""
    out = {"uPosition": STUDIO["uPosition"], "preset": pattern}
    fault = pattern != "Ideal"
    out.update(STUDIO_PRESETS[STUDIO_PRESET_OF[pattern]])
    out["stance"] = fit.get("stance_half_m") or 0.12
    out["toeOut"] = fit.get("toe_out_deg") or 15
    ref = _ref()
    seg = fit.get("segments_m") or {}
    if seg.get("thigh") and seg.get("shank"):
        leg_m = seg["thigh"] + seg["shank"]
    elif ref:
        leg_m = 0.491 * (fit.get("height_m") or 1.78)     # no side clip: the standard leg share of the typed height
    else:
        leg_m = STANDARD_LEG                               # the built-in figure's own fallback, as before
    drop = _vals(summary, "hip_drop", "mean")
    if not drop:
        out["uDepthMax"] = 1.0 if ref else 0.85           # no depth read (a front clip): the Ideal's own bottom
    elif ref:
        # A fraction of the coach's own bottom, scaled to this client's leg; deeper than the coach reads past 1.0
        # and the curves carry on by linear extension up to D_MAX.
        out["uDepthMax"] = _clamp(drop[0] / (ref["coach_bottom"] * leg_m), 0.0, reference_mod.D_MAX)
    else:
        out["uDepthMax"] = _clamp(drop[0] / reference_mod.hip_drop_m(1.0, leg_m, None), 0.0, 1.0)
    knees = _vals(summary, "knee_vs_toe_line", "mean")
    if knees and fault:
        knee_cm = sum(knees) / len(knees)
        if ref:
            # The Studio already draws the coach's knee line under every figure, so the client's knee is measured
            # from it at the client's depth (cm, positive outside, as the read).
            height_cm = (fit.get("height_m") or 1.78) * 100
            knee_cm -= reference_mod.at(ref["curves"]["knee_line"], out["uDepthMax"]) * height_cm
        out["knee"] = _clamp(knee_cm / 5.0, -1.0, 1.0)
    if pattern == "Knees caving":
        # Rounded first, as the output is: the sliders are then exactly what the Studio's caveSliders gives for the
        # cave value the link carries.
        cave = round(cave_from_knee(out["knee"]), 3) if knees else STUDIO_PRESETS["Knees caving"]["cave"]
        out["cave"] = cave
        out.update(cave_sliders(cave))
        tilt = _vals(summary, "pelvis_tilt", "mean")
        out["pelvisTilt"] = _clamp(tilt[0], -10, 20) if tilt and tilt[0] >= THRESHOLDS["pelvis_tilt"] else 12
    elif pattern == "Pelvis tucks at the bottom":
        out["pelvisTilt"] = -10
    elif pattern == "Pelvis drops to one side":
        lat = _vals(summary, "pelvis_lateral_tilt", "mean")
        out["hipDrop"] = _clamp(abs(lat[0]) / 10.0, 0.0, 1.0) if lat else 0.6
    weight = fit.get("weight_kg")
    out["uLoad"] = min(0.6, load_kg / weight) if load_kg and weight else 0
    trunk = _vals(summary, "trunk_angle", "mean")
    if trunk and fault:
        out["lean"] = _clamp(trunk[0] - reference_mod.trunk_lean_deg(out["uDepthMax"], ref), -15, 25)
    keys = ("uPosition", "preset", "stance", "toeOut", "pronation", "gluteMed", "knee", "heel", "big", "little",
            "lean", "hipShift", "hipDrop", "pelvisTilt", "femurBias", "cave", "uDepthMax", "uLoad")
    return {k: (round(float(out[k]), 3) if k != "uPosition" and k != "preset" else out[k]) for k in keys}
