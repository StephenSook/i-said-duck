# Fair solo seasons

I worked outside Air because this task ran in Codex.

## Request

Check uploaded seasons for repeated wins. All examples are made up (`madeUp: true`).

## Before this change at af95a3a4

- Uploaded rounds ignored bundled openings and defaulted to clearing (`web/src/local/opening.ts:12-15`, `web/src/ui/words.ts:43-46`). Coach and link choices took priority (`web/src/routes/Start.tsx:78-80`, `web/src/local/useSteps.ts:123-135`).
- The nine files had no solo goal field (`docs/DATA-SOURCE.md:30-44`, `web/src/source/fields.ts:63-70`). The builder copied approved records (`data-build/season_page.py:390-403`).
- Live rooms use separate rounds (`server/rounds/made-up.json:1171-1314`, `server/src/rounds.ts:7-11`). Uploads exclude solo ids (`scripts/match_rounds.ts:30-49`, `contracts/src/parse.ts:236-242`). The reader scores goals sealed by the coach (`server/src/rules.ts:63-68,91,191`).

## Changes

Set `goal` beside `use` in `scenes.json`. Only `clear-with-ability`, `ignore` and `go-around` pass. Omission keeps clearing. The sentence follows the goal.

`scripts/practice_balance.ts:12-48` scores three plans. Going around can satisfy ignore. Bundled tests check each map. Pack and push require one miss in three across all solo maps. Unscored paths earn no misses. Below three rounds both warn and continue because a single pair can share one goal.

## Checks

Tests first. I saw unchecked uploads, missing warnings and counts, and rejected goals. After fixing the reader, the page still chose clearing.

- Both commands refused four clearing wins in four rounds. Dry run showed two misses per plan on four balanced rounds. Four wins in six passed.
- Split Vitest runs passed 1,949 and skipped one. A nested copy isolated temporary name lists. All 19 iOS script tests passed.
- Types, lint, build, leak scan and size passed. First button went from 139,522 to 139,516 bytes. Drawing went from 19,595 to 19,593.

`pnpm check` stopped at a blocked tsx pipe. Facts passed separately. Local ports blocked server tests and Playwright. Static rendering passed. Widths, keyboard and reduced motion remain unchecked. Nothing was sent.

## After the agent

- We ran what its sandbox could not. `pnpm check`, 171 page tests at three sizes and the live match room tests passed.
- The builder could not write a goal, so a season it made was always refused. An approved pair can now carry one. Two new tests failed first.
- GitHub found what we had not run: a season handed over without the new list closed the page. It now opens and asks to clear. The 249 page tests around it pass.

Commits: 56e6eec1e9d2, a4b35d67ddb1, 13a4965d3b60
