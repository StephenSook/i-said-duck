#!/usr/bin/env bash
# Fails if any commit carries an AI co-author or a "Generated with" line.
set -euo pipefail
count=$(git rev-list --count HEAD)
[ "$count" -ge 1 ] || { echo "no commits read, so this check proves nothing"; exit 1; }
if git log --format='%H %B' | grep -niE 'co-authored-by:.*(claude|codex|junie|copilot|gemini|gpt|anthropic|openai|cursor|grok)|generated with'; then
  echo "an AI trailer is in the history"; exit 1
fi
echo "history ok, $count commits read"
