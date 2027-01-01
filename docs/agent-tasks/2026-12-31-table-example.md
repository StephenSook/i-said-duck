# Show a finished round at the table

I worked in Codex outside Air because this task was assigned here.

## Request

Show judges the table before they choose five places. Keep saved choices and habit links intact.

## Changes

- "Try the table" and "See an example" open `/table?example`. "Said again" uses `?example=again` for browser history. Unknown values show the first try. A habit wins.
- Both tries use the story's map and answers (`madeUp: true`). Switching keeps the same second. "Plan your own" opens the usual form.
- Table styles now load with the table route.

## Checks

- Test first. The old code failed on the missing tag and old judges link. All 21 focused tests now pass. The table reader measured 10 seconds open, then 0.
- Build, lint and types passed. `pnpm test` passed 2,245 Vitest tests and 64 phone script tests. One test was skipped.
- The sandbox blocked the local pipe for `pnpm check` and `pnpm size`. Running the same size script with `node --import tsx scripts/check_size.ts` measured 139,700 bytes before and 139,532 after. Facts, words, look, test routes, scenes and leak checks passed separately.

## Not checked

The sandbox blocked port 4391, Chromium and server workers. Approval requests failed. No browser or server tests ran. Keyboard use, history, saved choices, reduced motion, season changes and screen widths remain unchecked in a browser.

CSS estimate at 1366 by 768 with one line of text is 35 px for the sentence, 8 px gap and 48 px buttons. The 440 px canvas should end near 607 px. The browser test checks that it and the slider fit without scrolling.

Commits: 6add19db7ea0
