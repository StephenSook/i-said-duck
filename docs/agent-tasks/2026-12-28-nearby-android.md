# Android nearby, step 1

Gradle cannot run in this sandbox. Kotlin compilation, Android lint, the real core and Bluetooth on phones remain unchecked. A closed coach app needs a new room. If damage prevents player restore, the core cannot give us a room to call `end` on. We keep the file and report the failure.

I worked outside Air because Stephen assigned this copy to Codex.

## Asked and changed

Build the offline room below the screens. Nothing visible changed. Live room files stayed untouched. Suggested commit groups follow.

- `:nearby`, settings and CI. Frame messages, queue each phone separately, restore players and gate verdicts. Test against the shared files and real core.
- `:app` build, manifest and nearby files. Package the core and JNA. Add optional Bluetooth and private storage.

## Step 2

- Use one `RoomThread`. Construct and call rooms inside `post`. Pass that thread to `BluetoothLine`. Request `nearbyPermissions(coach)`. Call `active(false)` on stop and `active(true)` on return.
- `PlayerRoom` uses `nearbyFile(context)`. Use `join(code)` or `comeBack()`. Show `PlayerView`, including `LinkState`, faults and `room.warnings`. Ask before `sameDigits` or `openAnyway`. Call `draw` on finger lift. Use `close` to keep progress and `leave` to erase it.
- `CoachDesk` gives `DeskView` and `DeskPhase`. Show one code at a time. Use `closeJoining`, `startRound`, `closeRound`, `goOn` and `nextRound`.
- Always show `ROOM_NOTICE`. Show arrows and leave times. Require `mayGiveVerdict` with full stored and signed rounds.

## Checks

Tests first. Six wiring checks failed before and passed after. The JVM tests never ran. CI sets `DUCK_CORE_LIB` for `:nearby:test`.

The sandbox denied the tsx pipe during `pnpm check`. Retry approval failed. Separate checks passed for types, lint, facts, words, look, scenes, web build, leaks and size. Vitest passed 1,540 and skipped one. No commit.

## After the agent

- It compiled, and all 17 tests passed on the first run outside the sandbox. A coach and five phones play whole rounds in memory, on the real core.
- Claude Code fixed what the strict Android build refused, and left out the processor types that the core is not built for.
- Claude Code found one fault: after a damaged saved room, leaving failed each time, so the phone could never join again. Now it can. The old key stays on the phone, and nothing uses it. A test failed first.
- Not tried on real phones yet.

Commits: 0a8a7d430657
