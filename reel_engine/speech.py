"""Speech to text with whisper.cpp (pywhispercpp) and word-level DTW timing, plus caption chunking.

Same model and settings as Reel Studio's analysis.py: ggml-small.en.bin, DTW token timestamps
(words line up with the audio instead of lagging), flash attention off (required for DTW).
"""
import os
import re
from functools import lru_cache
from pathlib import Path

from . import media

_PRESETS = {
    "tiny": "WHISPER_AHEADS_TINY", "tiny.en": "WHISPER_AHEADS_TINY_EN",
    "base": "WHISPER_AHEADS_BASE", "base.en": "WHISPER_AHEADS_BASE_EN",
    "small": "WHISPER_AHEADS_SMALL", "small.en": "WHISPER_AHEADS_SMALL_EN",
    "medium": "WHISPER_AHEADS_MEDIUM", "medium.en": "WHISPER_AHEADS_MEDIUM_EN",
    "large-v1": "WHISPER_AHEADS_LARGE_V1", "large-v2": "WHISPER_AHEADS_LARGE_V2",
    "large-v3": "WHISPER_AHEADS_LARGE_V3", "large-v3-turbo": "WHISPER_AHEADS_LARGE_V3_TURBO",
}


def _preset(model_path):
    import _pywhispercpp as pw
    name = Path(model_path).name.removeprefix("ggml-").removesuffix(".bin")
    name = re.sub(r"-q\d.*$", "", name)
    return getattr(pw, _PRESETS.get(name, "WHISPER_AHEADS_NONE"))


@lru_cache(maxsize=2)
def _model(model_path):
    from pywhispercpp.model import Model
    return Model(str(model_path), redirect_whispercpp_logs_to=False,
                 context_params={"flash_attn": False, "dtw_token_timestamps": True,
                                 "dtw_aheads_preset": _preset(model_path)},
                 n_threads=max(2, (os.cpu_count() or 4) - 1), print_progress=False,
                 print_realtime=False, language="en")


def transcribe(path, model_path):
    """-> [{"w": word, "s": start, "e": end}] in the file's own seconds."""
    try:
        has_audio = media.probe(path)["has_audio"]
    except ValueError:                       # an audio-only file (a generated voiceover line)
        has_audio = True
    if not has_audio:
        return []
    import _pywhispercpp as pw
    model = _model(str(model_path))
    model.transcribe(media.audio_pcm(path))
    ctx = model._ctx
    eot = pw.whisper_token_eot(ctx)
    words = []
    for i in range(pw.whisper_full_n_segments(ctx)):
        seg_end = pw.whisper_full_get_segment_t1(ctx, i) / 100
        for j in range(pw.whisper_full_n_tokens(ctx, i)):
            data = pw.whisper_full_get_token_data(ctx, i, j)
            if data.id >= eot:                       # [_BEG_], timestamps and other specials
                continue
            text = pw.whisper_full_get_token_text(ctx, i, j)
            if isinstance(text, bytes):
                text = text.decode("utf-8", errors="replace")
            if not text.strip():
                continue
            t = data.t_dtw / 100 if data.t_dtw >= 0 else data.t0 / 100
            if words and not text.startswith(" "):
                words[-1]["w"] += text               # word pieces, punctuation, "can" + "'t"
                continue
            words.append({"w": text.strip(), "s": t, "e": seg_end})
    words = clean_words(words)
    for i, w in enumerate(words):
        if i:
            w["s"] = max(w["s"], words[i - 1]["s"] + 0.04)
            words[i - 1]["e"] = min(words[i - 1]["e"], w["s"], words[i - 1]["s"] + 1.0)
    for w in words:
        w["e"] = max(w["e"], w["s"] + 0.08)
        if w is words[-1]:
            w["e"] = min(w["e"], w["s"] + 1.0)
        w["s"], w["e"] = round(w["s"], 3), round(w["e"], 3)
    return words


def clean_words(words):
    """Drop sound tags like "(upbeat music)", "[BLANK_AUDIO]", "*laughs*"."""
    out, depth = [], 0
    for w in words:
        t = w["w"]
        opens, closes = t.count("(") + t.count("["), t.count(")") + t.count("]")
        if depth or opens or (t.startswith("*") and t.endswith("*")):
            depth = max(0, depth + opens - closes)
            continue
        out.append(w)
    return out


def chunks(timed_words, max_words=3, max_chars=18):
    """timed_words: [{"text", "t0", "t1", "group", "group_end"}] on the output timeline, in order.
    -> [{"text", "start", "end"}]: at most max_words / max_chars per screen, breaking at sentence
    ends and pauses; each chunk holds until the next one so text doesn't flicker."""
    out, cur = [], None
    for w in timed_words:
        if cur:
            prev = cur["words"][-1]
            if (w["group"] != cur["group"] or len(cur["words"]) >= max_words
                    or len(cur["text"]) + 1 + len(w["text"]) > max_chars
                    or w["t0"] - prev["t1"] > 0.45 or re.search(r"[.!?]$", prev["text"])):
                out.append(cur); cur = None
        if not cur:
            cur = {"group": w["group"], "group_end": w["group_end"], "words": [], "start": w["t0"]}
        cur["words"].append(w)
        cur["text"] = " ".join(x["text"] for x in cur["words"])
        cur["end"] = w["t1"]
    if cur:
        out.append(cur)
    for i, k in enumerate(out):
        nxt = out[i + 1] if i + 1 < len(out) else None
        hold = min(k["group_end"], k["end"] + 0.5)
        k["end"] = min(nxt["start"], max(hold, k["end"])) if nxt and nxt["group"] == k["group"] else hold
        if k["end"] - k["start"] < 0.25:
            k["end"] = min(k["group_end"], k["start"] + 0.25)
    return [{"text": k["text"], "start": round(k["start"], 3), "end": round(k["end"], 3)} for k in out]
