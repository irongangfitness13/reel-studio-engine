"""The Body Engineer skeleton: bones, joints, the big-toe line and the card's key reads as labels,
drawn with Pillow onto a transparent RGBA frame (the pose.py approach)."""
import os
from functools import lru_cache
from pathlib import Path

from PIL import ImageDraw, ImageFont

from ..text import _font, hex_rgba
from . import geometry as g
from . import units
from .cards.goblet_squat import FOOT_LEN, TOE_LINE_SHIFT

ACCENT = "#D4B896"
REFERENCE = "#FFFFFF"
PUNCH = "#A82323"
DEFAULT_HEIGHT_M = 1.78

SIDES = (("left", "l"), ("right", "r"))
# read id -> (landmark the label sits next to, per side?) ; trunk_angle sits at the shoulder midpoint
LABEL_AT = {"knee_vs_toe_line": "Knee", "pronation": "Ankle", "heel_lift": "Heel"}


def label_text(read_id, value, unit, tag, plain=False):
    """"-3.2 cm" for a measured read; "0.4 (inferred)" for any other tag. One decimal; unit when non-empty.
    plain: what a client reads, units.format_value ("-1.5 in", "30°"; "" for a read with no unit), no tag."""
    if plain:
        return units.format_value(value, unit)
    text = f"{value:.1f}" + (f" {unit}" if unit else "")
    return text if tag == "measured" else f"{text} ({tag})"


@lru_cache(maxsize=1)
def default_font_path():
    """The brand font (pose.py's pattern), or None when there is no brand folder or font."""
    try:
        from ..brand import Brand
        assets = Path(os.environ.get("REEL_ENGINE_ASSETS") or Path.cwd() / "assets")
        brand = Brand(assets / "brand" / "iron-gang")
        return str(brand.font_path(brand.get("fonts", [{}])[0].get("family", "")))
    except Exception:
        return None


def _load_font(path, size):
    path = path or default_font_path()
    if path and Path(path).exists():
        try:
            return _font(path, size)
        except OSError:
            pass
    try:
        return ImageFont.load_default(size=max(1, round(size)))
    except TypeError:               # old Pillow: fixed-size default font
        return ImageFont.load_default()


def _seen(lm, name):
    q = (lm or {}).get(name)
    return bool(q) and q[2] >= g.VISIBLE


def skeleton(img, lm, px_per_m, reads_now, opts):
    """Draw the skeleton for landmarks `lm` (pose.at output, normalised) on RGBA `img`; reads_now is
    {read_id: Read or {"left": Read, "right": Read}} for the current rep. Returns False and draws nothing
    when neither side's hip, knee and ankle are all seen (a side view's far leg is often hidden: the near leg
    draws). Each bone needs both ends seen; a per-side label or toe line needs its side's hip, knee and ankle.
    opts: alpha (0..1, multiplies every colour), font (path), thresholds ({read_id: threshold}: a read beyond
    it is drawn in the punch colour), height_m (for the foot length behind the toe line, default 1.78), plain (labels in US units with no tag words or read
    name, a read with no unit gets no label), highlight (segment names as skeleton.js: "shin-left",
    "foot-right", "trunk"; those bones are drawn in the punch colour), freeze ({"read", "side", "value", "unit"}:
    the frame a lesson freeze holds. That read's labels are replaced by one label with the cue's number, in the
    punch colour, on the cue's side at the read's landmark when that landmark is seen, whether or not the whole
    leg is, else at the trunk's midpoint; other reads keep their labels)."""
    if not lm:
        return False
    legs = {side for side, t in SIDES if all(_seen(lm, t + k) for k in ("Hip", "Knee", "Ankle"))}
    if not legs:
        return False
    opts = opts or {}
    alpha = max(0.0, min(1.0, float(opts.get("alpha", 1.0))))
    thresholds = opts.get("thresholds") or {}
    plain = bool(opts.get("plain"))
    lit = set(opts.get("highlight") or ())
    fz = opts.get("freeze") or None
    W, H = img.size
    s = min(W, H) / 1080
    d = ImageDraw.Draw(img)
    font = _load_font(opts.get("font"), 40 * s)
    col = lambda c: hex_rgba(c, alpha)
    P = lambda n: (lm[n][0] * W, lm[n][1] * H)

    def bone(a, b, seg=None):
        if _seen(lm, a) and _seen(lm, b):
            d.line([P(a), P(b)], fill=col(PUNCH if seg in lit else ACCENT), width=max(1, round(6 * s)))

    for a, b in (("lShoulder", "rShoulder"), ("lHip", "rHip")):
        bone(a, b)
    for side, t in SIDES:
        for a, b, seg in ((t + "Hip", t + "Knee", None), (t + "Knee", t + "Ankle", f"shin-{side}"),
                          (t + "Ankle", t + "Heel", f"foot-{side}"), (t + "Heel", t + "Foot", f"foot-{side}"),
                          (t + "Ankle", t + "Foot", f"foot-{side}"),
                          (t + "Shoulder", t + "Elbow", None), (t + "Elbow", t + "Wrist", None)):
            bone(a, b, seg)
    if all(_seen(lm, k) for k in ("lShoulder", "rShoulder", "lHip", "rHip")):
        sh = ((P("lShoulder")[0] + P("rShoulder")[0]) / 2, (P("lShoulder")[1] + P("rShoulder")[1]) / 2)
        hp = ((P("lHip")[0] + P("rHip")[0]) / 2, (P("lHip")[1] + P("rHip")[1]) / 2)
        d.line([hp, sh], fill=col(PUNCH if "trunk" in lit else ACCENT), width=max(1, round(6 * s)))
    else:
        sh = hp = None

    # big-toe line: from the foot index, shifted toward the body midline, straight up to the knee's height
    hips = [P(k)[0] for k in ("lHip", "rHip") if lm.get(k)]
    mid_x = sum(hips) / len(hips)
    if "knee_vs_toe_line" in reads_now and px_per_m:
        shift = TOE_LINE_SHIFT * FOOT_LEN * float(opts.get("height_m") or DEFAULT_HEIGHT_M) * px_per_m
        for side, t in SIDES:
            if side in legs and _seen(lm, t + "Foot"):
                fx, fy = P(t + "Foot")
                out = 1.0 if fx >= mid_x else -1.0
                x = fx - out * shift
                top = P(t + "Knee")[1] - 40 * s
                d.line([(x, fy), (x, top)], fill=col(REFERENCE), width=max(1, round(3 * s)))

    for name in lm:
        if _seen(lm, name) and name in ("lShoulder", "rShoulder", "lElbow", "rElbow", "lWrist", "rWrist", "lHip", "rHip",
                                        "lKnee", "rKnee", "lAnkle", "rAnkle", "lHeel", "rHeel", "lFoot", "rFoot"):
            x, y = P(name)
            r = 7 * s
            d.ellipse((x - r, y - r, x + r, y + r), fill=col(ACCENT))

    def put(x, y, text, punched, right_side):
        color = PUNCH if punched else REFERENCE
        anchor = "lm" if right_side else "rm"
        d.text((x, y), text, font=font, anchor=anchor, fill=col(color), stroke_width=max(1, round(2 * s)), stroke_fill=(0, 0, 0, round(255 * alpha)))

    for rid, part in LABEL_AT.items():
        item = reads_now.get(rid)
        if not item or (fz and rid == fz.get("read")):
            continue
        for k, (side, t) in enumerate(SIDES):
            r = item.get(side) if "left" in item or "right" in item else None
            if side not in legs or not r or r.get("value") is None or not _seen(lm, t + part):
                continue
            x, y = P(t + part)
            away = 1.0 if x >= mid_x else -1.0
            text = label_text(rid, r["value"], r.get("unit", ""), r.get("tag", "measured"), plain)
            if not text:
                continue
            if not plain and r.get("tag", "measured") != "measured":
                text = f"{rid.replace('_', ' ')} {text}"
            thr = thresholds.get(rid)
            put(x + away * 22 * s, y + k * 46 * s * (abs(x - mid_x) < 60 * s), text, thr is not None and abs(r["value"]) > thr, away > 0)
    r = reads_now.get("trunk_angle")
    if r and sh and "value" in r and r["value"] is not None and not (fz and fz.get("read") == "trunk_angle"):
        text = label_text("trunk_angle", r["value"], r.get("unit", ""), r.get("tag", "measured"), plain)
        if not plain and r.get("tag", "measured") != "measured":
            text = f"trunk angle {text}"
        thr = thresholds.get("trunk_angle")
        if text:
            put(sh[0] + 30 * s, sh[1] - 40 * s, text, thr is not None and abs(r["value"]) > thr, True)
    if fz:
        text = units.format_value(fz.get("value"), fz.get("unit", ""))
        part = LABEL_AT.get(fz.get("read"))
        prefix = dict(SIDES).get(fz.get("side"))
        if text and part and prefix and _seen(lm, prefix + part):
            x, y = P(prefix + part)
            away = 1.0 if x >= mid_x else -1.0
            put(x + away * 22 * s, y, text, True, away > 0)
        elif text and not part and sh and hp:
            put((sh[0] + hp[0]) / 2 + 30 * s, (sh[1] + hp[1]) / 2, text, True, True)
    return True
