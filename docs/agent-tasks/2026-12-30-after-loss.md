# Do they do it after a lost round too?

## Request and changes

Count full-gear rounds after same-side wins and losses, keeping the early and later groups within the existing full-gear counts.

Both data-build counters now emit dated win and loss counts for early and later rounds. A round needs its exact previous round from the same match and map, with the team still on the same side; missing previous rounds stay out. The page checks hits and total rounds, hides the later group until later matches open, and says when a group has fewer than 10 rounds. The dates-off build removes these counts too. `docs/METHOD.md` explains the rule.

## Checks

- Suppressing the new Python field made the hand-count test fail on missing `after`. Removing web validation made both new web tests fail with "The season files do not match." Leaving `after` in the dates-off file made the permission test reject it. Restoring the code made the focused tests pass.
- `export PATH=/opt/homebrew/opt/node@24/bin:/opt/homebrew/bin:$PATH && cd data-build && uv run --offline pytest -q tests/test_questions.py tests/test_season_page.py && uv run --offline ruff check . && uv run --offline ruff format --check .` passed. Pytest reached 100%, Ruff said "All checks passed!" and "64 files already formatted."
- `export PATH=/opt/homebrew/opt/node@24/bin:/opt/homebrew/bin:$PATH && pnpm exec vitest run web/src/habits web/src/source` passed: 27 files, 242 tests.
- `uv run --offline python made_up_page.py` ran 200 shuffles for each side. Removing `depth.checks.*.after` from the generated JSON left it equal to the before file, and also equal to `HEAD`.
- `export PATH=/opt/homebrew/opt/node@24/bin:/opt/homebrew/bin:$PATH && pnpm check` exited 0. Root tests passed 165 files and 2,142 tests, one skipped; all 56 iOS script tests passed. It logged a non-fatal server storage error during tests and noted six facts are not there yet.

## Not checked

- I did not open `/habits` in a browser.

## After the agent

- It counted only rounds where both teams had full gear, and put the question inside that one. The question is about all counted rounds, and a team often has less money after a lost round. Both counters now use every counted round. We worked out the numbers in the test by hand.
- A group with fewer than 10 rounds is never written to the file. A security check asked for this: with single rounds hidden, a group of one could give a round away.
- In the made-up season the defenders won every round, so the answer was always "too few rounds". The attackers now win six of twelve. Only the new counts changed.
- We ran all Python tests, Ruff and `pnpm check` again.

Commits: fa21fab951fc, 1ccafc5bde9a
