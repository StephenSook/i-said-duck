# iOS live room

Let one iPhone or iPad play one seat with web players. Keep solo play offline.
Outside Air because this task was assigned directly to Codex in the repo copy.

## Changes

- DuckKit reads player views and writes player messages. The shared fixtures say `madeUp: true`.
- LiveSeat waits for the room's view before sending a held lock. After a drop it checks whether the lock arrived.
- The app accepts player links by paste or system QR scan. Release says rooms are closed until `DUCK_SITE` has an HTTPS origin. Debug also accepts localhost, loopback and private IPv4 addresses.
- The socket URL contains only the room ID in its path. The device-only Keychain entry is removed on finish or close code 4004.
- The drawing stays in memory across backgrounding and reconnects. For scenes without stored routes the list offers clear straight walks. Only the reveal shows other answers.

## Checks

- Test first. The new Swift tests failed to compile against the old code because the live types were missing. A later test caught a lock lost just before disconnect. Both cases now pass.
- `swift test` in DuckKit with `--disable-sandbox` and local caches passed all 100 tests, including 9 new tests.
- XcodeGen and plist lint passed. Swift 6 type-checked the Debug app, Release app and Debug UI tests against the simulator SDK.
- With Node 24, `pnpm check` stopped at a sandbox denial for the tsx pipe. Running the facts script directly found four count mismatches between docs/facts.json and docs/JETBRAINS-LOG.md. Both are outside scope.
- Separate typecheck, lint, look, words and scenes checks passed. Vitest passed 696 tests and skipped one.

## Not checked

Xcode could not write its package caches or reach CoreSimulator. Escalation requests failed. No full app build, simulator, hardware or browser run. Layout sizes, keyboard, reduced motion, QR, Keychain, backgrounding and live traffic remain unverified on device.

Set `DUCK_INVITE` in the Debug UI test runner to a fresh local player link. Run `LiveRoomTests/testJoinLiveRoom`. It passes the link through `-joinRoom` and skips with a reason without it.

## Part 2. Fixes after the live round

The request was to find walks around walls, show dates in words, match the solo reveal and check the waiting header.
Outside Air because this follow-up came directly to Codex in the repo copy.

- "Go to" uses stored walks first. For other scenes DuckKit runs the website's search and straightens each walk. A room keeps the results off the main thread and reuses them for guesses and reconnects. Only the test reads `server/rounds/made-up.json`.
- Live text shows dates like "Jan 10, 2030 to Apr 10, 2030". The app sends the original word back.
- Both reveals now use the same map, arrow times, missing seats, goal text and VoiceOver summary. The old iOS solo map kept its setup label. Both maps now say "Nobody took this job." when someone answered but nobody reached the spot. Late arrivals, close calls and no answers have separate labels. The live verdict comes from the server.
- Kept the two header rows. Core Text measured the four labels at 338.5 points in the bundled fonts at normal size, before spacing or the duck. A 320-point screen leaves 288 points after padding. Larger text needs more room.

### Checks for part 2

- Test first. The new tests did not compile on the old code. With straight walks alone, 128 stored paths differed and seat 1 had no walk to Long gate in the first live round.
- DuckKit passed all 104 tests in Debug and Release with `swift test --disable-sandbox --build-system native --no-parallel` and local caches. The default build system could not write release debug symbols here.
- All 200 paths in the four stored rounds matched point for point. All 100 walks in the two live rounds reached the named place without crossing a wall and passed the draft checks. The fixtures say `madeUp: true`.
- The last serial Mac Release run took 21.6 ms and 21.1 ms for the live walks. An earlier concurrent run reached 130 ms for one round.
- The reveal test passed for staying put, arriving on time and arriving late. It feeds the same answers and reading through the live decoder. It also checks an uncertain verdict and an empty reveal.
- Swift 6 type-checked both app configurations and Debug UI tests against the simulator SDK.
- Node 24 `pnpm check` passed art, then the sandbox blocked the tsx pipe. Running the facts script directly found four count mismatches between `docs/facts.json` and `docs/JETBRAINS-LOG.md`, outside this task. Separate typecheck, lint, words, look and scenes checks passed. Vitest passed 696 tests and skipped one.

### Not checked in part 2

CoreSimulator was unavailable and requests for access failed. No full app build, simulator, hardware, live server replay or browser run. The four screen widths, largest text, keyboard, VoiceOver and reduced motion still need an on-screen check.

## After the agent

Claude Code committed each Codex version before changing it, then ran what the sandbox could not.

- First run: the app took a seat in a room on a local server, with four website players, the coach page and the big screen. It played the round. The pictures showed that "Go to" had one place, and that dates were not in words. Part 2 fixed both.
- Second run: a large iPhone and a small one at the largest text size, both simulators. Both played the round. The bar above the page covered 40% of the small phone, so its text now stops growing at the first accessibility size. The result said "does not match" beside a map that showed seat 1 at the spot. The page now also says who gets there, and what the coach hoped for.
- Third run: the same two rounds passed, and so did the whole solo loop on two iPhones and an iPad. All were simulators. DuckKit passed 104 tests.

- On a real iPhone: a script played seat 1 in the app twice, over home Wi-Fi, with four website players. A drag into a wall was refused with the reason. A drag past it drew an arrow. The first pictures showed a fault. The word at the spot hid the end of an arrow that stopped there, while drawing and after the reveal. The arrow now goes over the word while someone draws. After the reveal the word moves to the closest free place, with a line to its spot. The second round had the fix. Halfway through its drawing the script left the app for 12 seconds. The app joined again and the drawing was still there. DuckKit passed 105 tests.

- An outside review found two faults. The app kept trying a room that was gone. And after the app closed, a player had to scan the code again. It now says the room has closed, and offers "Return to room". The link stays in the keychain. A simulator joined a room, closed the app, came back to the same drawing, and then tried a room that does not exist.

The guess step is built but has never run in a live room, because the room server still refuses guesses.

Not checked: a person playing, VoiceOver, a real iPad in a live room, or a server that is online. No person has reviewed the agent's code.

Commits: 96aead7fdff1, e021899ddbe5, 9b2c5c7d7a3f, 74f00f098f98, 091cc20ddc8c
