# Harder questions about habit counts

I worked outside Air because this task ran in Codex.

Asked to test first picks and add comparisons without changing habits. All samples have `madeUp: true`.

## Changes

- Pick once per team, map and side from early matches. Compare with all teams' busiest spot for that device. Both need 4 in 10 later rounds.
- March 5 to 15, 2031. Our pick scored 10 of 24 against 9 of 24. Zero short cases.
- Tap for the fixed 4 metre count at matching events, tries on this side, full gear or anonymous Operator changes. The season generator gives both teams 20,000 every round. All clear the 17,500 cutoff. Tests vary both amounts. Hand-planned Pondside lacks the needed records.

## Checks

Before and after, fresh builds matched both originals byte for byte, including 14 ids, 865 round entries, counts and dates. Unchanged SHA-256 under `content/made-up/`

- `habits.json` (3 habits) `6d484355b0aa39de3659b9521329290d2a7a463430407b1be4603b66af73ca31`
- `season/habits.json` (11 habits) `d57227301a3733c776c3409138000a90a6fa5b992c92282d8f73ec6255a0a7d6`

Tests failed first on the missing Python module and missing wider count. Both pass now. Changing later uses reversed scores without moving picks. Planted disagreements failed comparison.

- Offline Ruff check and format check passed. Pytest passed 349 with two warnings. Both counters agreed on 29,200 cases across 200 seasons.
- Web tests passed 1,726 with one skip. Three timeouts under load passed alone with unchanged limits. Build, types, lint, art, words, look, facts, scenes, leak and size checks passed separately.

## Unchecked

The sandbox blocked the tsx pipe in `pnpm check` and local sockets for server tests and Playwright. Approval requests failed. Keyboard, reduced motion and 48 px tests at 320, 390, 768 and 1366 were written but did not run. No real data checked.

## After the agent

Claude Code read every changed line. It changed one sentence. Our pick got 10 of 24 and the plain guess 9 of 24, and the page said that our pick did better. One case apart is chance, so the page now says "About even". Only a gap of more than two cases and more than one in ten has a winner.

**Not checked:** Only made-up matches were counted. They show that the method runs, not that it works.

Commits: d11b3c97007b
