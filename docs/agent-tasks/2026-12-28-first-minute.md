# The first minute

I used Codex outside Air because this task came to a local copy of the public repo.

## Asked

Show a judge why the job matters even when both rounds have five plans. Keep the limits in sight. All example rounds are made up (`madeUp: true`).

## Changed

- The README pairs the calls and results. I checked the first map in `together.webp`. The other saved picture shows one arrow. The story draws the second result on the page.
- The right cell points to `/story` until there is a screenshot of the final reveal in "Play the example". It needs the map with Seat 2 at the corner, "Seat 2 has the job." and "5 arrows, 5 plans." I made no picture.
- The guide starts with playback, then follows the full round to the team chat copy. A substitute needs the link from a finished live room on a local server.
- The JetBrains row gives the live room test. The showcase folds the task table and other faults. The story compares rounds before the wires and names the new path and drone. How it works says what the paths can tell us.

## Checked

- Test first. Four checks failed on the old pages. All 11 tests in those files then passed.
- Node 24. `pnpm test` passed 1,235 tests with one skipped. Typecheck, lint, build, art, words, look, scenes, leak scan, size and `git diff --check` passed.
- The sandbox blocked the local pipe for `pnpm exec tsx scripts/judges.ts --write` and `pnpm check`. I ran the guide refresh and script checks with `node --import tsx`. The facts check passed with 122 rows. I did not compare the 19 external sources.
- Compared with HEAD, excluding image markup, README went from 528 to 522 words, JUDGES from 1,330 to 1,285 and AI_SHOWCASE from 2,447 to 2,271. All 18 task rows matched. The reader miss, no team use and missing Cloud9 insight stayed visible and unchanged.

## Not checked

The sandbox blocked the server tests and the Playwright preview on port 4391. Approval requests failed. No browser tests ran. I updated the story test but could not check the live room, keyboard, motion, button sizes or layout at 320, 390, 768 and 1366 px. I did not time a judge.

## After the agent

- Claude Code took the missing picture: both results side by side, as "Play the example" draws them when motion is off. `pnpm shots` makes it, and `story.spec.ts` fails when the site shows something else.
- The first screen is back at the top of README.md, taken again from the site of today. The old picture showed an earlier coach.
- Looked at the story page at 1366 and 390 wide. The two results now stand on the second screen.
- `large-text.spec.ts` failed in Safari's engine in two places. Both were faults of the tests: one read the page a frame too early, one scrolled to the inside of a drawing. Now 75 pass there and in Chromium.

Commits: 2dab0bab87e6 4b6f0d749cf3
