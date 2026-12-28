# No silent loss

I worked outside Air because Stephen assigned this task in Codex.

## Asked

Keep work through Back and reload. Explain missing data and browser-only rooms. Name mixed patches and correct the public notes. All samples use made-up rounds (`madeUp: true`).

## Changed

- Keep damaged sentence rows through saves and show how many could not be read.
- Keep locked retry arrows until reveal during this visit. Table choices survive reload in this tab. Flag unreadable choices and failed writes.
- Say "saved answers" and explain when this browser cannot read the details for Delete.
- Tell the coach when live setup failed. Restore joined seats from local practice or the live lobby.
- Name patches for each count with round records, including misses. Keep later patches out of early notes.
- Correct the arrow promise and robot description. Date the made-up example.

## Checks

I saw tests fail before the fixes for damaged rows, saved details, room fallback, seats, stale choices and patch labels. The document checks also failed first. All passed after.

- `pnpm test` passed 1,190 with one skip. Type checks, lint, art, build and diff checks passed.
- The sandbox blocked the tsx socket in `pnpm check` and `pnpm check:facts`. Facts, words, look, scenes, leak and size scripts passed via `pnpm exec node --import tsx`.

## Not checked or unavailable

Local sockets were denied. Approval requests failed. Server tests and Playwright on port 4391 did not run. Retry navigation, reload, keyboard, reduced motion, button sizes and layout at 320, 390, 768 and 1366 remain unverified in a browser.

Live joins unseen after the lobby need server support. Live or saved notes without patch details and totals without round records need data from the server or contract. Neither changed.

## After the agent

- Claude Code took the patch names back out of the shared last line, because both phones say it without them. The counts below it still name the patches.
- The new line about the robot was hard to read, and one example had lost its conclusion. Both are fixed.
- One new test pressed an arrow key on a closed list. On a Mac that opens the list, so the test now picks the time.

Commits: aea8b4381263, ac81e8d6ce8c
