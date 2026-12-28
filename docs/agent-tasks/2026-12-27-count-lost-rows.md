# Count rows left out of the season

I worked outside Air because this task ran in a plain Codex session.

## Asked

Count missing maps and unknown teams. Check every row total. Tell the reviewer when copying or saving fails. Keep the made-up season unchanged (`madeUp: true`).

## Changed

- Each input row gets the first reason that rules it out. Both teams must match the map, in either order.
- The builder prints and saves the reasons, including zeros. It checks rows in = rows kept + rows left out for each kind.
- A kept round gives two team rounds. A missing line-up removes only its side. Uses, player rounds, positions and plants have separate totals.
- The SQL and second Python counts also reject bad rounds. The filter report uses the builder's list.
- The review page waits for copy success. A failed copy points to the file button. A failed save leaves the marks on screen with a warning. Unreadable marks stay untouched.

## Other joins and filters

- Sessions and maps supply details. Each round can match at most one of each. The builder counts unmatched rounds.
- Name and map box lookups keep the left side. Dropping helper columns cannot remove rows.
- Replay uses life changes to label positions. The builder counts positions while dead from the replay totals.
- Both sides run. Each use gets its side and key from the same kept team round.
- Habit and SQL checks select cases, time windows and hits from copies. A miss still counts in its case.
- The search counts one round per agent or ability. Repeated uses still belong to that round.
- Answer filters select hits. An attack with no plant or no answer stays in the eligible rounds.
- Weapon filters select holders and map squares. Missing walks or starts leave the holder in the count.
- Floor samples supply height only. A missing height cannot remove a use.
- Speed, scene selection and display filters run separately and cannot change the builder's input totals.

## Checks

- Test first. New tests failed on the old loader and recount. Tiny builds also crashed with no cases to test. After fixing that, the tests showed the missing drop entries. They now pass.
- `cd data-build && uv run --offline pytest -q` passed all 311 tests with two CmdStanPy warnings. Ruff checks and formatting passed.
- All eight generated season, page and recount files matched their pre-edit SHA-256 hashes. I compared in memory.
- The old page showed "Copied" when both methods failed. MiniRacer simulations now pass for pending, successful and failed copies, storage errors and recovery.
- `pnpm check` stopped when the sandbox blocked a tsx pipe. Art passed. Separate type, lint, word, fact, look, scene, build, leak and size checks passed. Workspace tests had 1,183 passes and one skip.

## Not checked

The sandbox blocked localhost for the server tests and stopped Chromium at launch. Approval requests failed. The six Playwright tests passed type and lint checks only. Keyboard use, reduced motion and widths of 320, 390, 768 and 1366 pixels still need a browser run.

I used no private data. Position counts start at the earliest available input. With only a mapped file, earlier losses are unknown. Matching totals cannot detect a cache with different rows of the same count.

## After the agent

- Claude Code rebuilt the private season on this computer with the old and the new code. Every result file was the same, except the file of totals, which now has the new lines. Neither new kind of loss happened there.

Commits: 0d931d8d4671
