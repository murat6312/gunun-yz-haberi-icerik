# Günün Yapay Zeka Haberi — content

The published record of the daily story, and the job that sends its notification. Nothing here is
edited by hand: the publish step of the pipeline writes the stories, the job below the rest.

- `days/YYYY-MM-DD.json` — one file per day: the approved story, or `{ "quiet": true }` for a day without a notification.
- `feed.json` — the last 30 days, newest first. This is the file the app reads.
- `state.json` — which notification slots were already sent.

A story gets here only after it passed every check and the editor approved it. A published story is
never rewritten silently: a correction is added with its date, and a withdrawn story stays marked as withdrawn.

The app downloads `feed.json` from https://murat6312.github.io/gunun-yz-haberi-icerik/feed.json

## The notification job

`.github/workflows/send.yml` runs shortly after 09:00, 13:00 and 20:00 Istanbul time and whenever a story
is published. It sends the day's story once to the readers of each time, records that in `state.json`,
closes a day that got no story by 12:10 as missed and rebuilds `feed.json`. A story without an approval, or
with a check that did not pass, is refused here as well.

`sender/` is a generated copy: `send.mjs` is built from the pipeline's source, so a change made here is
overwritten by the next one. Messages go through Firebase Cloud Messaging to a topic, so the job knows
nothing about the people who receive them.
