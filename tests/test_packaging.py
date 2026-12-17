"""The package list in pyproject.toml covers every package under reel_engine.

A plain install (pip install, the git tag the training app pins) ships only the packages setuptools is told about.
1.17.0 named reel_engine alone, so the installed package had no reel_engine.body; an editable install hid it.
"""
import fnmatch
import tomllib
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def source_packages():
    """Every folder under reel_engine with an __init__.py, as a dotted name."""
    found = []
    for init in (ROOT / "reel_engine").rglob("__init__.py"):
        found.append(".".join(init.parent.relative_to(ROOT).parts))
    return sorted(found)


def listed_packages(names):
    """The subset of names that pyproject.toml's [tool.setuptools] section includes."""
    cfg = tomllib.loads((ROOT / "pyproject.toml").read_text())["tool"]["setuptools"]
    if "packages" in cfg and isinstance(cfg["packages"], list):
        return sorted(n for n in names if n in cfg["packages"])
    find = cfg["packages"]["find"]
    include = find.get("include", ["*"])
    exclude = find.get("exclude", [])
    keep = lambda n: any(fnmatch.fnmatch(n, p) for p in include) and not any(fnmatch.fnmatch(n, p) for p in exclude)
    return sorted(n for n in names if keep(n))


class PackagingTests(unittest.TestCase):
    def test_every_package_is_shipped(self):
        names = source_packages()
        self.assertIn("reel_engine.body", names)
        self.assertEqual(listed_packages(names), names)


if __name__ == "__main__":
    unittest.main()
