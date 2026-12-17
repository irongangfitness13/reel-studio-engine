import io, json, os, tempfile, unittest, zipfile
from unittest import mock
from pathlib import Path
from PIL import Image
from reel_engine import pose
from reel_engine.body import draw, render
from tests.body import synth

class DrawTests(unittest.TestCase):
    def test_skeleton_paints_and_tags_inferred(self):
        d = synth.squat("front", knee_cm=-3)
        img = Image.new("RGBA", (540, 960), (0, 0, 0, 0))
        reads_now = {"knee_vs_toe_line": {"left": {"value": -3.2, "unit": "cm", "tag": "measured"},
                                          "right": {"value": -2.8, "unit": "cm", "tag": "measured"}},
                     "pronation": {"left": {"value": 0.4, "unit": "", "tag": "inferred"}}}
        drew = draw.skeleton(img, pose.at(d, 3.5), 300, reads_now, {"alpha": 1.0, "thresholds": {"knee_vs_toe_line": 1.5}})
        self.assertTrue(drew)
        self.assertGreater(sum(1 for p in img.getdata() if p[3] > 0), 2000)
        self.assertTrue(draw.label_text("pronation", 0.4, "", "inferred").endswith("(inferred)"))
        self.assertEqual(draw.label_text("knee_vs_toe_line", -3.2, "cm", "measured"), "-3.2 cm")

    def test_one_seen_leg_is_enough_to_draw(self):
        lm = dict(pose.at(synth.squat("front"), 3.5))
        hide = lambda lm, k: dict(lm, **{k: (lm[k][0], lm[k][1], draw.g.VISIBLE / 2, *lm[k][3:])})
        reads_now = {"knee_vs_toe_line": {"left": {"value": -3.2, "unit": "cm", "tag": "measured"}, "right": {"value": -2.8, "unit": "cm", "tag": "measured"}}}
        img = Image.new("RGBA", (540, 960), (0, 0, 0, 0))
        self.assertTrue(draw.skeleton(img, hide(lm, "rKnee"), 300, reads_now, {"plain": True}))   # far knee hidden: the near leg draws
        self.assertGreater(sum(1 for p in img.getdata() if p[3] > 0), 1000)
        neither = hide(hide(lm, "rKnee"), "lAnkle")
        self.assertFalse(draw.skeleton(Image.new("RGBA", (540, 960), (0, 0, 0, 0)), neither, 300, reads_now, {"plain": True}))

    def test_plain_labels_are_us_units_without_tags(self):
        self.assertEqual(draw.label_text("knee_vs_toe_line", -3.2, "cm", "measured", plain=True), "-1.5 in")
        self.assertEqual(draw.label_text("pronation", 0.4, "", "inferred", plain=True), "")
        d = synth.squat("front", knee_cm=-3); img = Image.new("RGBA", (540, 960), (0, 0, 0, 0))
        reads_now = {"knee_vs_toe_line": {"left": {"value": -3.2, "unit": "cm", "tag": "measured"}, "right": {"value": -2.8, "unit": "cm", "tag": "measured"}}}
        self.assertTrue(draw.skeleton(img, pose.at(d, 3.5), 300, reads_now, {"plain": True, "highlight": ["shin-left"]}))
        self.assertIn((168, 35, 35, 255), set(img.getdata()))          # PUNCH #A82323 on the lit shin

    def _texts(self, lm, reads_now, opts):
        """[(text, fill)] of every label draw.skeleton puts on the frame."""
        calls = []
        fake = mock.Mock()
        fake.text.side_effect = lambda xy, text, **k: calls.append((text, k.get("fill")))
        with mock.patch.object(draw.ImageDraw, "Draw", return_value=fake):
            self.assertTrue(draw.skeleton(Image.new("RGBA", (540, 960), (0, 0, 0, 0)), lm, 300, reads_now, opts))
        return calls

    def test_a_freeze_labels_the_frozen_read_with_the_cue_number_only(self):
        lm = pose.at(synth.squat("side"), 3.5)
        reads_now = {"heel_lift": {"left": {"value": 1.903, "unit": "cm", "tag": "measured"},
                                   "right": {"value": 0.22, "unit": "cm", "tag": "measured"}},
                     "trunk_angle": {"value": 29.531, "unit": "deg", "tag": "measured"}}
        plain = [t for t, _ in self._texts(lm, reads_now, {"plain": True})]
        self.assertEqual(sorted(plain), ["0 in", "0.5 in", "30°"])
        fz = {"read": "heel_lift", "side": "left", "value": 2.961, "unit": "cm"}
        got = self._texts(lm, reads_now, {"plain": True, "freeze": fz})
        self.assertEqual(sorted(t for t, _ in got), ["1 in", "30°"])       # the cue's number, both heel labels gone
        self.assertEqual([f for t, f in got if t == "1 in"], [draw.hex_rgba(draw.PUNCH, 1.0)])

    def test_a_freeze_label_draws_on_a_far_leg_whose_heel_is_seen(self):
        lm = dict(pose.at(synth.squat("side"), 3.5))
        lm["lKnee"] = (lm["lKnee"][0], lm["lKnee"][1], draw.g.VISIBLE / 2, *lm["lKnee"][3:])   # the far leg is not drawn
        reads_now = {"heel_lift": {"left": {"value": 1.903, "unit": "cm", "tag": "measured"},
                                   "right": {"value": 0.22, "unit": "cm", "tag": "measured"}}}
        self.assertEqual([t for t, _ in self._texts(lm, reads_now, {"plain": True})], ["0 in"])
        fz = {"read": "heel_lift", "side": "left", "value": 2.961, "unit": "cm"}
        self.assertEqual([t for t, _ in self._texts(lm, reads_now, {"plain": True, "freeze": fz})], ["1 in"])

    def test_a_trunk_freeze_labels_the_trunk_and_keeps_the_trunk_angle(self):
        lm = pose.at(synth.squat("side"), 3.5)
        reads_now = {"trunk_angle": {"value": 29.531, "unit": "deg", "tag": "measured"}}
        fz = {"read": "rib_tilt", "side": None, "value": 14.877, "unit": "deg"}
        self.assertEqual(sorted(t for t, _ in self._texts(lm, reads_now, {"plain": True, "freeze": fz})), ["15°", "30°"])

    def test_plain_render_never_labels_pelvis_tilt(self):
        d = synth.squat("side")
        base = {"heel_lift": {"left": {"value": 0.4, "unit": "cm", "tag": "measured"}}}
        imgs = []
        for reads_now in (base, dict(base, pelvis_tilt={"value": 30.0, "unit": "deg", "tag": "inferred"})):
            img = Image.new("RGBA", (540, 960), (0, 0, 0, 0))
            self.assertTrue(draw.skeleton(img, pose.at(d, 3.5), 300, reads_now, {"plain": True}))
            imgs.append(img.tobytes())
        self.assertEqual(imgs[0], imgs[1])

    def test_overlay_manifest_is_read(self):
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.writestr("manifest.json", json.dumps({"fps": 30, "start": 11.0, "layout": "over", "frames": ["f0.png"]}))
            im = io.BytesIO(); Image.new("RGBA", (8, 8), (255, 0, 0, 128)).save(im, "PNG"); z.writestr("f0.png", im.getvalue())
        tmp = Path(tempfile.mkdtemp()); zp = tmp / "o.zip"; zp.write_bytes(buf.getvalue())
        frames = render.read_overlay(zp, tmp / "ov")
        self.assertEqual([round(f["start"], 3) for f in frames], [11.0]); self.assertTrue(frames[0]["png"].exists())
        self.assertEqual(render.default_layout(1920, 1080), "beside"); self.assertEqual(render.default_layout(1080, 1920), "over")

@unittest.skipUnless(os.environ.get("REEL_ENGINE_E2E") and os.environ.get("BODY_ENGINEER_FOOTAGE"), "needs footage")
class RenderE2E(unittest.TestCase):
    def test_render_review_writes_mp4(self):
        from reel_engine.body import review
        from reel_engine.render import Job
        src = Path(os.environ["BODY_ENGINEER_FOOTAGE"]) / "goblet-front.mov"
        session = Path(tempfile.mkdtemp())
        job = Job({}, src, os.devnull, Path("assets"), log=lambda *a: None)
        review.run_review([src], "goblet-squat", "front", session, pose_source=lambda p: job.source_pose(p), log=lambda *a: None)
        out = render.render_review(session, src, session / "review.mp4", log=lambda *a: None)
        self.assertTrue(out.exists() and out.stat().st_size > 10000)


def _zip(path, manifest, size):
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("manifest.json", json.dumps(manifest))
        for name in manifest["frames"]:
            im = io.BytesIO(); Image.new("RGBA", size, (255, 0, 0, 128)).save(im, "PNG"); z.writestr(name, im.getvalue())
    return path


class ComposeTests(unittest.TestCase):
    """render_review / `review --compose` with ffmpeg and the probe mocked: the plan, not the pixels."""

    def setUp(self):
        import contextlib
        quiet = contextlib.ExitStack(); self.addCleanup(quiet.close)
        quiet.enter_context(contextlib.redirect_stdout(io.StringIO()))
        quiet.enter_context(contextlib.redirect_stderr(io.StringIO()))
        from reel_engine.body import review
        self.tmp = Path(tempfile.mkdtemp()); self.session = self.tmp / "s"
        self.video = self.tmp / "front.mov"; self.video.write_bytes(b"")
        self.data = synth.squat("front")
        review.run_review([self.video], "goblet-squat", "front", self.session, pose_source=lambda p: self.data,
                          log=lambda *a: None)
        self.review_json = self.session / "front.review.json"
        self.review = json.loads(self.review_json.read_text())
        self.duration = self.review["duration"]
        self.calls, self.logs = [], []

    def _run(self, args, **kw):
        self.calls.append(list(args))
        return mock.Mock(returncode=0, stderr="")

    def _patches(self, w, h, skeleton=True):
        m = mock
        fake = lambda work, *a, **k: ([{"start": 0.0, "end": 0.1, "png": work / "s.png"}] if skeleton else [])
        return [m.patch("reel_engine.media.probe", return_value={"width": w, "height": h, "duration": self.duration}),
                m.patch("reel_engine.media.run", side_effect=self._run),
                m.patch("reel_engine.body.render._skeleton_frames", side_effect=fake)]

    def _render(self, w, h, **kw):
        ps = self._patches(w, h, kw.pop("skeleton", True))
        for p in ps: p.start()
        try:
            render.render_review(self.session, self.video, self.tmp / "out.mp4", log=self.logs.append, **kw)
        finally:
            for p in ps: p.stop()
        return self.calls[-1]

    @staticmethod
    def _graph(args):
        return args[args.index("-filter_complex") + 1]

    def test_cli_compose_takes_the_zips_layout_and_keeps_the_review(self):
        from reel_engine import cli
        zp = _zip(self.tmp / "o.zip", {"fps": 30, "start": 1.0, "layout": "over", "frames": ["f0.png"]}, (1920, 1080))
        before = self.review_json.read_bytes()
        ps = self._patches(1920, 1080)
        for p in ps: p.start()
        try:
            with mock.patch("reel_engine.body.review.run_review", side_effect=AssertionError("re-reviewed")):
                cli.main(["review", str(self.video), "--exercise", "goblet-squat", "--session", str(self.session),
                          "--compose", str(zp)])
        finally:
            for p in ps: p.stop()
        g = self._graph(self.calls[-1])
        self.assertIn("pad=1920:1080:0:0", g)                 # "over": no pane on landscape footage
        self.assertIn("overlay=x=0:y=0", g)
        self.assertEqual(self.review_json.read_bytes(), before)

    def test_cli_review_flag_reviews_again(self):
        from reel_engine import cli
        zp = _zip(self.tmp / "o.zip", {"fps": 30, "start": 1.0, "layout": "over", "frames": ["f0.png"]}, (1080, 1920))
        called = {}
        with mock.patch("reel_engine.body.review.run_review", side_effect=lambda *a, **k: called.update(k) or
                        {"fit": self.session / "fit.json", "reviews": [self.review_json]}), \
             mock.patch("reel_engine.body.render.render_review", return_value=self.tmp / "out.mp4") as rr:
            cli.main(["review", str(self.video), "--exercise", "goblet-squat", "--session", str(self.session),
                      "--compose", str(zp), "--review", "--clean-reps", "9"])
        self.assertEqual(called["clean_reps"], 5)              # clamped to 1..5
        self.assertIsNone(rr.call_args.kwargs["layout"])       # None: render_review takes the zip's

    def test_cli_output_needs_one_video(self):
        from reel_engine import cli
        with self.assertRaises(SystemExit):
            cli.main(["review", str(self.video), str(self.video), "--exercise", "goblet-squat",
                      "--session", str(self.session), "--render", "-o", str(self.tmp / "x.mp4")])
        with mock.patch("reel_engine.body.review.run_review") as rv:
            with self.assertRaises(SystemExit):
                cli.main(["review", str(self.video), "--exercise", "goblet-squat", "--session", str(self.session),
                          "--clean-reps", "0", "--no-review"])
            rv.assert_not_called()

    def test_beside_export_on_landscape_gets_the_pane(self):
        zp = _zip(self.tmp / "o.zip", {"fps": 30, "start": 1.0, "layout": "beside", "frames": ["f0.png"]}, (960, 1080))
        g = self._graph(self._render(1920, 1080, overlay_zip=zp))
        self.assertIn("pad=2880:1080:0:0", g); self.assertIn("overlay=x=1920:y=0", g)

    def test_render_without_overlay_has_no_pane(self):
        g = self._graph(self._render(1920, 1080))
        self.assertIn("pad=1920:1080:0:0", g)
        self.assertEqual(render.canvas_plan("beside", 1920, 0), (0, 0))
        self.assertEqual(render.canvas_plan("beside", 1920, 960), (960, 1920))
        self.assertEqual(render.canvas_plan("beside", 1920, 2880), (960, 0))

    def test_ideal_layer_under_the_skeleton(self):
        zp = _zip(self.tmp / "o.zip", {"fps": 30, "start": 0.0, "layout": "over", "frames": ["f0.png"],
                                        "schedule": {"mode": "replay", "skeleton_in": None, "ideal_in": None,
                                                     "replay": {"from": 0.0, "to": 2.0}, "clean_reps": 3}}, (1080, 1920))
        args = self._render(1080, 1920, overlay_zip=zp)
        listings = [a for a in args if a.endswith(".ffconcat")]
        self.assertEqual([Path(l).parent.name for l in listings], ["overlay_layer", "skeleton_layer"])

    def test_manifest_schedule_wins_and_is_noted(self):
        sch = {"mode": "replay", "skeleton_in": None, "ideal_in": None, "replay": {"from": 0.5, "to": 3.0}, "clean_reps": 5}
        picked = render.pick_schedule(self.review, {"schedule": sch}, log=self.logs.append)
        self.assertEqual(picked["replay"], {"from": 0.5, "to": 3.0}); self.assertEqual(picked["mode"], "replay")
        self.assertTrue(any("differs" in l for l in self.logs))
        self.logs.clear()
        self.assertEqual(render.pick_schedule(self.review, {"fps": 30}, log=self.logs.append), self.review["schedule"])
        same = dict(self.review["schedule"], clean_reps=3)
        render.pick_schedule(self.review, {"schedule": same}, log=self.logs.append)
        self.assertEqual(self.logs, [])
        # the render follows it: a replay concatenates the stretch onto the raw pass
        zp = _zip(self.tmp / "o.zip", {"fps": 30, "start": 0.5, "layout": "over", "frames": ["f0.png"], "schedule": sch}, (1080, 1920))
        args = self._render(1080, 1920, overlay_zip=zp)
        self.assertIn("concat=n=2", self._graph(args))
        self.assertEqual(args[args.index("-t", args.index("-map")) + 1], "5.500")

    def test_old_manifest_without_schedule_still_renders(self):
        zp = _zip(self.tmp / "o.zip", {"fps": 30, "start": 1.0, "layout": "over", "frames": ["f0.png"]}, (1080, 1920))
        args = self._render(1080, 1920, overlay_zip=zp)
        self.assertEqual(self.review["schedule"]["mode"] == "replay", "concat=n=2" in self._graph(args))
