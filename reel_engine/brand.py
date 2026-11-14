"""A brand folder: brand.json plus the fonts, logo and end card it names."""
import json
from pathlib import Path


class Brand:
    def __init__(self, folder):
        self.dir = Path(folder)
        f = self.dir / "brand.json"
        if not f.exists():
            raise FileNotFoundError(f"no brand.json in {self.dir}")
        self.data = json.loads(f.read_text())
        self.colors = self.data.get("colors", {})
        self.styles = self.data.get("styles", {})
        self.caption_style = self.data.get("captionStyle") or next(iter(self.styles.values()))
        self.pose = self.data.get("pose", {})
        self.motion = float(self.data.get("motion", {}).get("duration", 0.15))
        self.watermark = self.data.get("watermark", {})

    def get(self, key, default=None):
        return self.data.get(key, default)

    def font_path(self, family):
        fonts = self.data.get("fonts", [])
        for f in fonts:
            if f["family"] == family:
                return self._need(f["file"])
        if fonts:
            return self._need(fonts[0]["file"])
        raise FileNotFoundError(f"brand.json lists no fonts (wanted {family!r})")

    def asset(self, key):
        name = self.data.get(key)
        return self._need(name) if name else None

    def _need(self, rel):
        p = self.dir / rel
        if not p.exists():
            raise FileNotFoundError(f"brand asset missing: {p} (copy it from Engine Assets)")
        return p
