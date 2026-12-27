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

## Part 2. Local rooms, walks, dates and the reveal

Asked to fix the debug lint failure, check the merged release manifest, offer walks around walls and match solo dates and reveals. This follow-up came through the same separate Android working copy outside Air.

- Only the debug XML exempts its base setting from `InsecureBaseConfiguration`. Android cannot list local IP ranges there. The invite reader limits HTTP to local addresses. Gradle's `check` now includes `:app:checkReleaseRoomNetwork` on the merged release manifest.
- "Go to" uses stored walks when they start at the seat. Otherwise the phone finds and straightens walks like the website. It keeps the result per scene and seat for the session. The work runs off the main thread. Only tests read the server sample marked `madeUp: true`.
- Live text uses the solo date format. The phone keeps the original words for replies.
- In this copy both Android maps still said "They set up here". Both now use the same reveal map, spoken description and results. The live room supplies its own reading. "Nobody answered", "Nobody took this job." and "Entry comes first" describe different outcomes. Missing seats stay empty.

### Checks for part 2

- Test first. The new date and debug XML checks failed on the old code. The walk and reveal tests first failed to compile without the new functions. Running the walk tests with the old direct-walk filter in a temporary helper failed both. Seat 1 could pick only Low corner in the first live sample. A fuller reveal test caught a difference for an on-time arrival before the fix.
- All 72 room tests passed directly with cached Kotlin 2.5.0 and JUnit on JDK 21. All 200 walks across four solo rounds matched the stored points. All 100 walks across both live rounds connected the right endpoints without crossing walls. The same answers gave the same reveal for a stay, a clear and a late arrival.
- Standalone Android SDK lint with warnings as errors flagged the old XML and passed the new XML for that rule. The release assertions accepted the main source manifest and rejected three altered copies with HTTP enabled, a network config or local network permission.
- Compiled the room and Android app separately, including the shared and local app tests, with the cached Compose compiler, SDK and temporary R and BuildConfig stand-ins. Both SeatSaveTest checks passed. Added screen checks for a detour, dates and the coach's goals.
- The sandbox blocked Gradle's cache lock and a temporary cache still needed a socket. It blocked the tsx pipe in `pnpm check` and the preview server on port 4391. Requests to run outside the sandbox were rejected. No full Gradle check, merged release manifest run, Robolectric, browser or phone run. Screen widths 320, 390, 768 and 1366, keyboard, reduced motion and a real Android round remain unchecked.
- Art, type, ESLint, wording, design, scene and web build checks passed. Vitest reported 696 passes and one skip. The separate facts check still found four count mismatches between docs/facts.json and docs/JETBRAINS-LOG.md. Both files remain unchanged.

## Part 3. Guess a teammate's move

Asked to add the website's private guess and keep the room bar short at double text size. Codex worked outside Air in the separate Android copy requested for this task.

- Draw uses the teammate's dot, the same drawing checks and the cached walks. Players can draw, pick a place, stay or skip. Nobody else's answer appears before the reveal.
- The room confirms the guess before the page says it is kept. Only that round's reveal gets the dashed line or stay ring. The guess stays out of scores and the private save. After a restart, the phone can show it again only if the room sends it back.
- The bar fits two lines or fewer. Only its label shrinks to fit.

### Checks for part 3

- Test first. On the old code, two new room tests failed because Skip could replace a confirmed guess. Four new Robolectric tests failed on the missing step, skip flow, confirmation and large bar. Two later tests caught an empty path and a false warning when Skip met the reveal.
- All 76 room tests passed. All 18 selected app checks passed, including SessionTest and JoinTest on API 26 and 36 and two SeatSaveTest checks. The tests used messages marked `madeUp: true`. They covered duplicate actions, reconnects, a new session, privacy and the reveal.
- At 320 by 640 dp and font scale 2.0 the bar fit without clipping within 160 dp. Tests picked a walk at 390 dp, used Enter on a focused Skip button at 768 dp and checked pixels on overlapping paths after a drag at 1366 dp. All seven SessionTest cases also passed on API 36 with Compose motion scale set to zero in a temporary test rule.
- Ran Kotlin 2.5.0 and JUnit directly on JDK 21 with cached libraries. Robolectric used a temporary SDK resource package, test manifest and debug BuildConfig. No Gradle build, Android lint, physical phone or real process kill.
- The sandbox blocked the Gradle cache lock, the `pnpm check` pipe, server test workers and the browser preview on port 4391. Automatic approval rejected the requests to run outside it. Art, types, ESLint, wording, design, scenes, web build, leak and size checks passed. Vitest reported 696 passes and one skip. The four facts and JetBrains log mismatches from part 2 remain.
- No live round. This copy's `server/src/rules.ts` refuses both guess actions. The server is outside this task.

## After the agent

Claude Code committed each Codex version before changing it, then ran what the sandbox could not.

- First version: the build stopped on a lint rule about plain HTTP in the debug app, and "Go to" had one place. Part 2 fixed both.
- Second version: the full Gradle check passed. On an Android emulator the app took a seat in a room on a local server, with four website players, the coach page and the big screen. It played the round to the reveal. The result now also says who gets there, and what the coach hoped for.
- Third version: the full Gradle check passed with 135 tests, none skipped.

The guess step has never run in a live room, because the room server still refuses guesses.

Not checked: a real Android phone in a live room, a live round at the largest text size, a person playing, TalkBack, or a server that is online. No person has reviewed the agent's code.

Commits: fd21280cfc0b, f60d5f2c310c, 391e2c9b4781, 680cbe8e4759

## On a real phone

Claude Code wrote `LiveRoomTest.playsARoundThroughALostLine` and ran it on a Pixel 10 with Android 17, by cable, against the room server on the same computer. A script played the coach and the other four seats. No person played.

- The phone joined, drew, lost its page and got the drawing back, lost the line, locked while offline, sent the arrow when the line came back, gave a word, saw all five arrows, opened the table and got the last line. It passed at normal text size and again at double size.
- The other phone tests passed on the same phone: 15 in that run, where the two room tests skip without a link.
- The first pictures showed the "They set up here" label under the player's own arrow after the lock. Now the label makes room there. On the drawing pad it still stays put, so it never moves under a finger.
- A Samsung Galaxy A16 with Android 16 passed the same round. Then both phones played seats 1 and 2 of one room, first by cable and then over home Wi-Fi. Each lost its line and came back on its own.
- Drawing speed, release build, four drags of 1.5 seconds each. The Pixel took 11 ms for a middle frame and missed none. The A16 took 22 ms and missed its 90 Hz deadline on all 92 frames. That is not smooth yet.
- Not checked: mobile data, and a person playing by hand.
