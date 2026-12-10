"""Review sessions: one folder per client and set of videos.

  run_review(videos, exercise, view, session, ...) writes, in the session folder,
    fit.json            the client's fit, merged across the videos reviewed so far
    <stem>.review.json  reps, reads, suggestion, overlay schedule and warnings for one video
    <stem>.pose.json    the pose data the review used (so a page can draw the skeleton)

fit.json is the merged fit (see fit.merge_fits) plus what a later run needs to merge again: `px_per_m`
per video, `cameras` per video, and `parts` (which video the lengths and the stance came from).
"""
import json
import os
import sys
from pathlib import Path

from .. import media, reps as reps_mod
from . import fit as fit_mod, schedule, suggest
from .cards import get_card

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


def _size(data, path, probe):
    if data.get("width") and data.get("height"):
        return int(data["width"]), int(data["height"])
    if probe:
        try:
            info = media.probe(path)
            return info["width"], info["height"]
        except Exception:
            pass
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
    """The earlier fit as estimate_fit-shaped fits (one for the lengths, one for the stance), each
    tagged with its video stem; [] when there is no fit.json."""
    if not path.exists():
        return []
    s = json.loads(path.read_text())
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


def run_review(videos, exercise, view, session, height_m=None, weight_kg=None, load_kg=None, clean_reps=3,
               pose_source=None, log=print, assets=None, cache=None):
    """Review each video; returns {"fit": Path, "reviews": [Path, ...]}. height_m None = the session's
    height (1.78 for a new session); a given height or weight replaces the session's."""
    card = get_card(exercise)
    session = Path(session)
    session.mkdir(parents=True, exist_ok=True)
    probe = pose_source is None
    if pose_source is None:
        pose_source = default_pose_source(assets or Path.cwd() / "assets", cache, log)
    fit_path = session / "fit.json"
    sess = json.loads(fit_path.read_text()) if fit_path.exists() else {}
    height = height_m or sess.get("height_m") or DEFAULT_HEIGHT_M
    weight = weight_kg if weight_kg is not None else sess.get("weight_kg")
    ppm_all, cams_all, stems = dict(sess.get("px_per_m", {})), dict(sess.get("cameras", {})), list(sess.get("videos", []))
    reviews = []
    merged = None
    for video in videos:
        video = Path(video)
        stem = video.stem
        data = pose_source(video)
        size = _size(data, video, probe)
        found = reps_mod.find_reps(data)
        window = fit_mod.standing_window(data, found)
        f = fit_mod.estimate_fit(data, size, height, weight, window)
        warnings = list(f["camera"]["warnings"])
        resolved, extra = _resolve_view(view, f["camera"], warnings)
        warnings += extra
        if len(found) < 2:
            warnings.append("Fewer than 2 reps found")

        earlier = [e for e in _load_session(fit_path) if e["stem"] != stem]
        this = dict(f, stem=stem)
        fits = earlier + [this]
        merged = fit_mod.merge_fits(fits)
        merged["height_m"], merged["weight_kg"] = height, weight
        length_stem, stance_stem = _stems(fits)
        ppm_all[stem], cams_all[stem] = f["px_per_m"], f["camera"]
        if stem not in stems:
            stems.append(stem)
        fit_doc = {"schema": 1, "height_m": height, "weight_kg": weight, "segments_m": merged["segments_m"],
                   "stance_half_m": merged["stance_half_m"], "toe_out_deg": merged["toe_out_deg"],
                   "sources": merged["sources"], "px_per_m": ppm_all, "videos": stems,
                   "cameras": cams_all, "parts": {"length": length_stem, "stance": stance_stem}}
        fit_path.write_text(json.dumps(fit_doc, indent=1))

        read_fit = dict(merged, px_per_m=f["px_per_m"])     # the scale is this video's own
        reads = card.reads_front if resolved == "front" else card.reads_side
        per_rep = reads(data, read_fit, found, size)
        summary = card.summarise(per_rep)
        suggestion = suggest.suggest(card, summary, merged, load_kg)
        duration = len(data["frames"]) / data["fps"]
        doc = {"schema": 1, "video": video.name, "exercise": exercise, "view": resolved, "fps": data["fps"],
               "duration": duration,
               "camera": {"view": f["camera"]["view"], "yaw_deg": f["camera"]["yaw_deg"],
                          "warnings": list(f["camera"]["warnings"]) + extra},
               "load": {"kg": load_kg, "kind": card.LOAD["kind"]}, "clean_reps": clean_reps, "reps": found,
               "reads": {"per_rep": per_rep, "summary": summary}, "suggestion": suggestion,
               "schedule": schedule.overlay_schedule(found, clean_reps, duration),
               "thresholds": card.THRESHOLDS, "warnings": warnings}
        out = session / f"{stem}.review.json"
        out.write_text(json.dumps(doc, indent=1))
        (session / f"{stem}.pose.json").write_text(json.dumps(data))
        reviews.append(out)
        log(f"  {video.name}: {len(found)} reps, {resolved} view, suggests {suggestion['pattern']}")
    return {"fit": fit_path, "reviews": reviews}
