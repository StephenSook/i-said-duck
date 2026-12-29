# Where the team stands to use an ability

madeUp: true

I worked outside Air because this task ran in Codex in a copy of the repo.

## Request and result

Find one repeated standing spot for recon, smoke, stall and flash. Keep every device result unchanged.

The saved season gave 15 cases on attack and 0 on defence. None passed the habit rule.
There were 6 recon bolt cases, 6 paranoia cases and 3 shock bolt cases. No smoke qualified for a test.
Pondside has only totals for these abilities. The page says when a count is unavailable.

The two counters use the same 3 metre rule as devices. They count each round once.
They skip shared starts, uses after play and uses that disagree with the team line-up.
Missing positions in the first 2 seconds can hide a shared start. See [the method](../METHOD.md).
All four kinds share one chance check per side, separate from devices.

The web reads optional standing spots and case totals from `tried.json`.
Device habits take priority under the team limit. The export removes hidden results and their linked search rows.
Footprints mark where the player stood. The map cannot tell us where the ability took effect.
The coach opens the later matches by button. A standing spot gives no practice round or clearing advice.

## Byte check

I compared the bytes from `made_up_page.page_files()` with the files in `content/made-up/` before and after the change.
Both comparisons matched. I also compared the files with HEAD. The saved season input stayed byte-identical.

| File | Bytes | SHA-256 before | SHA-256 after |
| --- | ---: | --- | --- |
| `habits.json` | 60623 | `6d484355b0aa39de3659b9521329290d2a7a463430407b1be4603b66af73ca31` | `6d484355b0aa39de3659b9521329290d2a7a463430407b1be4603b66af73ca31` |
| `season/habits.json` | 198148 | `d57227301a3733c776c3409138000a90a6fa5b992c92282d8f73ec6255a0a7d6` | `d57227301a3733c776c3409138000a90a6fa5b992c92282d8f73ec6255a0a7d6` |

## Checks I ran

- Test first. The original code failed all 12 new Python tests and both new web tests. The export test also failed before wiring. They now pass.
- Planted tests found a repeat and rejected spread-out uses for each kind on both sides. They also checked duplicate charges, shared starts, duplicate line-up rows and short rounds.
- In `data-build`, `UV_NO_CACHE=1` and `uv run --offline` ran Ruff check, Ruff format --check and pytest. Ruff passed on 61 files. Pytest passed 364 tests with 2 CmdStanPy warnings about Pandas.
- `python -m second.compare --folder ../content/made-up/season` agreed on all 161 cases. Changing one later hit count in a test made the command return 1.
- The 200-season run agreed on all 32,106 cases. After that run I fixed duplicate line-up rows in the start check. I reran the saved season and full Python suite after the fix.
- With Node 24, type checking, lint and the web build passed. Vitest passed 1,744 tests and skipped 1. The rendered page tests checked the footprint, dates, later reveal, empty result and older files.
- Release and art checks passed. Direct runs with `node --import tsx` passed the word, fact, look, scene, leak and size checks.

## Limits

- `pnpm check` stopped at a blocked local tsx pipe. The separate server suite could not start its workers on loopback.
- Playwright listed 6 tests for `stands.spec.ts`. The sandbox blocked the preview server on port 4391. Approval requests failed. No browser tests ran.
- Keyboard focus, reduced motion and layout at 320, 390, 768 and 1366 pixels remain unchecked in a browser.
- Only made-up data was used. The positive page example exists only in tests.

## After the agent

Claude Code read the change and ran the browser tests that Codex could not run. The planted test had never been run and failed at three sizes: a narrow page keeps its filters behind one button, and the test did not open it. That was a fault in the test. After the fix all 6 pass at laptop, phone and small phone.

Commits: fa62b139b987, 2560f9db1196
