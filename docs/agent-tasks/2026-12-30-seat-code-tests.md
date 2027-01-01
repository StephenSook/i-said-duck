# Three missing seat-code tests

Date: 2026-12-30

## What changed

- Added a test where the coach's new-code reply is lost before it can arrive. After the coach reconnects, it asks for the same seat again. The test checks that the lost code, original code and old key do not work, and that the newest code opens seat 3.
- Added a test that removes the seat codes from a saved room to make the older saved shape. Seat 3 already has a locked arrow and reason. After reload, new code and another restart, the test checks that both are still counted, the old code and key do not work, the new code opens seat 3, and the coach view does not show the arrow or reason before reveal.
- Added a plain-disconnect test. The writing page still lists seat 3 after reload, and the player returns with the saved key.

## Checks

- For the lost-reply test, I changed `server/src/room.ts:257` from `const code = secret()` to `const code = keys.seats[seat].code ?? secret()`. The red run printed `AssertionError: expected '<generated code>' not to be '<same generated code>' // Object.is equality` at `server/test/new-code.test.ts:97`. I restored the line.
- For the old-save test, I changed the save at `server/src/room.ts:258` to save empty `answers` and `reasons` arrays. The red run printed `lockedCount: 0` and `reasonCount: 0` where both were expected to be 1, at `server/test/new-code.test.ts:178`. I restored the line.
- For the disconnect test, I changed `server/src/room.ts:272` so `webSocketClose` saved the disconnected seat as not joined. The red run printed `expected [ 1, 2, 4, 5 ] to include 3` at `server/test/new-code.test.ts:321`. I restored the line.
- `pnpm --dir server exec vitest run test/new-code.test.ts` exited 0 and printed 1 file passed, 22 tests passed.
- `pnpm --dir server test` exited 0 and printed 15 files passed, 240 tests passed. It also printed an uncaught `Error: storage` stack from `server/test/sessions.test.ts:251`, through `Room.empty` in `server/src/room.ts:133` and `server/src/room.ts:166`.
- `pnpm check` exited 0. Its summary reported 165 files and 2,168 tests with 1 skipped, and 56 iOS script tests passed.
- `git diff -- server/src` was empty after restoring the mutations.

## What was not checked

- I did not open a browser, join a deployed room, or test a real phone.

## After the agent

We read the three tests. Each one checks what the task asked, and the room code is unchanged. The room was right in all three cases. The storage error in the output comes from an older test that makes the storage fail on purpose.

Commits: b95667d5b57f
