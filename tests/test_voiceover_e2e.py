"""End-to-end: a talking head with b-roll cutaways (full frame, picture-in-picture, a transparent render) and a
voiceover line over it, then a muted b-roll clip with a voiceover that holds the clip until the line ends.
Rendered for real with a system voice (no ElevenLabs account needed) and measured.

    REEL_ENGINE_E2E=1 python -m unittest tests.test_voiceover_e2e
"""
import contextlib
import io
import json
import math
import os
import re
import subprocess
import tempfile
import unittest
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

from reel_engine import media
from reel_engine.render import FPS, Job

try:
    from . import sample_media
    from .test_parody_e2e import ASSETS, band_energy
except ImportError:          # run by `unittest discover tests`
    import sample_media
    from test_parody_e2e import ASSETS, band_energy

RUN = os.environ.get("REEL_ENGINE_E2E") == "1"
BEIGE = np.array([212, 184, 150])
LINE_OVER_TALK, LINE_ON_BROLL = "Here is the drill.", "Knees track over the big toe. Watch the left one."
LINE_FROM_FILE = "Load it up. Same knee path, every rep."            # a ready-made recording (MP3)


def transparent_render(path):
    """A 3 s squatting stick figure on a transparent background (ProRes 4444), like a 3D anatomy render."""
    frames = Path(tempfile.mkdtemp())
    for n in range(90):
        im = Image.new("RGBA", (600, 1000), (0, 0, 0, 0))
        d = ImageDraw.Draw(im)
        sq = (1 - math.cos(2 * math.pi * n / 90)) / 2
        hip = (300, 520 + 120 * sq)
        for k in ((240 - 40 * sq, 720), (360 + 40 * sq, 720)):
            d.line([hip, k], fill=tuple(BEIGE) + (255,), width=40)
        d.line([hip, (300, hip[1] - 300)], fill=tuple(BEIGE) + (255,), width=40)
        im.save(frames / f"f{n:03d}.png")
    subprocess.run([media.ffmpeg(), "-v", "error", "-y", "-framerate", "30", "-i", str(frames / "f%03d.png"),
                    "-c:v", "prores_ks", "-profile:v", "4444", "-pix_fmt", "yuva444p10le", str(path)], check=True)


def spec():
    return {
        "endcard": False, "captions": True, "voice": "draft",
        "voices": {"draft": {"provider": "system"}},
        "voiceover": [{"text": LINE_OVER_TALK, "at": 6.0}],
        "clips": [
            {"source": "talk.mov",
             "cutaways": [{"source": "intro.mov", "at": 1.0, "in": 2.0, "duration": 1.6},
                          {"source": "intro.mov", "at": 3.2, "in": 4.0, "duration": 1.6, "mode": "pip"},
                          {"source": "render.mov", "at": 5.0, "duration": 0.9, "alpha": True}]},
            {"source": "intro.mov", "in": 0, "out": 2.0, "muted": True, "captions": False,
             "voiceover": {"text": LINE_ON_BROLL, "offset": 0.2, "fit": "hold"}},
            {"source": "intro.mov", "in": 2.0, "out": 3.0, "muted": True,
             "voiceover": {"file": "recorded_line.mp3", "text": LINE_FROM_FILE, "offset": 0.1, "fit": "hold"}},
        ],
    }


@unittest.skipUnless(RUN, "set REEL_ENGINE_E2E=1 to run the end-to-end render test")
class VoiceoverCutawaysEndToEnd(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cache = Path(os.environ.get("REEL_ENGINE_CACHE") or Path.home() / ".cache" / "reel-engine")
        cls.dir = cache / "e2e-sample"
        if not sample_media.make(cls.dir, media.ffmpeg()):
            raise unittest.SkipTest("no text-to-speech voice (say / espeak-ng)")
        if not (cls.dir / "render.mov").exists():
            transparent_render(cls.dir / "render.mov")
        if not (cls.dir / "recorded_line.mp3").exists():
            wav = sample_media.tts(LINE_FROM_FILE, cls.dir / "recorded_line.wav")
            subprocess.run([media.ffmpeg(), "-v", "error", "-y", "-i", str(wav), "-c:a", "libmp3lame",
                            str(cls.dir / "recorded_line.mp3")], check=True)
        cls.out = Path(tempfile.mkdtemp()) / "vo.mp4"
        job = lambda: Job(spec(), None, cls.out, ASSETS, spec_dir=cls.dir, log=lambda *a: None)
        job().run()                                   # generates (and caches) the speech
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            job().run(dry_run=True)                   # now every line is cached: exact timings
        cls.dry = json.loads(buf.getvalue())
        cls.frames = [f for _, f in media.frames_rgb(cls.out, FPS, 216)]
        cls.pcm = media.audio_pcm(cls.out, rate=48000)
        cls.pilot = band_energy(cls.pcm, 48000, 14800, 15200)

    def level(self, a, b):
        t, e = self.pilot
        return 10 * np.log10(e[(t > a) & (t < b)].mean() + 1e-12)

    def test_duration_includes_the_hold(self):
        vo, rec = self.dry["voiceover"][1], self.dry["voiceover"][2]
        self.assertGreater(vo["held_clip_seconds"], 0.5)
        self.assertAlmostEqual(self.dry["duration"], 8.0 + 2.0 + vo["held_clip_seconds"] + 1.0
                               + rec.get("held_clip_seconds", 0), delta=0.01)
        self.assertAlmostEqual(len(self.frames) / FPS, self.dry["duration"], delta=1.5 / FPS)
        self.assertLessEqual(vo["at"] + vo["duration"], self.dry["duration"])

    def test_talking_head_sound_ducks_under_the_voiceover(self):
        line = self.dry["voiceover"][0]
        before = self.level(5.0, 5.8)
        during = self.level(line["at"] + 0.3, line["at"] + line["duration"] - 0.2)
        after = self.level(line["at"] + line["duration"] + 0.3, 7.9)
        self.assertAlmostEqual(during - before, -15.0, delta=2.0)
        self.assertAlmostEqual(after, before, delta=1.5)

    def test_talking_head_sound_continues_under_a_cutaway(self):
        self.assertAlmostEqual(self.level(1.2, 2.4), self.level(0.2, 0.9), delta=1.5)

    def test_full_cutaway_shows_the_broll(self):
        # the rendered frame at 1.8 s should match the b-roll (intro.mov at 2.8 s), not the talking head
        src = lambda p, t: next(iter(media.frames_rgb(self.dir / p, 1, 216, t, t + 1)))[1].astype(int)
        got = self.frames[int(1.8 * FPS)].astype(int)
        h = min(got.shape[0], 380)                      # above the captions
        d_broll = np.abs(got[:h] - src("intro.mov", 2.8)[:h]).mean()
        d_talk = np.abs(got[:h] - src("talk.mov", 1.8)[:h]).mean()
        self.assertLess(d_broll, d_talk * 0.7, (d_broll, d_talk))

    def test_transparent_render_shows_its_figure_over_the_talking_head(self):
        f = self.frames[int(5.4 * FPS)].astype(int)
        beige = (np.abs(f - BEIGE).sum(axis=2) < 40).sum()
        self.assertGreater(beige, 400)                                      # the figure is there
        self.assertGreater(f[:, :40].mean(), 15)                            # and the talking head behind it

    def test_captions_are_the_script(self):
        caps = " ".join(c["text"] for c in self.dry["captions"])
        self.assertIn("Knees track over", caps)
        self.assertIn("Here is the drill", " ".join(c["text"] for c in self.dry["captions"]).replace(" drill.", " drill"))
        line = self.dry["voiceover"][0]
        inside = [c for c in self.dry["captions"] if line["at"] - 0.05 <= c["start"] < line["at"] + line["duration"]]
        self.assertTrue(inside and all(w in LINE_OVER_TALK for c in inside for w in c["text"].split()), inside)

    def test_recorded_file_line(self):
        rec = self.dry["voiceover"][2]
        self.assertEqual((rec["voice"], rec["audio"]), ("file", "file recorded_line.mp3"))
        self.assertAlmostEqual(rec["duration"], media.audio_duration(self.dir / "recorded_line.mp3"), delta=0.01)
        caps = [c for c in self.dry["captions"] if c["start"] >= rec["at"] - 0.05]
        self.assertEqual(" ".join(c["text"] for c in caps), LINE_FROM_FILE)    # the script, word for word
        # and it is heard: speech-band energy inside the line, near silence just before it (the clip is muted)
        t, e = band_energy(self.pcm, 48000, 300, 3000)
        inside = e[(t > rec["at"] + 0.3) & (t < rec["at"] + rec["duration"] - 0.3)].mean()
        before = e[(t > rec["at"] - 0.25) & (t < rec["at"] - 0.05)].mean()
        self.assertGreater(10 * np.log10(inside / (before + 1e-12)), 15)

    def test_loudness(self):
        err = subprocess.run([media.ffmpeg(), "-hide_banner", "-nostats", "-i", str(self.out), "-af",
                              "ebur128=framelog=quiet", "-f", "null", "-"], capture_output=True, text=True).stderr
        self.assertAlmostEqual(float(re.findall(r"I:\s+(-?[\d.]+) LUFS", err)[-1]), -14.0, delta=1.0)


if __name__ == "__main__":
    unittest.main()
