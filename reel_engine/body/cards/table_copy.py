"""Client and coach words for the table test cards (slr, hip abduction, shoulder rotation). Drafts until the
coach words them. N is the angle in whole degrees."""

VIDEO_NOTE = "These numbers come from video and read a little low. We compare you to you, side to side and over time."

CUES_BY_CARD = {
    "slr": {
        "slr": {
            "tertiary": "About N degrees. Goal is 90. That hamstring isn't tight, it's stuck in a bad position. We fix the position first.",
            "secondary": "About N degrees. Goal is 90. The hip has some room to give. We earn the rest with position work, not stretching.",
            "gate": "About N degrees. Goal is 90. Close. Your hip owns most of this range. We keep it and clean up the last part.",
            "goal": "About N degrees. That's the goal. Now we make sure you own it under load, not just lying down.",
            "draft": True,
        },
    },
    "hip-abduction": {
        "hip_abduction": {
            "secondary": "About N degrees. Goal is 45. The outside of your hip isn't doing its job yet. That's where your prep starts.",
            "goal": "About N degrees. That's the goal. Your hip can get out to the side. We keep it there when you stand on one leg.",
            "draft": True,
        },
    },
    "shoulder-rotation": {
        "shoulder_ir": {
            "tertiary": "About N degrees. Goal is 90. Your shoulder has a short list of positions right now. Rib cage first, then the shoulder.",
            "secondary": "About N degrees. Goal is 90. The shoulder has room. It borrows from the back to get there. We take the borrowing out.",
            "gate": "About N degrees. Goal is 90. Most of the way. We keep this and tidy up the last part.",
            "goal": "About N degrees. That's the goal. We check it against how your shoulder turns out, so it's not a cheat.",
            "draft": True,
        },
        "shoulder_er": {
            "gate_not_met": "About N degrees. Goal is 90. Your shoulder doesn't turn out all the way yet. We get your rib cage in position first, then build the rest before we load overhead.",
            "goal": "About N degrees. That's the goal. Your shoulder turns out all the way. Good base for pressing and pulling.",
            "draft": True,
        },
    },
}

COACH_NOTES_BY_CARD = {
    "slr": {
        "over_90_both": "Over 90 both sides. Not a pass in a flexible client: check for anterior orientation (AT-16).",
    },
    "hip-abduction": {},
    "shoulder-rotation": {
        "ir_cheat": "IR 70 or more with ER under 60: the IR may be a cheat (AT-18, AT-19).",
    },
}
