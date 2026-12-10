"""Pure landmark helpers shared by the Body Engineer's fit and reads.

Landmarks are (x, y, visibility) with x, y normalised to the frame (y grows downward), as
reel_engine.pose produces them. Nothing here touches pose data or the frame size beyond the
arguments it is given.
"""
import math

from .. import pose

VISIBLE = 0.5      # a landmark counts as seen above this visibility (as pose.body_box)


def angle_deg(a, b, c):
    """Angle at b, in degrees, between b->a and b->c; nan if either arm has no length."""
    v1, v2 = (a[0] - b[0], a[1] - b[1]), (c[0] - b[0], c[1] - b[1])
    n = math.hypot(*v1) * math.hypot(*v2)
    if n == 0:
        return math.nan
    return math.degrees(math.acos(max(-1.0, min(1.0, (v1[0] * v2[0] + v1[1] * v2[1]) / n))))


def px(q, w, h):
    """Normalised landmark -> (x, y) in pixels of a w x h frame."""
    return q[0] * w, q[1] * h


def midpoint(a, b):
    """Halfway between two landmarks: (x, y), plus the lower visibility when both carry one."""
    m = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
    return m + (min(a[2], b[2]),) if len(a) > 2 and len(b) > 2 else m


def head_top_y(lm, aspect):
    """Normalised y of the top of the head, estimated as pose.body_box estimates the occupied
    top: HEAD_ABOVE_EARS ear-widths above the ears (aspect = frame width / height turns ear width
    into vertical units), or the highest visible landmark if that is higher. None without both ears."""
    vis = {k: v for k, v in (lm or {}).items() if v and v[2] > VISIBLE}
    if "lEar" not in vis or "rEar" not in vis:
        return None
    ear_y = (vis["lEar"][1] + vis["rEar"][1]) / 2
    top = ear_y - pose.HEAD_ABOVE_EARS * abs(vis["lEar"][0] - vis["rEar"][0]) * aspect
    return min(top, min(v[1] for v in vis.values()))
