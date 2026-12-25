"""Review sessions: one folder per client and set of videos.

  run_review(videos, exercise, view, session, ...) writes, in the session folder,
    fit.json            the client's fit, merged across the videos reviewed so far
    <stem>.review.json  reps, reads, suggestion, overlay schedule, the footage check and warnings for one video
    <stem>.pose.json    the pose data the review used (so a page can draw the skeleton)

fit.json is the merged fit (see fit.merge_fits) plus what a later run needs to merge again: `px_per_m`
per video, `cameras` per video, and `parts` (which video the lengths and the stance came from).

review_pose(data, size, ...) is the same review from a landmark file alone, with no video and no disk; the
server calls it, and run_review goes through it.
"""
import json
import os
import sys
from pathlib import Path

from .. import media, reps as reps_mod
from . import fit as fit_mod, footage as footage_mod, schedule, suggest, table as table_mod
from .frame import FootFrame
from .cards import get_card, is_table, kinds

DEFAULT_SIZE = (1080, 1920)
DEFAULT_HEIGHT_M = 1.78


def default_pose_source(assets, cache, log):
    from ..render import Job

    def source(path):
        if not Path(path).exists():
            raise FileNotFoundError(f"video not found: {path}")
        job = Job({}, path, os.devnull, assets, cache=cache, log=log)
        return job.source_pose(path, why=" (whole clip, cached for later renders)")
    return source


def _size(data, path):
    """Frame size: the pose data's width/height, else probed from a non-empty video file, else the default."""
    if data.get("width") and data.get("height"):
        return int(data["width"]), int(data["height"])
    p = Path(path)
    if p.exists() and p.stat().st_size > 0:
        info = media.probe(p)
        return info["width"], info["height"]
    return DEFAULT_SIZE


def _resolve_view(view, camera, warnings):
    if view != "auto":
        return view, fit_mod.view_check(camera, view)
    if camera["view"] != "oblique":
        return camera["view"], []
    chosen = "front" if abs(camera["yaw_deg"]) < 45 else "side"
    warnings.append(f"Filmed at an oblique angle (about {abs(camera['yaw_deg']):.0f}°); reading it as the {chosen} view. "
                    "Numbers from this view are less reliable.")
    return chosen, []


def _load_session(path):
    """The earlier fit as estimate_fit-shaped fits (see session_fits); [] when there is no fit.json."""
    if not path.exists():
        return []
    try:
        return session_fits(json.loads(path.read_text()))
    except ValueError as e:
        raise ValueError(f"{path}: {e}") from None


def session_fits(fit_doc):
    """A loaded fit.json as estimate_fit-shaped fits (one for the lengths, one for the stance), each
    tagged with its video stem; [] for None."""
    if fit_doc is None:
        return []
    s = fit_doc
    need = ("parts", "cameras", "px_per_m", "segments_m", "height_m", "weight_kg", "stance_half_m", "toe_out_deg", "videos")
    parts_ok = isinstance(s, dict) and isinstance(s.get("parts"), dict) and {"length", "stance"} <= set(s["parts"])
    if not isinstance(s, dict) or s.get("schema") != 1 or not parts_ok or any(k not in s for k in need):
        raise ValueError("not a Body Engineer fit.json (schema 1)")
    parts, cams, ppm = s["parts"], s["cameras"], s["px_per_m"]
    base = {"segments_m": s["segments_m"], "height_m": s["height_m"], "weight_kg": s["weight_kg"]}
    length = dict(base, px_per_m=ppm[parts["length"]], camera=cams[parts["length"]],
                  stance_half_m=None, toe_out_deg=None, stem=parts["length"])
    stance = dict(base, px_per_m=ppm[parts["stance"]], camera=cams[parts["stance"]],
                  stance_half_m=s["stance_half_m"], toe_out_deg=s["toe_out_deg"], stem=parts["stance"])
    if parts["length"] == parts["stance"]:
        length.update(stance_half_m=s["stance_half_m"], toe_out_deg=s["toe_out_deg"])
        return [length]
    return [length, stance]


def _stems(fits):
    """(length stem, stance stem): the fits merge_fits drew the lengths and the stance from (same rules)."""
    side = min(fits, key=lambda f: abs(abs(f["camera"]["yaw_deg"]) - 90))
    front_ok = [f for f in fits if f["stance_half_m"] is not None] or fits
    return side["stem"], min(front_ok, key=lambda f: abs(f["camera"]["yaw_deg"]))["stem"]


def _review_one(video, data, size, card, exercise, view, fit_path, height, weight, load_kg, clean_reps):
    """Everything for one video, nothing written: (review doc, session fit doc). review_pose is the work;
    this reads the earlier fit.json and adds the file name."""
    doc, fit_doc = review_pose(data, size, exercise, view, height, weight, load_kg, clean_reps, video.stem,
                               _load_session(fit_path))
    doc["video"] = video.name
    return doc, fit_doc


def review_pose(data, size, exercise, view, height_m, weight_kg, load_kg, clean_reps, stem, session_fits):
    """The review from a landmark file alone, no video and no disk: (review doc, session fit doc).
    `data` is the pose.json shape, `size` the frame (w, h), `session_fits` what session_fits() returns for
    the earlier clips of the session ([] for the first). Raises ValueError(footage.NO_BODY) with no body.

    A table test card gets (table.review_table's doc, None): no fit, so view, height, weight, load,
    clean_reps and session_fits are not used."""
    card = get_card(exercise)
    if not footage_mod.body_found(data):
        raise ValueError(footage_mod.NO_BODY)
    if is_table(card):
        return table_mod.review_table(data, size, card, stem), None
    clean_reps = max(1, min(5, int(clean_reps)))
    height, weight = height_m or DEFAULT_HEIGHT_M, weight_kg
    found = kinds.rep_finder(card.KIND)(data)
    window = fit_mod.standing_window(data, found)
    f = fit_mod.estimate_fit(data, size, height, weight, window)
    warnings = list(f["camera"]["warnings"])
    resolved, extra = _resolve_view(view, f["camera"], warnings)
    warnings += extra
    if len(found) < 2:
        warnings.append("Fewer than 2 reps found")
    frame = FootFrame(data, size, resolved, window, f["px_per_m"], f["scale_from"])   # one feet frame for the check and the reads
    footage = footage_mod.check(data, size, window, found, resolved, f, frame)
    warnings += footage["warnings"]

    fits = [e for e in session_fits if e["stem"] != stem] + [dict(f, stem=stem)]
    merged = fit_mod.merge_fits(fits)
    merged["height_m"], merged["weight_kg"] = height, weight
    length_stem, stance_stem = _stems(fits)
    ppm = dict({e["stem"]: e["px_per_m"] for e in session_fits}, **{stem: f["px_per_m"]})
    cams = dict({e["stem"]: e["camera"] for e in session_fits}, **{stem: f["camera"]})
    stems = [e["stem"] for e in session_fits]
    if stem not in stems:
        stems.append(stem)
    fit_doc = {"schema": 1, "height_m": height, "weight_kg": weight, "segments_m": merged["segments_m"],
               "stance_half_m": merged["stance_half_m"], "toe_out_deg": merged["toe_out_deg"],
               "sources": merged["sources"], "px_per_m": ppm, "videos": stems,
               "cameras": cams, "parts": {"length": length_stem, "stance": stance_stem}}

    read_fit = dict(merged, px_per_m=f["px_per_m"], load_kg=load_kg)   # this video's own scale; the load for the COM
    reads = card.reads_front if resolved == "front" else card.reads_side
    per_rep = reads(data, read_fit, found, size, frame=frame)
    summary = card.summarise(per_rep)
    suggestion = suggest.suggest(card, summary, merged, load_kg)
    duration = len(data["frames"]) / data["fps"]
    doc = {"schema": 3, "video": stem, "exercise": card.ID, "view": resolved, "fps": data["fps"],
           "duration": duration, "size": list(size),
           "camera": {"view": f["camera"]["view"], "yaw_deg": f["camera"]["yaw_deg"],
                      "warnings": list(f["camera"]["warnings"]) + extra},
           "load": {"kg": load_kg, "kind": card.LOAD["kind"]}, "clean_reps": clean_reps, "reps": found,
           "hip_levels": reps_mod.hip_levels(data, found, window),
           "reads": {"per_rep": per_rep, "summary": summary}, "suggestion": suggestion,
           "schedule": schedule.overlay_schedule(found, clean_reps, duration),
           "thresholds": card.THRESHOLDS, "warnings": warnings, "footage": footage}
    doc["reference"] = _reference_key(card)
    return doc, fit_doc


REFERENCE_NOTE = "Judged against the built-in figure, not the coach's reference."


def _reference_key(card):
    """Which Ideal this review was judged against, read through the card's own _ref so the review and the Studio
    settings never disagree: the coach's reference (its exercise and date) or the built-in figure with a note."""
    ref = card._ref() if hasattr(card, "_ref") else None
    if ref:
        return {"exercise": ref["exercise"], "made": ref["made"]}
    return {"source": "built-in", "note": REFERENCE_NOTE}


def run_review(videos, exercise, view, session, height_m=None, weight_kg=None, load_kg=None, clean_reps=3,
               pose_source=None, log=print, assets=None, cache=None):
    """Review each video; returns {"fit": Path, "reviews": [Path, ...]}. height_m None = the session's
    height (1.78 for a new session); a given height or weight replaces the session's. Per video the
    review and pose files are written first, then fit.json, so a failure leaves fit.json as it was.
    A table test card has no fit: fit.json is not written, and the returned "fit" path may not exist."""
    card = get_card(exercise)
    clean_reps = max(1, min(5, int(clean_reps)))          # as the page's control (and the CLI's --clean-reps)
    session = Path(session)
    session.mkdir(parents=True, exist_ok=True)
    if pose_source is None:
        pose_source = default_pose_source(assets or Path.cwd() / "assets", cache, log)
    fit_path = session / "fit.json"
    _load_session(fit_path)                 # a bad fit.json is a ValueError naming the file, before any work
    sess = json.loads(fit_path.read_text()) if fit_path.exists() else {}
    height = height_m or sess.get("height_m") or DEFAULT_HEIGHT_M
    weight = weight_kg if weight_kg is not None else sess.get("weight_kg")
    reviews = []
    for video in videos:
        video = Path(video)
        try:
            data = pose_source(video)
            size = _size(data, video)
            doc, fit_doc = _review_one(video, data, size, card, exercise, view, fit_path, height, weight,
                                       load_kg, clean_reps)
        except Exception as e:
            raise RuntimeError(f"{video.name}: {e}") from e
        out = session / f"{video.stem}.review.json"
        out.write_text(json.dumps(doc, indent=1))
        (session / f"{video.stem}.pose.json").write_text(json.dumps(data))
        reviews.append(out)
        if fit_doc is None:                                   # a table test
            log(f"  {video.name}: table test {doc['exercise']}, side {doc['side']}, {len(doc['reads'])} reads")
        else:
            fit_doc["height_typed"] = bool(height_m) or bool(sess.get("height_typed"))   # typed now or on an earlier run
            fit_path.write_text(json.dumps(fit_doc, indent=1))
            log(f"  {video.name}: {len(doc['reps'])} reps, {doc['view']} view, suggests {doc['suggestion']['pattern']}")
        for w in doc["warnings"]:
            log(f"    warning: {w}")
    return {"fit": fit_path, "reviews": reviews}
