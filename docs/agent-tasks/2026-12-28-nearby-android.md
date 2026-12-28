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

Commits:
