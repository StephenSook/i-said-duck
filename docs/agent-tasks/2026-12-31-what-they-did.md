# What they did

I worked outside Air because this task ran in Codex.

## Request and result

Show what the five attackers did after the freeze. Solo and local practice coaches can press the new button after five answers. Live rooms get no button.

The replay keeps faint arrows under numbered dots for up to 20 seconds. It counts each seat once within 3 metres. Gaps qualify the count. Dots expire after two seconds. The index lists scene IDs only. The offline installer skips the recording file.

Rebuilt 12 made-up rounds in `season/clips.json` with `madeUp: true`. In each round at least one walker stays away.

## Private inputs

In `candidates/*-*.json`, I used `rounds[].private.round`, `record.scene.freezeSecond` and `record.scene.players[].ours/seat/agent`. The attackers lack player IDs.

Optional `--after-tables` supplies `series.parquet`, `maps.parquet`, `rounds.parquet` and `player_round.parquet` to `load.team_rounds`. Match each seat by attacking team and agent. Use `load.ROUND` and the player to find `round_seconds, x, y` in `--from/positions_map.parquet`. Skip recordings without five freeze samples. Only made-up inputs were tested.

## Checks

New tests failed first on missing builder, option, schema, button and replay. They passed after implementation. A further failing test caught five walkers near one ring. I changed the routes and rebuilt.

- Offline pytest passed. Clip and season tests passed again after rebuilding. Both Ruff checks passed.
- After timeouts, Vitest with two workers passed 2,202 tests and skipped one. All 64 mobile script tests passed.
- Types, lint, build, size, facts, words, look, scenes and leak scan passed separately. First page measured 139,702 bytes, down from 139,712.
- Sandbox blocked the tsx pipe in `pnpm check` and Playwright port 4391. Approval requests failed. Tests listed only. Network timing, keyboard, Escape, motion and widths remain unchecked in browsers.

## After the task

Claude Code read the change and ran the replay, clip, offline and state pages in a browser on a laptop and a small phone: 62 passed.

Then Claude Code tried it on match files, on one computer. Those files note a place only when something happens, so no round had a sample at the freeze and most had long gaps. The first version kept none of them. Now second 0 is the place on the page, and a thin recording is a list of its moments with a Next moment button. It never draws a walk that nobody recorded. A security check also found that the recording skipped two rules the ten-second clips follow. A round of a team we may not name now stays out, and so does a recording in a season that may not show single rounds. Both have tests.

Commits: 171aefbec4e4
