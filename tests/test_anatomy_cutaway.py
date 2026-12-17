"""Transparent cutaway backdrops ("backdrop": "dim" / "dark") and the anatomy-clip command's checks."""
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from reel_engine import cli, media
from reel_engine.render import Job, SpecError


def job(spec):
    j = Job.__new__(Job)
    j.spec, j.spec_dir, j.W, j.H, j.log = spec, Path("."), 1080, 1920, lambda *a: None
    j._text = mock.Mock(s=1.0, color=lambda c: "#D4B896")
    j.clips = []
    j.main_dur = 6.0
    return j


class Backdrop(unittest.TestCase):
    def clip(self, folder, alpha=True):
        out = Path(folder) / ("fig.mov" if alpha else "fig.mp4")
        src = ("color=c=black:s=108x192:d=1,format=rgba,"
               "geq=r=255:g=255:b=255:a='if(between(X,40,67)*between(Y,60,139),255,0)'")   # a white bar, clear around it
        codec = (["-c:v", "prores_ks", "-profile:v", "4444", "-pix_fmt", "yuva444p10le"] if alpha else
                 ["-c:v", "libx264", "-pix_fmt", "yuv420p"])
        media.run(["-y", "-v", "error", "-f", "lavfi", "-i", src, *codec, str(out)], check=True)
        return out

    def test_validation(self):
        with tempfile.TemporaryDirectory() as d:
            src = self.clip(d)
            j = job({"cutaways": [{"source": str(src), "at": 1.0, "backdrop": "dim"}]})
            j.source = lambda e: Path(e["source"])
            with self.assertRaises(SpecError):          # backdrop needs alpha
                j.prepare_cutaways()
            j.spec = {"cutaways": [{"source": str(src), "at": 1.0, "alpha": True, "backdrop": "fog"}]}
            with self.assertRaises(SpecError):          # unknown backdrop
                j.prepare_cutaways()
            j.spec = {"cutaways": [{"source": str(src), "at": 1.0, "alpha": True, "backdrop": "dim"}]}
            j.prepare_cutaways()
            self.assertEqual(j.cutaway_list[0]["backdrop"], "dim")

    def test_graph_runs_and_darkens_behind_the_figure(self):
        with tempfile.TemporaryDirectory() as d:
            src = self.clip(d)
            for backdrop in ("dim", "dark"):
                j = job({"cutaways": [{"source": str(src), "at": 0.5, "duration": 1.0, "alpha": True,
                                       "backdrop": backdrop}]})
                j.source = lambda e: Path(e["source"])
                j.prepare_cutaways()
                inputs = ["-f", "lavfi", "-i", "color=c=0xC8C8C8:s=1080x1920:d=2:r=30"]
                def inp(*a):
                    inputs.extend(a)
                    return inputs.count("-i") - 1
                graph = []
                out = j.cutaway_graph(0, j.cutaway_list[0], "0:v", inp, graph)
                png = Path(d) / f"{backdrop}.png"
                media.run(["-y", "-v", "error", *inputs, "-filter_complex", ";".join(graph), "-map", f"[{out}]",
                           "-ss", "1.0", "-frames:v", "1", str(png)], check=True)
                from PIL import Image
                im = Image.open(png).convert("RGB")
                corner, figure = im.getpixel((20, 20)), im.getpixel((540, 960))
                self.assertLess(corner[0], 150, f"{backdrop}: the reel behind should be darker")
                self.assertGreater(figure[0], 230, f"{backdrop}: the figure should sit on top, bright")
                bare = Path(d) / f"{backdrop}_before.png"
                media.run(["-y", "-v", "error", *inputs, "-filter_complex", ";".join(graph), "-map", f"[{out}]",
                           "-ss", "0.1", "-frames:v", "1", str(bare)], check=True)
                self.assertGreater(Image.open(bare).convert("RGB").getpixel((20, 20))[0], 190,
                                   f"{backdrop}: no backdrop before the cutaway starts")


class AnatomyClipArgs(unittest.TestCase):
    def test_bad_setup(self):
        with self.assertRaises(SystemExit):
            cli.main(["anatomy-clip", "--setup", "not json", "-o", "x.mov"])
        with self.assertRaises(SystemExit):
            cli.main(["anatomy-clip", "--setup", "[1, 2]", "-o", "x.mov"])

    def test_studio_found(self):
        self.assertTrue((cli.studio_dir() / "headless" / "export.cjs").exists())


if __name__ == "__main__":
    unittest.main()
