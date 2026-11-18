"""Cover images for reels / shorts: a frame from the reel, the brand logo, or a still image, with an optional
title and subtitle in the brand's styles.

Text is kept inside the part of the cover that every surface shows: in a vertical (9:16) cover that is the middle
3:4 (the Instagram profile grid crops to it) and below the app's top bar and above its bottom caption block. With a
person in the picture, the title goes above the head, else just below the chin, else below the feet.
"""
import math

import numpy as np
from PIL import Image, ImageFilter, ImageOps

HEAD_MARGIN = 0.03        # same clear space above the head as auto text in the video (fraction of height)
GAP = 0.015               # between title and subtitle, and below the chin (fraction of height)
CHIN_BELOW_NOSE = 0.55    # ear-widths
HEAD_ABOVE_EARS = 1.6     # ear-widths (front view, cap included)


def needs_video(cv):
    """Whether a cover needs the reel's frames (and so the whole timeline)."""
    return cv["from"] == "frame" or (cv["from"] == "logo" and cv.get("background") == "frame")


def text_zone(W, H):
    """Top and bottom (px) text may use on a cover."""
    if H / W >= 1.5:
        grid = (H - W * 4 / 3) / 2                    # profile grid: centre 3:4
        return max(210 / 1920 * H, grid), min(H - 420 / 1920 * H, H - grid)
    return 0.06 * H, 0.90 * H


def fill(img, W, H, fx=0.5, fy=0.5):
    """Scale and crop an image to fill W x H, crop position fx/fy (0..1)."""
    img = ImageOps.exif_transpose(img).convert("RGB")
    s = max(W / img.width, H / img.height)
    w2, h2 = max(W, round(img.width * s)), max(H, round(img.height * s))
    img = img.resize((w2, h2), Image.LANCZOS)
    x, y = round((w2 - W) * min(1, max(0, fx))), round((h2 - H) * min(1, max(0, fy)))
    return img.crop((x, y, x + W, y + H))


def logo_image(brand):
    """The brand logo, trimmed to its visible pixels."""
    logo = Image.open(brand.asset("logo")).convert("RGBA")
    box = logo.getchannel("A").point(lambda a: 255 if a > 12 else 0).getbbox()
    return logo.crop(box) if box else logo


def backdrop(base, darken=0.55, blur=0.03):
    """A blurred, darkened copy of a frame, as a background behind a logo."""
    W, H = base.size
    b = base.convert("RGB").filter(ImageFilter.GaussianBlur(max(1, blur * W)))
    return Image.blend(b, Image.new("RGB", (W, H), (0, 0, 0)), darken)


def badge(img, brand, s):
    """The brand logo in the watermark corner (brand.json "watermark" settings)."""
    wm = brand.watermark
    logo = Image.open(brand.asset("logo")).convert("RGBA")
    width, margin = round(int(wm.get("width", 150)) * s), round(int(wm.get("margin", 48)) * s)
    logo = logo.resize((width, max(1, round(logo.height * width / logo.width))), Image.LANCZOS)
    a = logo.getchannel("A").point(lambda v: round(v * float(wm.get("opacity", 0.9))))
    logo.putalpha(a)
    corner = wm.get("corner", "top-right")
    x = margin if "left" in corner else img.width - logo.width - margin
    y = margin if "top" in corner else img.height - logo.height - margin
    img.alpha_composite(logo, (x, y))


def still_pose(rgb, model_path):
    """Pose landmarks on one still image (normalized), or None."""
    import mediapipe as mp
    from mediapipe.tasks.python import BaseOptions, vision
    from .pose import KEEP
    opts = vision.PoseLandmarkerOptions(base_options=BaseOptions(model_asset_path=str(model_path)),
                                        running_mode=vision.RunningMode.IMAGE, num_poses=1)
    with vision.PoseLandmarker.create_from_options(opts) as lm:
        r = lm.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(rgb)))
    if not r.pose_landmarks:
        return None
    p = r.pose_landmarks[0]
    return {k: (p[i].x, p[i].y, p[i].visibility if p[i].visibility is not None else 1.0) for k, i in KEEP.items()}


def person_lines(lm, aspect):
    """Head top, chin and feet (normalized y) for one pose; aspect = width / height. None if no body."""
    if not lm:
        return None
    vis = {k: v for k, v in lm.items() if v and v[2] > 0.5}
    if len(vis) < 6:
        return None
    ys = [v[1] for v in vis.values()]
    out = {"head": min(ys), "chin": None, "feet": max(ys)}
    if "lEar" in vis and "rEar" in vis:
        ear_w = abs(vis["lEar"][0] - vis["rEar"][0]) * aspect
        ear_y = (vis["lEar"][1] + vis["rEar"][1]) / 2
        out["head"] = min(out["head"], ear_y - HEAD_ABOVE_EARS * ear_w)
        if "nose" in vis:
            out["chin"] = vis["nose"][1] + CHIN_BELOW_NOSE * ear_w
    return out


def place_stack(heights, W, H, person=None, y=None, under=None):
    """Top edge (px) for a stack of text blocks [h1, h2, ...] with GAP between them, and how it was chosen.
    person: {"head", "chin", "feet"} in px. y: a fixed centre (0..1). under: px to start below (logo)."""
    gap = GAP * H
    total = sum(heights) + gap * (len(heights) - 1)
    lo, hi = text_zone(W, H)
    if y is not None:
        return min(max(y * H - total / 2, 0), H - total), "fixed"
    if under is not None:
        return min(max(under + gap * 2, lo), hi - total), "under the logo"
    if person:
        top = person["head"] - HEAD_MARGIN * H - total
        if top >= lo:
            return top, "above the head"
        if person.get("chin") is not None and person["chin"] + gap + total <= hi:
            return max(lo, person["chin"] + gap), "below the chin"
        if person["feet"] + gap + total <= hi:
            return person["feet"] + gap, "below the feet"
        return lo, "top of the safe area (no clear space; overlaps the person)"
    return lo + (hi - lo - total) * 0.25, "upper part of the safe area"


def draw_stack(img, text, items, top, x=None):
    """Draw [(text, style, scale, up, down)] one under another from `top` (px)."""
    gap = GAP * img.height
    y = top
    for t, style, scale, up, down in items:
        text.draw(img, t, style, (y + up) / img.height, scale, x)
        y += up + down + gap


def save(img, path, quality=92):
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.suffix.lower() == ".png":
        img.save(path)
    else:
        img.convert("RGB").save(path, quality=quality, subsampling=0, optimize=True)
    return path


def sharpness(rgb):
    """Focus measure (variance of the Laplacian) on a small grey frame."""
    import cv2
    g = cv2.cvtColor(np.ascontiguousarray(rgb), cv2.COLOR_RGB2GRAY)
    return float(cv2.Laplacian(g, cv2.CV_64F).var())


def score(vis, sharp):
    return (0.25 + vis) * math.log1p(sharp)
