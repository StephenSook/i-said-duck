# Android live room

Asked to let one Android player join the website's room and keep solo play offline. Codex worked outside Air because this task came through a separate Android working copy. The shared samples say `madeUp: true`.

## Changes

- Added player messages, invite checks and a room connection with a fake clock and line for tests. A lock waits for the first view on return. The phone checks the round and whether the room already has the arrow.
- Added "Join a room" and "Return to room". The player sees the connection, draws, picks a word and sees the answers together at the reveal. The last page shows the room's line.
- The live map IDs have no routes in the bundled place list. For those rounds, the list offers direct walks clear of walls. The player can also draw by hand.
- Pinned OkHttp 4.12.0. Private preferences keep one seat, including the draft. Backups exclude them. A finished or closed room clears the save.
- The Gradle property `roomSite` takes an HTTPS origin. Its empty default keeps release rooms closed. Debug also accepts localhost, loopback and private IPv4 links. Android 17 local network access is debug only. QR links still open in the browser.

## Checks

- Test first. The old manifest failed the new permission test. The message and clock tests could not compile before the live types existed. A later test caught a missing warning when the round changed offline. All 67 room tests then passed with cached Kotlin 2.5.0 and JUnit on JDK 21.
- Compiled the Android Kotlin sources and new tests directly with the cached Compose compiler, SDK and temporary stand-ins for R and BuildConfig. Both SeatSaveTest checks passed on the JVM. They checked the request and save format.
- Gradle could not open its cache lock. The sandbox blocked the tsx pipe in `pnpm check`. Both requests to run outside the sandbox were rejected. The art check passed. Separate type, lint, design and scene checks passed. Vitest reported 696 passes and one skip.
- Running the facts check separately found four count mismatches between docs/facts.json and docs/JETBRAINS-LOG.md. Both files are unchanged.
- No Gradle build, Android lint, Robolectric run, browser run or device run. Rotation, process loss, screen sizes, keyboard, reduced motion and the live handshake remain unchecked on a phone.

## Device check

From apps/android, give ROOM_INVITE a fresh full player link from a local room reachable by the phone. The test skips with a reason without the argument.

```sh
./gradlew connectedDebugAndroidTest \
  -Pandroid.testInstrumentationRunnerArguments.class=com.stephensookra.isaidduck.LiveRoomTest \
  "-Pandroid.testInstrumentationRunnerArguments.roomInvite=$ROOM_INVITE"
```

Left uncommitted for review.
