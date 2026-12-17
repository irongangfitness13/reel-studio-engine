"""Branded text drawn to transparent full-frame PNGs with Pillow.

A port of Reel Studio's web/overlays.js (the browser canvas renderer), with the same layout rules:
styles come from brand.json, sizes are in 1080-wide pixels and scaled to the export size.

Markup inside text:  *word* -> brand accent color   **word** -> punch color
A newline forces a line break; everything else word-wraps to the style's maxWidth.
"""
import re
from functools import lru_cache


def hex_rgba(color, alpha=1.0):
    c = color.lstrip("#")
    if len(c) == 3:
        c = "".join(ch * 2 for ch in c)
    r, g, b = int(c[0:2], 16), int(c[2:4], 16), int(c[4:6], 16)
    a = int(c[6:8], 16) / 255 if len(c) == 8 else 1.0
    return (r, g, b, round(255 * a * alpha))


@lru_cache(maxsize=64)
def _font(path, size):
    from PIL import ImageFont  # lazy: the phone's server installs the bare core, without Pillow
    return ImageFont.truetype(str(path), max(1, round(size)))


class TextRenderer:
    def __init__(self, brand, width, height):
        self.brand, self.W, self.H = brand, width, height
        self.s = min(width, height) / 1080      # styles are authored for a 1080-wide vertical frame

    def color(self, c):
        return self.brand.colors.get(c, c) if c else "#FFFFFF"

    def _words(self, text, base):
        out = []
        for li, line in enumerate(text.split("\n")):
            if li:
                out.append({"br": True})
            for part in re.split(r"(\*\*[^*]+\*\*|\*[^*]+\*)", line):
                if not part:
                    continue
                color, t = base, part
                if part.startswith("**") and part.endswith("**") and len(part) > 4:
                    color, t = self.color("punch"), part[2:-2]
                elif part.startswith("*") and part.endswith("*") and len(part) > 2:
                    color, t = self.color("accent"), part[1:-1]
                for p in re.split(r"(\s+)", t):
                    if p == "":
                        continue
                    out.append({"space": True} if p.isspace() else {"text": p, "color": color})
        return out

    def _layout(self, font, words, max_w):
        space = font.getlength(" ")
        lines, line_w, pending = [[]], 0.0, False
        for w in words:
            if w.get("br"):
                lines.append([]); line_w, pending = 0.0, False
                continue
            if w.get("space"):
                pending = len(lines[-1]) > 0
                continue
            ww = font.getlength(w["text"])
            cur = lines[-1]
            add = (space if pending else 0) + ww
            if cur and line_w + add > max_w:
                lines.append([{**w, "x": 0.0, "w": ww}]); line_w = ww
            else:
                cur.append({**w, "x": line_w + (space if pending and cur else 0), "w": ww})
                line_w = line_w + add if len(cur) > 1 else ww
            pending = False
        return [{"words": ws, "width": (ws[-1]["x"] + ws[-1]["w"]) if ws else 0} for ws in lines]

    def _measure(self, text, style, scale, max_w=None):
        s = self.s
        size = style["size"] * scale * s
        font = _font(self.brand.font_path(style["font"]), size)
        raw = text.upper() if style.get("caps") else text
        wrap = style.get("maxWidth", 900) * s if max_w is None else min(style.get("maxWidth", 900) * s, max_w)
        lines = self._layout(font, self._words(raw, self.color(style.get("color"))), wrap)
        cap_h = -font.getbbox("H", anchor="ls")[1] or size * 0.7
        lh = size * style.get("lineHeight", 1.0)
        block_w = max([ln["width"] for ln in lines] + [1])
        return font, lines, cap_h, lh, block_w, len(lines) * lh

    def width(self, text, style, scale=1.0, max_w=None):
        """Width of the widest line (text only, without box padding)."""
        return self._measure(text, style, scale, max_w)[4]

    def extent(self, text, style, scale=1.0, max_w=None):
        """Pixels the drawn block reaches above and below its centre y (box, rule and shadow)."""
        _, _, _, _, _, block_h = self._measure(text, style, scale, max_w)
        s = self.s
        box = style.get("box") or {}
        rule = style.get("rule") or {}
        shadow = style.get("shadow") or {}
        stroke = (style.get("stroke") or {}).get("width", 0)
        up = block_h / 2 + max(box.get("padY", 0), stroke) * s
        down = block_h / 2 + max(box.get("padY", 0), stroke) * s + max(rule.get("height", 0), shadow.get("y", 0)) * s
        return up, down

    def draw(self, img, text, style, y=None, scale=1.0, x=None, max_w=None):
        """Draw `text` in `style` (a brand style dict) onto an RGBA image. x: centre in pixels
        (default: frame centre); max_w: narrower wrap width in pixels (e.g. a split-screen pane)."""
        from PIL import ImageDraw  # lazy: the phone's server installs the bare core, without Pillow
        if not (text or "").strip():
            return
        s = self.s
        font, lines, cap_h, lh, block_w, block_h = self._measure(text, style, scale, max_w)
        cy = (style.get("y", 0.5) if y is None else y) * self.H
        top, left = cy - block_h / 2, (self.W - block_w) / 2 if x is None else x - block_w / 2
        box = style.get("box") or {}
        px, py = box.get("padX", 0) * s, box.get("padY", 0) * s
        rect = (left - px, top - py, left + block_w + px, top + block_h + py)
        d = ImageDraw.Draw(img, "RGBA")
        if style.get("box"):
            d.rectangle(rect, fill=hex_rgba(self.color(box.get("color", "#000")), box.get("opacity", 1)))
        rule = style.get("rule")
        if rule:
            rc = hex_rgba(self.color(rule.get("color")))
            if rule.get("height"):
                d.rectangle((rect[0], rect[3], rect[2], rect[3] + rule["height"] * s), fill=rc)
            if rule.get("side"):
                d.rectangle((rect[0], rect[1], rect[0] + rule["side"] * s, rect[3]), fill=rc)
        shadow, stroke = style.get("shadow"), style.get("stroke")
        for i, line in enumerate(lines):
            ox = left if style.get("align") == "left" else left + (block_w - line["width"]) / 2
            base = top + i * lh + lh / 2 + cap_h / 2
            for w in line["words"]:
                x = ox + w["x"]
                if shadow:
                    d.text((x + shadow["x"] * s, base + shadow["y"] * s), w["text"], font=font, anchor="ls",
                           fill=hex_rgba(shadow["color"]))
                if stroke and stroke.get("width"):
                    sc = hex_rgba(stroke["color"])
                    d.text((x, base), w["text"], font=font, anchor="ls", fill=sc,
                           stroke_width=max(1, round(stroke["width"] * s)), stroke_fill=sc)
                d.text((x, base), w["text"], font=font, anchor="ls", fill=hex_rgba(w["color"]))

    def png(self, path, text, style, y=None, scale=1.0, x=None, max_w=None):
        from PIL import Image  # lazy: the phone's server installs the bare core, without Pillow
        img = Image.new("RGBA", (self.W, self.H), (0, 0, 0, 0))
        self.draw(img, text, style, y, scale, x, max_w)
        img.save(path, optimize=False, compress_level=1)
        return path
