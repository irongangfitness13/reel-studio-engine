"""Shoulder internal and external rotation table test: the forearm against the vertical, elbow out at the side.
One clip gives both reads."""
from .table_copy import COACH_NOTES_BY_CARD, CUES_BY_CARD

ID = "shoulder-rotation"
NAME = "Shoulder internal and external rotation"
CLIENT_NAME = "Shoulder rotation"
KIND = "table"
AT = ("AT-18", "AT-19")

FILM = {
    "side": "Phone on the floor, straight out from the elbow you're testing, 4 to 6 feet away, head to hips in frame. Lie on your back, upper arm out level with the shoulder, elbow bent to a right angle, forearm straight up. Slowly turn the forearm toward your feet, come back up, then toward your head. Stop when the shoulder lifts, the elbow moves or your back arches. Three slow reps. One arm per clip.",
}

STUDIO = None

# Workbook AT-18 (internal rotation) and AT-19 (external rotation).
# bands: (low in degrees, inclusive; band; workbook layer), rising.
READS = [
    {
        "id": "shoulder_ir", "label": "Shoulder internal rotation", "client_label": "Forearm toward feet", "goal": 90,
        "bands": [(0, "tertiary", "tertiary"), (50, "secondary", "secondary"), (70, "gate", "secondary exit"), (90, "goal", None)],
    },
    {
        "id": "shoulder_er", "label": "Shoulder external rotation", "client_label": "Forearm toward head", "goal": 90,
        "bands": [(0, "gate_not_met", "secondary"), (90, "goal", None)],
    },
]

CUES = CUES_BY_CARD[ID]
COACH_NOTES = COACH_NOTES_BY_CARD[ID]
