"""Fit the client's body and the camera from standing frames.

  standing_window(data, found_reps) -> (t0, t1)
  estimate_camera(data, window, size, height_m=1.78) -> {"view", "yaw_deg", "warnings"}
  estimate_fit(data, size, height_m=1.78, weight_kg=None, window=None, camera=None) -> dict
  view_check(camera, expected_view) -> [warning]
  merge_fits(fits) -> dict

Landmarks are normalised, so pixels = x * width, y * height with size = (width_px, height_px);
px_per_m is pixels per metre on the image plane, from the standing span: heel/foot height up to the
head top (geometry.head_top_y, the ear-based estimate pose.body_box uses), divided by height_m. A
side view has no ear spread to measure, so the head top is also taken as a fixed share of the
ear-to-foot span above the ears (one visible ear is enough; the nose if none) and the higher is used.

Yaw: acos(width px / (expected width * height_m * px_per_m)) for the shoulders (0.20 of height) and the
hips (0.115), the more frontal of the two; 0 faces the camera, +90 the
camera is on the subject's left (nose x < shoulder-mid x: faces image-left), -90 on the right.
Segments are medians over the window of pixel distances / px_per_m, both sides averaged; they are
true lengths only where the segment is square to the camera (sagittal ones from the side), which
is why merge_fits takes lengths from the view nearest a side view. Stance and toe-out need a front
view (stance is corrected for yaw in an oblique one; toe-out is front only): None otherwise. Both are
read on the standing landmarks with the camera's roll undone (frame.FootFrame, the view "side" for a side
view or an oblique one turned 45 degrees or more, else "front"), and the fit carries that standing roll
as roll_deg.
"""
import math
import statistics

from .. import pose, reps as reps_mod
from . import geometry as g

SHOULDER_WIDTH = 0.20        # shoulder-joint width / height: the pose landmarks sit at the joints, inside the
                             # acromions (0.245 is the acromion-to-acromion figure; a 1.88 m client measured 0.201)
SIDE_HEAD_ABOVE_EAR = 0.075  # crown sits ~7.5 % of standing height above the ear line (same idea as pose.HEAD_ABOVE_EARS)
HEAD_ABOVE_NOSE = 0.09       # same, measured from the nose when no ear is seen
STABLE = 0.01                # standing: hip moves less than this share of the frame
WINDOW_S = 1.0
HIP_WIDTH = 0.115            # hip-joint landmark width / height (the same client measured 0.109-0.115)
FRONT_BELOW, SIDE_ABOVE = 35.0, 65.0   # front under 35: shoulder widths vary ~10 % between people (26 deg at 0.9)
SEGMENTS = {"thigh": (("lHip", "lKnee"), ("rHip", "rKnee")),
            "shank": (("lKnee", "lAnkle"), ("rKnee", "rAnkle")),
            "upper_arm": (("lShoulder", "lElbow"), ("rShoulder", "rElbow")),
            "forearm": (("lElbow", "lWrist"), ("rElbow", "rWrist"))}


def _seen(lm, *names):
    pts = [(lm or {}).get(n) for n in names]
    return pts if all(p and p[2] > g.VISIBLE for p in pts) else None


def _hip(lm):
    p = _seen(lm, "lHip", "rHip")
    return g.midpoint(*p) if p else None


def _spread(data, t0, t1):
    """(hip-height range, hip-x range) as shares of the frame over [t0, t1]."""
    ys, xs = [], []
    k = 0
    while t0 + k / data["fps"] <= t1 + 1e-9:
        h = _hip(pose.at(data, t0 + k / data["fps"]))
        if h:
            ys.append(h[1]); xs.append(h[0])
        k += 1
    return (max(ys) - min(ys), max(xs) - min(xs)) if ys else (math.inf, math.inf)


def standing_window(data, found_reps):
    """(t0, t1): the last 1.0 s before the first rep's start (the first 1.0 s of the data with no
    reps) in which the hips hold still: height varies < 1 % of the frame, and so does their x
    position (so a walk-in does not count). If none is that still, the stillest candidate."""
    fps, start = data["fps"], data["start"]
    last = start + (len(data["frames"]) - 1) / fps
    if last - start <= WINDOW_S:
        return start, last
    step = 1 / fps
    if found_reps:
        ends, t1 = [], min(found_reps[0]["start"], last)
        while t1 - WINDOW_S >= start - 1e-9:
            ends.append(t1); t1 -= step
        if not ends:
            return start, start + WINDOW_S
    else:
        ends = [start + WINDOW_S + k * step for k in range(int((last - start - WINDOW_S) / step) + 1)]
    best = None
    for t1 in ends:
        sy, sx = _spread(data, t1 - WINDOW_S, t1)
        if max(sy, sx) < STABLE:
            return round(t1 - WINDOW_S, 6), round(t1, 6)
        if best is None or max(sy, sx) < best[0]:
            best = (max(sy, sx), t1)
    return round(best[1] - WINDOW_S, 6), round(best[1], 6)


def _frames(data, window):
    t0, t1 = window
    out, k = [], 0
    while t0 + k / data["fps"] <= t1 + 1e-9:
        lm = pose.at(data, t0 + k / data["fps"])
        if lm:
            out.append(lm)
        k += 1
    return out


def _median(vals):
    return statistics.median(vals) if vals else None


def _px_per_m(lms, size, height_m):
    W, H = size
    vals = []
    for lm in lms:
        feet = _seen(lm, "lHeel", "rHeel", "lFoot", "rFoot")
        if not feet:
            continue
        foot = sum(p[1] for p in feet) / len(feet) * H
        tops = []
        top = g.head_top_y(lm, W / H)             # both ears: ear-width estimate
        if top is not None:
            tops.append(top * H)
        ears = [lm[k] for k in ("lEar", "rEar") if _seen(lm, k)]
        if ears:                                   # one ear is enough for the ear line
            ear = sum(p[1] for p in ears) / len(ears) * H
            tops.append(foot - (foot - ear) / (1 - SIDE_HEAD_ABOVE_EAR))
        elif _seen(lm, "nose"):
            nose = lm["nose"][1] * H
            tops.append(foot - (foot - nose) / (1 - HEAD_ABOVE_NOSE))
        if tops and foot > min(tops):
            vals.append((foot - min(tops)) / height_m)
    return _median(vals)


def estimate_camera(data, window, size, height_m=1.78):
    """Where the camera stands, from the shoulder and hip widths over `window` against their expected widths
    (SHOULDER_WIDTH / HIP_WIDTH * height_m * px_per_m, the scale from the same window). Each pair votes a yaw
    and the more frontal one wins: a turn only ever narrows a width, while arms held at the chest (a goblet
    hold) narrow the shoulder landmarks on their own. Yaw is signed as the module docstring says; view is
    "front" under FRONT_BELOW degrees, "side" over SIDE_ABOVE, else "oblique"."""
    W, H = size
    lms = _frames(data, window)
    scale = _px_per_m(lms, size, height_m)
    yaws = []
    for a, b, expected in (("lShoulder", "rShoulder", SHOULDER_WIDTH), ("lHip", "rHip", HIP_WIDTH)):
        widths = [math.dist(*(g.px(p, W, H) for p in pr)) for lm in lms if (pr := _seen(lm, a, b))]
        if scale and widths:
            ratio = _median(widths) / (expected * height_m * scale)
            yaws.append(math.degrees(math.acos(max(0.0, min(1.0, ratio)))))
    if not yaws:
        return {"view": "front", "yaw_deg": 0.0,
                "warnings": ["Could not see the feet, head and shoulders clearly; assuming a front view."]}
    yaw = min(yaws)
    offs = [lm["nose"][0] - g.midpoint(*sh)[0] for lm in lms
            if (sh := _seen(lm, "lShoulder", "rShoulder")) and _seen(lm, "nose")]
    nose = _median(offs)
    if nose is not None and nose > 0:     # nose right of the shoulders: faces image-right, camera on their right
        yaw = -yaw
    view = "front" if abs(yaw) < FRONT_BELOW else "side" if abs(yaw) > SIDE_ABOVE else "oblique"
    return {"view": view, "yaw_deg": round(yaw, 1), "warnings": []}


def estimate_fit(data, size, height_m=1.78, weight_kg=None, window=None, camera=None):
    """Scale, segment lengths and (front view) stance and toe-out from standing frames."""
    W, H = size
    if window is None:
        window = standing_window(data, reps_mod.find_reps(data))
    lms = _frames(data, window)
    scale = _px_per_m(lms, size, height_m)
    if camera is None:
        camera = estimate_camera(data, window, size, height_m)
    if not scale:
        raise ValueError("cannot fit: the feet and head are not visible in the standing window")

    def length(a, b, lm):
        return math.dist(g.px(lm[a], W, H), g.px(lm[b], W, H)) / scale

    seg = {}
    for name, pairs in SEGMENTS.items():
        per = []
        for lm in lms:
            ls = [length(a, b, lm) for a, b in pairs if _seen(lm, a, b)]
            if ls:
                per.append(sum(ls) / len(ls))
        seg[name] = _median(per)
    torso = []
    for lm in lms:
        p = _seen(lm, "lShoulder", "rShoulder", "lHip", "rHip")
        if p:
            torso.append(math.dist(g.px(g.midpoint(p[0], p[1]), W, H), g.px(g.midpoint(p[2], p[3]), W, H)) / scale)
    seg["torso"] = _median(torso)
    seg = {k: seg[k] for k in ("thigh", "shank", "torso", "upper_arm", "forearm")}

    from .frame import FootFrame      # lazy: a cycle (frame imports reads, reads imports fit)
    side_on = camera["view"] == "side" or (camera["view"] == "oblique" and abs(camera["yaw_deg"]) >= 45)
    frame = FootFrame(data, size, "side" if side_on else "front", window, scale)
    P = lambda lm, name: frame.xy(lm, name, None)      # pixels, the standing roll undone

    stance = toe_out = None
    if camera["view"] in ("front", "oblique"):
        gaps = [abs(P(lm, "lAnkle")[0] - P(lm, "rAnkle")[0]) / scale / 2 for lm in lms if _seen(lm, "lAnkle", "rAnkle")]
        stance = _median(gaps)
        if stance is not None:
            stance /= max(math.cos(math.radians(camera["yaw_deg"])), 0.35)
    if camera["view"] == "front":
        outs = []
        for lm in lms:
            p = _seen(lm, "lHeel", "rHeel", "lFoot", "rFoot")
            if not p:
                continue
            mid = (P(lm, "lHeel")[0] + P(lm, "rHeel")[0]) / 2
            for hl, ft in (("lHeel", "lFoot"), ("rHeel", "rFoot")):
                (hx, hy), (fx, fy) = P(lm, hl), P(lm, ft)
                dx, dy = fx - hx, fy - hy
                outward = dx if hx >= mid else -dx      # + toward the outside of the foot
                outs.append(math.degrees(math.atan2(outward, abs(dy))) if abs(outward) + abs(dy) > 1e-6 else 0.0)
        toe_out = _median(outs)
    r = lambda v, n=4: None if v is None else round(v, n)
    return {"px_per_m": round(scale, 2), "segments_m": {k: r(v) for k, v in seg.items()},
            "stance_half_m": r(stance), "toe_out_deg": r(toe_out, 1), "roll_deg": round(frame.standing_roll, 1),
            "height_m": height_m, "weight_kg": weight_kg, "camera": camera}


def view_check(camera, expected_view):
    """[] when the camera is on the card's view, else one warning naming both."""
    if camera["view"] == expected_view:
        return []
    deg = 5 * round(abs(camera["yaw_deg"]) / 5)
    return [f"Filmed at about {deg}°; the card asked for the {expected_view}. "
            "Numbers from this view are less reliable."]


def merge_fits(fits):
    """One fit for a session: lengths (every segment) from the fit nearest a side view, stance,
    toe-out and roll_deg from the one nearest a front view (among those that read them); `sources` names the
    view each key came from. One fit: every source is that fit's view."""
    if not fits:
        raise ValueError("merge_fits needs at least one fit")
    side = min(fits, key=lambda f: abs(abs(f["camera"]["yaw_deg"]) - 90))
    front_ok = [f for f in fits if f["stance_half_m"] is not None] or fits
    front = min(front_ok, key=lambda f: abs(f["camera"]["yaw_deg"]))
    sources = {k: side["camera"]["view"] for k in side["segments_m"]}
    sources.update({"stance_half_m": front["camera"]["view"], "toe_out_deg": front["camera"]["view"],
                    "roll_deg": front["camera"]["view"]})
    return {"px_per_m": side["px_per_m"], "segments_m": dict(side["segments_m"]),
            "stance_half_m": front["stance_half_m"], "toe_out_deg": front["toe_out_deg"],
            "roll_deg": front.get("roll_deg"),
            "height_m": side["height_m"], "weight_kg": next((f["weight_kg"] for f in fits if f["weight_kg"] is not None), None),
            "camera": side["camera"], "sources": sources}
