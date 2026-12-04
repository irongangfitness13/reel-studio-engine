"""`reel-engine alpha-clip`: transparent PNG frames (the Anatomy Studio export) -> a clip that keeps its alpha."""
import tempfile
import unittest
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image

from reel_engine import media


def rgba_frames(path, n=4, size=(101, 150)):
    """n frames, odd size on purpose: transparent background, an opaque box in the middle."""
    with zipfile.ZipFile(path, "w") as z:
        for i in range(n):
            im = Image.new("RGBA", size, (0, 0, 0, 0))
            im.paste((212, 184, 150, 255), (30, 40 + i, 70, 110 + i))
            p = Path(tempfile.mkdtemp()) / "f.png"
            im.save(p)
            z.write(p, f"anatomy/frame_{i:04d}.png")


def alpha_of(clip, decoder=()):
    out = media.run(["-v", "error", *decoder, "-i", str(clip), "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgba", "-"],
                    capture_output=True, check=True).stdout
    info = media.probe(clip)
    return np.frombuffer(out, np.uint8).reshape(info["height"], info["width"], 4)[..., 3]


class AlphaClip(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.zip = self.dir / "frames.zip"
        rgba_frames(self.zip)

    def test_prores_keeps_transparency(self):
        info = media.alpha_clip(self.zip, self.dir / "out.mov", fps=30, loops=3)
        self.assertEqual((info["frames"], info["width"], info["height"]), (12, 102, 150))   # padded to even
        self.assertAlmostEqual(media.probe(self.dir / "out.mov")["duration"], 0.4, delta=0.05)
        a = alpha_of(self.dir / "out.mov")
        self.assertEqual(a[5, 5], 0)              # background stays clear
        self.assertGreater(a[75, 50], 250)        # the figure stays solid

    def test_webm_keeps_transparency(self):
        if "libvpx-vp9" not in media.run(["-hide_banner", "-encoders"], capture_output=True, text=True).stdout:
            self.skipTest("ffmpeg without libvpx-vp9")
        media.alpha_clip(self.zip, self.dir / "out.webm")
        a = alpha_of(self.dir / "out.webm", ("-c:v", "libvpx-vp9"))
        self.assertLess(a[5, 5], 10)
        self.assertGreater(a[75, 50], 240)

    def test_folder_and_errors(self):
        folder = self.dir / "pngs"
        with zipfile.ZipFile(self.zip) as z:
            z.extractall(folder)
        info = media.alpha_clip(folder / "anatomy", self.dir / "f.mov")
        self.assertEqual(info["frames"], 4)
        with self.assertRaises(ValueError):
            media.alpha_clip(self.zip, self.dir / "out.mp4")          # mp4/H.264 can't carry alpha
        empty = self.dir / "empty"
        empty.mkdir()
        with self.assertRaises(ValueError):
            media.alpha_clip(empty, self.dir / "x.mov")                # no frames


if __name__ == "__main__":
    unittest.main()
