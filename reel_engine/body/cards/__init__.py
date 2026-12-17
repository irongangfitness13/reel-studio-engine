"""Registry of exercise cards, keyed by card id."""

from . import goblet_squat

CARDS = {m.ID: m for m in (goblet_squat,)}


def get_card(card_id: str):
    try:
        return CARDS[card_id]
    except KeyError:
        raise KeyError(f"unknown card {card_id!r}; known: {', '.join(CARDS)}") from None
