# Android nearby screens, step 2

I worked outside Air because Stephen assigned this copy to Codex.

## Asked and changed

Add the coach and player screens for a room with no internet. Leave a device that sends nothing signed within 6 seconds. Skip it for 60 seconds.

- The room checks the core's response on each new line. Android keeps looking during the skip.
- The coach shows one seat code at a time. Players scan or paste, check digits and draw. Both sides reuse the live map and results. Empty seats keep their status.
- The coach can change the words or read the last sentence aloud. The last line stays on the coach's device.
- The app asks for access when needed. Players can reopen or erase the saved room. Updated privacy text and NEARBY.md.

The coach first signs on "Everyone is in". I chose to keep a dropped seat for 75 seconds during joining. This lets earlier players come back. If someone left for good, wait for the count to fall before closing joining. Otherwise the coach may need a new room.

## Checks

Tests first. Ten of 11 source checks failed before the change. All 11 passed after. Manifest and example shape checks passed. I read the Kotlin twice.

Gradle cannot run in this sandbox. Compilation, Android lint, real-core tests and the six-screen round test remain unchecked. No device, mixed-phone, scan distance, rotation or TalkBack check ran.

The sandbox blocked the tsx pipe in `pnpm check` and local sockets in the server tests. Both approval requests failed. Separate type, lint, words, facts, look, scenes, web build, leak and size checks passed. Vitest passed 1,575 tests and skipped one.


## After the agent

- The 6 seconds in the brief were wrong. A real coach is quiet until everyone is in, so early players were dropped again and again. Now only a phone with the signed list leaves by itself. The others get a question and a button. The 75 second hold above is gone.
- The core got new rules on the same day. A room that was half left can be joined again, a lost key says so, and the folder is synced after each save.
- One screen test passed alone and failed with the others: Android's library kept the app object of an earlier test. The model now gets its app directly.
- Run on a Mac after that: all unit tests, lint and the debug and release builds passed. The round with a coach and five players passed on an Android 17 emulator, with the messages in memory. No real phone has tried Bluetooth.

Commits: 47ffb8b21072 7566c8915d66
