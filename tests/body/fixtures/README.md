# Body Engineer review fixtures

Real-footage regression files: `goblet-front.review.json` and `goblet-side.review.json`, schema 2 (the goblet
squat card's driver patterns), from Josh's goblet sets of 2026-12-10 (1.88 m, 86.2 kg, 11.3 kg bell; 4K clips,
pose sampled at 15 fps, landmark depth z from pose VERSION 4). Regenerated 2026-12-10 for Task 11 with the
yaw-corrected `pelvis_tilt` (a coach hint no rule scores) and `heel_lift` judged in the hold, then again for the final
review with `rib_tilt` read against standing (one-way, forward) and the first and last 0.1 s of each rep left out of
the worst search. Re-read 2026-12-11 from the cached poses for `worst_back` on the forward reads and the
"Rib cage flares back" pattern: the side set now headlines it (rib_tilt 12 to 15° back every rep).
`test_fixture_reviews_still_validate` (tests/body/test_review.py) loads every `goblet-*.review.json`
in this folder and skips when there are none; `test_fixture_headlines_follow_the_drivers` checks the headlines.

Produce them from the two sets (front and side, phone at hip height, whole body, 5+ reps), height typed, from the repo
root:

    F="$HOME/Library/CloudStorage/Dropbox/Iron Gang Content Engine/9 Body Engineer/Josh 2026-12-10"
    python3.14 -m reel_engine review "$F/goblet-front.mov" "$F/goblet-side.mov" --exercise goblet-squat --view auto --session /tmp/be-fixtures --height 1.88 --weight 86.2 --load 11.3 --assets assets
    cp /tmp/be-fixtures/goblet-front.review.json /tmp/be-fixtures/goblet-side.review.json tests/body/fixtures/

To re-read after a card change without the footage, run `review.run_review` on the same two names with a
`pose_source` that returns the cached `<stem>.pose.json` of an earlier session plus `width=2160, height=3840` (the clips'
frame size, which the pose file does not carry); on unchanged code it reproduces these files byte for byte.

Copy only the two `*.review.json` files into this folder. Do not commit the footage, the MP4s, `fit.json`
or the `*.pose.json` files.
