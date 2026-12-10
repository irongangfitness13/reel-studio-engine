"""Synthetic squat pose data for tests, in the shape pose.analyze returns.

A 3D stick figure in metres, posed per frame, turned about the vertical axis and projected
orthographically (plus a 3 degree camera pitch, so near points sit slightly lower) into normalised
frame coordinates (x right, y DOWN, 0..1), visibility 1.0, no None frames.

Body frame: x = the subject's left, y = up, z = the way the subject faces. Standard proportions in
units of the height H: thigh 0.245, shank 0.246, ankle height 0.039, shoulder-to-hip 0.30,
shoulder width 0.20 and hip-landmark width 0.115 (as the pose landmarks), feet under hip joints 0.17 apart, upper arm 0.186, forearm 0.146.

View / yaw: the body is turned by phi = yaw_deg + (0 front, -90 side "left", +90 side "right")
about the vertical axis; image x is the turned x. So the front view shows the subject's left on the
image's right, side="left" (camera on the subject's left) faces image-left (nose x < shoulder x) and
side="right" mirrors it. yaw_deg foreshortens widths by cos(yaw).
"""
import math

# Foot length (heel -> foot-index tip) in H, and the big-toe line: the foot-index x shifted this share
# of the foot length toward the body midline. reel_engine.body reads must use the same definition.
FOOT_LEN = 0.152
TOE_LINE_SHIFT = 0.15
ANKLE_H = 0.039
HEEL_BACK = 0.045             # heel behind the ankle, in H (foot index is FOOT_LEN - HEEL_BACK ahead)
THIGH, SHANK, UPPER, FORE = 0.245, 0.246, 0.186, 0.146
TORSO, SHOULDER_HALF, HIP_HALF = 0.30, 0.10, 0.085
HIP_LM_HALF = 0.0575          # the hip landmarks sit well inside the hip joints the feet stand under
EAR_HALF, EAR_ABOVE_SHOULDER, EAR_ABOVE_HEAD_TOP = 0.025, 0.09, 0.08   # head top = ear + 1.6 * ear-to-ear
PITCH = math.radians(3)
GROUND = 0.92                 # feet sit at this fraction of the frame height


def _add(*v):
    return tuple(sum(c) for c in zip(*v))


def _ik2(a, b, l1, l2, pole):
    """Middle joint of a two-bone chain a -> b, bending toward `pole` (as core/math.js ik2)."""
    d = tuple(q - p for p, q in zip(a, b))
    dist = max(1e-9, math.sqrt(sum(c * c for c in d)))
    dist = min(dist, l1 + l2 - 1e-6)
    u = tuple(c / math.sqrt(sum(c * c for c in d)) for c in d)
    along = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist)
    h = math.sqrt(max(0.0, l1 * l1 - along * along))
    dot = sum(p * q for p, q in zip(pole, u))
    perp = tuple(p - dot * q for p, q in zip(pole, u))
    n = math.sqrt(sum(c * c for c in perp)) or 1.0
    return tuple(a[i] + u[i] * along + perp[i] / n * h for i in range(3))


def _body(H, phase, depth, knee_cm, trunk_deg, heel_cm):
    """Landmarks in the body frame (metres) at squat phase 0 (standing) .. 1 (bottom)."""
    p = phase
    drop = 0.40 * H * depth * p
    hip_y = (ANKLE_H + THIGH + SHANK) * H - drop
    hip_z = -0.45 * drop                           # hips travel back as they drop
    th = math.radians(trunk_deg * p)
    ex, up, fw = (1, 0, 0), (0, math.cos(th), math.sin(th)), (0, -math.sin(th), math.cos(th))
    hipm = (0.0, hip_y, hip_z)
    T = lambda x, a, b: _add(hipm, tuple(x * ex[i] + a * H * up[i] + b * H * fw[i] for i in range(3)))
    lm = {}
    # Feet: a rigid heel / ankle / foot-index triangle pivoting about the foot index, heel lifted.
    toe_z = (FOOT_LEN - HEEL_BACK) * H
    L, a_, b_ = FOOT_LEN * H, (FOOT_LEN - HEEL_BACK) * H, ANKLE_H * H
    sin_al = min(0.99, (heel_cm / 100.0) * p / L)
    cos_al = math.sqrt(1 - sin_al ** 2)
    ankle_dz = -a_ * cos_al + b_ * sin_al
    ankle_dy = a_ * sin_al + b_ * cos_al
    for s, c in ((1, "l"), (-1, "r")):
        x0 = s * HIP_HALF * H
        ankle = (x0, ankle_dy, toe_z + ankle_dz)
        hip = (s * HIP_LM_HALF * H, hip_y, hip_z)
        knee = list(_ik2(hip, ankle, THIGH * H, SHANK * H, (0, 0, 1)))
        # Knee x: on the big-toe line at the bottom (foot index x, shifted TOE_LINE_SHIFT of the
        # foot length toward the midline), knee_cm further outside (+) / inside (-), scaled by phase.
        # Overwritten after the IK on purpose: thigh/shank lengths drift by millimetres.
        knee[0] = x0 + s * p * (-TOE_LINE_SHIFT * L + knee_cm / 100.0)
        lm[c + "Hip"], lm[c + "Knee"], lm[c + "Ankle"] = hip, tuple(knee), ankle
        lm[c + "Heel"] = (x0, heel_cm / 100.0 * p, toe_z - L * cos_al)
        lm[c + "Foot"] = (x0, 0.0, toe_z)
        lm[c + "Shoulder"] = T(s * SHOULDER_HALF * H, TORSO, 0)
        lm[c + "Ear"] = T(s * EAR_HALF * H, TORSO + EAR_ABOVE_SHOULDER, 0)
        # Goblet hold: wrists 0.10 H in front of the sternum, hands cradled within 0.05 H of them.
        wr = T(s * 0.04 * H, TORSO - 0.08, 0.10)
        lm[c + "Wrist"] = wr
        for name, (dx, du, df) in (("Index", (-0.005, 0.045, 0.005)), ("Pinky", (0.010, 0.040, 0.0)),
                                   ("Thumb", (-0.015, 0.035, 0.010))):
            lm[c + name] = _add(wr, tuple(s * dx * H * ex[i] + du * H * up[i] + df * H * fw[i] for i in range(3)))
        lm[c + "Elbow"] = _ik2(lm[c + "Shoulder"], wr, UPPER * H, FORE * H, (s * 0.3, -1.0, -0.1))
    lm["nose"] = T(0, TORSO + EAR_ABOVE_SHOULDER - 0.015, 0.06)
    return lm


def _frame(lm, phi, H, px_per_m, size, cx):
    W, Hpx = size
    c, s = math.cos(math.radians(phi)), math.sin(math.radians(phi))
    out = {}
    for k, (x, y, z) in lm.items():
        xr, zr = x * c + z * s, -x * s + z * c                 # turn about the vertical axis
        ym = y * math.cos(PITCH) - zr * math.sin(PITCH)        # near points sit slightly lower
        out[k] = ((cx * W + xr * px_per_m) / W, (GROUND * Hpx - ym * px_per_m) / Hpx, 1.0)
    return out


def _phi(view, yaw_deg, side):
    if view not in ("front", "side"):
        raise ValueError("view must be 'front' or 'side'")
    if side not in ("left", "right"):
        raise ValueError("side must be 'left' or 'right'")
    base = 0 if view == "front" else (-90 if side == "left" else 90)
    return base + yaw_deg


def standing_frame(view, height_m=1.78, px_per_m=600, size=(1080, 1920), yaw_deg=0, side="left", cx=0.5):
    """One standing frame {name: (x, y, 1.0)} for the view."""
    return _frame(_body(height_m, 0.0, 0.85, 0.0, 0.0, 0.0), _phi(view, yaw_deg, side), height_m, px_per_m, size, cx)


def squat(view, reps=5, fps=15, height_m=1.78, px_per_m=600, size=(1080, 1920), knee_cm=0.0, trunk_deg=None,
          heel_cm=0.0, lead_in_s=2.0, walk_in=False, yaw_deg=0, side="left", depth=0.85, rep_s=3.0):
    """Synthetic pose.analyze output: [walk-in 1.5 s] + lead_in_s standing + `reps` raised-cosine
    reps of rep_s seconds (hip drop 0.40 H x depth, bottom at mid-rep).

    knee_cm: front view, both knees this far outside (+) / inside (-) the big-toe line at the bottom.
    trunk_deg: trunk lean from vertical toward the toes at the bottom (default 8 + 38 depth).
    heel_cm: the heels rise this much at the bottom. walk_in: the standing figure first slides in
    from the left frame edge (no gait). Times are phase-scaled raised cosines, so rep 1's bottom is
    at (walk-in +) lead_in_s + rep_s / 2."""
    phi = _phi(view, yaw_deg, side)
    if trunk_deg is None:
        trunk_deg = 8 + 38 * depth
    H = height_m
    frames = []
    if walk_in:
        n = round(1.5 * fps)
        lm = _body(H, 0.0, depth, knee_cm, trunk_deg, heel_cm)
        for i in range(n):
            u = (i + 1) / n
            frames.append(_frame(lm, phi, H, px_per_m, size, 0.5 * (3 * u * u - 2 * u ** 3)))
    cache = {}
    def at_phase(p):
        key = round(p, 9)
        if key not in cache:
            cache[key] = _frame(_body(H, p, depth, knee_cm, trunk_deg, heel_cm), phi, H, px_per_m, size, 0.5)
        return cache[key]
    for _ in range(round(lead_in_s * fps)):
        frames.append(at_phase(0.0))
    n_rep = round(rep_s * fps)
    for _ in range(reps):
        for j in range(n_rep):
            frames.append(at_phase(0.5 * (1 - math.cos(2 * math.pi * j / n_rep))))
    return {"fps": fps, "start": 0.0, "frames": [dict(f) for f in frames]}
