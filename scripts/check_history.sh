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

# Each row of the JetBrains table in AI_SHOWCASE.md: that commit must be here, and must have changed the code and the test it names.
# When somebody else added the test later, the test links to its own commit, and that one must have changed it.
rows=0
while IFS= read -r row; do
  commits=$(grep -oE '/commit/[0-9a-f]{7,40}' <<<"$row" | cut -d/ -f3)
  for commit in $commits; do
    git merge-base --is-ancestor "$commit" HEAD 2>/dev/null || { echo "AI_SHOWCASE.md names a missing commit: $commit"; exit 1; }
  done
  commit=$(head -1 <<<"$commits")
  files=$(grep -oE '`[a-z-]+/[^`]+`' <<<"$row" | tr -d '`' || true)
  [ "$(wc -l <<<"$files")" -eq 2 ] || { echo "AI_SHOWCASE.md, $commit: a row needs its code and its test"; exit 1; }
  for file in $files; do
    git show --format= --name-only "$commit" | grep -xF "$file" >/dev/null || { echo "AI_SHOWCASE.md: $commit did not change $file"; exit 1; }
    commit=$(tail -1 <<<"$commits")
  done
  rows=$((rows + 1))
done < <(grep '^|.*/commit/' AI_SHOWCASE.md)
tasks=$(grep -E '^\| [0-9]{4}-' docs/JETBRAINS-LOG.md | grep -vc '| Outside Air |')
[ "$rows" -eq "$tasks" ] || { echo "AI_SHOWCASE.md shows $rows JetBrains tasks, the log has $tasks"; exit 1; }
echo "JetBrains table ok, $rows rows"
