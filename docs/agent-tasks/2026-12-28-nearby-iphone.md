# Nearby rooms on iPhone and iPad

**Blocked.** DuckCore could not use the Mac Keychain in this sandbox. Seven tests failed at player setup. I left the core and its key tools unchanged.

I worked outside Air because Stephen assigned this repo copy to Codex.

## Asked and changed

Build the room under the screens. NearbyKit adds seat codes, Bluetooth, a line in memory, room controls and saved invites. Each room and seat has its own file outside backups. Examples use `madeUp: true`. No screens or live room files changed.

## Step 2

- Use `PlayerRoom()` and `try CoachDesk()` on the main actor. Observe `state` (`PlayerState` or `DeskState`). Show `nearbyNotice`, `radio.message`, `fault` and all player warnings.
- Show one of `codes` at a time. Call `join` or use `PlayerRoom.savedRooms()` and `comeBack`. Ask before `sameDigits` and `openAnyway`. Show `missing` first. Call `draw` on finger lift, then `lock` and `reason`.
- Call `closeJoining`, then `startRound` with a fresh ID each round. Use `closeRound` and `goOn` for missing answers. Show arrows and leave times. Require `allowsVerdict(stored:signed:)` with the full signed `roundJson` for a verdict.
- Call `setActive(false)` in the background and `setActive(true)` on return. Use `leave` or `end` to finish. A closed coach app needs a new room.

## Checks

Tests failed first on missing types, then caught two queue faults. Ten passed, including shared wire samples, verdicts, duplicate seats and storage. Device and simulator packages compiled with warnings as errors. XcodeGen, typecheck and lint passed.

Unverified: full rounds, recovery, key removal, failed-save sends and physical Bluetooth. Sandbox blocks stopped Xcode package resolution and the `pnpm check` pipe.

## After the agent

- All 17 tests passed outside the sandbox, where the Keychain works. That includes whole rounds, coming back and leaving.
- Not tried on real phones yet.

Commits: 01789070ae9e
