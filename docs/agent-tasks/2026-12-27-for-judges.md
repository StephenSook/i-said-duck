# For judges

I used Codex outside Air because I was assigned this working copy directly.

Asked for a three-minute guide with five judging points, the JetBrains task records and the unfinished work.

## What changed

- The footer opens `/judges`. The five links follow the questions in JUDGES.md. The table shows movement over time. There is no film yet, so the last link opens the story.
- `node scripts/judges.ts --build` checks the commits against the history of HEAD, writes the guide and runs `pnpm build`. Use a full checkout. Plain `pnpm build` reads the saved guide. The shared build settings were outside this task. A unit test fails if the saved copy differs from the sources.
- The log lists 14 Air or Junie tasks out of 104 tasks from Dec 26 to Dec 27, 2026. Each request comes from the matching commit in AI_SHOWCASE.md. Results and fixes come from the log. Two tasks share a record. The seven unfinished items come from the marked list in JUDGES.md.

## Checks

- Tests first. The new suite failed on the old tree because the script was missing. All five new tests passed after the changes, including the page render and rejection of missing records, missing commits and commits outside the branch.
- The build passed. The home page went from 143,657 to 143,843 compressed bytes before the first button, up 186. The guide headings and a record path appeared only in the guide script.
- Types, lint, art, facts, words, look, scenes, size and the leak scan passed separately. The scan caught a made-up numeric test ID first. I changed the fixture and ran it again.
- The full unit run had 1,095 passes, one skip and one failure. The route list in `2026-12-27-states.md` needs this row. That record was outside the assignment.

| Screen or step | Loading | Empty | Error | Offline | Closed | Done |
| --- | --- | --- | --- | --- | --- | --- |
| `/judges` Guide | Page | None | Retry | Local, links need a connection | None | Open an example or read a task record |

## Not checked

The sandbox blocked the tsx pipe in `pnpm check`, local server tests and Playwright preview on port 4391. Requests to run outside the sandbox failed. Playwright listed six cases. None ran before or after the change. Chromium also failed to start offline. Layout, keyboard use and reduced motion remain unchecked in a browser. I checked the record paths locally only.

No commit. The task required the changes to stay in the working tree.

## After the agent

- The task list was a saved file that could go stale. The site now reads the log, the records and JUDGES.md each time it is built. The check of the commits was already in `scripts/check_history.sh`, so the second one is gone.
- The first button led to a page that never names JetBrains. It now goes to the tasks themselves.
- `/judges` has its row in the list of page states, and one browser test waits out the double-press guard.
- Claude Code ran the browser tests and looked at the page at 390 and 1440 wide. No person has reviewed it.

Commits: 72297b40df9e
