# Season proof build

I worked outside Air because this task came through Codex.

The request was to fill the proof table from the normal build, import hand checks and exclude changed line-ups. All samples use `madeUp: true`.

## What I found before editing

| Audit | Finding in the starting tree |
| --- | --- |
| 33 | Still open. `data-build/build_all.py:179-191` counted outcomes and luck by side. `data-build/season_page.py:404-509` wrote the season without tests. `scripts/test_table.ts:41-44,73-87` showed held and total, with no reason for the generous luck check. `web/src/source/fields.ts:104-119` allowed only held in that row and refused made-up season tests. `web/src/source/season.ts:163-164` already checked that the season flags matched. |
| 34 | Still open. `data-build/habits.py:387` started both video counts at zero. `web/src/habits/say.ts:157-168` printed zero when dates and rounds were visible. `web/src/habits/say.test.ts:87-90` covered that wording. The cited zero at `data-build/facts.py:184` was a floor height. |
| 37 | Still open. `data-build/scenes.py:514-515` already checked the roster rule in `data-build/habits.py:294-309`. Selection at `data-build/season_page.py:205-225,435-438` did not. `web/src/habits/say.ts:75-78` could warn about a change. Standing spots also used later matches in `data-build/stands.py:48-81`. |

## What changed

- The proof row counts the device habits that appear across practice and season after the page limits. Each habit keeps its existing later verdict. Standing spots stay separate. The loader rejects partial breakdowns and totals that do not add up.
- The build saves the existing luck decisions once per case. The table uses the dates for each check. With dates hidden, it gives outcome counts only. It explains why counting linked rounds separately makes luck look less likely.
- The build applies the scene roster rule before the team limit. A failed check removes the comparison and its playable pair. If the only required pair fails, the build asks for another approved pair.
- Old packs still load with a held-only row or no tests. Run `build_all.py` before `season_page.py` to get fresh roster and luck decisions. Older counted files without those decisions keep their previous roster behavior and omit the new luck figures.

## Video checks

Put optional `video-checks.json` beside `page-inputs.json` in the counts folder. Each entry represents one round checked by a person for one habit.

```json
{"madeUp":true,"checks":[{"habitId":"teapots-courtyard-defence-turret","verdict":"confirmed"}]}
```

Use `confirmed` or `disagreed`. The build rejects unknown or repeated ids, invalid verdicts and a mismatched sample flag. Only counts go to the page. Without a check, the later view says "No video was checked." The import checks the entries. It cannot verify who watched a video.

## Checks I ran

- I ran the new tests before changing the code. They failed on missing proof, rejected sample results, missing totals and wording, ignored video files and a playable pair with a failed roster check. Further tests caught a repeated luck calculation, a renamed team in standing spots and an unclear result shown as a loss. The focused reruns passed.
- Pytest in place had 355 passes, 11 failures, 10 errors and 3 skips. The output guard refused scratch files inside the repo. I copied unchanged source and tests into a temporary folder here with output beside the copy. That run passed 377 and skipped 3 CmdStan tests. The final season file rerun passed 46. Ruff check and format check passed.
- Full Vitest in place passed 1,924, failed 31 and skipped 1 before the last wording test. All failures came from three files needing scratch space outside the source tree. In an isolated copy here, all 124 tests in those files passed. The final focused Vitest run passed 217 across 22 files.
- Typecheck, lint, build, facts, words and test route checks passed. I moved Playwright's temporary cache under ignored test output after lint picked up its generated JavaScript. The size check measured 139,494 compressed bytes before the first button, down from 139,512.
- `pnpm check` stopped when the sandbox blocked a local tsx pipe. I ran the affected scripts with `pnpm exec node --import tsx`. The full command remains unverified.
- Playwright could not listen on port 4391. I wrote a script to run after the build without a server. The sandbox denied Chromium startup. Approval requests for the blocked checks returned "approval request failed". The browser assertions did not run. Widths 320, 390, 768 and 1366, keyboard use, control height and reduced motion remain unchecked. Chromium exited. No server stayed open.
- I used no real footage or match data. I made no commit.

## After the agent

- We read the change and ran what it could not: `pnpm check`, 377 Python tests in place, and 370 page tests at three sizes. All passed.
- Its browser check was a loose script that nothing ran. We moved it to `web/e2e/proof-table.spec.ts` and removed the script. It passed at 320, 390, 768 and 1366 pixels.
- We looked at the table on a wide page.
- With double-size text at 1024 pixels the longer sentence broke words in the next column. The full browser suite found it. Columns now keep whole words.
- The table said that we wait for a yes from Cloud9. We have it for totals, so that line changed.

Not checked: a season of real matches.

Commits: b5d02a36c02a, 4f210039861d, c9345c4944ef
