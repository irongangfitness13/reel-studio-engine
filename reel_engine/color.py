"""Per-clip color correction (same math as Reel Studio's render.py / web/color.js).

Settings: exposure (stops, -1..1), contrast (0.6..1.6), saturation (0..2),
temperature (-1 cool .. 1 warm), tint (-1 green .. 1 magenta).
"""
import numpy as np

from . import media

LUMA = (0.2126, 0.7152, 0.0722)
DEFAULTS = {"exposure": 0.0, "contrast": 1.0, "saturation": 1.0, "temperature": 0.0, "tint": 0.0}


def is_identity(c):
    return not c or all(abs(float(c.get(k, d)) - d) < 1e-3 for k, d in DEFAULTS.items())


def matrix(c):
    e, con = float(c.get("exposure", 0)), float(c.get("contrast", 1))
    sat, temp, tint = float(c.get("saturation", 1)), float(c.get("temperature", 0)), float(c.get("tint", 0))
    g = 2 ** e
    gains = (g * (1 + 0.15 * temp + 0.05 * tint), g * (1 - 0.10 * tint), g * (1 - 0.15 * temp + 0.05 * tint))
    sat_m = [[(1 - sat) * LUMA[j] + (sat if i == j else 0) for j in range(3)] for i in range(3)]
    return [[gains[i] * sat_m[i][j] for j in range(3)] for i in range(3)], con


def ffmpeg_filter(c):
    """Filter-chain fragment (leading comma) or '' for no change."""
    if is_identity(c):
        return ""
    m, con = matrix(c)
    n = "rgb"
    mix = ":".join(f"{n[i]}{n[j]}={m[i][j]:.5f}" for i in range(3) for j in range(3))
    lut = f"(val-128)*{con:.4f}+128"
    return f",format=gbrp,colorchannelmixer={mix},lutrgb=r='{lut}':g='{lut}':b='{lut}'"


def auto(path, at):
    """Suggest a correction from the frame at `at` seconds: gray-world white balance, mid-gray
    exposure and a 2nd-98th percentile contrast stretch, damped so it never looks processed."""
    frame = next(iter(media.frames_rgb(path, fps=1, width=160, start=at, end=at + 1)), None)
    if frame is None:
        return dict(DEFAULTS)
    px = frame[1].reshape(-1, 3).astype(np.float64)
    R, G, B = px.mean(axis=0)
    lum = np.sort(px @ np.array(LUMA))
    p = lambda q: lum[min(len(lum) - 1, int(q * len(lum)))]
    clamp = lambda v, a, b: min(b, max(a, v))
    ratio = B / max(1, R)
    tint_ratio = G / max(1, (R + B) / 2)
    r2 = lambda v: round(float(v), 2)
    return {
        "exposure": r2(clamp(0.7 * np.log2(115 / max(8, lum.mean())), -1, 1)),
        "contrast": r2(clamp(230 / max(40, p(0.98) - p(0.02)), 0.9, 1.3)),
        "saturation": 1.05,
        "temperature": r2(clamp(0.7 * (ratio - 1) / (0.15 * (ratio + 1)), -1, 1)),
        "tint": r2(clamp(0.7 * (tint_ratio - 1) / 0.15, -1, 1)),
    }
