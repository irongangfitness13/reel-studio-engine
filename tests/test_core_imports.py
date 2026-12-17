import json, subprocess, sys, unittest
from pathlib import Path

HEAVY = ("PIL", "numpy", "cv2", "mediapipe", "pywhispercpp", "imageio_ffmpeg")
ROOT = Path(__file__).resolve().parents[1]

class CoreImportTests(unittest.TestCase):
    def _loaded(self, module):
        code = (f"import sys, {module}; print(json.dumps(sorted(m for m in sys.modules "
                f"if m.split('.')[0] in {HEAVY!r})))")
        out = subprocess.run([sys.executable, "-c", "import json; " + code], cwd=ROOT, capture_output=True, text=True, check=True)
        return json.loads(out.stdout)

    def test_review_core_imports_nothing_heavy(self):
        self.assertEqual(self._loaded("reel_engine.body.review"), [])

    def test_cli_imports_nothing_heavy(self):
        self.assertEqual(self._loaded("reel_engine.cli"), [])

    def test_pyproject_splits_core_and_video(self):
        import tomllib
        p = tomllib.loads((ROOT / "pyproject.toml").read_text())["project"]
        self.assertEqual(p["dependencies"], [])
        pins = [l.split("#")[0].strip() for l in (ROOT / "requirements.txt").read_text().splitlines()]
        self.assertEqual(sorted(p["optional-dependencies"]["video"]), sorted(l for l in pins if l))
