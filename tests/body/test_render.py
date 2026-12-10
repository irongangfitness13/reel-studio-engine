import io, json, os, tempfile, unittest, zipfile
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
