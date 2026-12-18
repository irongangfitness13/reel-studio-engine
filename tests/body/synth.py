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

from reel_engine.body import reference as reference_mod

# Foot length (heel -> foot-index tip) in H, and the big-toe line: the foot-index x shifted this share
# of the foot length toward the body midline. reel_engine.body reads must use the same definition.
FOOT_LEN = 0.152
TOE_LINE_SHIFT = 0.15
ANKLE_H = 0.039
HEEL_BACK = 0.045             # heel behind the ankle, in H (foot index is FOOT_LEN - HEEL_BACK ahead)
THIGH, SHANK, UPPER, FORE = 0.245, 0.246, 0.186, 0.146
TORSO, SHOULDER_HALF, HIP_HALF = 0.30, 0.10, 0.085
DROP = 0.40                   # the hips drop DROP x H x depth at the bottom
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


def _rib(pt, pivot, deg):
    """Turn a point forward (about the lateral axis through `pivot`) by deg: up becomes forward."""
    if not deg:
        return pt
    a = math.radians(deg)
    y, z = pt[1] - pivot[1], pt[2] - pivot[2]
    return (pt[0], pivot[1] + y * math.cos(a) - z * math.sin(a), pivot[2] + y * math.sin(a) + z * math.cos(a))


def _turn(pt, deg, pivot_z):
    """Turn a body-frame point about the vertical through (0, *, pivot_z); positive = +x (the subject's left) moves forward."""
    a = math.radians(deg)
    x, y, z = pt[0], pt[1], pt[2] - pivot_z
    return (x * math.cos(a) - z * math.sin(a), y, x * math.sin(a) + z * math.cos(a) + pivot_z)


# Whole-body centre of mass, as the card's com_over_midfoot: (mass share, proximal, distal, COM fraction).
HEAD_MASS, TRUNK_MASS, HAND_LEN = 0.081, 0.497, 0.108
LIMB_SEGS = ((0.028, "Shoulder", "Elbow", 0.436), (0.016, "Elbow", "Wrist", 0.430), (0.006, "Wrist", "Hand", 0.506),
             (0.100, "Hip", "Knee", 0.433), (0.0465, "Knee", "Ankle", 0.433), (0.0145, "Ankle", "Foot", 0.50))


def _com_z(lm, H):
    """Body-frame z of the whole-body centre of mass, and of the midfoot (mean of the ankle and foot-index z)."""
    mid = lambda a: (lm["l" + a][2] + lm["r" + a][2]) / 2
    def end(c, name):
        if name != "Hand":
            return lm[c + name][2]
        w, i = lm[c + "Wrist"], lm[c + "Index"]
        d = math.dist(w, i)
        return w[2] + HAND_LEN * H / d * (i[2] - w[2]) if d else w[2]
    z = HEAD_MASS * mid("Ear") + TRUNK_MASS * (mid("Shoulder") + mid("Hip")) / 2
    for m, a, b, f in LIMB_SEGS:
        for c in "lr":
            z += m * (lm[c + a][2] + f * (end(c, b) - lm[c + a][2]))
    return z, (mid("Ankle") + mid("Foot")) / 2


def _body(H, phase, depth, knee_cm, trunk_deg, heel_cm, rib_deg=0.0, tuck_cm=0.0, com_cm=0.0,
          twist_deg=0.0, hip_twist_deg=0.0, balanced=True):
    """Landmarks in the body frame (metres) at squat phase 0 (standing) .. 1 (bottom), balanced: the hips (and
    everything above them) sit where the clean figure's whole-body centre of mass is over the midfoot. The extra
    knobs then act on top of that, unbalanced (com_cm moves the hips toward the toes by that much); they scale
    with the phase (0 standing, full at the bottom); see squat(). balanced=False skips the settling and stands the
    hips over the ankles like a real client's (the balanced figure stands them about 6 cm back)."""
    base = (H, phase, depth, knee_cm, trunk_deg, heel_cm)
    shift = 0.0
    for _ in range(4 if balanced else 0):          # the knee IK follows the hips, so settle in a few passes
        com, mid = _com_z(_pose(*base, 0.0, 0.0, 0.0, 0.0, 0.0, shift), H)
        shift += mid - com
    return _pose(*base, rib_deg, tuck_cm, com_cm, twist_deg, hip_twist_deg, shift)


def _pose(H, phase, depth, knee_cm, trunk_deg, heel_cm, rib_deg, tuck_cm, com_cm, twist_deg, hip_twist_deg, shift):
    p = phase
    drop = DROP * H * depth * p
    hip_y = (ANKLE_H + THIGH + SHANK) * H - drop
    hip_z = shift - 0.45 * drop + com_cm / 100.0 * p   # hips travel back as they drop; com_cm moves them (and all above) toward the toes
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
        if tuck_cm:                                # the landmark slides up the trunk line; the joint (and so the knee) stays
            hip = _add(hip, tuple(tuck_cm / 100.0 * p * u for u in up))
        lm[c + "Hip"], lm[c + "Knee"], lm[c + "Ankle"] = hip, tuple(knee), ankle
        lm[c + "Heel"] = (x0, heel_cm / 100.0 * p, toe_z - L * cos_al)
        lm[c + "Foot"] = (x0, 0.0, toe_z)
        lm[c + "Shoulder"] = T(s * SHOULDER_HALF * H, TORSO, 0)
        lm[c + "Ear"] = T(s * EAR_HALF * H, TORSO + EAR_ABOVE_SHOULDER, 0)
        lm[c + "Ear"] = _rib(lm[c + "Ear"], T(0, TORSO, 0), rib_deg * p)
        # Goblet hold: wrists 0.10 H in front of the sternum, hands cradled within 0.05 H of them.
        wr = T(s * 0.04 * H, TORSO - 0.08, 0.10)
        lm[c + "Wrist"] = wr
        for name, (dx, du, df) in (("Index", (-0.005, 0.045, 0.005)), ("Pinky", (0.010, 0.040, 0.0)),
                                   ("Thumb", (-0.015, 0.035, 0.010))):
            lm[c + name] = _add(wr, tuple(s * dx * H * ex[i] + du * H * up[i] + df * H * fw[i] for i in range(3)))
        lm[c + "Elbow"] = (s * 0.3, -1.0, -0.1)     # placeholder: the pole; the IK runs after any twist
    lm["nose"] = _rib(T(0, TORSO + EAR_ABOVE_SHOULDER - 0.015, 0.06), T(0, TORSO, 0), rib_deg * p)
    if twist_deg:                                  # shoulders, head and arms turn about the vertical through the hip midpoint
        for k in lm:
            if k[1:] in ("Shoulder", "Ear", "Wrist", "Index", "Pinky", "Thumb") or k == "nose":
                lm[k] = _turn(lm[k], twist_deg * p, hip_z)
    for c in "lr":
        pole = lm[c + "Elbow"]
        if twist_deg:
            pole = _turn(pole, twist_deg * p, 0.0)
        lm[c + "Elbow"] = _ik2(lm[c + "Shoulder"], lm[c + "Wrist"], UPPER * H, FORE * H, pole)
    if hip_twist_deg:                              # hips, legs and feet turn the same way
        for k in lm:
            if k[1:] in ("Hip", "Knee", "Ankle", "Heel", "Foot"):
                lm[k] = _turn(lm[k], hip_twist_deg * p, hip_z)
    return lm


def _frame(lm, phi, H, px_per_m, size, cx):
    W, Hpx = size
    c, s = math.cos(math.radians(phi)), math.sin(math.radians(phi))
    out = {}
    for k, (x, y, z) in lm.items():
        xr, zr = x * c + z * s, -x * s + z * c                 # turn about the vertical axis
        ym = y * math.cos(PITCH) - zr * math.sin(PITCH)        # near points sit slightly lower
        out[k] = ((cx * W + xr * px_per_m) / W, (GROUND * Hpx - ym * px_per_m) / Hpx, 1.0, -zr * px_per_m / W)   # z: nearer the camera = smaller
    return out


def _phi(view, yaw_deg, side):
    if view not in ("front", "side"):
        raise ValueError("view must be 'front' or 'side'")
    if side not in ("left", "right"):
        raise ValueError("side must be 'left' or 'right'")
    base = 0 if view == "front" else (-90 if side == "left" else 90)
    return base + yaw_deg


def standing_frame(view, height_m=1.78, px_per_m=600, size=(1080, 1920), yaw_deg=0, side="left", cx=0.5,
                   rib_deg=0.0, tuck_cm=0.0, com_cm=0.0, twist_deg=0.0, hip_twist_deg=0.0, balanced=True):
    """One standing frame {name: (x, y, 1.0, z)} for the view (the knobs scale with the phase, so they do nothing standing)."""
    return _frame(_body(height_m, 0.0, 0.85, 0.0, 0.0, 0.0, rib_deg, tuck_cm, com_cm, twist_deg, hip_twist_deg, balanced), _phi(view, yaw_deg, side), height_m, px_per_m, size, cx)


def default_trunk_deg(depth, ref):
    """The Ideal's trunk lean at the bottom of a synth squat of this depth. With a reference the synth's depth is
    put on the coach's scale first (its hip drop over its leg, as a share of the coach's bottom, the same rule
    studio_settings applies to a client), so a synth clip reads as Ideal against that reference; without one, the
    built-in figure's 8 + 38 depth."""
    if not ref:
        return reference_mod.trunk_lean_deg(depth, None)
    coach_d = DROP * depth / ((THIGH + SHANK) * ref["coach_bottom"])
    return reference_mod.trunk_lean_deg(coach_d, ref)


def squat(view, reps=5, fps=15, height_m=1.78, px_per_m=600, size=(1080, 1920), knee_cm=0.0, trunk_deg=None,
          heel_cm=0.0, lead_in_s=2.0, walk_in=False, yaw_deg=0, side="left", depth=0.85, rep_s=3.0,
          rib_deg=0.0, tuck_cm=0.0, com_cm=0.0, twist_deg=0.0, hip_twist_deg=0.0, balanced=True):
    """Synthetic pose.analyze output: [walk-in 1.5 s] + lead_in_s standing + `reps` raised-cosine
    reps of rep_s seconds (hip drop 0.40 H x depth, bottom at mid-rep).

    knee_cm: front view, both knees this far outside (+) / inside (-) the big-toe line at the bottom.
    trunk_deg: trunk lean from vertical toward the toes at the bottom (default default_trunk_deg: the shipped
    reference's curve at this depth on the coach's scale, else 8 + 38 depth).
    heel_cm: the heels rise this much at the bottom. walk_in: the standing figure first slides in
    from the left frame edge (no gait). Times are phase-scaled raised cosines, so rep 1's bottom is
    at (walk-in +) lead_in_s + rep_s / 2.

    Each knob below is 0 standing and full at the bottom (scaled by the rep phase):
    rib_deg: the ears and nose turn forward about the shoulder midpoint by this many degrees.
    tuck_cm: the hip landmarks slide up the trunk line by this much (the projected trunk shortens).
    com_cm: hips and everything above move toward the toes by this much; the feet stay.
    twist_deg: shoulders, ears, nose and arms turn about the vertical through the hip midpoint
    (positive = the subject's left shoulder forward). hip_twist_deg: hips, legs and feet turn the
    same way (positive = left knee forward).
    balanced=False stands the hips over the ankles like a real client's (the balanced figure stands them about
    6 cm back, which reads as a 6 degree standing lean on the side view). Frames carry (x, y, visibility, z)."""
    phi = _phi(view, yaw_deg, side)
    if trunk_deg is None:
        trunk_deg = default_trunk_deg(depth, reference_mod.load())
    H = height_m
    knobs = (rib_deg, tuck_cm, com_cm, twist_deg, hip_twist_deg, balanced)
    frames = []
    if walk_in:
        n = round(1.5 * fps)
        lm = _body(H, 0.0, depth, knee_cm, trunk_deg, heel_cm, *knobs)
        for i in range(n):
            u = (i + 1) / n
            frames.append(_frame(lm, phi, H, px_per_m, size, 0.5 * (3 * u * u - 2 * u ** 3)))
    cache = {}
    def at_phase(p):
        key = round(p, 9)
        if key not in cache:
            cache[key] = _frame(_body(H, p, depth, knee_cm, trunk_deg, heel_cm, *knobs), phi, H, px_per_m, size, 0.5)
        return cache[key]
    for _ in range(round(lead_in_s * fps)):
        frames.append(at_phase(0.0))
    n_rep = round(rep_s * fps)
    for _ in range(reps):
        for j in range(n_rep):
            frames.append(at_phase(0.5 * (1 - math.cos(2 * math.pi * j / n_rep))))
    return {"fps": fps, "start": 0.0, "frames": [dict(f) for f in frames]}
