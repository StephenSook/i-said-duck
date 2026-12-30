# New seat codes on the web

I worked outside Air because this task was assigned to Codex in a local copy.

## Task

Prepare the web screens for issue 134. Leave the server and shared contract to the teammate. All room examples use `madeUp: true`.

## Changes

- Joined seats have "New code" when the live view includes seats. The question starts on "Keep it". The reply supplies the new invite and QR.
- The coach can see late joins and reopen seats while writing, waiting or reviewing a round. Older replies keep the existing choices after the lobby.
- The first writing view can supply "Change habit". The existing draft stays with its round and habit.
- A seat change cannot wait in the offline queue. The coach ticket keeps its original expiry. Habit choices stay out of storage. The browser privacy text still fits.
- A fresh invite already wins over an old key on the same phone. I tested that path and left it unchanged.

## Checks

- Test first. On the old code the lobby lacked the button and two presses sent two messages. Both tests now pass. Another test caught an old invite returning to storage after a rejoin. That passes too.
- `pnpm test` passed with 2,128 Vitest tests passing, one skipped and 55 Node tests passing. Screen tests use fake replies.
- Type checks, lint, build, release, art, facts, words, look, test routes, scenes, leak scan and `git diff --check` passed separately. I ran the TypeScript check scripts with `node --import tsx` where needed.
- Measured compressed bytes before and after with the same size script. First button 139,701 to 139,702. Drawing 19,712 to 19,712.

## Limits

- The current parser accepted a lobby and an older writing reply. It rejected writing with either new field. Rebuild the web app with issue 134 before testing live. I did not check key revocation or locked arrow retention on the server.
- The sandbox blocked the local pipe in `pnpm check` and the preview port in `E2E_PORT=4391 pnpm e2e --workers=2 --reporter=line new-seat.spec.ts`. Approval requests failed. The separate server suite did not run.
- Playwright listed six cases but ran none. Keyboard focus, reduced motion, widths of 320, 390, 768 and 1366 pixels, and same-tab reentry still need browser checks.

## After the agent

We read the whole change, ran the browser tests that it could not run, and changed two things.

- A code of 45 letters stood under every seat. Nobody types that, and two older live room tests forbid it. The QR code and the Open button stay.
- Its own test pressed one button twice in less than 400 ms, which counts as one press here. The test now waits like a person.

Then the new tests passed on a laptop and a phone size, and the outage tests passed with a live room.

This stays unmerged until the server part of issue 134 is there. The first page already gets the seats today, so the button would show there and be refused.

Commits: fdcd20c92f60, e7053210636b, e303c33642ef

The review on GitHub found one more. When the connection dropped with the question open, the question closed and the keyboard focus was lost. It now goes to the seat list. The new test failed on the old code. Commit: 9f7013316c48, c0f4e069196b
