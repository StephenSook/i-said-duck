# New seat codes on the web

I worked outside Air because this task was assigned to Codex in a local copy.

## Task

Match the website to the room's new seat code messages. Test a phone change in seat 2 against the local room server. All examples use `madeUp: true`.

## Changes

- The coach asks for one seat. Only the matching private reply on that room's line changes the code. A view cannot end the wait.
- The button says "Waiting for code" until the reply. After a drop, reconnect and press again. The site never sends the request again on its own.
- The QR, Open link and code to read aloud use the same replacement. The ticket keeps its expiry. Only replacements show the long spoken code in a live room.
- A blank lobby code uses an unused replacement saved here. Without one, the coach gets "New code" and no broken invite.
- Writing uses the seat numbers and shows "Change habit" when the room sends choices. An older writing view still works. Waiting and reveal use the last list and say "Joined before" or "May be taken".
- The live test uses a separate browser for the old phone so its saved key cannot answer the old invite test.

## Checks on the merged room code

- Test first. Five Vitest checks failed on the draft. They caught a second send, a stuck wait, incorrect seat numbers, a dead invite and missing later controls. A separate check failed on the one-habit example before the fix.
- All 61 tests in the three edited Vitest files passed. They include parsed messages and rendered invites in the lobby, writing, waiting and reveal.
- `pnpm check` stopped at the sandbox's denial of the local tsx pipe. Release and art checks passed before it stopped. The separate server test workers could not bind to localhost.
- `pnpm test` passed with 2,165 Vitest tests and 56 Node tests. One Vitest test was skipped. Type checks, lint, test routes, facts, words, look, scenes, leak scan and `git diff --check` passed separately. I used `node --import tsx` for scripts that required it.
- `pnpm build` passed. I measured 139,725 compressed bytes before the first button and 19,741 for drawing with `scripts/check_size.ts`. Neither limit changed.

## Not checked

- I tried only `new-seat.spec.ts` and `new-seat-live.spec.ts` with `E2E_PORT=4710`, using `LIVE=1` and the laptop project for the latter. The sandbox blocked the local servers. Approval requests failed. Playwright listed six simulated cases and one live case. None ran.
- Live phone removal, rejection of the old invite, joining with the new invite, closing and reopening the browser, keyboard focus, reduced motion and widths of 320, 390, 768 and 1366 pixels still need browser checks. No deployment or real phone test.

## After the agent, on the merged room code

We read the whole change and ran what the sandbox had blocked.

- `pnpm check` and `pnpm build` passed.
- The live test passed on the local room server. Seat 2 joined, the coach made a new code, the first phone was sent out, the old code was refused and the new one worked.
- The outage tests passed with a live room. The new seat, states, kept room, coach and recovery tests passed at three screen sizes, 126 in all.

A second reader found that the page took any news from the room as the answer to the coach's own message. If a player joined while a habit change was on its way, the send button came back too early. The page now waits for the habit it asked for, or for the room to have the sentence. Three new tests failed before the fix. All 488 tests in `web/src/local` pass after it.

GitHub found one more. An older live test still said that a coach who comes back cannot change the habit and does not know who is in. The room now says both, so the test says it too. It keeps the old check for a round that is already on. We had not run that test before the first push. Now all 35 live tests and 141 room tests pass here.

The code of 45 letters was back under a new invite. We took it out again.

A second reader, Codex, then read the whole change. After the lobby and the writing page the room does not say who joins, and a used code still looked good after a reload. The page now says "May be taken" there. The code stays in sight while the coach who made it has the page open.

The review on GitHub found that a browser with full storage put the old, dead code back on the page. The open page now keeps the new one, and saves it when the browser lets it. The new test failed first.

Known and left as it is:

- Our Rust reader does not know the two new fields of the writing page. No app reads these messages with it. The fix needs new Android files, built on Linux, so it gets its own change.
- Two coach pages open at once can still cross. One can send a sentence while the other changes the habit. That was so before this change, and it is part of issue 134.
- If the room never answers a request but the line stays good, the button stays off until a reload.

Not checked: two real phones in one online room with this code.

Commits: d5f01d75f90d, ff6cf102fc7c, 32ea65d52f09, 8d9373b6b899, 876698ef879c

## Earlier draft review

We read the whole change, ran the browser tests that it could not run, and changed two things.

- A code of 45 letters stood under every seat. Nobody types that, and two older live room tests forbid it. The QR code and the Open button stay.
- Its own test pressed one button twice in less than 400 ms, which counts as one press here. The test now waits like a person.

Then the new tests passed on a laptop and a phone size, and the outage tests passed with a live room.

The draft waited for the server part of issue 134. The changes above use that contract.

Commits: fdcd20c92f60, e7053210636b, e303c33642ef

The review on GitHub found one more. When the connection dropped with the question open, the question closed and the keyboard focus was lost. It now goes to the seat list. The new test failed on the old code. Commit: 9f7013316c48, c0f4e069196b
