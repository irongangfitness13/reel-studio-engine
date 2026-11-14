"""Pose tracking -> automated reference lines (port of Reel Studio's web/pose.js).

MediaPipe PoseLandmarker (pose_landmarker_full.task) runs on frames decoded by ffmpeg at 15/s;
lines are drawn with Pillow onto transparent frames that render.py layers under the text.

Lines: shoulders, hips, spine (with angle label), legs (knee tracking), and frozen references
taken from the clip's first frame: setup (shoulder + hip lines), head (head height), plumb.
"""
import math

from PIL import Image, ImageDraw

from . import media
from .text import _font, hex_rgba

FPS = 15
KEEP = {"nose": 0, "lEar": 7, "rEar": 8, "lShoulder": 11, "rShoulder": 12, "lElbow": 13, "rElbow": 14,
        "lWrist": 15, "rWrist": 16, "lHip": 23, "rHip": 24, "lKnee": 25, "rKnee": 26, "lAnkle": 27,
        "rAnkle": 28, "lFoot": 31, "rFoot": 32}
LINES = ("shoulders", "hips", "spine", "legs", "setup", "head", "plumb")


def analyze(path, model_path, start=0.0, end=None):
    """-> {"fps", "start", "frames": [ {name: (x, y, visibility)} | None ]} for [start, end]."""
    import mediapipe as mp
    from mediapipe.tasks.python import BaseOptions, vision
    opts = vision.PoseLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=str(model_path)),
        running_mode=vision.RunningMode.VIDEO, num_poses=1,
        min_pose_detection_confidence=0.5, min_tracking_confidence=0.5)
    frames = []
    with vision.PoseLandmarker.create_from_options(opts) as lm:
        for i, (t, rgb) in enumerate(media.frames_rgb(path, FPS, 640, start, end)):
            img = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb.copy())
            r = lm.detect_for_video(img, round(i * 1000 / FPS) + 1)
            if r.pose_landmarks:
                p = r.pose_landmarks[0]
                frames.append({k: (p[i_].x, p[i_].y, p[i_].visibility if p[i_].visibility is not None else 1.0)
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
        x = y = v = w = 0.0
        for i, wt in ((i0 - 1, 0.25), (i0, 1 - (f - i0)), (i0 + 1, f - i0), (i0 + 2, 0.25)):
            fr = pick(i)
            if not fr:
                continue
            q = fr[k]
            x += q[0] * wt; y += q[1] * wt; v += q[2] * wt; w += wt
        if w > 0:
            out[k] = (x / w, y / w, v / w)
    return out or None


def draw(img, now, setup, rect, lines, brand, W, H):
    """Draw the chosen lines for landmarks `now` (and frozen `setup`) on an RGBA image.
    rect = (dx, dy, dw, dh): where the source frame sits in the output frame."""
    if not now or not lines:
        return False
    s = min(W, H) / 1080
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


def frame(now, setup, rect, lines, brand, W, H):
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    return img if draw(img, now, setup, rect, lines, brand, W, H) else None
