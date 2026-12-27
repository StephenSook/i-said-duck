# Passing one device

Asked to test and fix early reveals, lost rounds, old answers on Back, the defence credit and lost iOS edits.

Codex worked from the written task in this copy. No Air session was available here. Samples use `madeUp: true`.

## Test first

I wrote the browser and iOS screen tests first. Neither screen suite could run here.

Four temporary Vitest tests failed on the old code. They used rendered components with stand-ins for browser state, links and canvas. All four passed after these fixes.

- Seat 2 had the reveal button before drawing. It now appears in a separate Coach section only after the current seat locks. One laptop cannot check who holds it.
- [Together now keeps the round](2026-12-27-together-reload.md) on reload in the same tab. It warns only when it cannot save.
- Back after the logo returned a locked answer. The logo now clears practice steps in memory and tab storage. Back within practice still works. I left `kept.spec.ts` unchanged.
- The card, chat and picture credited seats for the defence change. They now say "Written by the coach". Print uses the card. An extra test caught a missing "Nobody answered" on empty rounds. It passes now.

At the time of this check, reopening the Together host lost its lock. The reload task fixed that. In Steps, only solo play allowed early reveal. Passing already hid it.

A temporary Swift check recreated the form using its state and game code without screen rendering or observation macros. It lost the edit before the fix. The game now keeps the edit across Back and clears it on another round or restart. Both checks passed.

## Checks

- `pnpm test` passed 654 and skipped one. Types, lint, build, art, facts, words, look, scenes, leaks, size and `git diff --check` passed separately. I used `pnpm exec node --import tsx` for the scripts.
- DuckKit passed 90 tests with a temporary module cache and `swift test --disable-sandbox` inside the workspace sandbox. All three edited Swift files parsed.
- The sandbox blocked the tsx pipe in `pnpm check`, the server workers and preview port 4391. Approval requests failed. Playwright listed 105 tests in four files. None ran.
- Still unchecked are keyboard use, reduced motion, widths 320, 390, 768 and 1366, actual browser history, clipboard, PNG and print. No iOS app build or iPhone or iPad screen test ran.

## After the agent

- Raw result: `git show ab4612694d42`, exactly as the agent left it.
- Added by Claude Code: a browser test that a round begun from the logo keeps its own Back and Forward.
- Claude Code ran what the sandbox blocked. The new iPhone test passed on three simulators. Browser tests ran in three engines, with one failure in WebKit.
- That failure was older than this task. A new screen size moves the main button on the first page, and a keyboard on it lost its place. A test now shows it, and the button keeps the keyboard.
- The review on GitHub found a dead end: a player who could not answer had no way to let the coach finish. Claude Code added "Give it to the coach". It takes the player's screen away first, and it can be taken back.
- No person has reviewed it.

Commits: ab4612694d42
