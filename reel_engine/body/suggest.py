"""Rank the Studio's Lower patterns for a summary and pick the settings that reproduce the top one.

  rank(card, summary) -> [(pattern, score)]   score 0..1, highest first, "Ideal" first on ties
  suggest(card, summary, fit, load_kg=None) -> {"pattern", "ranked", "studio_ideal", "studio_fault", "studio"}

`studio_ideal` is the Ideal preset for this client (what the figure should model); `studio_fault` is the suggested
pattern's settings (the client's fault). `studio` is the same dict as `studio_fault`: the phase-1 name, kept for old zips.

The scoring rules (card.RULES) and the settings (card.studio_settings) belong to the card.
"""


def rank(card, summary):
    scores = {name: max(0.0, min(1.0, float(fn(summary)))) for name, fn in card.RULES}
    scores["Ideal"] = 1.0 - max(scores.values(), default=0.0)
    names = ["Ideal"] + [n for n in scores if n != "Ideal"]      # Ideal first: the stable sort keeps it ahead on ties
    return sorted(((n, round(scores[n], 3)) for n in names), key=lambda r: -r[1])


def suggest(card, summary, fit, load_kg=None):
    ranked = rank(card, summary)
    pattern = ranked[0][0]
    fault = card.studio_settings(pattern, summary, fit, load_kg)
    return {"pattern": pattern, "ranked": ranked, "studio_ideal": card.studio_settings("Ideal", summary, fit, load_kg),
            "studio_fault": fault, "studio": fault}
