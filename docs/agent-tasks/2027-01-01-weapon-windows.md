# Operator and Odin positions by time

I worked outside Air because this task ran in Codex in a copy of the public repo.

## Request

Let a coach compare where the holder stood in the first and second parts of a round. Show whether the main Odin holder changed, as for Operator.

## Changes

- Second 20 ends the first window. The next window starts after 20 and includes 40. A round counts once per spot in each window.
- Each window applies its own minimum. The page gets that minimum and the map name with the lists. The upload check needs the map to check each spot.
- The map opens on "0 to 20 s" when it has spots. Otherwise it opens on "Both". The map label, key and table of places follow the choice.
- The holder comparison uses later matches for both weapons. It leaves out player names and IDs. It stays hidden when dates are off.
- I ran `.venv/bin/python made_up_page.py` in `data-build`. The file says `madeUp: true`. All seven combined views match the previous file. Five have timed positions. Pondside has totals only and keeps the old view.
- Neither dated Odin example changed main holder. Anchors had only one later Odin round on Mar 5, 2031. Kettles had seven on Mar 15, 2031.
- The two guide rows link to examples with timed positions. Neither row grew. The guide has 833 words.

## Checks

- I ran the new tests first. Both Python tests failed on missing windows. Both web tests failed because the old reader refused the added fields. All four passed after the changes.
- 51 Python tests passed across weapons, the made-up page, questions and two season export cases. Ruff checks and formatting passed.
- The first wider test run caught old guide checks and an upload check that could not place the new spots. I fixed both. All 106 tests in the four affected suites passed.
- `pnpm exec vitest run --exclude scripts/join_watch.test.ts` passed 2,464 tests with one skipped. The 67 iOS script tests passed separately.
- Type checks, lint and the site build passed. I ran the facts, words, look, scenes, leak and size checks with Node's `--import tsx` option.

## Limits

- `pnpm check` stopped when the sandbox blocked the local pipe for `tsx`. The server tests and `join_watch.test.ts` could not open local ports. Approval requests for the full check and browser run failed.
- Playwright listed 12 cases. None ran because the preview could not listen on port 4391. The four screen widths, button sizes, keyboard, reduced motion and double presses remain unchecked in a browser.
- I used only made-up data. I did not deploy or commit.

## After the task

Claude Code read every line and ran it in a browser. The judge guide pointed at a made-up team, which the open site does not have, so the links are general again. A security read found that a window taken from the whole could leave one round. Both counts now stay out of a season without single rounds, in the build and in the page's own check.

Commits: f597f4c9c857, 10f93c52e8cb
