# Saved cards on a habit

I worked outside Air because Stephen assigned this task to Codex in a local copy.

## Request and change

Show how many cards this browser saved for the habit and link to them from the practice button.

- The habit page shares the card reader, storage listener and habit filter with Coach room. It checks the habit id and that habit's own `madeUp` flag.
- Only the count appears. Empty or unreadable storage leaves the page unchanged. The link stays out of print and the opponent sheet.
- `/coach#saved-cards` opens and focuses the existing list without starting a room. The coach can choose a card from the usual newest-first list.

## Checks

- Test first. The old page returned no link when the new test expected one saved card. The test passed after the change.
- All 50 focused tests passed. They cover one and three cards, empty and broken storage, another habit, both source mismatches, hidden results and the link target. Only made-up examples were used. Tests switch the source flag to check both directions.
- `pnpm test` passed with 2,230 Vitest tests passed, one skipped and 64 iOS script tests passed.
- Type checking, lint, build, leak scan and `git diff --check` passed.
- `pnpm check` passed the release and art checks, then stopped at facts. The sandbox blocked the local pipe used by `tsx`. It also blocked `pnpm size`. I ran the same scripts directly with `node --import tsx`. Facts, words, look, test routes, scenes and size passed.

Measured with `scripts/check_size.ts` after a production build each time, in compressed bytes.

| Part | Before | After | Files each time |
| --- | ---: | ---: | ---: |
| Before the first button | 139,695 | 139,683 | 6 |
| Drawing | 19,729 | 19,729 | 3 |

## Not checked

Playwright listed nine cases for the new solo round test in `web/e2e/coach-loop.spec.ts`. None ran. The sandbox blocked the preview server on port 4391. Permission requests failed for the pipe and the server.

The browser test checks a save and delete across tabs, the link by mouse, touch and keyboard, and the reopened card. Print, reduced motion and widths of 320, 390, 768 and 1366 px still need browser checks. I did not run the separate server suite.

## After the task

Commits: 2704c8757e5d

Claude Code read the change, ran the browser tests that the sandbox stopped, and looked at the line on a phone width and a laptop. 150 passed, on a laptop and a small phone, with print and the four widths. The full check passed when it ran alone. An earlier run beside another full check ran out of time in two other tests. Real phones and screen readers were not checked.
