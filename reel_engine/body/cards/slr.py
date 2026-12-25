"""Straight leg raise table test: the lifted leg against the resting leg, lying on the back."""
from .table_copy import COACH_NOTES_BY_CARD, CUES_BY_CARD

ID = "slr"
NAME = "Straight leg raise"
CLIENT_NAME = "Straight leg raise"
KIND = "table"
AT = ("AT-16",)

FILM = {
    "side": "Phone on the floor, on the side of the leg you're lifting, 6 to 8 feet away, head to feet in frame. Lie flat, arms by your sides. Press the resting leg into the floor, tighten the lifting thigh, pull the toes toward the shin, lift the straight leg slowly. Stop when the knee bends, the leg drifts, the hips turn or the other leg lifts. Three slow reps. One leg per clip.",
}

STUDIO = None

# Workbook AT-16.
# bands: (low in degrees, inclusive; band; workbook layer), rising.
READS = [
    {
        "id": "slr", "label": "Straight leg raise", "client_label": "Straight leg raise", "goal": 90,
        "bands": [(0, "tertiary", "tertiary"), (45, "secondary", "secondary"), (70, "gate", "secondary exit"), (90, "goal", None)],
    },
]

CUES = CUES_BY_CARD[ID]
COACH_NOTES = COACH_NOTES_BY_CARD[ID]
