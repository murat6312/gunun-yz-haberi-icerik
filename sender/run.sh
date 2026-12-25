#!/usr/bin/env bash
# Sends what is due and puts what was sent on record. The publish step of the private pipeline writes here
# as well: when it pushed in between, start again from its version. What the first try sent is handed on, so
# no phone gets a notification twice.
set -uo pipefail
cd "$GITHUB_WORKSPACE"
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
earlier=()
for attempt in 1 2 3 4; do
  status=0
  # A failed send does not end the run here: a slot that did go out before it has to be on record.
  node sender/send.mjs --content . --wait "${earlier[@]}" || status=1
  git add -A -- . ':!sender'
  if git diff --cached --quiet; then exit "$status"; fi
  feed=0
  git diff --cached --quiet -- feed.json || feed=1
  git commit -qm "Update for $(TZ=Europe/Istanbul date +'%F %H:%M')"
  if git push -q origin "HEAD:$GITHUB_REF_NAME"; then
    # GitHub Pages does not rebuild by itself after a push made with a workflow's own token.
    if [ "$feed" = 1 ]; then gh api -X POST "repos/$GITHUB_REPOSITORY/pages/builds" --jq .status || echo "::warning::Pages was not asked to rebuild"; fi
    exit "$status"
  fi
  echo "someone else pushed in between (try $attempt); starting again from their version"
  if [ -f state.json ]; then
    cp state.json "$RUNNER_TEMP/earlier.json"
    earlier=(--earlier "$RUNNER_TEMP/earlier.json")
  fi
  git fetch -q origin "$GITHUB_REF_NAME"
  git reset -q --hard FETCH_HEAD
done
echo "::error::What was sent could not be put on record."
exit 1
