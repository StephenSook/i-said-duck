# More evidence on the habit map

I worked outside Air because this task ran in Codex in the public repo copy.

The request covered stronger season checks, useful comparisons and separate permissions. All examples are made up (`madeUp: true`).

## Changes

- Show shared spots, counts with and without a setup, the match check, spot size warnings and old notes for opponents of `ownTeam`.
- Count surviving habits in separate age groups from the last early match. The bundled season is too short. A longer made-up test covers all four groups.
- Show dropped rows and repeat the whole search with teams shuffled by round and by team within a match. The hand-drawn Pondside examples have no search results.
- Allow dates, opponent names, single rounds and pairs to be off independently. Hide undated rates. Use labelled Pondside practice without pairs.

## Local checks

- Tests first. I saw missing counts, permission refusals and missing page text fail before implementation. All 34 depth and season page tests now pass. Separate counts checked the results.
- Measured 0.89 seconds for 200 shuffles each way on 2,016 made-up rounds.
- Ruff passed. Offline sync lacked a wheel. Without sync, cmdstanpy and py_mini_racer blocked collection. Excluding those modules gave 253 passes before the last map test. Moving scratch inside the repo triggered 16 output guard refusals.
- Vitest with two workers gave 1,592 passes, one skip and three failures. Always clearing passed all eight practice rounds under the default goal. Doing nothing failed all eight. The one-in-three test stays unchanged.
- Build, types, lint, words, look, facts, scenes, size and leak checks passed separately. Sandbox restrictions blocked the pnpm check pipe and Playwright server.

No real data or browser layouts checked.

## After the agent

Claude Code ran all Python tests, with none left out. They passed. Three tests about the practice rounds failed on purpose and became the next task.

**Not checked:** The counts on real matches.

Commits: 48511ea92e12
