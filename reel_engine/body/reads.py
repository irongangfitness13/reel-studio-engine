"""Generic helpers for card reads: landmark access, hold averaging, standing lookup, cm conversion.

Card-specific read definitions live in the card; this module only knows how to fetch landmarks
(raising Missing when one is not seen, so a read can become value None), average them over a rep's
bottom hold and convert pixels to centimetres.
"""
from .. import pose
from . import fit as fit_mod
from . import geometry as g


class Missing(Exception):
    """A landmark a read needs is not visible."""


def pt(lm, name):
    q = (lm or {}).get(name)
    if not q or q[2] <= g.VISIBLE:
        raise Missing(name)
    return q


def mid(lm, a, b):
    return g.midpoint(pt(lm, a), pt(lm, b))


def cm(px, px_per_m):
    return px / px_per_m * 100.0


def hold_times(data, rep):
    """Every frame time across the rep's bottom hold; the single frame if the hold is one instant."""
    h0, h1 = rep["hold"]
    n = int((h1 - h0) * data["fps"] + 1e-9)
    return [h0 + k / data["fps"] for k in range(n + 1)] if h1 > h0 else [h0]


def hold_mean(data, rep):
    """Landmarks averaged over the bottom hold: {name: (x, y, v[, z])} (names seen in any frame).
    z is carried only when every contributing sample has one (as pose.at does)."""
    acc = {}
    for t in hold_times(data, rep):
        for k, q in (pose.at(data, t) or {}).items():
            a = acc.setdefault(k, [0.0, 0.0, 0.0, 0.0, 0, True])
            a[0] += q[0]; a[1] += q[1]; a[2] += q[2]; a[4] += 1
            if len(q) > 3:
                a[3] += q[3]
            else:
                a[5] = False
    return {k: (a[0] / a[4], a[1] / a[4], a[2] / a[4]) + ((a[3] / a[4],) if a[5] else ()) for k, a in acc.items()}


def standing(data, found_reps):
    """Landmarks at the midpoint of the standing window."""
    t0, t1 = fit_mod.standing_window(data, found_reps)
    return pose.at(data, (t0 + t1) / 2) or {}
