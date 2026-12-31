# Did we change?

I worked outside Air because this task ran in Codex.

## Request and result

Compare our habit before and since a date. In Us, "Did we change?" starts closed. The picker offers only match dates for this habit. A link with one valid `since` date opens the counts. Changing the map period keeps that date. Changing the team or habit clears it.

Us already shows both sets of matches. The comparison uses `countOf` on the same boxes and includes the chosen day in the second group. It says "Too few rounds to tell." if either group has fewer than 10 rounds. It gives no cause or verdict. It stays hidden without dates or single rounds. It adds nothing to a closed opponent view.

Explain what we dropped on /how. I used the two comparisons in "Two ways to make the range" in `docs/METHOD.md`. Both lost to the model on later defence matches. Attack still uses the simple range. This copy has no `docs/adr` folder.

Say when the job is done. The card uses the marked goal and the nearest place on the round's map. It says "the spot" if the map has no matching place list. The line goes on paper, pictures, saved cards and team chat. Older cards still open without it. The only new field is on the habit map. Room and solo controls did not change.

## Private inputs

None. I used the samples marked `madeUp: true`.

## Checks

I wrote the tests first. Six failed on the old code across the three requests. All 23 focused tests passed after the changes. For every sample habit and match date, the two groups add up to both the original hits and the original rounds.

- Vitest with two workers passed 2,223 tests and skipped one. All 64 mobile script tests passed.
- The sandbox blocked the tsx pipe in `pnpm check`. The permission request failed. Types, lint, build, size, facts, words, look, scenes, test routes and the leak scan passed separately. I did not run the separate server suite.
- The first size check failed on drawing. Sharing the date check with the map moved it out of the drawing code. The first button took 139,861 compressed bytes and drawing took 19,784. Neither limit changed. I also fixed the copy action to keep the call checked by `docs/facts.json`.
- The sandbox blocked Playwright on port 4391. The permission request failed. Playwright listed 15 cases but ran none. Keyboard use, reduced motion, 48 px controls, the 25 px growth limit, print layout and widths of 320, 390, 768 and 1366 remain unchecked in a browser.

## After the task

Claude Code read the change, fixed one line that said "For the attackers, Done means", and ran the pages in a browser on a laptop and a small phone: 46 passed, with every unit test.

Commits: 5cb9c6344c03
