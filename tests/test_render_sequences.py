"""Image-sequence layers placed by source time, and the blurred letterbox ("fit": "blur").

    python -m unittest tests.test_render_sequences
"""
import json
import shutil
import subprocess
import tempfile
import unittest
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image

from reel_engine import media
from reel_engine.render import Job, SpecError, read_sequence

try:
    from .test_parody_e2e import ASSETS
except ImportError:          # run by `unittest discover tests`
    from test_parody_e2e import ASSETS

SQ = (440, 860, 200)         # x, y, size of the coloured square in the sequence PNGs


def square_png(path, rgb):
    im = Image.new("RGBA", (1080, 1920), (0, 0, 0, 0))
    x, y, s = SQ
    im.paste(Image.new("RGBA", (s, s), rgb + (255,)), (x, y))
    im.save(path)


@unittest.skipUnless((ASSETS / "brand/iron-gang/logo.png").exists(),
                     "the brand assets are missing (copy them from Engine Assets or set REEL_ENGINE_ASSETS)")
class SequenceLayerTests(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.dir, True)
        self.clip, self.landscape = self.dir / "grey.mp4", self.dir / "wide.mp4"
        for out, src in ((self.clip, "color=c=0x808080:s=1080x1920:d=1"),
                         (self.landscape, "color=c=0xC04040:s=1920x1080:d=1")):
            subprocess.run([media.ffmpeg(), "-v", "error", "-y", "-f", "lavfi", "-i", src + ":r=30",
                            "-c:v", "libx264", "-pix_fmt", "yuv420p", str(out)], check=True)
        self.seq = self.dir / "seq"
        self.seq.mkdir()
        square_png(self.seq / "red.png", (255, 0, 0))
        square_png(self.seq / "blue.png", (0, 0, 255))
        (self.seq / "manifest.json").write_text(json.dumps(
            {"kind": "skeleton", "stretches": [{"from": 0.0, "fps": 2, "frames": ["red.png", "blue.png"]}]}))
        self.mask_zip = self.dir / "masks.zip"       # white (person) left half, black right half, 640 wide like masks.track
        half = Image.new("L", (640, 1138), 0)
        half.paste(255, (0, 0, 320, 1138))
        half.save(self.dir / "m.png")
        with zipfile.ZipFile(self.mask_zip, "w") as f:   # the same mask every 1/15 s: samples are matched within 1/15 s
            f.write(self.dir / "m.png", "m00000.png")
            f.writestr("manifest.json", json.dumps({"fps": 15, "samples": [{"t": i / 15, "png": "m00000.png"} for i in range(16)]}))

    def render(self, spec):
        out = self.dir / "out.mp4"
        Job(spec, None, out, ASSETS, log=lambda *a: None).run()
        return out

    def frame(self, out, t):
        raw = subprocess.run([media.ffmpeg(), "-v", "error", "-ss", f"{t:.3f}", "-i", str(out), "-frames:v", "1",
                              "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], check=True, capture_output=True).stdout
        return np.frombuffer(raw, np.uint8).reshape(1920, 1080, 3)

    def pixel(self, out, t, x, y):
        return [int(v) for v in self.frame(out, t)[y, x]]

    def dominant(self, out, t):
        x, y, s = SQ
        m = self.frame(out, t)[y + 20:y + s - 20, x + 20:x + s - 20].reshape(-1, 3).mean(axis=0)
        return ("red", "green", "blue")[int(np.argmax(m))]

    def test_sequence_rides_speed_and_freezes(self):
        spec = {"size": "1080x1920", "captions": False, "endcard": False,
                "clips": [{"source": str(self.clip), "in": 0, "out": 1, "speed": 0.5, "muted": True, "freeze": [{"at": 0.5, "duration": 1}]}],
                "sequences": [{"frames": str(self.seq), "z": "under"}]}
        out = self.render(spec)
        self.assertAlmostEqual(media.probe(out)["duration"], 3.0, delta=0.1)
        self.assertEqual(self.dominant(out, 0.25), "red")         # out 0.25 s -> src 0.125 -> frame at 0.0
        self.assertEqual(self.dominant(out, 1.5), "blue")         # inside the freeze at src 0.5
        self.assertEqual(self.dominant(out, 2.9), "blue")         # src 0.95 -> held frame 0.5

    def test_frames_come_from_the_output_clip_s_own_stretch(self):
        # two clips over the same source second: clip 0 at speed (out 0..1), clip 1 slow x2 (out 1..3); stretch 0
        # is red, stretch 1 blue, both from 0.0, so a time-only pick could not tell the passes apart
        (self.seq / "manifest.json").write_text(json.dumps({"kind": "skeleton", "stretches": [
            {"from": 0.0, "fps": 2, "frames": ["red.png", "red.png"]},
            {"from": 0.0, "fps": 2, "frames": ["blue.png", "blue.png"]}]}))
        spec = {"size": "1080x1920", "captions": False, "endcard": False,
                "clips": [{"source": str(self.clip), "in": 0, "out": 1, "muted": True},
                          {"source": str(self.clip), "in": 0, "out": 1, "speed": 0.5, "muted": True}],
                "sequences": [{"frames": str(self.seq), "z": "under"}]}
        out = self.render(spec)
        for t in (0.25, 0.75):
            self.assertEqual(self.dominant(out, t), "red")        # clip 0: src 0.25 / 0.75, stretch 0 only
        for t in (1.5, 2.5):
            self.assertEqual(self.dominant(out, t), "blue")       # clip 1: src 0.25 / 0.75, stretch 1 only

    def test_an_empty_stretch_leaves_its_clip_bare(self):
        # the page's lesson export: a stretch with no overlay is {from, fps, frames: []}, still one per clip
        (self.seq / "manifest.json").write_text(json.dumps({"kind": "lesson-overlay", "stretches": [
            {"from": 0.0, "fps": 2, "frames": []},
            {"from": 0.0, "fps": 2, "frames": ["blue.png", "blue.png"]}]}))
        spec = {"size": "1080x1920", "captions": False, "endcard": False,
                "clips": [{"source": str(self.clip), "in": 0, "out": 1, "muted": True},
                          {"source": str(self.clip), "in": 0, "out": 1, "speed": 0.5, "muted": True}],
                "sequences": [{"frames": str(self.seq), "z": "under"}]}
        out = self.render(spec)
        x, y, s = SQ
        for t in (0.25, 0.75):                                     # clip 0: the grey clip, no square
            for v in self.pixel(out, t, x + s // 2, y + s // 2):
                self.assertAlmostEqual(v, 128, delta=8)
        for t in (1.5, 2.5):
            self.assertEqual(self.dominant(out, t), "blue")       # clip 1: stretch 1's frames

    def test_a_manifest_with_the_wrong_stretch_count_is_refused(self):
        spec = {"size": "1080x1920", "captions": False, "endcard": False,
                "clips": [{"source": str(self.clip), "in": 0, "out": 1, "muted": True},
                          {"source": str(self.clip), "in": 0, "out": 1, "speed": 0.5, "muted": True}],
                "sequences": [{"frames": str(self.seq), "z": "under"}]}
        with self.assertRaisesRegex(SpecError, r"^sequence 1: 1 stretches for 2 clips$"):
            self.render(spec)

    def test_blur_letterbox_centres_a_landscape_source(self):
        spec = {"size": "1080x1920", "captions": False, "endcard": False, "clips": [{"source": str(self.landscape), "in": 0, "out": 1, "fit": "blur", "muted": True}]}
        out = self.render(spec); px = self.pixel(out, 0.5, 540, 960); bar = self.pixel(out, 0.5, 540, 100)
        self.assertGreater(px[0], 150); self.assertLess(bar[0], px[0] * 0.6)

    def test_dim_darkens_outside_the_mask_only(self):
        spec = {"size": "1080x1920", "captions": False, "endcard": False,
                "clips": [{"source": str(self.clip), "in": 0, "out": 1, "muted": True}],
                "dim": {"masks": str(self.mask_zip), "level": 0.45, "saturation": 0.3, "feather": 6}}
        out = self.render(spec)
        left, right = self.pixel(out, 0.5, 200, 960), self.pixel(out, 0.5, 880, 960)
        self.assertAlmostEqual(left[0], 128, delta=6); self.assertAlmostEqual(right[0], 128 * 0.45, delta=8)

    def test_dim_keeps_the_length_when_the_reel_ends_on_a_long_freeze(self):
        Image.new("L", (640, 1138), 255).save(self.dir / "w.png")
        with zipfile.ZipFile(self.dir / "white.zip", "w") as f:
            f.write(self.dir / "w.png", "m00000.png")
            f.writestr("manifest.json", json.dumps({"fps": 15, "samples": [{"t": i / 15, "png": "m00000.png"} for i in range(16)]}))
        spec = {"size": "1080x1920", "captions": False, "endcard": False,
                "clips": [{"source": str(self.clip), "in": 0, "out": 1, "muted": True, "freeze": [{"at": 0.9, "duration": 3}]}],
                "dim": {"masks": str(self.dir / "white.zip")}}
        self.assertAlmostEqual(media.probe(self.render(spec))["duration"], 4.0, delta=0.1)   # the mask listing's last hold must not add to it

    def test_read_sequence_from_a_zip_holds_each_frame_one_step(self):
        z = self.dir / "seq.zip"
        with zipfile.ZipFile(z, "w") as f:
            for name in ("manifest.json", "red.png", "blue.png"):
                f.write(self.seq / name, name)
        (self.dir / "work").mkdir()
        frames = read_sequence(z, self.dir / "work")
        self.assertEqual([[(t, p.name, s) for t, p, s in st] for st in frames], [[(0.0, "red.png", 0.5), (0.5, "blue.png", 0.5)]])
        self.assertTrue(all(p.exists() for st in frames for _, p, _ in st))


if __name__ == "__main__":
    unittest.main()
