"""Runs the Node model tests for Anatomy Studio (skipped when node or three is unavailable)."""
import os
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
THREE = Path(os.environ.get("ANATOMY_THREE") or
             Path.home() / ".cache/reel-engine-dev/node/node_modules/three/build/three.module.js")
NODE = shutil.which("node") or ("/opt/homebrew/bin/node" if Path("/opt/homebrew/bin/node").exists() else None)


class AnatomyStudioNodeTests(unittest.TestCase):
    @unittest.skipUnless(NODE and THREE.exists(), "node or the three module is missing")
    def test_node_model_tests(self):
        files = sorted(str(p.relative_to(ROOT)) for p in (ROOT / "tests/anatomy").glob("*.test.mjs"))
        if not files:
            self.skipTest("no tests/anatomy/*.test.mjs files")
        proc = subprocess.run([NODE, "--import", "./tests/anatomy/register.mjs", "--test", *files],
                              cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)


if __name__ == "__main__":
    unittest.main()
