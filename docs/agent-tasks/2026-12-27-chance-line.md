# Chance line

Tool: Codex CLI through Air's command line. The agent said it ran outside Air because it could not see what started it.

Asked: put two plain guesses beside the reader's score. Keep the reader, cases and marks unchanged. Both drawing files say `madeUp: true`.

Changed: `pnpm reader:count` now counts a match only when every part of the mark agrees. Both guesses use only the ten tuning marks to choose answers. On the Dec 26, 2026 drawings, the reader matched 24 of 30. Repeating the most common tuning mark matched 6 of 30. There was no tie. A tie uses the lower score and says so. A random pick averages 2.1 of 30, from 21 matching pairs divided by ten. A separate Python count gave the same numbers.

The build checks the text in the web bundle and compares the guess line with the three papers and the facts list. The method still says an AI agent made the marks and the reader missed its target of 26.

Checks:

- Test first: `pnpm test scripts/check_facts.test.ts` failed twice on the old code. The command had no second line and the tie function did not exist. After the change, all 31 focused tests in that file and `reader/cases/marks.test.ts` passed.
- `pnpm build` passed. I planted 7 of 30 instead of 6 of 30 in `More.tsx`. The build exited 1 with `/how does not match pnpm reader:count`. I restored the calculated line and the build passed again.
- `pnpm test`: 746 passed, 1 skipped. Type checks, lint and the art check passed. The facts, words, look, scenes, leak and size checks passed separately with `node --import tsx`.

Not checked: `pnpm check` stopped when the sandbox blocked the local socket for `tsx`. The server tests and `E2E_PORT=4391 pnpm e2e --workers=2 --reporter=line how.spec.ts` could not start their local servers. The new browser test covers 320, 390, 768 and 1366 pixels with reduced motion. Layout and keyboard use remain unchecked. No deployment or commit.

## After the agent

Claude Code put the line in plainer words, counted both guesses again with a separate script and got the same numbers, then ran the build and the page tests in Chrome. The best single answer, picked after looking at all 30, also gets 6. Nobody has reviewed it.

Commits: d1ece72a8066
