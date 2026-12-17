"""Pose tracking -> automated reference lines (port of Reel Studio's web/pose.js).

MediaPipe PoseLandmarker (pose_landmarker_full.task) runs on frames decoded by ffmpeg at 15/s;
lines are drawn with Pillow onto transparent frames that render.py layers under the text.

Lines: shoulders, hips, spine (with angle label), legs (knee tracking), toe_plumb (a vertical line
up from each foot's toe, with optional knee markers), and frozen references taken from the clip's
first frame: setup (shoulder + hip lines), head (head height), plumb (body midline).
"""
import math

from .text import _font, hex_rgba

FPS = 15
KEEP = {"nose": 0, "lEar": 7, "rEar": 8, "lShoulder": 11, "rShoulder": 12, "lElbow": 13, "rElbow": 14,
        "lWrist": 15, "rWrist": 16, "lHip": 23, "rHip": 24, "lKnee": 25, "rKnee": 26, "lAnkle": 27,
        "rAnkle": 28, "lHeel": 29, "rHeel": 30, "lFoot": 31, "rFoot": 32,
        "lPinky": 17, "rPinky": 18, "lIndex": 19, "rIndex": 20, "lThumb": 21, "rThumb": 22}
HAND_KEYS = ("lPinky", "rPinky", "lIndex", "rIndex", "lThumb", "rThumb")   # Body Engineer only: not framing
LINES = ("shoulders", "hips", "spine", "legs", "setup", "head", "plumb", "toe_plumb")
VERSION = 4          # bump when KEEP or the stored tuple changes, so cached analyses are redone (4: landmark depth z)


def analyze(path, model_path, start=0.0, end=None, turn=0):
    """-> {"fps", "start", "frames": [ {name: (x, y, visibility, z)} | None ]} for [start, end]."""
    import mediapipe as mp  # lazy: the phone's server installs the bare core, without the video tools
    from mediapipe.tasks.python import BaseOptions, vision

    from . import media
    opts = vision.PoseLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=str(model_path)),
        running_mode=vision.RunningMode.VIDEO, num_poses=1,
        min_pose_detection_confidence=0.5, min_tracking_confidence=0.5)
    frames = []
    with vision.PoseLandmarker.create_from_options(opts) as lm:
        for i, (t, rgb) in enumerate(media.frames_rgb(path, FPS, 640, start, end, turn)):
            img = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb.copy())
            r = lm.detect_for_video(img, round(i * 1000 / FPS) + 1)
            if r.pose_landmarks:
                p = r.pose_landmarks[0]
                frames.append({k: (p[i_].x, p[i_].y, p[i_].visibility if p[i_].visibility is not None else 1.0, p[i_].z)
                               for k, i_ in KEEP.items()})
            else:
                frames.append(None)
    return {"fps": FPS, "start": start, "frames": frames}


def at(data, t):
    """Landmarks at source time t, interpolated between samples and lightly smoothed (±1)."""
    if not data or not data["frames"]:
        return None
    f = (t - data["start"]) * data["fps"]
    i0 = math.floor(f)
    n = len(data["frames"])
    pick = lambda i: data["frames"][max(0, min(n - 1, i))]
    out = {}
    for k in KEEP:
        x = y = v = w = z = 0.0
        has_z = True
        for i, wt in ((i0 - 1, 0.25), (i0, 1 - (f - i0)), (i0 + 1, f - i0), (i0 + 2, 0.25)):
            fr = pick(i)
            if not fr:
                continue
            q = fr[k]
            x += q[0] * wt; y += q[1] * wt; v += q[2] * wt; w += wt
            if len(q) > 3:
                z += q[3] * wt
            else:
                has_z = False
        if w > 0:
            out[k] = (x / w, y / w, v / w, z / w) if has_z else (x / w, y / w, v / w)
    return out or None


def smoothed(data, t, names, radius=4):
    """Median of each landmark over ±radius samples (visible samples only): steady lines for
    points that barely move, like the feet. Returns {name: (x, y, v)}."""
    if not data or not data["frames"]:
        return {}
    n = len(data["frames"])
    i0 = max(0, min(n - 1, round((t - data["start"]) * data["fps"])))
    out = {}
    for k in names:
        pts = [fr[k] for fr in data["frames"][max(0, i0 - radius):i0 + radius + 1]
               if fr and fr.get(k) and fr[k][2] > 0.5]
        if pts:
            xs, ys = sorted(p[0] for p in pts), sorted(p[1] for p in pts)
            m = len(pts) // 2
            med = lambda v: v[m] if len(v) % 2 else (v[m - 1] + v[m]) / 2
            out[k] = (med(xs), med(ys), 1.0)
    return out


HEAD_ABOVE_EARS = 1.6     # head top (with a cap) sits ~1.4-1.55 ear-widths above the ears, front view


def body_box(lm, aspect=None):
    """Normalized source-frame boxes for a pose: whole body (with an estimated head top), the
    occupied area text must avoid (body plus hands past the wrists), face, and the knee and foot
    areas. None if the body isn't visible enough."""
    if not lm:
        return None
    # the hand landmarks (added for the Body Engineer) stay out, so reels keep the framing they had before them
    vis = {k: v for k, v in lm.items() if v and v[2] > 0.5 and k not in HAND_KEYS}
    if len(vis) < 6:
        return None
    xs, ys = [v[0] for v in vis.values()], [v[1] for v in vis.values()]
    hands = [(vis[w][0] + 0.45 * (vis[w][0] - vis[e][0]), vis[w][1] + 0.45 * (vis[w][1] - vis[e][1]))
             for w, e in (("lWrist", "lElbow"), ("rWrist", "rElbow")) if w in vis and e in vis]
    top = min(ys)
    head = [vis[k] for k in ("nose", "lEar", "rEar") if k in vis]
    sh = [vis[k] for k in ("lShoulder", "rShoulder") if k in vis]
    face = None
    if head:
        hx, hy = [p[0] for p in head], [p[1] for p in head]
        neck = (sum(p[1] for p in sh) / len(sh) - min(hy)) if sh else 0.08
        r = max(abs(neck) * 0.75, max(hx) - min(hx), 0.02)
        face = (min(hx) - r * 0.6, min(hy) - r * 1.1, max(hx) + r * 0.6, max(hy) + r * 0.7)
        top = min(top, face[1])
    def area(names, pad):
        pts = [vis[k] for k in names if k in vis]
        if not pts:
            return None
        return (min(p[0] for p in pts) - pad, min(p[1] for p in pts) - pad,
                max(p[0] for p in pts) + pad, max(p[1] for p in pts) + pad)
    # Text placement uses a tighter head top measured from the ears (aspect = source width / height,
    # so ear width converts to vertical units). Auto framing keeps the older, looser estimate.
    occ_top = top
    if aspect and "lEar" in vis and "rEar" in vis:
        ear_y = (vis["lEar"][1] + vis["rEar"][1]) / 2
        head_top = ear_y - HEAD_ABOVE_EARS * abs(vis["lEar"][0] - vis["rEar"][0]) * aspect
        occ_top = min(min(ys), head_top)
    occ = (min(xs + [h[0] for h in hands]), min([occ_top] + [h[1] for h in hands]),
           max(xs + [h[0] for h in hands]), max(ys + [h[1] for h in hands]))
    return {"body": (min(xs), top, max(xs), max(ys)), "occupied": occ, "face": face,
            "knees": area(("lKnee", "rKnee"), 0.04),
            "feet": area(("lAnkle", "rAnkle", "lHeel", "rHeel", "lFoot", "rFoot"), 0.03),
            "torso": area(("lShoulder", "rShoulder", "lHip", "rHip"), 0.0)}


def draw(img, now, setup, rect, lines, brand, W, H, steady=None, opts=None):
    """Draw the chosen lines for landmarks `now` (and frozen `setup`) on an RGBA image.
    rect = (dx, dy, dw, dh): where the source frame sits in the output frame.
    steady: smoothed landmarks for toe_plumb / knee markers; opts: {"toe_offset", "knee_marker"}."""
    from PIL import ImageDraw  # lazy: the phone's server installs the bare core, without Pillow
    opts = opts or {}
    if not now or not (lines or opts.get("knee_marker")):
        return False
    s = opts.get("px_scale") or min(W, H) / 1080          # px_scale: a split pane uses the frame's scale
    style = brand.pose
    line_c = brand.colors.get(style.get("line"), style.get("line") or "#D4B896")
    ref_c = style.get("reference", "#FFFFFF")
    W0 = style.get("width", 8) * s
    dx, dy, dw, dh = rect
    P = lambda q: (dx + q[0] * dw, dy + q[1] * dh)
    ok = lambda *qs: all(q and q[2] > 0.5 for q in qs)
    mid = lambda a, c: ((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, min(a[2], c[2]))
    d = ImageDraw.Draw(img, "RGBA")

    def seg(a, c, color, width=W0, dash=None):
        for col, wd in (((0, 0, 0, 128), width + 4 * s), (hex_rgba(color), width)):
            if not dash:
                d.line([a, c], fill=col, width=max(1, round(wd)))
                continue
            L = math.dist(a, c)
            if L == 0:
                continue
            ux, uy = (c[0] - a[0]) / L, (c[1] - a[1]) / L
            pos, on, (on_len, off_len) = 0.0, True, (dash[0] * s, dash[1] * s)
            while pos < L:
                step = min(on_len if on else off_len, L - pos)
                if on:
                    d.line([(a[0] + ux * pos, a[1] + uy * pos), (a[0] + ux * (pos + step), a[1] + uy * (pos + step))],
                           fill=col, width=max(1, round(wd)))
                pos += step; on = not on

    def extended(a, c, ext=0.35):
        A, C = P(a), P(c)
        vx, vy = C[0] - A[0], C[1] - A[1]
        return (A[0] - vx * ext, A[1] - vy * ext), (C[0] + vx * ext, C[1] + vy * ext)

    def dot(q, color, r=9):
        x, y = P(q); r *= s
        d.rectangle((x - r - 2 * s, y - r - 2 * s, x + r + 2 * s, y + r + 2 * s), fill=(0, 0, 0, 255))
        d.rectangle((x - r, y - r, x + r, y + r), fill=hex_rgba(color))

    drew = False
    dash = (18, 12)
    if "setup" in lines and setup:
        for a, c in (("lShoulder", "rShoulder"), ("lHip", "rHip")):
            if ok(setup.get(a), setup.get(c)):
                seg(*extended(setup[a], setup[c]), ref_c, 5 * s, dash); drew = True
    if "head" in lines and setup and ok(setup.get("nose")):
        y = P(setup["nose"])[1]
        seg((0, y), (W, y), ref_c, 5 * s, dash)
        if ok(now.get("nose")):
            dot(now["nose"], line_c)
        drew = True
    if "plumb" in lines and setup and ok(setup.get("lAnkle"), setup.get("rAnkle")):
        x = P(mid(setup["lAnkle"], setup["rAnkle"]))[0]
        seg((x, 0), (x, H), ref_c, 5 * s, dash); drew = True
    if "toe_plumb" in lines and (steady or opts.get("toe_points")):
        # A vertical line straight up from each foot's toe. MediaPipe tracks roughly the second toe;
        # an offset shifts the line toward the big toe (toward the body's midline) in units of foot
        # length, so inside/outside is per leg whichever way the camera mirrors.
        # "left"/"right" in toe_points and toe_offset_left/right mean the side of the FRAME.
        steady = steady or {}
        points = opts.get("toe_points") or {}
        tracked = []
        for toe, heel, hip, ankle in (("lFoot", "lHeel", "lHip", "lAnkle"), ("rFoot", "rHeel", "rHip", "rAnkle")):
            if steady.get(toe):
                T = P(steady[toe])
                leg = math.dist(P(steady[hip]), P(steady[ankle])) if steady.get(hip) and steady.get(ankle) else 0
                foot = max(math.dist(P(steady[heel]), T) if steady.get(heel) else 0, 0.3 * leg)
                tracked.append({"T": T, "leg": leg, "foot": foot})
        hip_ys = [P(steady[k])[1] for k in ("lHip", "rHip") if steady.get(k)]
        hip_x = [P(steady[k])[0] for k in ("lHip", "rHip") if steady.get(k)]
        centre = sum(hip_x) / len(hip_x) if hip_x else dx + dw / 2
        sides = {}
        if len(tracked) == 2:
            a, b = sorted(tracked, key=lambda f: f["T"][0])
            sides = {"left": a, "right": b}
        elif tracked:
            sides = {"left" if tracked[0]["T"][0] < centre else "right": tracked[0]}
        for side in ("left", "right"):
            f = sides.get(side)
            other = sides.get("right" if side == "left" else "left")
            ref = f or other                      # a toe_points line still needs a toe height
            if not ref:
                continue
            ty = ref["T"][1]
            if side in points:
                x = dx + float(points[side]) * dw        # exact position: no tracking, no offset
            elif f:
                x = f["T"][0]
                offset = float(opts.get(f"toe_offset_{side}", opts.get("toe_offset", 0)) or 0)
                if offset and other:              # direction comes from the other foot, as before
                    x += offset * f["foot"] * (1 if other["T"][0] > x else -1)   # + inward, - outward
            else:
                continue
            leg, foot = ref["leg"], ref["foot"]
            top = (min(hip_ys) if hip_ys else ty - 2.2 * max(foot, 40 * s)) - 0.15 * max(leg, foot * 3)
            seg((x, ty + 6 * s), (x, max(0, top)), line_c, 6 * s)
            seg((x - 22 * s, ty + 6 * s), (x + 22 * s, ty + 6 * s), line_c, 6 * s)
            drew = True
    if opts.get("knee_marker") and steady:
        for k in ("lKnee", "rKnee"):
            if steady.get(k):
                x, y = P(steady[k]); r = 13 * s
                d.ellipse((x - r - 3 * s, y - r - 3 * s, x + r + 3 * s, y + r + 3 * s), fill=(0, 0, 0, 255))
                d.ellipse((x - r, y - r, x + r, y + r), fill=hex_rgba(ref_c))
                drew = True
    if "legs" in lines:
        for h, k, a in (("lHip", "lKnee", "lAnkle"), ("rHip", "rKnee", "rAnkle")):
            if ok(now.get(h), now.get(k), now.get(a)):
                seg(P(now[h]), P(now[k]), "#FFFFFF", 6 * s); seg(P(now[k]), P(now[a]), "#FFFFFF", 6 * s)
                dot(now[k], line_c, 8); drew = True
    if "shoulders" in lines and ok(now.get("lShoulder"), now.get("rShoulder")):
        seg(*extended(now["lShoulder"], now["rShoulder"]), line_c); drew = True
    if "hips" in lines and ok(now.get("lHip"), now.get("rHip")):
        seg(*extended(now["lHip"], now["rHip"]), line_c); drew = True
    if "spine" in lines and ok(now.get("lHip"), now.get("rHip"), now.get("lShoulder"), now.get("rShoulder")):
        hip, sh = P(mid(now["lHip"], now["rHip"])), P(mid(now["lShoulder"], now["rShoulder"]))
        vx, vy = sh[0] - hip[0], sh[1] - hip[1]
        seg((hip[0] - vx * 0.15, hip[1] - vy * 0.15), (sh[0] + vx * 0.25, sh[1] + vy * 0.25), line_c)
        deg = round(abs(math.atan2(vx, -vy)) * 180 / math.pi)
        font = _font(brand.font_path(brand.get("fonts", [{}])[0].get("family", "")), 64 * s)
        lx, ly = sh[0] + 30 * s, sh[1] - 40 * s
        d.text((lx + 5 * s, ly + 5 * s), f"{deg}°", font=font, anchor="lm", fill=(0, 0, 0, 255))
        d.text((lx, ly), f"{deg}°", font=font, anchor="lm", fill=hex_rgba(line_c))
        drew = True
    return drew


STEADY = ("lFoot", "rFoot", "lHeel", "rHeel", "lAnkle", "rAnkle", "lHip", "rHip")


def frame(now, setup, rect, lines, brand, W, H, data=None, t=None, opts=None):
    from PIL import Image  # lazy: the phone's server installs the bare core, without Pillow
    steady = None
    if data is not None and ("toe_plumb" in lines or (opts or {}).get("knee_marker")):
        steady = smoothed(data, t, STEADY, radius=4)                    # feet: ±0.27 s median
        steady.update(smoothed(data, t, ("lKnee", "rKnee"), radius=1))  # knees move: ±1 sample
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    return img if draw(img, now, setup, rect, lines, brand, W, H, steady, opts) else None
