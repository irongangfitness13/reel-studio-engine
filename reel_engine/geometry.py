"""Straightening footage: quarter turns, horizon level (camera roll) and the crop that hides the corners.

Level is measured from the scene, not the person: near-vertical straight edges (door frames, racks, pillars,
box edges) are found with OpenCV's line segment detector (OpenCV already comes with mediapipe), the person's
area is masked out, and the point where those edges meet (their vanishing point) gives the camera's roll.
That works when the camera is pitched up or down, where vertical edges lean in toward each other.

Angles: `tilt` is how many degrees the picture leans clockwise; the correction turns it back the same amount
counter-clockwise. `turn` is 0/90/180/270: degrees to turn the stored picture clockwise so it is upright.
"""
import math
import statistics

import numpy as np

from . import media

TURN_FILTER = {90: "transpose=1,", 180: "hflip,vflip,", 270: "transpose=2,"}


def turned_size(w, h, turn):
    return (h, w) if turn in (90, 270) else (w, h)


def pre_filter(turn=0, tilt=0.0):
    """ffmpeg filters (ending in a comma) that turn and level a source, before it is scaled and cropped."""
    f = TURN_FILTER.get(turn, "")
    if tilt:
        f += f"rotate=a={-math.radians(tilt):.6f}:ow=iw:oh=ih:c=black:bilinear=1,"
    return f


# ---- levelling maths (pixel coordinates centred on the frame, y down) ---------------------------------
def _rot(x, y, deg):
    """Turn a point counter-clockwise on screen by `deg` (y grows downward)."""
    a = math.radians(deg)
    return x * math.cos(a) + y * math.sin(a), -x * math.sin(a) + y * math.cos(a)


def level_point(x, y, sw, sh, tilt):
    """Normalized source point -> where it lands after the picture is levelled (same frame size)."""
    if not tilt:
        return x, y
    px, py = _rot((x - 0.5) * sw, (y - 0.5) * sh, tilt)
    return px / sw + 0.5, py / sh + 0.5


def unlevel_point(x, y, sw, sh, tilt):
    return level_point(x, y, sw, sh, -tilt) if tilt else (x, y)


def level_pose(data, sw, sh, tilt):
    """Pose samples moved into the levelled picture (visibility unchanged)."""
    if not data or not tilt:
        return data
    frames = []
    for fr in data["frames"]:
        if not fr:
            frames.append(fr)
            continue
        out = {}
        for k, v in fr.items():
            x, y = level_point(v[0], v[1], sw, sh, tilt)
            out[k] = (x, y, v[2])
        frames.append(out)
    return {**data, "frames": frames}


def window_ok(x0, y0, x1, y1, sw, sh, tilt):
    """True if the source window [x0..x1] x [y0..y1] (pixels of the levelled picture) holds no corner
    that the rotation left empty."""
    if not tilt:
        return True
    for x, y in ((x0, y0), (x1, y0), (x0, y1), (x1, y1)):
        px, py = _rot(x - sw / 2, y - sh / 2, -tilt)          # back into the stored picture
        if abs(px) > sw / 2 + 0.5 or abs(py) > sh / 2 + 0.5:
            return False
    return True


# ---- detection -------------------------------------------------------------------------------------
def grab(path, t, width, turn=0):
    """One RGB frame at source time t, scaled to `width`, turned upright."""
    info = media.probe(path)
    w, h = turned_size(info["width"], info["height"], turn)
    height = max(2, round(h * width / w / 2) * 2)
    out = media.run(["-v", "error", "-ss", f"{max(0.0, t):.3f}", "-i", str(path), "-frames:v", "1", "-an",
                     "-vf", f"{TURN_FILTER.get(turn, '')}scale={width}:{height}", "-f", "rawvideo",
                     "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
    if len(out) < width * height * 3:
        return None
    return np.frombuffer(out[:width * height * 3], dtype=np.uint8).reshape(height, width, 3)


def segments(rgb, person=None, max_dev=25.0):
    """Near-vertical straight edges [(x1, y1, x2, y2, length)], top point first, skipping any whose middle
    is inside `person` (a pixel box)."""
    import cv2
    g = cv2.cvtColor(np.ascontiguousarray(rgb), cv2.COLOR_RGB2GRAY)
    H, W = g.shape
    found = cv2.createLineSegmentDetector(cv2.LSD_REFINE_STD).detect(g)[0]
    out = []
    if found is None:
        return out
    for x1, y1, x2, y2 in found.reshape(-1, 4):
        if y2 < y1:
            x1, y1, x2, y2 = x2, y2, x1, y1
        L = math.hypot(x2 - x1, y2 - y1)
        if L < 0.04 * H or abs(math.degrees(math.atan2(x2 - x1, y2 - y1))) > max_dev:
            continue
        if person is not None:
            px0, py0, px1, py1 = person
            if px0 <= (x1 + x2) / 2 <= px1 and py0 <= (y1 + y2) / 2 <= py1:
                continue
        out.append((float(x1), float(y1), float(x2), float(y2), L))
    return out


def roll(segs, W, H, iters=400, seed=0):
    """Clockwise lean of the picture (degrees) from where the near-vertical edges meet: RANSAC over pairs of
    edges, then a length-weighted fit to the agreeing ones. -> (tilt, share of edge length that agrees, count)."""
    if len(segs) < 4:
        return None, 0.0, 0
    cx, cy = W / 2, H / 2
    P = np.array([[x1 - cx, y1 - cy, 1.0] for x1, y1, *_ in segs])
    Q = np.array([[x2 - cx, y2 - cy, 1.0] for _, _, x2, y2, _ in segs])
    lines = np.cross(P, Q)
    lines /= np.linalg.norm(lines[:, :2], axis=1, keepdims=True)
    w = np.array([s[4] for s in segs])
    mid, d_seg = (P + Q)[:, :2] / 2, (Q - P)[:, :2]

    def err(v):                               # angle between each edge and the direction to v (degrees)
        d = np.tile(v[:2], (len(segs), 1)) if abs(v[2]) < 1e-9 * np.linalg.norm(v) else v[:2] / v[2] - mid
        a = np.degrees(np.abs(np.arctan2(d[:, 0] * d_seg[:, 1] - d[:, 1] * d_seg[:, 0],
                                         d[:, 0] * d_seg[:, 0] + d[:, 1] * d_seg[:, 1])))
        return np.minimum(a, 180 - a)

    rng = np.random.default_rng(seed)
    best, best_score = None, -1.0
    for _ in range(iters):
        i, j = rng.choice(len(segs), 2, replace=False)
        v = np.cross(lines[i], lines[j])
        if not np.isfinite(v).all() or not np.linalg.norm(v):
            continue
        score = w[err(v) < 1.0].sum()
        if score > best_score:
            best, best_score = v, score
    if best is None:
        return None, 0.0, 0
    inl = err(best) < 1.0
    if inl.sum() < 4:
        return None, 0.0, int(inl.sum())
    v = np.linalg.svd(lines[inl] * w[inl, None])[2][-1]
    d = v[:2] if abs(v[2]) < 1e-9 * np.linalg.norm(v) else v[:2] / v[2]
    if d[1] < 0:
        d = -d
    return float(-math.degrees(math.atan2(d[0], d[1]))), float(w[inl].sum() / w.sum()), int(inl.sum())


def measure_tilt(path, times, turn=0, people=None, width=720):
    """Tilt measured on several frames. people: {time: normalized body box} to mask out.
    -> {"tilt", "frames": [...], "agree", "confident", "why"}"""
    per = []
    for t in times:
        rgb = grab(path, t, width, turn)
        if rgb is None:
            continue
        H, W = rgb.shape[:2]
        box = (people or {}).get(t)
        mask = None
        if box:
            pad = 0.03
            mask = ((box[0] - pad) * W, (box[1] - pad) * H, (box[2] + pad) * W, (box[3] + pad) * H)
        tl, share, n = roll(segments(rgb, mask), W, H)
        if tl is not None:
            per.append({"t": round(t, 2), "tilt": round(tl, 2), "share": round(share, 2), "edges": n})
    good = [p for p in per if p["share"] >= 0.35 and p["edges"] >= 5]
    if len(good) < max(2, len(times) // 2):
        return {"tilt": None, "frames": per, "confident": False,
                "why": "not enough straight vertical edges in the scene"}
    vals = [p["tilt"] for p in good]
    med = statistics.median(vals)
    spread = statistics.median(abs(v - med) for v in vals)
    ok = spread <= 0.6
    return {"tilt": round(med, 2), "frames": per, "spread": round(spread, 2), "confident": ok,
            "why": "" if ok else f"frames disagree (spread {spread:.1f} deg)"}


def measure_turn(path, times, model_path, width=480):
    """Which quarter turn makes the person upright: {0: score, 90: ..., 180: ..., 270: ...}.
    Score per frame: visibility x how upright the shoulders sit over the hips (1 upright, -1 upside down)."""
    import mediapipe as mp
    from mediapipe.tasks.python import BaseOptions, vision
    opts = vision.PoseLandmarkerOptions(base_options=BaseOptions(model_asset_path=str(model_path)),
                                        running_mode=vision.RunningMode.IMAGE, num_poses=1)
    scores = {0: 0.0, 90: 0.0, 180: 0.0, 270: 0.0}
    with vision.PoseLandmarker.create_from_options(opts) as lm:
        for t in times:
            base = grab(path, t, width)
            if base is None:
                continue
            for turn in scores:
                img = np.ascontiguousarray(np.rot90(base, k=-(turn // 90)))       # clockwise quarter turns
                r = lm.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=img))
                if not r.pose_landmarks:
                    continue
                p = r.pose_landmarks[0]
                h, w = img.shape[:2]
                sh = ((p[11].x + p[12].x) / 2 * w, (p[11].y + p[12].y) / 2 * h)
                hp = ((p[23].x + p[24].x) / 2 * w, (p[23].y + p[24].y) / 2 * h)
                L = math.dist(sh, hp) or 1
                vis = min(p[i].visibility or 0 for i in (11, 12, 23, 24))
                scores[turn] += vis * (hp[1] - sh[1]) / L
    n = max(1, len(times))
    return {k: round(v / n, 2) for k, v in scores.items()}
