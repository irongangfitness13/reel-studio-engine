"""Shoulder internal and external rotation table test: the forearm against the vertical, elbow out at the side.
One clip gives both reads."""
from .table_copy import COACH_NOTES_BY_CARD, CUES_BY_CARD

ID = "shoulder-rotation"
NAME = "Shoulder internal and external rotation"
CLIENT_NAME = "Shoulder rotation"
KIND = "table"
AT = ("AT-18", "AT-19")

FILM = {
    "side": "Put the phone on the floor, straight out from the elbow you're testing, about 4 to 6 feet away. Lie on your back with your knees bent and feet flat. Put your arm straight out to the side, elbow on the floor level with your shoulder, and bend the elbow so your fist points at the ceiling. First, rest your other hand on your ribs and let the forearm drop toward your feet. Come back up. Next, put that hand lightly on the front of your shoulder and let the forearm drop back toward your head. Then film the other arm. Stop when your shoulder starts to lift off the floor. A little lift counts. Three slow drops each way. One arm per clip.",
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
