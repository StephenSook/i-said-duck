# The story page after a first visit

I worked in Codex outside Air because the task was assigned here in a separate copy of the repo.

## Asked

Show a sure second result with fewer plans that meets the coach's goal. Stop the big headings from overlapping. Keep the opening explanation in view.

## Changed

- The example uses the bundled rounds (`madeUp: true`). The practice room locks the coach's goal before the five choices in each round. On the second map, Seat 2 uses a drone at the corner. Seats 1 and 4 take Long gate. Seats 3 and 5 take Home wall.
- The last frame uses the site's reveal map and result text. The first two frames still use screenshots. The old last screenshot stays in the original walkthrough test. The page no longer loads it.
- The title stretched a whole block after wrapping. The next line started inside the stretched letters. Each row now reserves the full height and only the words stretch. The question also fits a narrower column.
- The original explanation stays under "Duck!" Browser tests check the full paragraph on the first screen and measure big headings during scrolling and with reduced motion.

## Checks

- Test first. The page render test failed on the old code. It found five plans both times and an uncertain second result. It passed after the change. The reader returned five plans then three, with a sure result and the marked goal met. All four story unit tests passed.
- Measured the font's character widths against the CSS. At 1440 px, "Sounds clear." needed about 656 px in a 560 px column. It now needs about 515 px. The calculated width fit at every whole width from 320 to 1920. This calculation excludes browser rendering.
- `pnpm build`, `pnpm typecheck` and `pnpm lint` passed. `pnpm test` passed 1,093 tests and skipped one. The art check passed. The facts, words, look, scenes, leak and size checks passed separately with `node --import tsx`.

## Not checked

The sandbox denied the tsx socket during `pnpm check` at `check:facts`. It blocked the server test workers and the Playwright preview on port 4391. Chromium also failed to launch. Requests to run outside the sandbox failed. Playwright listed the new tests but ran none. Browser layout, motion, the first screen and keyboard use still need a browser check. No browser or server was left running.

## After the agent

- Claude Code ran all the story tests in a real browser. They passed, and the picture was still wrong: with motion off, the yellow backing covered the new map. The front sheet now lies on top.
- A first test for this did not catch the old fault. The second one opens the page with motion on and off, and failed on the old style in all three sizes before it passed.
- Claude Code looked at the page at 390 and 1440 wide. No person has reviewed the change.

Commits: b1346e473e19
