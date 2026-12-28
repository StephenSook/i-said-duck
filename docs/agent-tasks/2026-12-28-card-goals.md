# The last card follows the marked answer

I worked outside Air because this task ran in Codex in the public repo copy.

## Asked and changed

Match the card to the goal. Clears and uncertain rounds work as before.

Ignore and go around ask when and what changes the plan. The first match wins. Five holds cannot mean go around.

Closed cards need four nonblank texts, each at most 140 characters. Save `Everyone` with `no ability here` or `a way around`. A coach override saves e.g. `Coach's pick: Seat 2`. Old cards keep their words.

The server still says to check. The site reads the fields even without a round. Print, chat and picture share the line.

## Checks

All rooms were made up (`madeUp: true`).

- Old code had 8 failures and 37 passes. Five required a seat. One missed the coach choice. I fixed two invalid test paths.
- All 45 focused tests passed. Both planted drone instructions were caught. The sweep covered 2,100 rooms and 16 team cards.
- Server rules accepted both plans and overrides in memory. All seven web roles agreed.
- After restoring the clear default declaration for the phone test, `pnpm check:test` passed 1,281 with one skip. Types, lint, build, art, words, facts, look, scenes, leaks, size and whitespace passed separately.

## Limits and phones

The sandbox blocked the `pnpm check` pipe and local ports. Approval requests failed. Playwright listed 39 reveal cases. No browser or server suite ran. Keyboard, widths, downloads, print and live rooms remain unchecked.

Both apps need the same form and validation in LastPages and Room, plus matching live, saved and PrintCard lines. Neither app changed.

## After the agent

- Claude Code looked at the team card on the website and kept the code as it was. The whole browser suite ran with it.
- Both phone apps get the same words in a task of their own, before this goes to main.

Commits: 072512adbc27
