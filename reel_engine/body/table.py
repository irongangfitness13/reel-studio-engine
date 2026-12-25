"""Table tests: the angle of one limb through a clip of a client lying down.

The straight leg raise, hip abduction and shoulder rotation cards (KIND "table") are read here from the
landmarks alone. Nothing in this module uses the client's fit or a scale: a lying client has no stance, and an
angle needs neither. It does need the frame's shape, because landmarks are normalised to the frame's width and
height separately and an angle taken between normalised points is only true in a square frame.

  series(data, card, read_id, side)   the read's angle per frame, in degrees
  smooth(values, fps)                 a centred running mean
  excursions(values)                  each rise and return in a series
  moving_side(data, card, read_id)    which limb did the test
"""
import math
from statistics import mean, median

from .. import pose
from . import geometry as g, reads

MIN_RISE_DEG = 10.0           # a limb that moves less than this has not done the test
BASELINE_S = 0.5              # the resting angle is the median over this much of the start
UPRIGHT_DEG = 45.0            # the tested forearm starts within this of straight up
WRAP_DEG = 150.0              # past this the forearm hangs straight down, where its signed angle jumps between +-180
RETURN_SHARE = 1 / 3          # an excursion ends once this share, or less, of its rise is left


def _pixel_frames(data, size):
    """The clip's frames with landmarks in pixels, {name: (x, y, visibility)}; {} where no body was found.
    size: the frame's (w, h), else the pose data's own width and height."""
    w, h = size or (data.get("width"), data.get("height"))
    if not w or not h:
        raise ValueError("table angles need the frame size: pass size, or width and height in the pose data")
    return [{k: g.px(q, w, h) + (q[2],) for k, q in (fr or {}).items() if q} for fr in data["frames"]]


def _feet_direction(frames):
    """Which way the feet point in the image: +1 right, -1 left, None when it cannot be told. One answer for the
    clip, from whichever hips and shoulders are seen, as the far ones are often hidden."""
    gaps = []
    for lm in frames:
        hips, shoulders = ([lm[c + joint][0] for c in "lr" if lm.get(c + joint, (0, 0, 0))[2] > g.VISIBLE]
                           for joint in ("Hip", "Shoulder"))
        if hips and shoulders:
            gaps.append(mean(hips) - mean(shoulders))
    gap = median(gaps) if gaps else 0
    return math.copysign(1, gap) if gap else None


def _leg_off_floor(lm, c, feet):
    """The leg on side c ("l" or "r") against the floor line, which runs from the hips toward the feet."""
    ankle, hips = reads.pt(lm, c + "Ankle"), reads.mid(lm, "lHip", "rHip")
    return g.angle_deg((hips[0] + feet, hips[1]), hips, ankle) if feet else math.nan


def _leg_raise(lm, c, feet):
    """The lifted leg against the resting one, or against the floor line when the resting ankle is not seen."""
    ankle, hips = reads.pt(lm, c + "Ankle"), reads.mid(lm, "lHip", "rHip")
    try:
        resting = reads.pt(lm, ("r" if c == "l" else "l") + "Ankle")
    except reads.Missing:
        return _leg_off_floor(lm, c, feet)
    return g.angle_deg(resting, hips, ankle)


def _hip_abduction(lm, c, feet):
    """The leg (hip to ankle) against the trunk line (mid shoulders to mid hips): 0 when the leg lies along it.
    The midpoints matter: shoulders are wider than hips, so a line down one side of the trunk leans in."""
    shoulders, hips = reads.mid(lm, "lShoulder", "rShoulder"), reads.mid(lm, "lHip", "rHip")
    hip, ankle = reads.pt(lm, c + "Hip"), reads.pt(lm, c + "Ankle")
    along_trunk = (hip[0] + hips[0] - shoulders[0], hip[1] + hips[1] - shoulders[1])
    return g.angle_deg(along_trunk, hip, ankle)


def _forearm_toward_feet(lm, c, feet):
    """The forearm against straight up: positive toward the feet, negative toward the head."""
    elbow, wrist = reads.pt(lm, c + "Elbow"), reads.pt(lm, c + "Wrist")
    return math.degrees(math.atan2((wrist[0] - elbow[0]) * feet, elbow[1] - wrist[1])) if feet else math.nan


def _forearm_toward_head(lm, c, feet):
    return -_forearm_toward_feet(lm, c, feet)


ANGLES = {"slr": _leg_raise, "hip_abduction": _hip_abduction,
          "shoulder_ir": _forearm_toward_feet, "shoulder_er": _forearm_toward_head}


def _angles(angle, data, side, size):
    frames = _pixel_frames(data, size)
    feet = _feet_direction(frames)
    out = []
    for lm in frames:
        try:
            out.append(angle(lm, side[0], feet))
        except reads.Missing:
            out.append(math.nan)
    return out


def _resting(seen, fps):
    """The resting angle: the median over the first BASELINE_S of the values seen."""
    return median(seen[:max(1, round(BASELINE_S * fps))])


def _check_read(card, read_id):
    if read_id not in [r["id"] for r in card.READS]:
        raise ValueError(f"{card.ID} has no read {read_id!r}")


def series(data, card, read_id, side, size=None):
    """The read's angle in degrees per frame for the limb on `side` ("left" or "right"), nan where a landmark it
    needs is not seen. slr: the lifted leg against the resting one (or the floor line); hip_abduction: the leg
    against the mid-shoulder to mid-hip trunk line; shoulder_ir and shoulder_er: the forearm against straight up,
    positive toward the feet and toward the head. size: the frame's (w, h), when the pose data does not carry its
    width and height."""
    _check_read(card, read_id)
    return _angles(ANGLES[read_id], data, side, size)


def smooth(values, fps, seconds=0.2):
    """A centred running mean over `seconds`, of the values seen; a frame with no value keeps none."""
    half = max(1, round(seconds * fps)) // 2
    return [v if math.isnan(v) else mean(u for u in values[max(0, i - half):i + half + 1] if not math.isnan(u))
            for i, v in enumerate(values)]


def excursions(values, min_rise_deg=MIN_RISE_DEG, fps=pose.FPS):
    """Each rise of at least min_rise_deg and the return from it: [{"start", "peak", "end", "value"}], frame
    indices and the angle at the peak. The baseline is the median of the first BASELINE_S of values seen.

    A rise is measured from the lowest point since the last excursion, never below the baseline, so a client who
    rests a little above where they began still gets every rep, and a move the other way does not count. An
    excursion ends when RETURN_SHARE of its rise above the baseline is left; one the clip cuts off before that is
    not counted."""
    seen = [(i, v) for i, v in enumerate(values) if not math.isnan(v)]
    if not seen:
        return []
    baseline = _resting([v for _, v in seen], fps)
    out, low, start, peak = [], math.inf, None, None      # peak: (frame, value) while a rise is open
    for i, v in seen:
        if peak is None:
            if max(v, baseline) <= low:
                low, start = max(v, baseline), i
            elif v - low >= min_rise_deg:
                peak = (i, v)
        elif v > peak[1]:
            peak = (i, v)
        elif v - baseline <= RETURN_SHARE * (peak[1] - baseline):
            out.append({"start": start, "peak": peak[0], "end": i, "value": peak[1]})
            low, start, peak = max(v, baseline), i, None
    return out


def _leg_travel(lm, c, feet):
    """A leg against the floor line, for how far it moved: that is the same whichever way the line points, so it
    does not need to know where the feet are."""
    return _leg_off_floor(lm, c, feet or 1)


def _range(angles, fps):
    """How far the angle moved in all. Smoothed first, so one stray frame is not a movement."""
    seen = [v for v in smooth(angles, fps) if not math.isnan(v)]
    return max(seen) - min(seen) if seen else 0.0


def _drop_from_upright(angles, fps):
    """How far a forearm dropped, either way, from where it started; 0 when it did not start near straight up, as
    the resting arm does not. That arm's hand moves from the ribs to the other shoulder partway through the clip."""
    seen = [abs(v) for v in angles if not math.isnan(v)]
    if not seen or _resting(seen, fps) > UPRIGHT_DEG:
        return 0.0
    kept = [v for v in smooth([v if abs(v) <= WRAP_DEG else math.nan for v in angles], fps) if not math.isnan(v)]
    baseline = _resting(kept, fps)
    return max(abs(v - baseline) for v in kept)


# How far a limb moved, per read: the angle to follow and the measure of its travel. The leg raise is the angle
# between the two legs, the same number for either one, so each leg is followed against the floor line instead.
TRAVEL = {"slr": (_leg_travel, _range), "hip_abduction": (_hip_abduction, _range),
          "shoulder_ir": (_forearm_toward_feet, _drop_from_upright),
          "shoulder_er": (_forearm_toward_head, _drop_from_upright)}


def moving_side(data, card, read_id, size=None):
    """The side whose limb did the test, "left" or "right": the one that moved further. For a shoulder read only
    a forearm that starts near straight up counts. None when neither moved MIN_RISE_DEG."""
    _check_read(card, read_id)
    angle, travel = TRAVEL[read_id]
    moved = {side: travel(_angles(angle, data, side, size), data["fps"]) for side in ("left", "right")}
    side = max(moved, key=moved.get)
    return side if moved[side] >= MIN_RISE_DEG else None
