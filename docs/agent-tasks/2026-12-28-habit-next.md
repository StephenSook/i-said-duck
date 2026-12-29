# The next questions on the habit map

I worked outside Air because Stephen assigned this public copy to Codex.

The request was to answer seven questions without making the first view longer. All examples use made-up data (`madeUp: true`).

## What changed

- The builder counts other spots from rounds without the original setup. The page says when we picked a spot after looking at the later matches.
- Open Other teams to compare each team with at least 10 eligible rounds. Ties count in the total. The page gives the number left out.
- Guess Still there or Gone, or open the later matches without guessing. The guess lasts in page memory only. Nobody scores it.
- How sure shows one marked square per similar habit and gives the counts in words. It needs three habits on the same map and side with the same kind of ability across season teams.
- All habits shows new and stopped setups with both counts. A new spot says "Not tested yet".
- The watch list picks up to four rounds. The old note box matches season words locally, shows unmatched words and lets the coach change each menu.
- The new sections start closed. The page uses the existing date, opponent and round permissions. The counting rules are in METHOD.md.

## Season files

The built-in example gets the extra counts from the builder's recounts.json. Older files still open. Where allowed, they use at most one position per round, to the nearest metre.

The separate season validator in web/src/source/fields.ts rejects new depth keys. It is outside the allowed folders. I requested permission and left it unchanged. Imported seasons still lack per-team ranking and new-spot discovery. I did not write files that this validator would reject. Claude Code changed this afterwards, see below.

## Local checks

- Tests first. I saw failures for missing counts and page answers before adding them. I also saw the old-file and missing-early-habit cases fail before fixing them.
- Separate counts used the made-up match plan and individual rounds to check other spots, similar habits, team comparisons, new spots and stopped habits.
- The two Python test files passed all 14 tests. Ruff checks and formatting passed for the three Python files.
- Vitest passed 1,655 tests in 124 files with one skipped. Types, lint, build, facts, words, look, scenes and the leak scan passed separately. The facts script leaves its manual checks open.
- The build kept Habits separate. The size script measured 139,796 bytes before the first button. The task limit is 140,000 bytes.
- pnpm check passed releases and art, then stopped at the tsx pipe. pnpm size hit the same sandbox limit. I ran the scripts directly with node --import tsx. The server workers could not listen locally.
- Playwright listed nine cases. The sandbox refused port 4391 and Chromium startup. Permission requests failed. No browser case ran. The before and after heights, four screen widths, keyboard, reduced motion, reload and network privacy checks remain unverified in a browser.

I used no real season and made no commit.

## After the agent

Claude Code read every line and kept all seven answers.

- The two new counts moved into the season's own evidence file, with the same checks on the way in as every other count. So any season can carry them now, not only the built-in example.
- The watch list has numbers. The line about teams left out stays away when none was left out.
- The browser tests ran: 64 of 64 on the habit pages, the new ones included. The pages were looked at by eye, open and closed, 1366 and 390 pixels wide. Nothing runs off the side.
- Two rules were too strict for a larger season. A team may use a device for the first time in the later matches, and that setup is now accepted as new. Positions of players who were out are counted in the totals only, because the page never lists them.
- An automatic security review of the push found two gaps, and both were real. The new counts did not follow the list of approved events, and another spot could stand for one single round when single rounds are switched off. Both rules now cover them, and the common setups from before too. Two tests failed on the old code. No season had been sent anywhere.
- The Guess buttons are only drawn while their box is open. Closed, their words were split or cut off for the tests that measure letters. Two earlier fixes for that were wrong, and GitHub's tests caught the first one.
- A second review, by Greptile, found that a new setup could name an ability that nobody knows. The reader refuses that now.
- After the last change: 26 page pictures, 129 habit tests, 16 tests on the real room server and the robot walk passed on this computer, and then 349 tests of the habit map, large letters and keyboard use at three sizes.

**Not checked:** A coach who uses it before a match. A real season on this page.

Commits: db221982720a, 0f8c74808299, 5147ac98a1de, b1574442febb, 009c4f05bcca, 1494b6d79535, faca15525bf1, 094667524178, cce33a71713d
