#!/usr/bin/env bash
# Fails if any commit carries an AI co-author or a "Generated with" line.
set -euo pipefail
count=$(git rev-list --count HEAD)
[ "$count" -ge 1 ] || { echo "no commits read, so this check proves nothing"; exit 1; }
if git log --format='%H %B' | grep -niE 'co-authored-by:.*(claude|codex|junie|copilot|gemini|gpt|anthropic|openai|cursor|grok)|generated with'; then
  echo "an AI trailer is in the history"; exit 1
fi
echo "history ok, $count commits read"

# Each record in docs/agent-tasks names its commits, and each must be in this branch's history.
named=0
for record in docs/agent-tasks/*.md; do
  commits=$(grep '^Commits:' "$record" | grep -oE '\b[0-9a-f]{7,40}\b') || { echo "$record names no commit"; exit 1; }
  for commit in $commits; do
    git merge-base --is-ancestor "$commit" HEAD 2>/dev/null || { echo "$record names a missing commit: $commit"; exit 1; }
    named=$((named + 1))
  done
done
echo "agent records ok, $named commits found"
