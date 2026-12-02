"""Voiceover: a narration track laid over the reel, with the clips' own sound ducked under it.

Spec:
    "voiceover": {
        "file": "W03-Thu.vo.mp3",       # required; relative to the spec's folder
        "start": 0.3,                   # seconds into the reel (before the end card); default 0.3
        "volume": 1.0,                  # narration level before loudnorm; default 1.0
        "duck": 0.15,                   # clip sound level while the narration plays; 0 mutes it; default 0.15
        "timing": "W03-Thu.vo.json",    # optional word timings (VoiceStudio / ElevenLabs "with-timestamps");
                                        # without it, captions come from transcribing the narration
        "fit": "warn"                   # narration longer than the reel: "warn" (cut it at the end card)
                                        # or "hold" (freeze the last frame until it finishes)
    }
A plain string is the same as {"file": "<string>"}.

With "captions" on, captions follow the narration instead of the clips' own speech.
"""
import json
from pathlib import Path

DEFAULTS = {"start": 0.3, "volume": 1.0, "duck": 0.15, "fit": "warn"}
FITS = ("warn", "hold")
TAIL = 0.4          # seconds of picture kept after the last word when fit is "hold"


class VoiceoverError(ValueError):
    pass


def parse(raw, spec_dir):
    """Validate the spec's "voiceover" value. -> dict with absolute paths, or None."""
    if raw in (None, False, ""):
        return None
    vo = {"file": raw} if isinstance(raw, str) else raw
    if not isinstance(vo, dict) or not vo.get("file"):
        raise VoiceoverError('voiceover must be a file name or {"file": ...}')
    unknown = set(vo) - {"file", "start", "volume", "duck", "timing", "fit"}
    if unknown:
        raise VoiceoverError(f"voiceover: unknown setting(s) {sorted(unknown)}")
    out = {**DEFAULTS, **vo}
    for key, lo, hi in (("start", 0, 600), ("volume", 0, 4), ("duck", 0, 1)):
        v = out[key]
        if not isinstance(v, (int, float)) or isinstance(v, bool) or not lo <= v <= hi:
            raise VoiceoverError(f"voiceover: {key} must be a number from {lo} to {hi}")
        out[key] = float(v)
    if out["fit"] not in FITS:
        raise VoiceoverError(f'voiceover: fit must be one of {", ".join(FITS)}')
    for key in ("file", "timing"):
        if out.get(key):
            p = Path(out[key])
            p = p if p.is_absolute() else Path(spec_dir) / p
            if not p.exists():
                raise FileNotFoundError(f"voiceover {key} not found: {p}")
            out[key] = p
    return out


def words_from_timing(path):
    """Word timings from a VoiceStudio / ElevenLabs "with-timestamps" response.

    Accepts the whole response ({"alignment": {...}}), the alignment object itself, or
    "normalized_alignment". -> [{"w": word, "s": start, "e": end}] in the narration's own seconds.
    """
    data = json.loads(Path(path).read_text())
    al = data
    if isinstance(data, dict):
        al = data.get("alignment") or data.get("normalized_alignment") or data
    try:
        chars = al["characters"]
        starts = al["character_start_times_seconds"]
        ends = al["character_end_times_seconds"]
    except (KeyError, TypeError):
        raise VoiceoverError(f"voiceover timing {path}: expected characters and character_start/end_times_seconds")
    if not (len(chars) == len(starts) == len(ends)):
        raise VoiceoverError(f"voiceover timing {path}: character and time lists differ in length")
    words, cur = [], None
    for ch, s, e in zip(chars, starts, ends):
        if ch.isspace():
            if cur:
                words.append(cur)
            cur = None
            continue
        if cur is None:
            cur = {"w": ch, "s": float(s), "e": float(e)}
        else:
            cur["w"] += ch
            cur["e"] = float(e)
    if cur:
        words.append(cur)
    for w in words:
        w["e"] = max(w["e"], w["s"] + 0.08)
        w["s"], w["e"] = round(w["s"], 3), round(w["e"], 3)
    return words


def place(words, start, main_dur, segs, clips):
    """Shift narration words onto the reel's timeline and tag each with the clip it falls in
    (captions are placed a clip at a time). Words that start after the reel ends are dropped."""
    timed = []
    for w in words:
        t0, t1 = start + w["s"], min(main_dur, start + w["e"])
        if t0 >= main_dur - 0.05:
            break
        seg = next((s for s in segs if s["start"] <= t0 < s["start"] + s["dur"]), segs[-1])
        clip = clips[seg["clip"]]
        timed.append({"text": w["w"].strip(), "group": clip["index"], "group_end": clip["end"],
                      "t0": round(t0, 3), "t1": round(max(t1, t0 + 0.08), 3)})
    return timed


def audio_filters(vo, in_label, vo_input, main_dur, out_label):
    """ffmpeg filtergraph pieces: duck the clip sound under the narration, then mix them."""
    s = vo["start"]
    e = min(main_dur, s + vo["duration"])
    ms = int(round(s * 1000))
    return [
        f"[{in_label}]volume=volume={vo['duck']:.3f}:enable='between(t,{s:.3f},{e:.3f})'[vo_bed]",
        f"[{vo_input}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,"
        f"volume={vo['volume']:.3f},adelay={ms}|{ms},apad,atrim=0:{main_dur:.3f},asetpts=PTS-STARTPTS[vo_voice]",
        f"[vo_bed][vo_voice]amix=inputs=2:normalize=0:duration=first[{out_label}]",
    ]
