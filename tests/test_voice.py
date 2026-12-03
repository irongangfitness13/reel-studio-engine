"""Voiceover and cutaways without video files or an ElevenLabs account (the API call is mocked)."""
import base64
import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from reel_engine import media, voice
from reel_engine.render import Job, SpecError


class Alignment(unittest.TestCase):
    def test_words_from_character_timings(self):
        text = "Knees out!"
        al = {"characters": list(text),
              "character_start_times_seconds": [0.1 * i for i in range(len(text))],
              "character_end_times_seconds": [0.1 * i + 0.1 for i in range(len(text))]}
        words = voice._words_from_alignment(al)
        self.assertEqual([w["w"] for w in words], ["Knees", "out!"])
        self.assertAlmostEqual(words[1]["s"], 0.6)
        self.assertAlmostEqual(words[1]["e"], 1.0)

    def test_script_words_keep_their_spelling(self):
        heard = [{"w": " knees", "s": 0.28, "e": 0.6}, {"w": " crack", "s": 0.66, "e": 0.9},
                 {"w": " over", "s": 1.0, "e": 1.15}, {"w": " the", "s": 1.18, "e": 1.3},
                 {"w": " toe.", "s": 1.6, "e": 1.9}]
        words = voice.align_script("Knees track over the big toe.", heard)
        self.assertEqual([w["w"] for w in words], ["Knees", "track", "over", "the", "big", "toe."])
        self.assertEqual((words[1]["s"], words[1]["e"]), (0.66, 0.9))        # misheard word: its slot's timing
        self.assertTrue(1.3 <= words[4]["s"] < words[4]["e"] <= 1.6)         # missing word: in the gap

    def test_estimate(self):
        w = voice.estimate_words("Here is the drill.")
        self.assertEqual(len(w), 4)
        self.assertTrue(all(a["e"] <= b["s"] for a, b in zip(w, w[1:])))


class Voices(unittest.TestCase):
    def test_resolve(self):
        vs = {"_default": "josh", "josh": {"provider": "elevenlabs", "voice_id": "abc"}, "draft": {"provider": "system"}}
        self.assertEqual(voice.resolve(vs, None)[0], "josh")
        self.assertEqual(voice.resolve(vs, "draft")[1]["provider"], "system")
        for bad in ("nobody",):
            with self.assertRaises(voice.VoiceError):
                voice.resolve(vs, bad)
        with self.assertRaises(voice.VoiceError):
            voice.resolve({"x": {"provider": "elevenlabs"}}, "x")              # no voice_id
        with self.assertRaises(voice.VoiceError):
            voice.resolve({}, None)

    def test_save_and_default(self):
        d = Path(tempfile.mkdtemp())
        voice.save_voice(d, "josh", {"provider": "elevenlabs", "voice_id": "abc"})
        voice.save_voice(d, "draft", {"provider": "system"})
        data = voice.load_voices(d)
        self.assertEqual(data["_default"], "josh")
        voice.save_voice(d, "draft", {"provider": "system"}, default=True)
        self.assertEqual(voice.load_voices(d)["_default"], "draft")

    def test_cache_key_depends_on_text_and_voice(self):
        a = voice.cache_key({"provider": "elevenlabs", "voice_id": "abc"}, "hi")
        self.assertNotEqual(a, voice.cache_key({"provider": "elevenlabs", "voice_id": "abd"}, "hi"))
        self.assertNotEqual(a, voice.cache_key({"provider": "elevenlabs", "voice_id": "abc"}, "hi!"))


class ElevenLabsMocked(unittest.TestCase):
    """speak() with the HTTP call replaced: checks the request and how the answer is used and cached."""

    def setUp(self):
        self.cache = Path(tempfile.mkdtemp())
        mp3 = self.cache / "src.mp3"
        subprocess.run([media.ffmpeg(), "-v", "error", "-y", "-f", "lavfi", "-i", "sine=f=220:d=1.2",
                        "-c:a", "libmp3lame", str(mp3)], check=True)
        text = "Watch the knee."
        self.text = text
        self.answer = {"audio_base64": base64.b64encode(mp3.read_bytes()).decode(),
                       "alignment": {"characters": list(text),
                                     "character_start_times_seconds": [0.07 * i for i in range(len(text))],
                                     "character_end_times_seconds": [0.07 * i + 0.07 for i in range(len(text))]}}

    def test_generate_then_cache(self):
        cfg = {"provider": "elevenlabs", "voice_id": "VOICE123", "model": "eleven_multilingual_v2",
               "settings": {"stability": 0.5}}
        with mock.patch.dict("os.environ", {voice.KEY_ENV: "test-key"}), \
                mock.patch.object(voice, "_request", return_value=self.answer) as req:
            out = voice.speak(self.text, cfg, self.cache)
            path, key, body, method, query = req.call_args[0]
            self.assertEqual(path, "/text-to-speech/VOICE123/with-timestamps")
            self.assertEqual((key, method), ("test-key", "POST"))
            self.assertEqual(body, {"text": self.text, "model_id": "eleven_multilingual_v2",
                                    "voice_settings": {"stability": 0.5}})
            self.assertFalse(out["cached"])
            self.assertEqual([w["w"] for w in out["words"]], ["Watch", "the", "knee."])
            self.assertAlmostEqual(out["duration"], 1.2, delta=0.1)
            again = voice.speak(self.text, cfg, self.cache)
            self.assertTrue(again["cached"])
            self.assertEqual(req.call_count, 1)                               # no second paid call

    def test_dry_run_never_calls_the_api(self):
        cfg = {"provider": "elevenlabs", "voice_id": "V"}
        with mock.patch.object(voice, "_request", side_effect=AssertionError("called")):
            out = voice.speak("A line not generated yet.", cfg, self.cache, allow_generate=False)
        self.assertTrue(out["estimated"])
        self.assertIsNone(out["wav"])

    def test_missing_key(self):
        with mock.patch.dict("os.environ", {}, clear=True):
            with self.assertRaises(voice.VoiceError):
                voice.speak("hi", {"provider": "elevenlabs", "voice_id": "V"}, self.cache)


class TimelineFields(unittest.TestCase):
    """Voiceover placement / hold and cutaway boxes on a hand-built timeline (no media)."""

    def job(self, spec):
        j = Job.__new__(Job)
        j.spec, j.spec_dir, j.W, j.H, j.log = spec, Path("."), 1080, 1920, lambda *a: None
        j._text = mock.Mock(s=1.0, color=lambda c: "#D4B896")
        j.clips = [{"index": 0, "spec": {}, "start": 0.0, "end": 4.0, "type": None},
                   {"index": 1, "spec": {}, "start": 4.0, "end": 6.0, "type": None}]
        j.segs = [{"clip": 0, "kind": "play", "a": 0.0, "b": 4.0, "dur": 4.0, "start": 0.0},
                  {"clip": 1, "kind": "play", "a": 10.0, "b": 12.0, "dur": 2.0, "start": 4.0}]
        j.main_dur = 6.0
        return j

    def test_hold_extends_the_clip_and_moves_the_rest(self):
        j = self.job({})
        j.clips.append({"index": 2, "spec": {}, "start": 6.0, "end": 7.0})
        j.segs.append({"clip": 2, "kind": "play", "a": 0.0, "b": 1.0, "dur": 1.0, "start": 6.0})
        j.main_dur = 7.0
        added = j.hold_clip(j.clips[1], 7.5)
        self.assertAlmostEqual(added, 1.5)
        self.assertEqual(j.segs[2]["kind"], "freeze")
        self.assertAlmostEqual(j.segs[2]["a"], 11.95)
        self.assertAlmostEqual(j.clips[2]["start"], 7.5)
        self.assertAlmostEqual(j.main_dur, 8.5)
        self.assertEqual(j.hold_clip(j.clips[0], 3.0), 0.0)                  # already long enough

    def test_pip_box(self):
        j = self.job({})
        j.safe_band = lambda: (210.0, 1500.0)
        cw = {"mode": "pip", "alpha": False, "info": {"width": 1080, "height": 1920}}
        x, y, w, h = j.cutaway_box(cw, {"corner": "top-left"}, "cutaway 1")
        self.assertEqual((x % 2, y % 2, w % 2, h % 2), (0, 0, 0, 0))
        self.assertLessEqual(h, 0.42 * 1920 + 1)
        self.assertGreaterEqual(y, 210)
        x, y, w, h = j.cutaway_box(cw, {"corner": "bottom-right", "width": 0.3}, "cutaway 1")
        self.assertLessEqual(y + h, 1500)
        self.assertTrue(1080 - round(0.04 * 1080) - 2 <= x + w <= 1080 - round(0.04 * 1080))   # right margin
        with self.assertRaises(SpecError):
            j.cutaway_box(cw, {"corner": "middle"}, "cutaway 1")
        self.assertEqual(j.cutaway_box({**cw, "mode": "full"}, {}, "c"), [0, 0, 1080, 1920])

    def test_voiceover_validation(self):
        j = self.job({"voiceover": [{"txt": "typo"}]})
        j.cache, j._brand = Path(tempfile.mkdtemp()), mock.Mock(dir=Path(tempfile.mkdtemp()))
        with self.assertRaises(SpecError):
            j.prepare_voiceover(dry_run=True)
        j.spec = {"voiceover": [{"text": "Hello there.", "at": 1.0}],
                  "voices": {"draft": {"provider": "system"}}, "voice": "draft"}
        j.prepare_voiceover(dry_run=True)
        ln = j.vo_lines[0]
        self.assertEqual((ln["t0"], ln["voice"], ln["duck"], ln["estimated"]), (1.0, "draft", -15.0, True))
        j.spec["voiceover"] = [{"text": "Hello there.", "clip": 2, "offset": 0.5, "duck_db": None}]
        j.prepare_voiceover(dry_run=True)
        self.assertEqual((j.vo_lines[0]["t0"], j.vo_lines[0]["duck"]), (4.5, None))
        j.spec["voiceover"] = [{"text": "Hi.", "at": 1.0, "fit": "hold"}]
        with self.assertRaises(SpecError):                                   # hold needs a clip
            j.prepare_voiceover(dry_run=True)



class FileLines(unittest.TestCase):
    """Voiceover lines from ready-made audio (Artlist, an ElevenLabs export, your own recording)."""

    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        subprocess.run([media.ffmpeg(), "-v", "error", "-y", "-f", "lavfi", "-i", "sine=f=200:d=2.5",
                        "-c:a", "libmp3lame", str(self.dir / "line.mp3")], check=True)
        heard = [{"w": " Load", "s": 0.1, "e": 0.4}, {"w": " it", "s": 0.4, "e": 0.5}, {"w": " up.", "s": 0.5, "e": 0.8}]
        self.job = TimelineFields().job({})
        self.job.spec_dir, self.job.cache = self.job.spec_dir.__class__(self.dir), Path(tempfile.mkdtemp())
        self.job._brand = mock.Mock(dir=Path(tempfile.mkdtemp()))
        self.job.model = lambda *a: Path("ggml-small.en.bin")
        self.job.cached = lambda kind, path, extra, fn: heard

    def test_file_with_script(self):
        self.job.spec = {"captions": True, "voiceover": [{"file": "line.mp3", "text": "Load it up.", "at": 1.0,
                                                          "voice": "nobody"}]}
        self.job.prepare_voiceover(dry_run=True)
        ln = self.job.vo_lines[0]
        self.assertEqual((ln["voice"], ln["file"], ln["text"]), ("file", "line.mp3", "Load it up."))
        self.assertAlmostEqual(ln["dur"], 2.5, delta=0.1)                      # the recording's own length
        self.assertEqual([w["w"] for w in ln["words"]], ["Load", "it", "up."])

    def test_file_without_script_uses_what_is_heard(self):
        self.job.spec = {"captions": True, "voiceover": [{"file": "line.mp3", "at": 0.0}]}
        self.job.prepare_voiceover(dry_run=True)
        self.assertEqual(self.job.vo_lines[0]["text"], "Load it up.")

    def test_missing_file(self):
        self.job.spec = {"voiceover": [{"file": "nope.mp3", "at": 0.0}]}
        with self.assertRaises(FileNotFoundError):
            self.job.prepare_voiceover(dry_run=True)


if __name__ == "__main__":
    unittest.main()
