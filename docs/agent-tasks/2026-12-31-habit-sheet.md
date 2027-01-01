# The habit map and the opponent sheet

I worked outside Air because Stephen assigned this task to Codex in the public repo copy.

The sample season is marked `madeUp: true`.

## What the coach asked for and what changed

- Is the habit steady? The strip below the card shows dated counts for the newest eight open matches. It needs dates and individual rounds. A gap separates later matches once opened. Pick a mark to show that match in "Every round", including hits hidden by "Only the misses".
- Where else should we look? Each habit that still holds uses the same first-match spot rule as "If not here, then where?". The sheet and Copy share that line, the newest local wording and the number of saved cards.
- What goes on the sheet? Start with the three strongest habits that still hold and the stopped habits. "Leave out" moves a habit to "Left out". "Put back" returns it. The address keeps the chosen habits, including an empty choice. Print and Copy leave out the rest. Opening the sheet still works before the reveal.
- Could the gap be chance? With fewer than 10 rounds in either group, show only "Too few rounds to say." Otherwise flag gaps within two pooled standard errors. Rounds in one match can be alike, so this is a rough guide.
- What else happened? An open round links to other hits for the same team, map, side, date, opponent and round number. Closed later rounds stay hidden.

## Checks

- Test first. After fixing a missing made-up label in a test, six checks failed on the old code. All six passed after the changes. A separate check caught a single use when individual rounds were off. It passed after the fix.
- All 211 focused tests passed. In `pnpm test`, 2,191 Vitest tests passed, one skipped and 64 iOS script tests passed.
- TypeScript, lint, build, leak scan, size and `git diff --check` passed. The look check caught an 8 px corner. It passed with 12 px.
- `pnpm check` stopped at the facts check. The sandbox blocked the local `tsx` pipe. Facts, words, look, scenes and test routes passed directly with `node --import tsx`. I did not run the separate server suite.
- Playwright listed 27 selected cases. None ran. The sandbox blocked the preview server on port 4391. Both permission requests failed. Keyboard, touch, double presses, reduced motion, copy, reload and the one-page A4 and Letter prints remain unchecked in a browser. So do the 320, 390, 768 and 1366 px layouts and the 25 px card limit.

## After the task

Claude Code read the change and ran the habit and state pages in a browser on a laptop and a small phone: 60 passed. One test had failed first. The round list and the block under it had the same key, so the old list stayed when the habit changed. That was fixed.

Commits: b5f51bfde0ae
