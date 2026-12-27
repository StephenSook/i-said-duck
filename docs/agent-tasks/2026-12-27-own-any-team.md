# Our own habits for any team

Stephen asked for a season or coach to name our team. Keep the counts, dates, sample limits and shared links. Offer an attacking round only for the selected habit.

Tool: Codex, outside Air, from a written task on this Mac. All sample content uses madeUp: true.

## Changes

- The optional `ownTeam` in `season/habits.json` must match a team in tried or weapons. The sample and its generator name Teapots.
- The coach can choose **Our team** under **Us**. The `own` link value takes priority. A missing or stale choice with no usable selection prompts the coach. The opponent and habit never choose for them.
- The page keeps the four-habit limit and shows both dated counts for a small sample. The attack link needs enough rounds and a matching defence habit with practice. The extra Courtyard pair belongs only to the built sample.

## Checks

- Test first. On the old code, two new tests failed. An unmarked season returned Teapots and the second team's small samples disappeared. All six tests in `us-round.test.ts` now pass, including static page renders.
- `pnpm typecheck`, `pnpm lint` and `pnpm build` passed. `pnpm test` reported 628 passed and one skipped. All eight tests in `data-build/tests/test_made_up_page.py` passed.
- A local mock fetch through `readSeason` accepted the sample, a second team and an omitted field. It rejected an unknown team and four invalid values.
- `pnpm check` passed the art check, then stopped when the sandbox blocked the tsx pipe. The facts, words, look, scenes, leak and size scripts passed separately with `pnpm exec node --import tsx`.

## Not checked

The sandbox blocked the server test workers and the browser preview port. Approval requests failed. Playwright listed 141 cases but ran none. Keyboard, Back, reduced motion and layout at 320, 390, 768 and 1366 pixels still need a browser check.

Run `E2E_PORT=4391 pnpm e2e --workers=2 --reporter=line own-team.spec.ts source.spec.ts us-round.spec.ts` after the build.

## After the agent

- Raw result: `git show 0791d31193d2`, exactly as the agent left it.
- Checked again by another agent (Claude Code): of the browser tests for our own team, the season file, the attack round, the habit pages and access, 363 passed, 2 were skipped and 1 failed. The failed test pressed the down arrow, which opens a list on a Mac and changes nothing. The test now types the name. The page was not changed.
- No person has reviewed it.

Commits: 0791d31193d2
