# Live screens

## Asked

Connect the coach, five phones and the big screen to one live room. Keep practice available in one browser. Keep each arrow private until reveal and hold a step when the line cannot send it. No match data. Test inputs are made up (`madeUp: true`).

## Changed

- The coach asks the server for a ticket and gives it three seconds, including time to read the reply. A failed request opens a practice room. The coach can reload with the saved ticket. The address holds the room ID, and the coach key stays in browser storage.
- Players and the big screen choose their connection from the room ID. Live invites keep their capitals and show a QR code and a link. Practice still accepts capital letters in typed codes. Live QR codes have space for 220 px on screen and 50 mm in print.
- The room pages explain joining, retrying, closing, and connection failure. A step the wire declines stays held and is sent after the next greeting view. A send already accepted by the wire is never replayed by this queue.
- The agent wrote here that it ran outside Air. That was wrong: JetBrains Air started it from the command line, and an agent does not know that.

## Checked

- Wrote the fake-wire and typed-invite tests first. Both failed on the old code for the requested reasons, then passed. The fake wire also declined the first replay. The queue kept the lock until the following greeting and sent it once.
- With Node 24, `pnpm test` passed 686 tests with one skipped. Typecheck, lint, build, the wording check, and `git diff --check` passed.
- `pnpm check` stopped at the facts check because its runner could not open a local socket. The server suite and Playwright preview also hit sandbox socket errors before any tests ran. Playwright listed the new test. It needs `LIVE_URL` and covers seven isolated contexts, a reload, a dropped phone with a held lock, and private arrows until reveal. It checks QR size at 320, 390, 768 and 1366 px and in print. Those browser checks and camera scans are still unverified.
- Treat live rooms as local server only until a person tries them on real devices. The reconnect task previously ran the room protocol on a local server. The full screen round still needs the local `LIVE_URL` run.

## Teammate follow-up

- `web/src/net/dial.ts:27-32,86`: return `false` when `say` skips a frame because the socket is closing or closed, and propagate it through `send`. It currently returns `undefined` for both a skipped frame and a sent frame. The queue can hold a lock after the page learns of a drop today. The closing-socket window before that notice still needs this change.

## After the agent

- Raw result: `git show 15ccccda2c0b`, exactly as the agent left it.
- Claude Code started the room server on one Mac and ran the round: 12 runs in Chromium, 3 in WebKit and 3 in Firefox, all passed. Each has seven separate browsers, one reload and one dropped phone.
- Added by Claude Code: `pnpm e2e:live`, which starts the server and plays the round, also on GitHub. The judge's page and the README no longer say that the pages do not use the room.
- Changed by Claude Code after the full browser run: a link with a broken room name says again that no room is open there, and our preview server says without an error that it has no live rooms.
- Not checked: real phones, a camera on the QR codes, a server that is online.
- No person has reviewed it.

Commits: 15ccccda2c0b
