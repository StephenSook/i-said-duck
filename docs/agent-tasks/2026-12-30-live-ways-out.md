# Live rooms after a closed tab

I worked in Codex outside Air because Stephen assigned this copy to Codex.

Stephen asked for the smallest website fixes for reader reports 1, 2, 3, 7, 8, 10, 11 and 12. I checked all eight in the original code. Each had a path that could stop someone.

## What changed

- **1 and 2.** The old coach and seat keys stayed in one tab (`Coach.tsx` lines 49-81, `local/link.ts` lines 75-85). The browser now keeps the newest unfinished live coach ticket and separate player and screen keys by room and invite. Each expires after 24 hours. Opening the coach page offers a choice before starting another room. Closing the room or finishing the last line clears the saved coach ticket when the page gets that reply. Blocked storage falls back to the tab. The ticket checks the live season from `roomKind.ts` line 4 and carries no round source or habit list. Privacy explains the retention. The timer has a row in `corner.test.ts`.
- **3.** The old parser dropped the page name (`local/ticket.ts` lines 20-29). The big screen now rejects pasted player links before joining. The player page checks screen links too.
- **7.** The server accepts another pick before the first send (`server/src/rules.ts` lines 75-82). The coach can change the habit using choices from this tab's lobby.
- **8 and 10.** The old button advanced the room immediately (`Coach.tsx` line 182). A live rewrite now stays on the reveal until submission. "Go back" leaves it intact. A waiting send locks the sentence and goals. "Edit the words" removes it from the queue.
- **11.** The drawing cleared before the player knew what happened (`Play.tsx` lines 57-60). The page now checks for an unfinished drawing, explains the other tab's lock and shows the accepted arrow before asking why.
- **12.** The default room habit was missing from both map collections (`habits/data.ts` lines 18-25, `habits/join.ts` line 50). The card offers "Browse other habits" when the current map lacks that habit.

## Checks

- I wrote tests first. On the old code, 9 focused tests failed and 83 passed. The habit button test also failed before the coach change. After the fixes, all 96 focused tests passed.
- The final `pnpm test` passed 2,092 tests and 41 script tests. One optional browser test was skipped. Type checks, lint, build and the diff whitespace check passed. Both privacy variants passed the 310-word limit.
- The size check measured 138,581 bytes before the first button. That is below the requested 140,000 bytes. No limit changed. Facts, words, look, scenes, test routes and the repository and build leak scans passed when run directly with Node and the tsx loader.
- `pnpm check` stopped at the facts step. The sandbox denied the tsx process its local pipe. It also blocked local listeners for the server tests and Wrangler. Automatic approval review rejected all three requests with "approval request failed" and gave no further reason.
- Playwright listed all five new live tests. They did not run. I could not verify the public site, tab recovery in a real browser, keyboard use, reduced motion or layouts at 320, 390, 768 and 1366 pixels. No browser or server was left running.

## Limits

- The server sends habit choices and seat occupancy only in the lobby (`server/src/view.ts` lines 18-22 and 33-43). A fresh tab opened during writing can continue but lacks the picker. Late joins can leave the seat list stale. The server does not send coach presence.
- Typed codes have no page name. Checking their role before confirmation and replacing a lost key require server work (`server/src/room.ts` lines 278-306, `web/src/net/dial.ts` lines 83-86).
- Advancing and sending are separate server actions (`server/src/rules.ts` lines 84-87 and 134-143). A disconnect between them can leave the room on the writing step. Check the draft and send it again.

## After the agent
- We ran what its sandbox could not: `pnpm check`, all live room tests with the five new ones, and five page tests at phone size.
- One older test failed. It read a heading before the last line had arrived, so the test was wrong and not the page. It now waits for the heading to change, and passed four times in a row.

**Not checked:** a real phone. No person has reviewed the code.

Commits: 797221457364, 380edba5f590
