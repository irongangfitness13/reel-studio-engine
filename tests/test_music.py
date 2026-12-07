"""Background music spec and filtergraph (no video or models needed)."""
import tempfile
import unittest
from pathlib import Path

from reel_engine import music


class Parse(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.track = Path(self.dir.name) / "track.mp3"
        self.track.write_bytes(b"x")

    def tearDown(self):
        self.dir.cleanup()

    def test_off_values(self):
        for raw in (None, False, ""):
            self.assertIsNone(music.parse(raw, self.dir.name))

    def test_string_uses_defaults_and_resolves_against_spec_dir(self):
        mu = music.parse("track.mp3", self.dir.name)
        self.assertEqual(mu["file"], self.track)
        self.assertEqual(mu["volume"], 0.15)

    def test_settings(self):
        mu = music.parse({"file": "track.mp3", "volume": 0.4, "start": 12}, self.dir.name)
        self.assertEqual((mu["volume"], mu["start"]), (0.4, 12.0))

    def test_rejects_bad_values(self):
        for raw in ({"file": "track.mp3", "volume": 3}, {"file": "track.mp3", "volume": True},
                    {"file": "track.mp3", "loud": 1}, {"volume": 0.1}, 5):
            with self.assertRaises(music.MusicError):
                music.parse(raw, self.dir.name)

    def test_missing_file(self):
        with self.assertRaises(FileNotFoundError):
            music.parse("nope.mp3", self.dir.name)


class Filters(unittest.TestCase):
    def test_graph(self):
        mu = {"file": Path("t.mp3"), "volume": 0.12, "start": 0.0, "fade_in": 0.5, "fade_out": 1.5}
        bed, mix = music.audio_filters(mu, "araw", 3, 30.0, "amusic")
        self.assertTrue(bed.startswith("[3:a]"))
        self.assertIn("atrim=0:30.000", bed)
        self.assertIn("volume=0.120", bed)
        self.assertIn("afade=t=out:st=28.500:d=1.500", bed)
        self.assertEqual(mix, "[araw][mu_bed]amix=inputs=2:normalize=0:duration=first[amusic]")

    def test_fades_shrink_on_short_reels(self):
        mu = {"file": Path("t.mp3"), "volume": 0.1, "start": 0.0, "fade_in": 5, "fade_out": 5}
        bed, _ = music.audio_filters(mu, "a", 1, 6.0, "b")
        self.assertIn("afade=t=in:st=0:d=1.500", bed)
        self.assertIn("afade=t=out:st=4.000:d=2.000", bed)

    def test_input_loops(self):
        args = music.input_args({"file": Path("t.mp3"), "start": 4.0})
        self.assertEqual(args[:4], ["-stream_loop", "-1", "-ss", "4.000"])


if __name__ == "__main__":
    unittest.main()
