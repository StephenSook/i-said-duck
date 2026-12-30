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

Commits: 797221457364, 380edba5f590, f4063d571b0f, 324b2c400e30, 12dc4f93dcc7, dc915950db0b

## After a second reading

I worked outside Air because Stephen assigned this copy to Codex.

Stephen asked me to check PR 132 and fix the website side of reports 1 to 8. I checked all eight in the original code. Each path existed. These changes replace the earlier rules for the coach ticket and habit choices.

- **6 first.** `Coach.tsx` lines 152-157 kept the whole lobby list. It included the fields in `contracts/src/types.ts` lines 13-24. The list now lives only in React. Opening the site clears old lists. Reloading can remove "Change habit".
- **1 and 7.** `roomKind.ts` line 4 gave every live ticket the same season. `link.ts` lines 53-60 and 86-91 and `Coach.tsx` lines 51-61 accepted old tab keys. The site now checks the visit kind for offers and direct returns. Unknown visits get no offer. Switching visits clears the other kind's coach, seat and screen entries. The site keeps neither the judge code nor its fingerprint. Each key and its copies share the original 24-hour limit. Untimed entries go. Privacy describes the change.
- **2.** `Coach.tsx` lines 158-170 and `SeatCodes.tsx` lines 23-44 treated missing information as an open seat. The ticket keeps joined seat numbers 1 to 5. An unknown seat says "May be taken" and hides its invite until "Show it anyway".
- **3.** `Coach.tsx` lines 104-109 cleared the ticket before `SaveSession.tsx` lines 79-88 got the reply. The finished room now opens again. Saving removes the ticket only after reading the delete key back. A new room replaces it.
- **4, 5 and 8.** `Coach.tsx` lines 148-149 and 204-247 lost the draft's source reveal on reload. The tab now checks both the source and the last distinct wording's round before restoring the draft and goals. When another tab changes the habit or round under an open form, sending waits for "I checked it". Reconnecting drops queued words for a changed habit.

### Checks

I wrote tests first. The old lobby test run found a team in storage. Other failures included untimed tab keys, exposed invites and missing recovery helpers. A reconnect test sent the old words once before the fix. The new tests passed after the changes. The lobby check reads every entry in both stores. The tests use made-up fixtures (`madeUp: true`) with the existing match-mode simulation.

`pnpm test` passed 2,115 Vitest tests and 41 script tests. One test skipped. Types, lint, build and `git diff --check` passed. Both privacy variants fit 310 words. The build measured 139,625 bytes before the first button and 19,788 bytes for drawing. No limits changed.

`pnpm check` passed releases and art. The sandbox blocked the tsx pipe at facts. Facts, words, look, test routes, scenes, size and leak scans passed with `node --import tsx`. Playwright listed 22 cases in the two live files. I did not run live rooms or the server suite. Automatic approval review rejected the check and browser retries with "approval request failed".

### Limits

- **4.** A tab can send before it learns about the change. The server must give each pick a distinct revision and check it on seal (`server/src/rules.ts` lines 31-32 and 70-85).
- **5.** A writing view can still trigger a pending seal in another tab (`local/link.ts` original lines 169-174). The server needs one advance-and-seal operation or a reply tied to the requesting tab.
- The server sends seat status only in the lobby. A new tab without the reveal can show the finished line and save controls, but lacks the earlier answers. The browser must allow storage for recovery. I did not check the four widths, keyboard or reduced motion in a browser.

## After a third reading

I worked outside Air because Stephen assigned this copy to Codex.

Stephen asked me to check eight findings and fix the website side. I traced each path in the web code. The practice record covers finding 8.

- **1.** The old page could take a seat and then refuse to keep its key. The coach, player and screen now retry an unknown visit before opening or joining. The retry waits up to 1.5 seconds. If it fails, the room still opens. This tab keeps the key for a reload at the room's address. A later check cannot turn it into a shared key.
- **2.** A missing address hid and erased judge tickets. It now hides them. Opening an ordinary room leaves the hidden ticket intact. A confirmed judge link or the server's redirect on leaving clears the other visit's keys. Failed departures offer another try. All return keys still expire after 24 hours.
- **3.** No shared ticket migration. Older rooms lose their way back once, except where this tab's seat key and invite match a dated copy still within its original 24 hours.
- **4.** Closing a match room removed the only copy of a delete key when storage failed. The open page now keeps that key by room until deletion. Closing or reloading the page still loses an unsaved key.
- **6.** Privacy limits the 24 hours to links, seat numbers and keys saved to rejoin. Drafts, arrows and rounds stay in the tab. Saving a delete key still retires the stored coach ticket after a successful read back. It leaves the open connection alone.
- **7.** The coach's own advance now identifies the rewrite that requested it. The writing page skips the warning for that change. An open draft in a second tab still needs review.

### Checks

I wrote the tests first. The first run had 11 failures and 159 passes. Further tests failed on an old seat, a lost writing reply and a second room during an outage. All 173 focused tests then passed. The fixtures are made up (`madeUp: true`).

`pnpm test` passed 2,125 Vitest tests and 41 script tests with one Vitest skip. Types, lint, build and the whitespace check passed. Both privacy versions fit 310 words. The build measured 139,645 bytes before the first button and 19,785 bytes for drawing. No limits changed.

`pnpm check` passed releases and art. The sandbox blocked the local tsx pipe at facts. Automatic approval review rejected the retry with "approval request failed". Facts, words, look, test routes, scenes, size and both leak scans passed separately with `node --import tsx`.

### Still open

- **5.** The two races in the previous section still need server changes. A tab can send before seeing a new habit. Two simultaneous rewrites still share the same advance reply.
- Playwright listed the retry and delayed rewrite cases. I did not run browsers or the server suite. The live redirect, reloads, keyboard, reduced motion and layouts at 320, 390, 768 and 1366 pixels remain unchecked. I did not verify the host's history policy. I left the changes uncommitted.

### After the agent

We read the change in full and ran the live room tests. All 27 passed.
