"""The coach's own squat as curves over depth, and the helpers that read them.

  at(values, d) -> float
  load(exercise="squat") -> dict | None
  trunk_lean_deg(d, ref) -> float
  hip_drop_m(d, leg_m, ref) -> float
  package_json_path(exercise) -> Path
  repo_paths(repo, exercise) -> (json Path, js Path)
  js_module_text(doc) / parse_js_module(text) / write_json(doc, path) / write_js(doc, path)
  build(session, exercise="squat", reps=None, allow_warnings=False) -> {"reference": dict, "report": dict}

A curve is eleven numbers at depths 0, 0.1, ... 1.0 (0 standing, 1 the coach's own bottom), linear between
bins. Past 1.0 the line through the last two bins carries on and stops at 1.25, the same rule the Studio's
tools/anatomy-studio/lower/curves.js applies, so the Studio and the engine read a reference the same way.
`load` returns the shipped reference for a card, or None when none ships; every reader here has a fallback
that is the Studio's built-in figure, so a missing reference changes nothing.
"""
import datetime
import json
import statistics
from pathlib import Path

from .. import pose, reps as reps_mod
from . import fit as fit_mod, reads as R
from .frame import FootFrame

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


def card_id(exercise):
    """The card id an exercise name stands for: an old id (cards.ALIASES, "goblet-squat") is the card that took its
    place, so the reference is written and read under one name. Imported here, not at the top: the cards import
    this module."""
    from .cards import ALIASES
    return ALIASES.get(exercise, exercise)


def package_json_path(exercise="squat"):
    """Where the shipped reference for a card lives inside the package."""
    return Path(__file__).parent / "reference" / f"{card_id(exercise).replace('-', '_')}.json"


def repo_paths(repo, exercise="squat"):
    """Where --write puts the pair inside an engine checkout: the package JSON and the Studio's module. Both come
    from the checkout, so an installed (non-editable) engine never writes one of them into site-packages."""
    repo = Path(repo)
    return (repo / "reel_engine" / "body" / "reference" / f"{card_id(exercise).replace('-', '_')}.json",
            repo / "tools" / "anatomy-studio" / "lower" / "reference.js")


def load(exercise="squat"):
    path = package_json_path(exercise)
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


class ReferenceError(ValueError):
    """A session that cannot make a reference (missing view, warned footage, no squat)."""


CURVES = ("trunk_lean_deg", "shin_deg", "hip_drop", "hip_back", "knee_line")
SIDE_CURVES = ("trunk_lean_deg", "shin_deg", "hip_drop", "hip_back")
MIN_SAMPLES = 3          # a bin with fewer samples than this is filled from its neighbours


def _fill(values, counts, min_samples=MIN_SAMPLES):
    """The curve with every thin bin (fewer than min_samples samples) replaced by a straight line between the
    nearest solid bins on each side, or the nearest one alone at an edge: a fast set skips depths, and a gap
    should not read as a hole in the curve."""
    solid = [i for i, n in enumerate(counts) if n >= min_samples and values[i] is not None]
    if not solid:
        raise ReferenceError("no depth bin has enough samples")
    out = list(values)
    for i in range(len(values)):
        if i in solid:
            continue
        lo = max((j for j in solid if j < i), default=None)
        hi = min((j for j in solid if j > i), default=None)
        if lo is None:
            out[i] = values[hi]
        elif hi is None:
            out[i] = values[lo]
        else:
            out[i] = values[lo] + (values[hi] - values[lo]) * (i - lo) / (hi - lo)
    return out


def _depth_at(data, t, hip_levels):
    """How deep the hips are at time t: 0 standing, 1 at the clip's own deepest rep. None when a hip is unseen."""
    y = reps_mod._hip_y(data, t)
    if y is None:
        return None
    span = hip_levels["deepest_y"] - hip_levels["standing_y"]
    if span == 0:
        raise ReferenceError("no squat depth in this clip")
    return (y - hip_levels["standing_y"]) / span


def _hip_back(c, lm):
    """How far the hip midpoint sits behind the ankle midpoint, metres, positive when behind (toward the heels)."""
    ankle, hip = c.mid_xy(lm, "lAnkle", "rAnkle")[0], c.mid_xy(lm, "lHip", "rHip")[0]
    return (ankle - hip) * c.toward_toes() / c.ppm_of(lm)


def _bin(depth):
    return round(max(0.0, min(1.0, depth)) * (BINS - 1))


def _reads(c, lm, view, leg, height_m, goblet):
    """This view's curve values for one sample, read the way the card reads them: ({curve: value}, knee asymmetry
    or None). Raises R.Missing when a landmark a read needs is unseen."""
    if view == "side":
        return {"trunk_lean_deg": goblet._trunk_angle(c, lm), "shin_deg": goblet._shin_angle(c, lm),
                "hip_drop": goblet._hip_drop(c, lm) / leg, "hip_back": _hip_back(c, lm) / leg}, None
    left, right = goblet._knee_vs_toe_line(c, lm, "l"), goblet._knee_vs_toe_line(c, lm, "r")
    return {"knee_line": (left + right) / 2 / 100 / height_m}, (left - right) / 100 / height_m


def _clip(session, stem, view, reps, allow_warnings, goblet):
    """One clip's samples: {curve: [[values] per bin]} for the reads this view gives, plus the per-rep bin-10
    values and the clip's review doc. Bin 0 (standing) is seeded from the clip's standing window: a rep's own
    samples barely touch it, so without the window bin 0 would be copied from a bent knee."""
    rv = json.loads((session / f"{stem}.review.json").read_text())
    data = json.loads((session / f"{stem}.pose.json").read_text())
    warnings = rv["footage"]["warnings"]
    if warnings and not allow_warnings:
        raise ReferenceError(f"{stem}: footage warnings: " + "; ".join(warnings))
    fit = json.loads((session / "fit.json").read_text())
    size = tuple(rv["size"])
    found = rv["reps"]
    read_fit = {k: fit[k] for k in ("segments_m", "height_m", "weight_kg", "stance_half_m", "toe_out_deg")}
    read_fit.update(px_per_m=fit["px_per_m"][stem], load_kg=rv["load"]["kg"], scale_from=rv["footage"]["scale_from"])
    window = fit_mod.standing_window(data, found)
    frame = FootFrame(data, size, view, window, read_fit["px_per_m"], read_fit["scale_from"])
    leg = fit["segments_m"]["thigh"] + fit["segments_m"]["shank"]
    used = [i for i in range(1, len(found) + 1) if reps is None or i in reps]
    unknown = sorted(set(reps or ()) - set(used))
    if unknown or not used:
        raise ReferenceError(f"{stem}: reps {unknown or list(reps or ())} not in 1..{len(found)}")
    lost = {"hip": 0, "read": 0}
    bins = {k: [[] for _ in range(BINS)] for k in CURVES}
    asym = [[] for _ in range(BINS)]
    bottoms = {k: [] for k in CURVES}
    cache = {}
    # Standing: every frame of the standing window goes into bin 0, read with the first used rep's context
    # (the window, the standing landmarks and the frame are the set's, not the rep's).
    c = goblet.Ctx(data, read_fit, found[used[0] - 1], found, size, overlap=(view == "side"), cache=cache, frame=frame)
    t0, t1 = window
    for k in range(int(round((t1 - t0) * data["fps"])) + 1):
        t = round(t0 + k / data["fps"], 6)
        lm = pose.at(data, t)
        if not lm:
            continue
        c.t = t
        try:
            got, lr = _reads(c, lm, view, leg, fit["height_m"], goblet)
        except R.Missing:
            lost["read"] += 1
            continue
        for name, v in got.items():
            bins[name][0].append(v)
        if lr is not None:
            asym[0].append(lr)
    for i in used:
        c = goblet.Ctx(data, read_fit, found[i - 1], found, size, overlap=(view == "side"), cache=cache, frame=frame)
        mine = {k: [] for k in CURVES}
        for t, lm in c.samples():
            c.t = t
            depth = _depth_at(data, t, rv["hip_levels"])
            if depth is None:
                lost["hip"] += 1
                continue
            b = _bin(depth)
            try:
                got, lr = _reads(c, lm, view, leg, fit["height_m"], goblet)
            except R.Missing:
                lost["read"] += 1
                continue
            if lr is not None:
                asym[b].append(lr)
            for k, v in got.items():
                bins[k][b].append(v)
                if b == BINS - 1:
                    mine[k].append(v)
        for k, vs in mine.items():
            if vs:
                bottoms[k].append(statistics.median(vs))
    skipped = [f"{stem}: {n} samples with {what}" for what, n in
               (("a hip unseen", lost["hip"]), ("a landmark a read needs unseen", lost["read"])) if n]
    return {"bins": bins, "asym": asym, "bottoms": bottoms, "used": used, "review": rv, "fit": fit,
            "skipped": skipped}


def build(session, exercise="squat", reps=None, allow_warnings=False, allow_load=False):
    """The reference from a reviewed session (one front and one side clip): {"reference": the JSON to ship,
    "report": what a person checks before trusting it (not shipped)}.

    Every pose sample of every used rep is read the way the card reads it, put at its depth (0 standing, 1 the
    clip's own deepest hip) and binned in elevenths; bin 0 also takes every frame of the clip's standing window.
    Each bin takes the median of its samples, descent and ascent together. Thin bins are filled from their
    neighbours, and a clip with footage warnings is refused
    unless allow_warnings, so a reference is not written from bad footage. A clip filmed with a load is refused
    unless allow_load: the reference is bodyweight."""
    from .cards import squat as goblet

    session = Path(session)
    fit = json.loads((session / "fit.json").read_text())
    views = {}
    for stem in fit["videos"]:
        view = fit["cameras"][stem]["view"]
        if view in views:
            raise ReferenceError(f"two {view} clips ({views[view]}, {stem}): keep one {view} review in the session")
        views[view] = stem
    if "front" not in views or "side" not in views:
        raise ReferenceError("needs one front and one side review")
    leg_m = fit["segments_m"]["thigh"] + fit["segments_m"]["shank"]
    height = fit["height_m"]
    clips = {v: _clip(session, views[v], v, reps, allow_warnings, goblet) for v in ("front", "side")}
    if not allow_load:
        for v, clip in clips.items():
            kg = clip["review"]["load"]["kg"]
            if kg:
                raise ReferenceError(f"{views[v]}: filmed with a load of {kg:g} kg; the reference is bodyweight. "
                                     "Pass --allow-load to build from it anyway.")
    rep = {"clips": {"front": views["front"], "side": views["side"]}, "samples_per_bin": {}, "spread_at_bottom": {},
           "skipped": []}
    rep["skipped"] = [m for clip in clips.values() for m in clip["skipped"]]
    curves = {}
    for v, clip in clips.items():
        for k, per_bin in clip["bins"].items():
            if k not in (SIDE_CURVES if v == "side" else ("knee_line",)):
                continue
            counts = [len(x) for x in per_bin]
            meds = [statistics.median(x) if x else None for x in per_bin]
            rep["samples_per_bin"][k] = list(counts)
            if k == "hip_drop":                 # standing is no drop, whatever the first bin held
                meds[0], counts[0] = 0.0, MIN_SAMPLES
            curves[k] = [round(x, 4) for x in _fill(meds, counts)]
            b = clip["bottoms"][k]
            rep["spread_at_bottom"][k] = max(b) - min(b) if b else 0.0
    asym_counts = [len(x) for x in clips["front"]["asym"]]
    rep["knee_line_asym"] = _fill([statistics.median(x) if x else None for x in clips["front"]["asym"]], asym_counts)
    rep["stance_half_m"], rep["toe_out_deg"] = fit["stance_half_m"], fit["toe_out_deg"]
    load = next((c["review"]["load"]["kg"] for c in (clips["side"], clips["front"]) if c["review"]["load"]["kg"]), None)
    doc = {"schema": SCHEMA, "exercise": exercise, "made": datetime.date.today().isoformat(), "load": load or 0,
           "source": {"front": views["front"], "side": views["side"], "height_m": height, "load_kg": load,
                      "reps_used": {"front": clips["front"]["used"], "side": clips["side"]["used"]}},
           "bins": BINS, "coach_bottom": curves["hip_drop"][BINS - 1],
           "legs": {"thigh": round(fit["segments_m"]["thigh"] / height, 4),
                    "shank": round(fit["segments_m"]["shank"] / height, 4)},
           "curves": {k: curves[k] for k in CURVES}}
    return {"reference": doc, "report": rep}


JS_HEADER = "// Written by reel-engine reference --write. Do not edit: run the command again.\n"
JS_LEAD = "export const GOBLET_REFERENCE = "


def _js_value(v, indent=0):
    """JSON with one key per line and every list on one line, so the module reads well and a regex can slice it."""
    if isinstance(v, dict):
        pad = "  " * (indent + 1)
        rows = [f"{pad}{json.dumps(k)}: {_js_value(x, indent + 1)}" for k, x in v.items()]
        return "{\n" + ",\n".join(rows) + "\n" + "  " * indent + "}"
    return json.dumps(v)


def js_module_text(doc):
    """The Studio's reference module: the doc as a JS constant, or null when no reference ships."""
    return f"{JS_HEADER}{JS_LEAD}{'null' if doc is None else _js_value(doc)};\n"


def parse_js_module(text):
    """The doc a reference module holds (None for null): the text between the constant's `= ` and the last `;`."""
    start = text.index(JS_LEAD) + len(JS_LEAD)
    return json.loads(text[start:text.rindex(";")])


def write_json(doc, path):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, indent=1) + "\n")


def write_js(doc, path):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(js_module_text(doc))
