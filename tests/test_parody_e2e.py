"""End-to-end: a parody intro (monster_truck preset, fx_words, a speed ramp, sound effects, captions off, a slam
headline) followed by a normal talking head with captions, rendered for real and measured.

Checks: total duration, picture/sound sync within one frame at the sync markers and at the clip boundary,
integrated loudness about -14 LUFS, and no captions during the intro.

Slow (about a minute) and needs the models and a text-to-speech voice, so it only runs when asked:
    REEL_ENGINE_E2E=1 python -m unittest tests.test_parody_e2e
Set REEL_ENGINE_SAMPLE_VIDEO=/path/to/footage.mov to put the speech over real footage (test pattern otherwise).
"""
import contextlib
import io
import json
import os
import re
import subprocess
import tempfile
import unittest
from pathlib import Path

import numpy as np

from reel_engine import media
from reel_engine.render import FPS, Job

try:
    from . import sample_media
except ImportError:          # run by `unittest discover tests`
    import sample_media

ASSETS = Path(os.environ.get("REEL_ENGINE_ASSETS") or Path(__file__).resolve().parent.parent / "assets")
RUN = os.environ.get("REEL_ENGINE_E2E") == "1"


def spec():
    return {
        "endcard": False, "captions": True,
        "clips": [
            {"source": "intro.mov", "parody": "monster_truck",
             "fx_words": ["Sunday", "knees out", "best squat ever"], "speed": {"from": 1.0, "to": 0.8}},
            {"source": "talk.mov"},
        ],
        "overlays": [{"type": "impact", "text": "Sunday *Sunday*", "start": 0.2, "end": 2.6, "anim": "slam",
                      "x": 0.5, "y": 0.3}],
        "sfx": [{"at": 0.0, "sound": "riser", "gain_db": -10}],
    }


def band_energy(pcm, sr, f0, f1, win=512, hop=48):
    frames = np.lib.stride_tricks.sliding_window_view(pcm, win)[::hop] * np.hanning(win)
    spec = np.abs(np.fft.rfft(frames, axis=1)) ** 2
    freqs = np.fft.rfftfreq(win, 1 / sr)
    e = spec[:, (freqs >= f0) & (freqs <= f1)].sum(axis=1)
    times = (np.arange(len(e)) * hop + win / 2) / sr
    return times, e


def onset(times, e, near, span=0.4):
    """First time near `near` where the band energy rises past half its peak there."""
    w = (times > near - span) & (times < near + span)
    if not w.any():
        return None
    t, v = times[w], e[w]
    i = int(np.argmax(v >= 0.5 * v.max()))
    return float(t[i])


@unittest.skipUnless(RUN, "set REEL_ENGINE_E2E=1 to run the end-to-end render test")
class ParodyEndToEnd(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cache = Path(os.environ.get("REEL_ENGINE_CACHE") or Path.home() / ".cache" / "reel-engine")
        cls.dir = cache / "e2e-sample"
        if not sample_media.make(cls.dir, media.ffmpeg()):
            raise unittest.SkipTest("no text-to-speech voice (say / espeak-ng) to make sample speech")
        (cls.dir / "spec.json").write_text(json.dumps(spec(), indent=1))
        cls.out = Path(tempfile.mkdtemp()) / "parody.mp4"
        job = lambda: Job(spec(), None, cls.out, ASSETS, spec_dir=cls.dir, log=lambda *a: None)
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            job().run(dry_run=True)
        cls.dry = json.loads(buf.getvalue())
        job().run()
        cls.intro_end = cls.dry["segments"][0]["start"] + sum(
            s["dur"] for s in cls.dry["segments"] if s["clip"] == 0)
        # picture: mean brightness per frame (small frames)
        cls.bright = np.array([f.mean() for _, f in media.frames_rgb(cls.out, FPS, 108)])
        cls.frames = [f for _, f in media.frames_rgb(cls.out, FPS, 108)]
        cls.pcm = media.audio_pcm(cls.out, rate=48000)

    def video_marker(self, near):
        """Time of the all-white marker frame nearest `near` (start of that frame)."""
        lo, hi = max(1, int((near - 0.3) * FPS)), int((near + 0.3) * FPS)
        k = lo + int(np.argmax(self.bright[lo:hi]))
        around = np.median(self.bright[max(0, k - 4):k + 5])
        self.assertGreater(self.bright[k] - around, 60, f"no white marker frame near {near:.2f} s")
        return k / FPS

    def test_total_duration(self):
        info = media.probe(self.out)
        self.assertAlmostEqual(info["duration"], self.dry["duration"], delta=2 / FPS)
        self.assertAlmostEqual(len(self.bright) / FPS, self.dry["duration"], delta=1.5 / FPS)

    def test_sync_markers(self):
        times, e = band_energy(self.pcm, 48000, 8800, 9200)
        # the intro's marker went through the speed ramp; the talking head's sits after the boundary
        intro_src = sample_media.MARK_INTRO
        sp = self.dry["speed"][0]
        seg = sp["segments"][0]
        v0, v1, L = 1.0, 0.8, seg["source"][1] - seg["source"][0]
        k = (v1 - v0) / L
        expect_intro = np.log((v0 + k * intro_src) / v0) / k
        for name, near in (("intro (after the speed ramp)", expect_intro),
                           ("talking head", self.intro_end + sample_media.MARK_TALK)):
            tv = self.video_marker(near)
            ta = onset(times, e, near)
            self.assertIsNotNone(ta, f"no 9 kHz beep near {near:.2f} s")
            self.assertLessEqual(abs(ta - tv), 1 / FPS + 0.005, f"{name}: picture {tv:.3f} s, sound {ta:.3f} s")
            self.assertLessEqual(abs(tv - near), 2 / FPS, f"{name}: marker at {tv:.3f} s, expected {near:.3f} s")

    def test_sync_at_clip_boundary(self):
        # picture: the biggest frame-to-frame change near the boundary is the cut
        b = self.intro_end
        lo, hi = int((b - 0.3) * FPS), int((b + 0.3) * FPS)
        diffs = [np.abs(self.frames[i].astype(int) - self.frames[i - 1].astype(int)).mean() for i in range(lo, hi)]
        cut = (lo + int(np.argmax(diffs))) / FPS
        # sound: the talking head's 15 kHz pilot starts with its audio
        times, e = band_energy(self.pcm, 48000, 14800, 15200)
        ta = onset(times, e, b)
        self.assertLessEqual(abs(cut - b), 1 / FPS + 0.001, f"cut at {cut:.3f} s, expected {b:.3f} s")
        self.assertLessEqual(abs(ta - cut), 1 / FPS + 0.005, f"cut at {cut:.3f} s, pilot starts at {ta:.3f} s")

    def test_loudness(self):
        err = subprocess.run([media.ffmpeg(), "-hide_banner", "-nostats", "-i", str(self.out), "-af",
                              "ebur128=framelog=quiet", "-f", "null", "-"], capture_output=True, text=True).stderr
        lufs = float(re.findall(r"I:\s+(-?[\d.]+) LUFS", err)[-1])
        self.assertAlmostEqual(lufs, -14.0, delta=1.0)

    def test_no_captions_during_intro(self):
        caps = self.dry["captions"]
        self.assertTrue(caps, "the talking head should have captions")
        self.assertTrue(all(c["start"] >= self.intro_end - 1e-6 for c in caps), caps[:2])

    def test_effects_reported(self):
        self.assertEqual(len(self.dry["audio_fx"][0]["fx_words"]), 5)       # Sunday x3, knees out, best squat ever
        booms = [e for e in self.dry["sfx"] if e["sound"] == "boom"]
        self.assertEqual(len(booms), 5)
        self.assertTrue(all(e["at"] < self.intro_end for e in booms))


if __name__ == "__main__":
    unittest.main()
