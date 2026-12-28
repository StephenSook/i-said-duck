# Play the example

I worked outside Air because this task ran in Codex in a copy of the repo.

## Asked

Show both rounds from the story in about 15 seconds from one button on the first page. Keep the automatic example.

## Changed

- "Play the example" opens a dialog. Close and Escape return focus to that button. "Try it yourself" returns focus to Draw.
- The example uses the story's two rounds and map, marked `madeUp: true`. Both ways to play use the same clock and pictures.
- Five arrows appear in order. The first result appears at 5.8 seconds. At 8 seconds the compare view's word change replaces "Somebody" with "Seat 2,". The second result appears at 13.8 seconds and stays until replay or close.
- The title and count come from `resultLines`. The first title is the count, so `requestLine` explains what went unchecked. Screen readers get the label and both sentences and results in one description.
- Pause stops only this example. Resume continues from the same spot. Neither changes the site's `usePaused` setting. That setting blocks automatic play. With it on, or with reduced motion, the button shows both finished pictures at once.
- Automatic play waits for 20 quiet seconds, then runs for up to 16 seconds. Input ends it. Home plays once per visit. The existing repeat was on `/screen`. I kept it and added repeats on `/table` until someone makes a choice (taken out again, see below).
- The film tool opens the dialog and waits for the second result. The robot checks both pictures and the return to Draw.

## Checks

- Tests first. On the old code, four tests failed. The second round still had five arrows at its start. Reduced motion showed only one map. The story rounds had no shared timeline. The idle timer ended early. All four now pass.
- `pnpm check` passed the art check, then the sandbox blocked the tsx pipe. The approval request failed. Typecheck, lint, build and `git diff --check` passed separately.
- The words, facts, look, scenes, leak and size scripts passed with `node --import tsx`. The first button needed 146,833 of 150,000 bytes. The facts list still has 19 manual comparisons and 7 pending items.
- One test in `scripts/walk_live.test.ts` timed out in the first full run. The file passed alone. With the same timeout, `pnpm test --maxWorkers=4` passed 1,213 tests in 100 files with one skip.

## Not checked

Playwright listed the cases. The sandbox denied the preview on port 4391 before and after the change. Approval requests failed. No browser tests ran. Keyboard and touch, focus, layout at 320, 390, 768 and 1366 wide, and pause timing still need browser checks. No screen reader session, film capture, robot walk, separate server suite or deployment. No commit.

## After the agent

- Claude Code took the repeat on `/table` out again. The written task asked for it by mistake.
- Looking at pictures at 320, 390 and 1366 wide showed two faults: "Seat 2," broke over two lines on a small phone, and the button looked like a link. Both are changed.
- Then the browser tests ran. Four failed on touch screens. The site was right: it takes two presses on one button within 0.4 seconds as one, and the test was faster than that. The test now waits.
- One older test for How it works could count before the page had loaded. It now waits for the page.
- GitHub ran the whole browser suite and found two things Claude Code had not rerun. At 320 wide the button pushed the map off the first screen, so it now stands beside "Use my words", below the map. And the test that presses every button twice did not know the new buttons.
- No person has used the button yet.

Commits: 5f2bc15c3daa, 0c91251c7e36
