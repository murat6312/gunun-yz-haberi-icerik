# Günün Yapay Zeka Haberi — content

The published record of the daily story. Everything here is written by the publish step of the
pipeline; nothing is edited by hand.

- `days/YYYY-MM-DD.json` — one file per day: the approved story, or `{ "quiet": true }` for a day without a notification.
- `feed.json` — the last 30 days, newest first. This is the file the app reads.
- `state.json` — which notification slots were already sent.

A story gets here only after it passed every check and the editor approved it. A published story is
never rewritten silently: a correction is added with its date, and a withdrawn story stays marked as withdrawn.

The app downloads `feed.json` from https://murat6312.github.io/gunun-yz-haberi-icerik/feed.json
