"""The coach's own squat as curves over depth, and the helpers that read them.

  at(values, d) -> float
  load(exercise="goblet-squat") -> dict | None
  trunk_lean_deg(d, ref) -> float
  hip_drop_m(d, leg_m, ref) -> float

A curve is eleven numbers at depths 0, 0.1, ... 1.0 (0 standing, 1 the coach's own bottom), linear between
bins. Past 1.0 the line through the last two bins carries on and stops at 1.25, the same rule the Studio's
tools/anatomy-studio/lower/curves.js applies, so the Studio and the engine read a reference the same way.
`load` returns the shipped reference for a card, or None when none ships; every reader here has a fallback
that is the Studio's built-in figure, so a missing reference changes nothing.
"""
import json
from pathlib import Path

BINS = 11
D_MAX = 1.25
SCHEMA = 1
STANDARD_LEG = 0.491 * 1.78      # thigh + shank of the Studio's standard figure (height 1.78 m), metres


def at(values, d):
    if d <= 0:
        return values[0]
    if d > 1:
        x = min(d, D_MAX)
        return values[9] + (values[10] - values[9]) * (x * (BINS - 1) - 9)
    f = d * (BINS - 1)
    i = min(int(f), BINS - 2)
    return values[i] + (values[i + 1] - values[i]) * (f - i)


def load(exercise="goblet-squat"):
    path = Path(__file__).parent / "reference" / f"{exercise.replace('-', '_')}.json"
    if not path.exists():
        return None
    return json.loads(path.read_text())


def trunk_lean_deg(d, ref):
    if ref:
        return at(ref["curves"]["trunk_lean_deg"], d)
    return 8 + 38 * d


def hip_drop_m(d, leg_m, ref):
    if ref:
        return at(ref["curves"]["hip_drop"], d) * leg_m
    return 0.47 * d * leg_m / STANDARD_LEG
