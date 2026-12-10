# Body Engineer review fixtures

Real-footage regression files go here: `goblet-front.review.json` and `goblet-side.review.json`.
`test_fixture_reviews_still_validate` (tests/body/test_review.py) loads every `goblet-*.review.json`
in this folder and skips when there are none.

Produce them from two goblet squat sets (front and side, phone at hip height, whole body, 5+ reps):

    reel-engine review "$BODY_ENGINEER_FOOTAGE/goblet-front.mov" --exercise goblet-squat --view front --session /tmp/be-check --height 1.80 --weight 84 --load 16 --render
    reel-engine review "$BODY_ENGINEER_FOOTAGE/goblet-side.mov" --exercise goblet-squat --view auto --session /tmp/be-check --render

Copy only the two `*.review.json` files from `/tmp/be-check` into this folder. Do not commit the
footage, the MP4s, `fit.json` or the `*.pose.json` files.
