"""Parody effects: every new spec field, without video (render.Job is built just far enough)."""
import math
import os
import unittest
from pathlib import Path

from reel_engine import fx
from reel_engine.render import Job, SpecError

ASSETS = Path(__file__).resolve().parent.parent / "assets"


class AudioFx(unittest.TestCase):
    def test_loudspeaker_matches_the_reference_chain(self):
        p, ranges = fx.resolve("loudspeaker", "clip 1")
        self.assertIsNone(ranges)
        c = fx.chain(p, rubberband=False)
        # asetrate 48000*0.78 + aresample + atempo 1/0.78, band 180-3800, compressor, x2.2, the echo, a limiter
        self.assertIn("asetrate=48000*0.780000,aresample=48000,atempo=1.282051", c)
        for part in ("highpass=f=180", "lowpass=f=3800", "acompressor=threshold=-20dB:ratio=6:attack=5:release=80",
                     "volume=6.85dB", "aecho=0.8:0.75:140|290|450:0.5|0.32|0.18"):
            self.assertIn(part, c)
        self.assertTrue(c.endswith("alimiter=limit=0.9"))
        self.assertIn("rubberband=pitch=0.780000", fx.chain(p, rubberband=True))

    def test_every_preset_builds(self):
        for name in fx.PRESETS:
            p, _ = fx.resolve(name, "x")
            self.assertTrue(fx.chain(p).endswith("alimiter=limit=0.9"), name)

    def test_object_fields(self):
        p, r = fx.resolve({"preset": "radio", "pitch": 3, "drive": 0.5, "reverb": 0.4, "gain_db": -2,
                           "band": {"low_hz": 300}, "ranges": [[2.1, 3.0], [5.5, 6.5]]}, "x")
        self.assertEqual(r, [(2.1, 3.0), (5.5, 6.5)])
        c = fx.chain(p)
        self.assertIn("asoftclip", c)
        self.assertIn("highpass=f=300", c)
        self.assertNotIn("lowpass=f=3000", c)           # the object's band replaces the preset's
        self.assertIn("volume=-2.00dB", c)

    def test_bad_values(self):
        for bad in ({"pitch": 40}, {"reverb": 2}, {"echo": {"delays_ms": [100], "decays": []}}, {"preset": "kazoo"},
                    {"wobble": 1}, {"ranges": [[3, 2]]}, 7):
            with self.assertRaises(fx.FxError, msg=str(bad)):
                fx.resolve(bad, "x")

    def test_pitch_keeps_duration(self):
        for st in (-12, -4.3, 0.5, 7, 19):
            r = 2 ** (st / 12)
            tempo = math.prod(float(x.split("=")[1]) for x in fx.tempo_chain(1 / r).split(","))
            self.assertAlmostEqual(tempo * r, 1.0, places=5)

    def test_tempo_chain_stays_in_range(self):
        for f in (0.25, 0.3, 0.5, 1.7, 3.9, 4.0):
            parts = [float(x.split("=")[1]) for x in fx.tempo_chain(f).split(",")]
            self.assertTrue(all(0.5 <= x <= 2.0 for x in parts))
            self.assertAlmostEqual(math.prod(parts), f, places=6)
        self.assertEqual(fx.tempo_chain(1), "anull")

    def test_gate_has_ramps(self):
        g = fx.gate([(1.0, 2.0), (3.0, 3.5)])
        self.assertTrue(g.startswith("max(clip("))
        self.assertIn("0.9700", g)                       # starts 30 ms early


class Words(unittest.TestCase):
    words = [{"w": " Sunday!", "s": 0.5, "e": 1.5}, {"w": " Knees", "s": 4.4, "e": 4.8},
             {"w": " out.", "s": 4.8, "e": 5.4}, {"w": " best", "s": 5.9, "e": 6.2},
             {"w": " squad", "s": 6.2, "e": 6.8}, {"w": " ever", "s": 6.8, "e": 7.3}]

    def test_phrases_and_near_misses(self):
        found, missing = fx.find_phrases(self.words, ["knees out", "best squat ever", "free shirt"], 0, 10)
        self.assertEqual(missing, ["free shirt"])
        self.assertEqual([round(s, 2) for s, _, _ in found], [4.36, 5.86])
        self.assertIn("heard: best squad ever", found[1][2])

    def test_only_inside_the_clip(self):
        found, _ = fx.find_phrases(self.words, ["Sunday", "knees out"], 2.0, 5.0)
        self.assertEqual(len(found), 1)
        self.assertLessEqual(found[0][1], 5.0)


class Speed(unittest.TestCase):
    def test_constant(self):
        self.assertAlmostEqual(fx.out_time(3.0, 1.5, 0), 2.0)
        self.assertAlmostEqual(fx.src_time(2.0, 1.5, 0), 3.0)

    def test_ramp_round_trip(self):
        v0, k = 1.0, (0.5 - 1.0) / 6.0                   # 1.0 -> 0.5 over 6 source seconds
        u = fx.out_time(6.0, v0, k)
        self.assertAlmostEqual(u, 6.0 / 0.5 * math.log(2) / 1.0, places=6)   # = L/(v0-v1) * ln(v0/v1)
        for x in (0.5, 2.0, 5.9):
            self.assertAlmostEqual(fx.src_time(fx.out_time(x, v0, k), v0, k), x, places=9)

    def test_setpts(self):
        self.assertEqual(fx.setpts(2.0, 0), "setpts=(PTS-STARTPTS)/2.000000")
        self.assertIn("log(", fx.setpts(1.0, -0.1))


class SfxAndHype(unittest.TestCase):
    def test_synth_sounds(self):
        args, post = fx.synth_input("boom")
        self.assertIn("aevalsrc='0.9*sin(2*PI*(42+90*exp(-9*t))*t)*exp(-2.6*t)'", args[-1])
        self.assertEqual(post, "lowpass=f=160")
        for name in ("riser", "whoosh", "air_horn_synth"):
            self.assertIn("aevalsrc", fx.synth_input(name)[0][-1])

    def test_hype_checks(self):
        fx.check_hype({"grade": "hype", "punch_in": {"zoom": 1.2, "step": 0.05}, "shake": {"px": 10},
                       "flash": {"ms": 100}}, "x")
        for bad in ({"glow": 1}, {"punch_in": {"zoom": 9}}, {"shake": {"px": 500}}, {"grade": "neon"}):
            with self.assertRaises(fx.FxError):
                fx.check_hype(bad, "x")

    def test_flash_and_zoompan(self):
        self.assertIn("eq=brightness", fx.flash_filters({"ms": 120}, [0.0, 1.5], 1080, 1920))
        self.assertIn("drawbox", fx.flash_filters({"ms": 120, "color": "#A82323"}, [0.0], 1080, 1920))
        zp = fx.zoompan(1080, 1920, 1.02, [0.5, 2.0], 0.07, {"px": 10, "hz": 9}, [0.5], 1.0)
        self.assertIn("gte(it,0.5000)", zp)
        self.assertIn("s=1080x1920", zp)
        self.assertAlmostEqual(fx.max_zoom(1.02, [0.5, 2.0], 0.07), 1.02 * 1.14)


class Parody(unittest.TestCase):
    def test_brand_preset_file_and_expansion(self):
        import json
        presets = json.loads((ASSETS / "brand/iron-gang/parody.json").read_text())
        clip = fx.expand_parody({"parody": "monster_truck", "source": "a.mov", "hype": {"flash": {"ms": 60}}},
                                presets, "clip 1")
        self.assertEqual(clip["audio_fx"], "loudspeaker")
        self.assertIs(clip["captions"], False)
        self.assertEqual(clip["hype"]["flash"], {"ms": 60})          # the clip's own value wins
        self.assertEqual(clip["hype"]["grade"], "hype")              # the rest of the preset stays
        self.assertEqual(clip["sfx"][0]["sound"], "boom")
        with self.assertRaises(fx.FxError):
            fx.expand_parody({"parody": "opera"}, presets, "clip 1")


class SpecFields(unittest.TestCase):
    """setup_effects on a bare clip record: the validation the renderer runs."""

    def check(self, **spec):
        j = Job.__new__(Job)
        j.spec, j.spec_dir = {}, Path(".")
        c = {"spec": spec, "index": 0}
        j.setup_effects(c, "clip 1")
        return c

    def test_speed(self):
        self.assertEqual(self.check(speed=2)["speed"], (2.0, 2.0))
        self.assertIsNone(self.check(speed=1)["speed"])
        self.assertEqual(self.check(speed={"from": 1.0, "to": 0.5})["speed"], (1.0, 0.5))
        for bad in (0.1, 5, "fast", {"from": 1, "to": 9}, True):
            with self.assertRaises(SpecError):
                self.check(speed=bad)

    def test_speed_not_on_panes(self):
        j = Job.__new__(Job)
        j.spec, j.spec_dir = {}, Path(".")
        with self.assertRaises(SpecError):
            j.setup_effects({"spec": {"speed": 2}, "box": (0, 0, 10, 10)}, "pane 1")

    def test_captions_fx_words_and_sfx(self):
        self.assertEqual(self.check(captions=False)["spec"]["captions"], False)
        with self.assertRaises(SpecError):
            self.check(captions="no")
        with self.assertRaises(SpecError):
            self.check(fx_words="knees out")
        self.check(sfx=[{"on": "fx_words", "sound": "boom"}, {"at": 1.0, "sound": "riser"}])
        with self.assertRaises(SpecError):
            self.check(sfx=[{"sound": "boom"}])                       # needs at or on
        with self.assertRaises(FileNotFoundError):
            self.check(sfx=[{"at": 0, "file": "nope/boom.wav"}])

    def test_seg_mapping_is_identity_without_speed(self):
        sg = {"a": 2.0, "b": 5.0}
        self.assertEqual(Job.seg_out(sg, 1.234), 1.234)
        self.assertEqual(Job.seg_src(sg, 1.234), 1.234)
        sg.update(v0=2.0, k=0.0)
        self.assertAlmostEqual(Job.seg_out(sg, 3.0), 1.5)


FONTED = Path(os.environ.get("REEL_ENGINE_ASSETS") or ASSETS)      # the brand fonts aren't in git


@unittest.skipUnless((FONTED / "brand/iron-gang/fonts/BigShouldersDisplay-Black.ttf").exists(),
                     "the brand fonts are missing (copy them from Engine Assets or set REEL_ENGINE_ASSETS)")
class OverlayFit(unittest.TestCase):
    """An overlay's "max_h": the block shrinks (0.05 steps, not below 0.6) until it fits that share of the frame."""

    def job(self, **ov):
        return Job({"size": "1080x1920", "brand": "brand/iron-gang",
                    "overlays": [{"type": "title", "start": 0, "end": 2, **ov}]}, None, "out.mp4", FONTED)

    def test_long_title_shrinks_to_fit(self):
        text = "Your centre of mass drifts toward your toes."
        j = self.job(text=text, y=0.19, max_h=0.20)
        ov = j.overlay_list()[0]
        style = j.ov_style(ov)
        up, down = j.text.extent(text, style, 1.0)
        self.assertGreater(up + down, 0.20 * j.H)                   # 4 lines at scale 1 don't fit
        scale = j.ov_scale(ov, style)
        self.assertLess(scale, 1.0)
        up, down = j.text.extent(text, style, scale)
        self.assertLessEqual(up + down, 0.20 * j.H)

    def test_short_title_keeps_its_scale(self):
        j = self.job(text="Your pelvis drops.", max_h=0.20)
        ov = j.overlay_list()[0]
        self.assertEqual(j.ov_scale(ov, j.ov_style(ov)), 1.0)

    def test_bad_max_h(self):
        for bad in (0, 2, "big"):
            with self.assertRaises(SpecError):
                self.job(text="x", max_h=bad).overlay_list()


if __name__ == "__main__":
    unittest.main()
