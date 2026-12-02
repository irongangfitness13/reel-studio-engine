"""Voiceover: spec checks, VoiceStudio/ElevenLabs word timings, caption placement, audio graph.

    python -m unittest discover tests
"""
import json
import tempfile
import unittest
from pathlib import Path

from reel_engine import voiceover


class Parse(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        (self.dir / "vo.mp3").write_bytes(b"x")

    def test_string_and_defaults(self):
        vo = voiceover.parse("vo.mp3", self.dir)
        self.assertEqual(vo["file"], self.dir / "vo.mp3")
        self.assertEqual((vo["start"], vo["volume"], vo["duck"], vo["fit"]), (0.3, 1.0, 0.15, "warn"))

    def test_off(self):
        for raw in (None, False, ""):
            self.assertIsNone(voiceover.parse(raw, self.dir))

    def test_bad_values(self):
        for raw in ({"file": "vo.mp3", "duck": 2}, {"file": "vo.mp3", "fit": "stretch"},
                    {"file": "vo.mp3", "start": -1}, {"file": "vo.mp3", "volume": True},
                    {"file": "vo.mp3", "speed": 1.2}, {"start": 1}, 5):
            with self.assertRaises(voiceover.VoiceoverError, msg=raw):
                voiceover.parse(raw, self.dir)

    def test_missing_file(self):
        with self.assertRaises(FileNotFoundError):
            voiceover.parse("nope.mp3", self.dir)


class Timing(unittest.TestCase):
    def write(self, data):
        p = Path(tempfile.mkdtemp()) / "t.json"
        p.write_text(json.dumps(data))
        return p

    def alignment(self, text, step=0.1):
        return {"characters": list(text),
                "character_start_times_seconds": [round(i * step, 3) for i in range(len(text))],
                "character_end_times_seconds": [round((i + 1) * step, 3) for i in range(len(text))]}

    def test_words_from_full_response(self):
        p = self.write({"audio_base64": "", "alignment": self.alignment("Ribs down.  Then move")})
        w = voiceover.words_from_timing(p)
        self.assertEqual([x["w"] for x in w], ["Ribs", "down.", "Then", "move"])
        self.assertEqual((w[0]["s"], w[0]["e"]), (0.0, 0.4))
        self.assertEqual(w[2]["s"], 1.2)

    def test_bare_and_normalized_alignment(self):
        self.assertEqual(len(voiceover.words_from_timing(self.write(self.alignment("a b")))), 2)
        p = self.write({"normalized_alignment": self.alignment("one two three")})
        self.assertEqual(len(voiceover.words_from_timing(p)), 3)

    def test_bad_timing(self):
        with self.assertRaises(voiceover.VoiceoverError):
            voiceover.words_from_timing(self.write({"alignment": {"characters": ["a"]}}))
        al = self.alignment("ab")
        al["character_end_times_seconds"].pop()
        with self.assertRaises(voiceover.VoiceoverError):
            voiceover.words_from_timing(self.write(al))


class Place(unittest.TestCase):
    def test_words_land_in_the_clip_they_play_over(self):
        segs = [{"clip": 0, "start": 0.0, "dur": 3.0}, {"clip": 1, "start": 3.0, "dur": 3.0}]
        clips = [{"index": 0, "end": 3.0}, {"index": 1, "end": 6.0}]
        words = [{"w": "one", "s": 0.0, "e": 0.4}, {"w": "two", "s": 2.9, "e": 3.3}, {"w": "late", "s": 9, "e": 9.5}]
        timed = voiceover.place(words, 0.5, 6.0, segs, clips)
        self.assertEqual([(t["text"], t["group"]) for t in timed], [("one", 0), ("two", 1)])
        self.assertEqual(timed[0]["t0"], 0.5)
        self.assertLessEqual(timed[-1]["t1"], 6.0)


class Audio(unittest.TestCase):
    def test_graph_ducks_then_mixes(self):
        vo = {"start": 0.5, "duration": 4.0, "volume": 1.0, "duck": 0.2}
        g = voiceover.audio_filters(vo, "amain", 7, 6.0, "amainvo")
        self.assertIn("[amain]volume=volume=0.200:enable='between(t,0.500,4.500)'[vo_bed]", g[0])
        self.assertIn("[7:a]", g[1])
        self.assertIn("adelay=500|500", g[1])
        self.assertIn("atrim=0:6.000", g[1])
        self.assertTrue(g[2].endswith("[amainvo]"))

    def test_duck_window_stops_at_the_reel_end(self):
        vo = {"start": 1.0, "duration": 9.0, "volume": 1.0, "duck": 0.0}
        self.assertIn("between(t,1.000,6.000)", voiceover.audio_filters(vo, "a", 1, 6.0, "b")[0])


if __name__ == "__main__":
    unittest.main()
