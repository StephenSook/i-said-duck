# Weak habits never sound sure

### Result
- Added one fixed-seed wording audit covering 288 made-up habits, with few and many samples, no later test, and held, faded, or unclear later results.
- The audit uses every numeric value in `rule.ts` for round-count cases on both sides, plus hit counts on both sides of `OFTEN` and `GONE`. It finished in 1,347 ms in the final run, under five seconds.
- The audit found real overconfident wording in the no-later and few-sample paths, plus practice prompts for habits that did not hold. Those sentences now say that there are too few rounds, that the note has not been tested, or that the old rounds can be reviewed. No counting limit changed.
- No generated rate sentence was found without its count.

### Existing coverage reviewed
- `web/src/habits/say.test.ts:52-61` covers held, unclear, and faded words; `:69-77` covers rates with counts, dates, and matches; `:93-97` covers evidence quality and one-match wording; `:106-122` covers old-note results and listed notes. Its status samples were updated to use two early matches.
- `web/src/habits/honest.test.tsx:95-97` covers a rate with its evidence, and `:242-256` covers the few-sample own-habits page. It was read but not run.
- `web/src/habits/OldNote.test.tsx:8-36` covers submitted note results. `web/src/habits/held.test.ts:4-14` covers the made-up later-held summary. `web/src/habits/count.test.ts:25-30,91-107` covers count ordering and empty-result reasons. These suites were read but not run.
- `scripts/check_words.ts:1-44` is the product wording scanner; `scripts/check_words.test.ts:6-27` tests its planted copy failures. The scanner command ran, but its test was not run.

### Mutation proof
- Command for each mutation: `pnpm exec vitest run web/src/habits/weak-words.test.tsx --reporter=verbose`.
- Changed the weak-sample status to `Still true.`. The test failed with `sample 0 has no later test` in 194 ms. Restored the status wording.
- Changed the faded 3D-table prompt to `Try this habit on the 3D table`. The test failed with `sample 1 did not hold` in 208 ms. Restored the review wording.
- Removed the count from the percentage sentence. The test failed with `sample 0 rate has a count`, expecting `12 of 30 rounds`, in 214 ms. Restored the counted sentence.
- Removed the few-rounds warning from `sure()`. The test failed with `sample 0 confidence text has few rounds` in 193 ms. Restored the warning.
- Each one-sentence mutation was reverted before the final test run. The separate untouched-source baseline run was not captured before implementation; the failures above are the observed mutation proofs.

### Commands and output
- `pnpm exec vitest run web/src/habits/say.test.ts web/src/habits/weak-words.test.tsx --reporter=verbose` printed `Test Files 2 passed (2)`, `Tests 18 passed (18)`, `Duration 1.53s`. The generated test took 1,347 ms.
- `pnpm exec eslint web/src/habits/say.ts web/src/habits/say.test.ts web/src/habits/count.ts web/src/habits/OldNote.tsx web/src/habits/Page.tsx web/src/habits/Rounds.tsx web/src/habits/weak-words.test.tsx` exited 0 with no output.
- `pnpm exec tsc -p tsconfig.json --noEmit` exited 0 with no output. The root TypeScript project excludes `server`.
- `pnpm words` printed `words ok, 1034 files read` after the task record was added.
- `git diff --check` exited 0 with no output.

### Not checked
- No browser test or full `pnpm check` was run. `OldNote.test.tsx`, `honest.test.tsx`, `held.test.ts`, `count.test.ts`, and `scripts/check_words.test.ts` were not run, to avoid repeating the existing coverage described above.
- The combined command containing `say.test.ts` ran twice; the second run was unnecessary because that suite had not changed.
- No files in `server`, `contracts`, `core`, `spec`, `web/src/net`, or `reader` were changed. `docs/JETBRAINS-LOG.md`, `AI_SHOWCASE.md`, `JUDGES.md`, and `docs/facts.json` were not edited.

## After the agent

- The new button text told a coach that a habit had faded before the coach could guess. We keep "Practise this" until the later matches are open. After that a faded habit says "Try an old round".
- We added a test that the page before the guess is the same whatever the later matches say. It failed on the agent's version and passes now.
- The agent changed "No count." to "Not tested yet." when we have no habit at all. Two older browser tests failed for that. We put it back.
- We kept its other findings: a habit with too few later rounds now says so, and an old note without a later test says "Not tested yet."
- A reviewer saw "Too few rounds." beside "out of date" for the same note. The second line now needs enough rounds too.

Commits: 7b1cfbd9581f, d5c7f09b4627, c9345c4944ef
