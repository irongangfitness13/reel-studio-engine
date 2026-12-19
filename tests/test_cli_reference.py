import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path

from reel_engine import cli
from reel_engine.body import reference
from tests.body.synth_session import session as synth_session


class ReferenceCommandTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.session = synth_session(self.root)

    def run_cli(self, *args):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            cli.main(["reference", "--session", str(self.session), *args])
        return out.getvalue()

    def test_allow_load_is_passed_through(self):
        from unittest import mock
        with mock.patch.object(reference, "build", wraps=reference.build) as build:
            self.run_cli("--allow-load")
        self.assertEqual(build.call_args.args[4], True)
        with mock.patch.object(reference, "build", wraps=reference.build) as build:
            self.run_cli()
        self.assertEqual(build.call_args.args[4], False)

    def test_reference_prints_and_writes(self):
        target = self.root / "ref.json"
        text = self.run_cli("--out", str(target))
        self.assertIn("trunk_lean_deg", text)
        self.assertIn("reps used", text)
        self.assertEqual(json.loads(target.read_text())["schema"], 1)

    def test_reference_alone_writes_nothing(self):
        before = sorted(p.name for p in self.root.rglob("*"))
        self.assertIn("knee_line", self.run_cli())
        self.assertEqual(sorted(p.name for p in self.root.rglob("*")), before)

    def test_reps_range_and_list(self):
        self.assertEqual(cli.reps_arg("2-4"), [2, 3, 4])
        self.assertEqual(cli.reps_arg("1,3,5"), [1, 3, 5])
        self.assertEqual(cli.reps_arg("2"), [2])
        out = self.run_cli("--reps", "2-3", "--out", str(self.root / "r.json"))
        self.assertIn("2, 3", out)

    def test_reference_write_needs_the_repo(self):
        repo = self.root / "not-a-repo"
        repo.mkdir()
        err = io.StringIO()
        with contextlib.redirect_stderr(err), self.assertRaises(SystemExit) as cm:
            self.run_cli("--write", "--repo", str(repo))
        self.assertNotEqual(cm.exception.code, 0)
        self.assertIn("tools/anatomy-studio", err.getvalue())
        self.assertFalse((repo / "tools").exists())

    def test_reference_write_lands_both_files(self):
        # Both files go under --repo, whatever package this module was imported from.
        repo = self.root / "repo"
        (repo / "tools/anatomy-studio/lower").mkdir(parents=True)
        (repo / "reel_engine/body").mkdir(parents=True)
        self.run_cli("--write", "--repo", str(repo))
        package_json = repo / "reel_engine/body/reference/squat.json"
        js = (repo / "tools/anatomy-studio/lower/reference.js").read_text()
        self.assertEqual(reference.parse_js_module(js), json.loads(package_json.read_text()))
        self.assertEqual(sorted(str(p.relative_to(repo)) for p in repo.rglob("*") if p.is_file()),
                         ["reel_engine/body/reference/squat.json", "tools/anatomy-studio/lower/reference.js"])

    def test_reference_write_checks_both_folders_first(self):
        repo = self.root / "half-repo"
        (repo / "tools/anatomy-studio/lower").mkdir(parents=True)
        err = io.StringIO()
        with contextlib.redirect_stderr(err), self.assertRaises(SystemExit) as cm:
            self.run_cli("--write", "--repo", str(repo))
        self.assertNotEqual(cm.exception.code, 0)
        self.assertIn("reel_engine/body", err.getvalue())
        self.assertEqual([p for p in repo.rglob("*") if p.is_file()], [])

if __name__ == "__main__":
    unittest.main()
