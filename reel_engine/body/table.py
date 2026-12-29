"""Table tests: the angle of one limb through a clip of a client lying down.

The straight leg raise, hip abduction and shoulder rotation cards (KIND "table") are read here from the
landmarks alone. Nothing in this module uses the client's fit or a scale: a lying client has no stance, and an
angle needs neither. It does need the frame's shape, because landmarks are normalised to the frame's width and
height separately and an angle taken between normalised points is only true in a square frame.

  series(data, card, read_id, side)   the read's angle per frame, in degrees
  smooth(values, fps)                 a centred running mean
  excursions(values)                  each rise and return in a series
  moving_side(data, card, read_id)    which limb did the test
  band_of(read, value)                the workbook band and layer for an angle
  review_table(data, size, card, stem)  the review document: reads, flags, coach notes, coverage and warnings
"""
import math
from collections import Counter
from statistics import mean, median

from .. import pose
from . import geometry as g, reads

MIN_RISE_DEG = 10.0           # a limb that moves less than this has not done the test
BASELINE_S = 0.5              # the resting angle is the median over this much of the start
SHOULDER_START_DEG = 15.0     # a shoulder test starts once the forearm is within this of straight up
# Past this the arm has left the shoulder test. The elbow is on the floor, so the floor stops the forearm at 90; the
# rest is for a tilted phone and the tracking. Well past it the hand hangs down, and the signed angle jumps at +-180.
SHOULDER_MAX_DEG = 110.0
REP_GAP_DEG = 20.0            # a best shoulder rep further than this past the next best is not trusted
MIN_REP_S = 1.0               # a shoulder rep is a slow drop; one that is over sooner is the arm being moved
# The elbow stays put on the floor, but its tracked point can slide down the forearm near the floor, and the angle at
# a shortened forearm runs well past the true one. Further than this share of the forearm's length from where the
# elbow was with the forearm straight up, the angle is not trusted.
ELBOW_DRIFT_SHARE = 0.5
RETURN_SHARE = 1 / 3          # an excursion ends once this share, or less, of its rise is left
COVERAGE = 0.75               # share of the clip's frames a read must be seen in to count
KNEE_BEND_DEG = 165.0         # a lifted knee under this at the top is bent
ROLL_DEG = 15.0               # a trunk line that tips more than this by the top has rolled
# The tested shoulder has lifted when it rises more than this share of the FOREARM's length (elbow to wrist, at
# rest). Not the upper arm's: the phone sits straight out from the elbow, so that bone points at the camera and
# has almost no length in the image.
SHOULDER_LIFT_SHARE = 0.10
IR_CHEAT = (70, 60)           # internal rotation at or over the first with external under the second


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
    """The leg (hip to ankle) against the trunk line (mid shoulders to mid hips): 0 when the leg lies along it,
    positive when it is lifted toward the ceiling, negative when it hangs below. The midpoints matter: shoulders
    are wider than hips, so a line down one side of the trunk leans in."""
    shoulders, hips = reads.mid(lm, "lShoulder", "rShoulder"), reads.mid(lm, "lHip", "rHip")
    hip, ankle = reads.pt(lm, c + "Hip"), reads.pt(lm, c + "Ankle")
    trunk, leg = (hips[0] - shoulders[0], hips[1] - shoulders[1]), (ankle[0] - hip[0], ankle[1] - hip[1])
    below = trunk[0] * leg[1] - trunk[1] * leg[0]       # y grows downward: with feet's sign, positive is the floor side
    return math.degrees(math.atan2(-below * feet, trunk[0] * leg[0] + trunk[1] * leg[1])) if feet else math.nan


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
    against the mid-shoulder to mid-hip trunk line, negative below it; shoulder_ir and shoulder_er: the
    forearm against straight up, positive toward the feet and toward the head. size: the frame's (w, h), when the
    pose data does not carry its width and height."""
    _check_read(card, read_id)
    return _angles(ANGLES[read_id], data, side, size)


def smooth(values, fps, seconds=0.2):
    """A centred running mean over `seconds`, of the values seen; a frame with no value keeps none."""
    half = max(1, round(seconds * fps)) // 2
    return [v if math.isnan(v) else mean(u for u in values[max(0, i - half):i + half + 1] if not math.isnan(u))
            for i, v in enumerate(values)]


def excursions(values, min_rise_deg=MIN_RISE_DEG, fps=pose.FPS, baseline=None):
    """Each rise of at least min_rise_deg and the return from it: [{"start", "peak", "end", "value"}], frame
    indices and the angle at the peak. The baseline, when not given, is the median of the first BASELINE_S of values
    seen.

    A rise is measured from the lowest point since the last excursion, never below the baseline, so a client who
    rests a little above where they began still gets every rep, and a move the other way does not count. An
    excursion ends when RETURN_SHARE of its rise above the baseline is left; one the clip cuts off before that is
    not counted."""
    seen = [(i, v) for i, v in enumerate(values) if not math.isnan(v)]
    if not seen:
        return []
    baseline = _resting([v for _, v in seen], fps) if baseline is None else baseline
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


def _stretches(angles, fps):
    """The parts of a clip in which a forearm is doing the shoulder test: [{"start", "values", "rest",
    "upright", "left"}], the first frame, the smoothed angles from there, the angle it started at, its frames with the
    forearm straight up and whether the arm then left the test.

    A stretch starts when the forearm is straight up, within SHOULDER_START_DEG, and ends when it goes past
    SHOULDER_MAX_DEG either way, so how the arm got into position, or a reset between the two directions, is not
    read. The angles past the limit are left out before smoothing, as a mean across the jump at straight down would
    make up angles in between."""
    kept = smooth([v if abs(v) <= SHOULDER_MAX_DEG else math.nan for v in angles], fps)
    spans, start = [], None
    for i, (v, k) in enumerate(zip(angles, kept)):
        if abs(v) > SHOULDER_MAX_DEG:
            if start is not None:
                spans.append((start, i, True))
            start = None
        elif start is None and abs(k) <= SHOULDER_START_DEG:
            start = i
    if start is not None:
        spans.append((start, len(kept), False))
    opening = max(1, round(BASELINE_S * fps))
    # a forearm that only passes through straight up is soon away from it: its start is the upright part alone
    return [{"start": a, "values": kept[a:b], "left": left,
             "upright": [i for i in range(a, b) if abs(kept[i]) <= SHOULDER_START_DEG],
             "rest": median(v for v in kept[a:min(b, a + opening)] if abs(v) <= SHOULDER_START_DEG)}
            for a, b, left in spans]


def _shoulder_reps(angles, fps):
    """A shoulder read's excursions. The card's two reads share an arm, so each counts only from straight up, its
    own way: an arm coming back up from the other one is not a rep. "upright" is its stretch's frames with the forearm
    straight up, where the arm is at rest."""
    out = []
    for s in _stretches(angles, fps):
        ways = [max(v, 0.0) for v in s["values"]]
        for e in excursions(ways, fps=fps, baseline=max(s["rest"], 0.0)):
            out.append({**{k: e[k] + s["start"] for k in ("start", "peak", "end")}, "value": e["value"], "upright": s["upright"]})
    return out


def _slow_reps(angles, fps):
    """The excursions slow enough to be reps, this way and the other way: ([...], [...])."""
    return tuple([e for e in _shoulder_reps(way, fps) if e["end"] - e["start"] >= MIN_REP_S * fps]
                 for way in (angles, [-v for v in angles]))


def _tested(reps, others):
    """A direction's reps, or none when each one is next to a rep the other way at least twice as far. That is the arm
    resting a little past straight up between the other direction's reps, not this one being tested."""
    order = sorted([(e["peak"], e["value"], True) for e in reps] + [(e["peak"], e["value"], False) for e in others])
    for i, (_, value, ours) in enumerate(order):
        beside = order[max(0, i - 1):i] + order[i + 1:i + 2]
        if ours and not any(v >= 2 * value for _, v, same in beside if not same):
            return reps
    return []


def _drop_from_upright(angles, fps):
    """How far a forearm dropped, either way, from straight up; 0 when it never was, as the resting arm is not."""
    return max((abs(v - s["rest"]) for s in _stretches(angles, fps) for v in s["values"] if not math.isnan(v)), default=0.0)


def _drop_toward(stretch):
    """How far a forearm dropped in a stretch, the way its angles count as positive: from where it started, as an arm
    that rests a little off straight up is not a drop, and only past straight up."""
    return max(v for v in stretch["values"] if not math.isnan(v)) - max(stretch["rest"], 0)


def _never_upright(data, size, card, missed):
    """Whether neither forearm of a shoulder clip was ever straight up, so no read of it can be trusted, and an arm
    moved or all the card needs was in view, as otherwise the tested arm may only be hidden."""
    fps, first = data["fps"], card.READS[0]["id"]
    if first not in FEET_READS:
        return False
    arms = [series(data, card, first, s, size=size) for s in ("left", "right")]
    if any(_stretches(a, fps) for a in arms):
        return False
    return not missed or any(_range(a, fps) >= MIN_RISE_DEG for a in arms)


# How far a limb moved, per read: the angle to follow and the measure of its travel. The leg raise is the angle
# between the two legs, the same number for either one, so each leg is followed against the floor line instead.
TRAVEL = {"slr": (_leg_travel, _range), "hip_abduction": (_hip_abduction, _range),
          "shoulder_ir": (_forearm_toward_feet, _drop_from_upright),
          "shoulder_er": (_forearm_toward_head, _drop_from_upright)}


def moving_side(data, card, read_id, size=None):
    """The side whose limb did the test, "left" or "right": the one that moved further. For a shoulder read only a
    forearm that was straight up counts, and the one with more whole reps comes first, as the other hand may pass
    straight up when it moves. None when neither moved MIN_RISE_DEG."""
    _check_read(card, read_id)
    angle, travel = TRAVEL[read_id]
    angles, fps = {side: _angles(angle, data, side, size) for side in ("left", "right")}, data["fps"]
    moved = {side: travel(a, fps) for side, a in angles.items()}
    reps = {side: 0 for side in angles}
    if read_id in FEET_READS:
        reps = {side: sum(map(len, _slow_reps(a, fps))) for side, a in angles.items()}
    side = max(moved, key=lambda s: (reps[s], moved[s]))
    return side if moved[side] >= MIN_RISE_DEG else None


def band_of(read, value):
    """(band, layer) for an angle: the last of the read's bands that starts at or below it."""
    return next((band, layer) for low, band, layer in reversed(read["bands"]) if value >= low)


# The landmarks a read cannot do without, as joints on the tested side ("Ankle") or by full name ("lHip").
NEEDS = {"slr": ("Ankle", "lHip", "rHip"),
         "hip_abduction": ("Ankle", "lHip", "rHip", "lShoulder", "rShoulder"),
         "shoulder_ir": ("Elbow", "Wrist"), "shoulder_er": ("Elbow", "Wrist")}

# The shoulder reads also need to know which way the feet point (_feet_direction): one hip and one shoulder,
# whichever is seen, as the far ones are often hidden.
FEET_READS = ("shoulder_ir", "shoulder_er")
UNFINISHED = "The {} did not start and finish at rest; film the whole rep"
START_UPRIGHT = "Start with the forearm pointing straight up, then film the whole test."
# Reads that need both limbs seen before either is trusted: the trunk is hip abduction's reference, so when it
# tips the still leg's angle moves too, and with the lifting leg hidden the still one would pass for it.
BOTH_LIMBS = ("hip_abduction",)


def _needs(read_id, c):
    """The landmarks a read needs with the limb on side c ("l" or "r")."""
    return [n if n[0] in "lr" else c + n for n in NEEDS[read_id]]


def _least_seen(frames, values, read_id, side):
    """The landmark missing from most of the frames that have no value. Where a leg raise has all it needs and
    still no value, the resting ankle is what it lacked: the floor line could not stand in for it."""
    c, other = ("l", "r") if side == "left" else ("r", "l")
    needs = _needs(read_id, c)
    missed = Counter()
    for lm, v in zip(frames, values):
        if math.isnan(v):
            missed.update([n for n in needs if lm.get(n, (0, 0, 0))[2] <= g.VISIBLE] or [other + "Ankle"])
    return missed.most_common(1)[0][0]


def _unseen(frames, card):
    """Every landmark the card needs, on either side, that was seen in under COVERAGE of the frames."""
    needs = dict.fromkeys(n for r in card.READS for c in "lr" for n in _needs(r["id"], c))
    return [n for n in needs if len(_seen(frames, n)) < COVERAGE * len(frames)]


def _either_seen(frames, joint):
    """The share of the frames that show the left or the right joint ("Hip")."""
    seen = [any(lm.get(c + joint, (0, 0, 0))[2] > g.VISIBLE for c in "lr") for lm in frames]
    return sum(seen) / len(seen) if seen else 0.0


def _coverage_warning(what, card):
    return f"{what} three quarters of the clip; film the whole body from the {next(iter(card.FILM))}"


def _not_seen(name):
    """A landmark ("lAnkle") put in plain words, as the coach reads the warning beside a client."""
    return f"{'left' if name[0] == 'l' else 'right'} {name[1:].lower()} was seen in under"


def _seen(frames, *names):
    """The named landmarks in each frame that has them all."""
    return [[lm[n] for n in names] for lm in frames if all(lm.get(n, (0, 0, 0))[2] > g.VISIBLE for n in names)]


def _knee_bend(frames, top, c, fps):
    angle = g.angle_deg(*(reads.pt(frames[top["peak"]], c + joint) for joint in ("Hip", "Knee", "Ankle")))
    if angle < KNEE_BEND_DEG:
        bend = round(180 - angle)
        return {"id": "knee_bend", "value": bend, "note": f"The knee bent about {bend} degrees at the top"}


TRUNK = ("lShoulder", "rShoulder", "lHip", "rHip")


def _trunk(points):
    """The trunk line hip abduction is read against, as a vector: mid shoulders to mid hips."""
    shoulders, hips = g.midpoint(*points[:2]), g.midpoint(*points[2:])
    return hips[0] - shoulders[0], hips[1] - shoulders[1]


def _hip_roll(frames, top, c, fps):
    start = _trunk(_seen(frames, *TRUNK)[0])
    roll = g.angle_deg(start, (0, 0), _trunk([reads.pt(frames[top["peak"]], n) for n in TRUNK]))
    if roll > ROLL_DEG:
        return {"id": "hip_roll", "value": round(roll),
                "note": f"The hips rolled back about {roll:.0f} degrees at the top"}


def _arm_at_rest(frames, top, c):
    """The tested elbow (x, y) and the forearm's length with the forearm straight up, in the rep's own stretch."""
    seen = _seen([frames[i] for i in top["upright"]], c + "Elbow", c + "Wrist")
    return tuple(median(e[k] for e, _ in seen) for k in (0, 1)), median(math.dist(e[:2], w[:2]) for e, w in seen)


def _elbow_lost(frames, top, c, fps):
    """Whether the elbow was tracked too far from its place around the top of a rep for the angle to be trusted."""
    elbow, forearm = _arm_at_rest(frames, top, c)
    near = round(BASELINE_S * fps / 2)
    seen = _seen(frames[max(0, top["peak"] - near):top["peak"] + near + 1], c + "Elbow")
    return math.dist(elbow, [median(e[k] for e, in seen) for k in (0, 1)]) > ELBOW_DRIFT_SHARE * forearm


def _shoulder_lift(frames, top, c, fps):
    up = reads.pt(frames[top["peak"]], c + "Shoulder")[1]
    seen = _seen([frames[i] for i in top["upright"]], c + "Shoulder")
    if not seen:
        return None
    rest, (_, forearm) = median(p[1] for p, in seen), _arm_at_rest(frames, top, c)
    if rest - up > SHOULDER_LIFT_SHARE * forearm:                           # y grows downward
        return {"id": "shoulder_lift", "value": round((rest - up) / forearm, 2),
                "note": "The shoulder lifted off the floor at the top"}


# What can spoil a read, looked for at its peak: (frames in pixels, its top excursion, "l" or "r", fps) ->
# a flag or None.
FLAGS = {"slr": _knee_bend, "hip_abduction": _hip_roll, "shoulder_ir": _shoulder_lift, "shoulder_er": _shoulder_lift}


def _flag(read_id, frames, top, c, fps):
    """What spoilt a read at its top excursion, or None; one whose landmarks are hidden there is not raised."""
    try:
        return FLAGS[read_id](frames, top, c, fps)
    except reads.Missing:
        return None


def _flags(frames, ex, side, fps):
    """Each flag once, from the first read that shows it. ex: {read id: its excursions}."""
    out = {}
    for read_id, found in ex.items():
        flag = _flag(read_id, frames, _top(found), side[0], fps) if found else None
        if flag:
            out.setdefault(flag["id"], flag)
    return list(out.values())


def _coach_notes(card, found):
    value = {r["id"]: r["value"] for r in found}
    ir, er = value.get("shoulder_ir"), value.get("shoulder_er")
    if ir is not None and er is not None and ir >= IR_CHEAT[0] and er < IR_CHEAT[1]:
        return [card.COACH_NOTES["ir_cheat"]]
    return []


def _shown(value):
    """An angle as the review gives it: whole degrees, and 0 for a leg that never came up to the trunk line."""
    return max(0, round(value))


def _read_doc(read, ex):
    """One read of the review from its excursions; no value without one. The band is the shown whole degree's, so
    the number and the band never disagree."""
    top = _top(ex)
    value = _shown(top["value"]) if top else None
    band, layer = band_of(read, value) if top else (None, None)
    return {"id": read["id"], "label": read["label"], "client_label": read["client_label"], "unit": "deg",
            "value": value, "about": True, "goal": read["goal"], "band": band, "layer": layer,
            "peak_frame": top["peak"] if top else None, "excursions": [_shown(e["value"]) for e in ex]}


def _coverage(values):
    return sum(not math.isnan(v) for v in values) / len(values) if values else 0.0


def _top(ex):
    return max(ex, key=lambda e: e["value"], default=None)


def _shoulder_read(read, frames, angles, side, fps):
    """A shoulder read's (excursions, warning): no excursions when they cannot be trusted, and why. The furthest rep
    is the one judged, as a smaller one would hide it."""
    label, no_number = read["client_label"], "so there is no number"
    slow, others = _slow_reps(angles, fps)
    ex = _tested(slow, others)
    if ex:
        top, second = _top(ex), sorted(e["value"] for e in ex)[-2:][0]
        if _elbow_lost(frames, top, side[0], fps):
            return [], (f"The elbow moved, or the camera lost it, on {label}, {no_number}; "
                        "film that way again or use your own read")
        if _shown(top["value"]) >= read["goal"] and _flag(read["id"], frames, top, side[0], fps):
            return [], f"The shoulder lifted off the floor on {label}, {no_number}; keep it down and film that way again"
        if top["value"] - second > REP_GAP_DEG:
            return [], f"One {label} rep went much further than the others, {no_number}; film that way again"
        return ex, None
    if _shoulder_reps(angles, fps):
        return [], f"No slow {label} rep was found in the clip"
    dropped = [s for s in _stretches(angles, fps) if _drop_toward(s) >= MIN_RISE_DEG]
    if not dropped:
        return [], f"No {label} movement was found in the clip"
    if any(s["left"] for s in dropped):
        return [], (f"The forearm went past the floor on {label}, {no_number}; "
                    "keep the elbow in place and film that way again")
    return [], UNFINISHED.format("arm")


def _leg_read(read, frames, angles, side, fps):
    """A leg read's (excursions, warning), as _shoulder_read's."""
    ex = excursions(smooth(angles, fps), fps=fps)
    return ex, None if ex else UNFINISHED.format("leg")


def review_table(data, size, card, stem):
    """The review of one table test clip from its landmarks alone. size: the frame's (w, h).

    The side is the limb that moved on the card's first read, and every read is taken on it. A read with no
    movement or no whole rep, a shoulder read whose reps cannot be trusted (_shoulder_read), a shoulder clip whose
    forearm is never straight up, or a clip that saw too little of the body (COVERAGE), has no value and a warning
    says why. The coverage is the worse seen limb's when both had to be seen: with no side, as a hidden limb looks
    still, and for a read in BOTH_LIMBS, which has no side either when the other limb was hidden. review.review_pose
    has already refused a clip with no body."""
    fps, first = data["fps"], card.READS[0]["id"]
    frames = _pixel_frames(data, size)
    side = moving_side(data, card, first, size=size)
    limbs = ("left", "right") if side is None or first in BOTH_LIMBS else (side,)
    angles = {s: series(data, card, first, s, size=size) for s in limbs}
    share = {s: _coverage(angles[s]) for s in limbs}
    pairs = {j: _either_seen(frames, j) for j in ("Hip", "Shoulder")} if first in FEET_READS else {}
    coverage = min([*share.values(), *pairs.values()])
    hidden = [s for s in limbs if share[s] < COVERAGE]
    lost = _unseen(frames, card) if side is None else [_least_seen(frames, angles[s], first, s) for s in hidden]
    missed = [_not_seen(n) for n in dict.fromkeys(lost)]
    missed += [f"neither {j.lower()} was seen in" for j, seen in pairs.items() if frames and seen < COVERAGE]
    warnings, ex = [_coverage_warning(m, card) for m in missed], {r["id"]: [] for r in card.READS}
    if side is None:
        warnings.append(START_UPRIGHT if _never_upright(data, size, card, missed)
                        else f"No {card.NAME} movement was found in the clip")
    elif coverage < COVERAGE:
        side = side if set(hidden) <= {side} else None
    else:
        for r in card.READS:
            values = series(data, card, r["id"], side, size=size)
            ex[r["id"]], why = (_shoulder_read if r["id"] in FEET_READS else _leg_read)(r, frames, values, side, fps)
            if why:
                warnings.append(why)
    found = [_read_doc(r, ex[r["id"]]) for r in card.READS]
    return {"schema": 1, "kind": "table", "video": stem, "exercise": card.ID, "test": card.ID, "side": side,
            "fps": fps, "duration": len(frames) / fps, "size": list(size), "reads": found,
            "flags": _flags(frames, ex, side, fps), "coach_notes": _coach_notes(card, found),
            "coverage": coverage, "warnings": warnings,
            "thresholds": {r["id"]: [list(b) for b in r["bands"]] for r in card.READS}}
