"""Synthetic table test pose data: a lying figure, in the shape pose.analyze returns.

A 2D stick figure in metres in the image plane, lying along the image x axis on a floor line at FLOOR of the
frame height, projected orthographically into normalised frame coordinates (x right, y DOWN, 0..1), visibility
1.0, z 0.0. The data carries the frame's width and height, which a reader needs to turn normalised points back
into true angles. Proportions are tests/body/synth.py's, in units of the height.

The figure is posed around the hips: +along runs toward the feet, +up toward the ceiling. Which way the feet
point in the image follows from the camera: on the subject's left with the subject on the back, the feet are
image-left; in front of a subject lying on the right side (left leg on top), image-right; the other side mirrors.

Every clip opens with REST_S lying still, then each rep is 2 s up, 1 s hold, 2 s down, 1 s rest, linear in angle.
"""
import math

from reel_engine import pose

from .synth import FORE, HIP_LM_HALF, SHANK, SHOULDER_HALF, THIGH, TORSO, UPPER

HEIGHT_M = 1.78
FLOOR = 0.8                   # the floor line, as a share of the frame height
BODY_SHARE = 0.75             # the figure's height, as a share of the frame width
HEAD = 0.09                   # shoulders to ears, in H
UP_S, HOLD_S, DOWN_S, REST_S = 2.0, 1.0, 2.0, 1.0
SIZE = (1920, 1080)
# forearm_drop's other hand: that forearm runs mostly along the camera's line, so it looks short, and it turns
# from here to here, in degrees from straight up toward the head.
OTHER_FORE, OTHER_SWEEP = 0.04, (175, 90)
# The landmarks no table read uses sit on the joint they belong to.
JOINT_OF = {"Ear": "Head", "Pinky": "Wrist", "Index": "Wrist", "Thumb": "Wrist", "Heel": "Ankle", "Foot": "Ankle"}


def _rest(fps):
    return [0.0] * round(REST_S * fps)


def _rep(fps):
    """One rep's phase per frame: 0 at rest, 1 at the peak."""
    up, down = round(UP_S * fps), round(DOWN_S * fps)
    return ([(i + 1) / up for i in range(up)] + [1.0] * round(HOLD_S * fps)
            + [1 - (i + 1) / down for i in range(down)] + _rest(fps))


def _step(origin, length, deg):
    """The point `length` (in H) from origin, deg above the direction of the feet."""
    a = math.radians(deg)
    return origin[0] + length * math.cos(a), origin[1] + length * math.sin(a)


def _feet(side, left):
    """The image direction of the feet (+1 right, -1 left), given the one for side "left"."""
    if side not in ("left", "right"):
        raise ValueError("side must be 'left' or 'right'")
    return left if side == "left" else -left


def _frame(joints, feet, size):
    """{"lHip": (along, up) in H, ...} with one "Head" -> a frame of every landmark in pose.KEEP."""
    W, Hpx = size
    px_per_m = BODY_SHARE * W / HEIGHT_M
    out = {}
    for name in pose.KEEP:
        joint = "Head" if name == "nose" else JOINT_OF.get(name[1:], name[1:])
        along, up = joints["Head" if joint == "Head" else name[0] + joint]
        out[name] = (0.5 + feet * along * HEIGHT_M * px_per_m / W, FLOOR - up * HEIGHT_M * px_per_m / Hpx, 1.0, 0.0)
    return out


def _data(frames, fps, size):
    return {"fps": fps, "start": 0, "width": size[0], "height": size[1], "frames": frames}


def _flat():
    """Lying flat, both sides at the same image points, legs straight on the floor line, arms by the sides."""
    joints = {"Head": (-TORSO - HEAD, 0.0)}
    for c in "lr":
        joints.update({c + "Hip": (0.0, 0.0), c + "Knee": (THIGH, 0.0), c + "Ankle": (THIGH + SHANK, 0.0),
                       c + "Shoulder": (-TORSO, 0.0), c + "Elbow": (-TORSO + UPPER, 0.0),
                       c + "Wrist": (-TORSO + UPPER + FORE, 0.0)})
    return joints


def leg_raise(peak_deg, side="left", reps=3, fps=15, knee_bend_deg=0.0, size=SIZE):
    """On the back, seen from `side`: that leg rises from the floor line until its hip-to-ankle line is at
    peak_deg, and comes back, `reps` times. knee_bend_deg bends that knee at the peak (scaled with the rise);
    the hip-to-ankle line still reaches peak_deg."""
    feet, c = _feet(side, -1), side[0]
    frames = []
    for p in _rest(fps) + _rep(fps) * reps:
        bend = math.radians(knee_bend_deg * p)
        # the thigh runs steeper than the hip-to-ankle line by this much, so the bent leg's ankle stays on it
        above = math.degrees(math.atan2(SHANK * math.sin(bend), THIGH + SHANK * math.cos(bend)))
        joints = _flat()
        joints[c + "Knee"] = _step((0.0, 0.0), THIGH, peak_deg * p + above)
        joints[c + "Ankle"] = _step(joints[c + "Knee"], SHANK, peak_deg * p + above - knee_bend_deg * p)
        frames.append(_frame(joints, feet, size))
    return _data(frames, fps, size)


def side_leg_lift(peak_deg, side="left", reps=3, fps=15, roll_deg=0.0, rest_deg=0.0):
    """Side lying, seen from the front: the top leg (`side`) lifts to peak_deg away from the trunk line and comes
    back, `reps` times. The bottom hip and knee are bent to right angles, so that thigh points at the camera and
    the shank runs level. The shoulders are wider apart than the hips, about a level trunk line (mid shoulders to
    mid hips). roll_deg tips that line (the shoulders rise about the mid hips) at the peak, scaled with the lift;
    the leg's angle to the tipped line still reaches peak_deg. rest_deg: how far below the trunk line, toward the
    floor, the top leg hangs at rest."""
    feet, top = _feet(side, 1), side[0]
    bottom = "r" if top == "l" else "l"
    frames = []
    for p in _rest(fps) + _rep(fps) * reps:
        roll, lift = roll_deg * p, (peak_deg + rest_deg) * p - rest_deg
        mid_hips = (0.0, SHOULDER_HALF)                    # the bottom shoulder rests on the floor line
        mid_shoulders = _step(mid_hips, TORSO, 180 - roll)
        joints = {"Head": _step(mid_hips, TORSO + HEAD, 180 - roll)}
        for c, s in ((top, 1), (bottom, -1)):
            joints[c + "Hip"] = (0.0, SHOULDER_HALF + s * HIP_LM_HALF)
            shoulder = joints[c + "Shoulder"] = _step(mid_shoulders, s * SHOULDER_HALF, 90 - roll)
            joints[c + "Elbow"] = _step(shoulder, UPPER, -roll)
            joints[c + "Wrist"] = _step(joints[c + "Elbow"], FORE, -roll)
        joints[bottom + "Knee"] = joints[bottom + "Hip"]
        joints[bottom + "Ankle"] = _step(joints[bottom + "Hip"], SHANK, 0)
        joints[top + "Knee"] = _step(joints[top + "Hip"], THIGH, lift - roll)
        joints[top + "Ankle"] = _step(joints[top + "Knee"], SHANK, lift - roll)
        frames.append(_frame(joints, feet, SIZE))
    return _data(frames, fps, SIZE)


def forearm_drop(ir_deg, er_deg, side="left", fps=15, shoulder_lift=0.0, other_hand_moves=False,
                 start_deg=0.0):
    """On the back with the knees bent, seen from straight out from the `side` elbow, so the upper arm points at
    the camera and the elbow covers the shoulder. The forearm starts vertical, drops toward the feet to ir_deg and
    back three times, then toward the head to er_deg and back three times; None skips that half. shoulder_lift
    raises that shoulder by this share of the upper-arm length at the peaks, scaled with the drop.
    other_hand_moves: the other hand starts on the ribs, its wrist just below that elbow in the image, and over
    the clip's middle second moves to the front of the tested shoulder, sweeping that forearm OTHER_SWEEP degrees; without it that arm lies still
    by the side.
    start_deg: the clip starts with the forearm already dropped this far toward the feet (negative: toward the
    head) for REST_S, and it comes up straight before the first rep."""
    feet, c = _feet(side, -1), side[0]
    down = round(DOWN_S * fps)
    drops = [(0.0, p) for p in _rest(fps)]
    if start_deg:
        drops = [(start_deg, 1.0)] * len(drops) + [(start_deg, 1 - (i + 1) / down) for i in range(down)]
    drops += [(ir_deg, p) for p in _rep(fps) * 3] if ir_deg is not None else []
    drops += [(-er_deg, p) for p in _rep(fps) * 3] if er_deg is not None else []
    knee_up = math.sqrt(SHANK ** 2 - (THIGH / 2) ** 2)
    other = "r" if c == "l" else "l"
    frames = []
    for i, (toward_feet, p) in enumerate(drops):
        joints = _flat()
        for k in "lr":
            joints[k + "Knee"], joints[k + "Ankle"] = (THIGH / 2, knee_up), (THIGH, 0.0)
        joints[c + "Shoulder"] = (-TORSO, shoulder_lift * UPPER * p)
        joints[c + "Elbow"] = (-TORSO, 0.0)
        joints[c + "Wrist"] = _step(joints[c + "Elbow"], FORE, 90 - toward_feet * p)
        if other_hand_moves:
            moved = min(1.0, max(0.0, (i - len(drops) / 2) / fps + 0.5))
            toward_head = OTHER_SWEEP[0] + (OTHER_SWEEP[1] - OTHER_SWEEP[0]) * moved
            joints[other + "Wrist"] = _step(joints[other + "Elbow"], OTHER_FORE, 90 + toward_head)
        frames.append(_frame(joints, feet, SIZE))
    return _data(frames, fps, SIZE)


def path(*points, fps=15):
    """Angles per frame through (degrees, seconds to get there) points, linear between them; the first is held."""
    (at, hold), *rest = points
    out = [at] * round(hold * fps)
    for deg, seconds in rest:
        n = round(seconds * fps)
        out += [at + (deg - at) * (i + 1) / n for i in range(n)]
        at = deg
    return out


def drops(*degs):
    """path points for one rep to each angle, as forearm_drop times them, from straight up and back to it."""
    return [point for deg in degs for point in ((deg, DOWN_S), (deg, HOLD_S), (0, UP_S), (0, REST_S))]


def forearm_path(degs, side="left", fps=15, other=None, slide=None, shoulder=None):
    """forearm_drop's figure with the tested forearm at these angles, frame by frame: degrees from straight up,
    positive toward the feet, 180 straight down. other: the same for the other forearm, which lies still without
    it. slide: how far the tested elbow is tracked from its true place, in forearm lengths, toward the hand: level
    along the floor, with the forearm half that much shorter, while its angle stays as given. shoulder: how far the
    tested shoulder is off the floor, in forearm lengths."""
    feet = _feet(side, -1)
    frames = []
    for i, deg in enumerate(degs):
        joints = _flat()
        for c, angle in ((side[0], deg), ("r" if side == "left" else "l", other and other[i])):
            if angle is not None:
                off = slide[i] if slide and c == side[0] else 0.0
                joints[c + "Elbow"] = (-TORSO + math.copysign(off, angle) * FORE, 0.0)
                joints[c + "Wrist"] = _step(joints[c + "Elbow"], FORE * (1 - off / 2), 90 - angle)
        if shoulder:
            joints[side[0] + "Shoulder"] = (-TORSO, shoulder[i] * FORE)
        frames.append(_frame(joints, feet, SIZE))
    return _data(frames, fps, SIZE)


def dim(data, names, share):
    """A copy with the named landmarks' visibility at 0.2 in the first `share` of the frames."""
    n = round(share * len(data["frames"]))
    frames = [{k: (q[0], q[1], 0.2, q[3]) if i < n and k in names else q for k, q in fr.items()}
              for i, fr in enumerate(data["frames"])]
    return {**data, "frames": frames}


def cut(data, start_up=False, stop_at_top=False):
    """A copy that misses an end of the movement. start_up: it starts with the first rep already at its peak, so
    the reps after that one are whole. stop_at_top: it stops with the last rep still at its peak."""
    first = round(REST_S * data["fps"]) + round(UP_S * data["fps"]) if start_up else 0
    last = round(DOWN_S * data["fps"]) + round(REST_S * data["fps"]) if stop_at_top else 0
    return {**data, "frames": data["frames"][first:len(data["frames"]) - last]}
