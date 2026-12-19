"""Rank a card's patterns for a summary and pick the settings that reproduce the top one.

  rank(card, summary) -> [(pattern, score)]   score 0..1, highest first; Ideal heads only when it strictly beats
                                              every fault (a tie goes to the fault)
  runner_up(ranked, within=0.05) -> str | None   the second pattern when it is a fault within `within` of the top
  suggest(card, summary, fit, load_kg=None) -> {"pattern", "also", "ranked", "studio_ideal", "studio_fault", "studio",
                                                "studios", "presets", "cue"}

Drivers first: when any pattern with a driver (card.DRIVER) scores above 0, every driverless fault pattern is capped
just under the best driver score, so a knee read never outranks the driver behind it. Of the knee patterns only Knees
shoved out is driverless and capped; Knees caving is driven by the pelvis since 1.13.
Symptoms second (card.SYMPTOM, pattern -> driver group): a symptom pattern is capped just under the best scoring pattern
of its own driver group, so when the pelvis drops or tucks, that pattern headlines and Knees caving is still flagged
as the runner-up. The coach's ruling (2026-12-17): the knee cave is the symptom, the hip's lack of mobility or
stability is closer to the root, so flag both and lead with the hip. With no pelvis pattern firing, Knees caving
headlines on its own.
`presets` is card.STUDIO_PRESET_OF (pattern -> the Studio preset that draws it); `cue` is the top pattern's
card.CUES block without its "draft" flag. `also` is runner_up(ranked): a near-tie the lesson's verdict names as a
second pattern (None when there is none).

`studio_ideal` is the Ideal preset for this client (what the figure should model); `studio_fault` is the suggested
pattern's settings (the client's fault). `studio` is the same dict as `studio_fault`: the phase-1 name, kept for old zips.
`studios` is the measured settings for every pattern, so the phone can draw any pattern on the client's own body
(Show them, 1.21).

The scoring rules (card.RULES) and the settings (card.studio_settings) belong to the card.
"""


def rank(card, summary):
    scores = {name: max(0.0, min(1.0, float(fn(summary)))) for name, fn in card.RULES}
    worst = max(scores.values(), default=0.0)
    driver = max((v for n, v in scores.items() if card.DRIVER.get(n)), default=0.0)
    if driver > 0:
        for n in scores:
            if not card.DRIVER.get(n):
                scores[n] = max(0.0, min(scores[n], driver - 0.001))
    for n, group in getattr(card, "SYMPTOM", {}).items():
        root = max((v for m, v in scores.items() if m != n and card.DRIVER.get(m) == group), default=0.0)
        if root > 0 and n in scores:
            scores[n] = max(0.0, min(scores[n], root - 0.001))
    scores["Ideal"] = 1.0 - worst
    names = [n for n in scores if n != "Ideal"] + ["Ideal"]      # Ideal last: the stable sort puts a tied fault ahead
    return sorted(((n, round(scores[n], 3)) for n in names), key=lambda r: -r[1])


def runner_up(ranked, within=0.05):
    """The second pattern of `ranked` when it is not "Ideal" and scores within `within` of the first, else None."""
    # Knees shoved out (the only driverless knee pattern; Knees caving is driven by the pelvis since 1.13) is capped at
    # driver - 0.001, so when it outscores its driver it always lands within `within`: intended, the card says both.
    if len(ranked) < 2 or ranked[1][0] == "Ideal" or ranked[0][1] - ranked[1][1] > within + 1e-9:
        return None
    return ranked[1][0]


def suggest(card, summary, fit, load_kg=None):
    ranked = rank(card, summary)
    pattern = ranked[0][0]
    fault = card.studio_settings(pattern, summary, fit, load_kg)
    return {"pattern": pattern, "also": runner_up(ranked), "ranked": ranked, "studio_ideal": card.studio_settings("Ideal", summary, fit, load_kg),
            "studio_fault": fault, "studio": fault,
            "studios": {p: card.studio_settings(p, summary, fit, load_kg) for p in card.PATTERNS}, "presets": dict(card.STUDIO_PRESET_OF),
            "cue": {k: v for k, v in card.CUES[pattern].items() if k != "draft"},
            "evidence": list(card.EVIDENCE.get(pattern, []))}
