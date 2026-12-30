# A new round is ready

I worked in Codex outside Air because this task was assigned here.

Task 30b asks for one private alert when a player can draw a new arrow while away.
This covers internet and nearby rooms on both phones. Test rounds are made up (`madeUp: true`).

## Before this change

These line numbers refer to `bc7bbecc`. File names are under `apps/ios` or `apps/android`.

| Phone and room | What the code did |
| --- | --- |
| iPhone, internet | `App/Screens/LiveRoom.swift:55-57` paused the line in the background. `LiveSeat.swift:155-158` asked to disconnect. `App/RoomLine.swift:237-242` closed the socket. |
| iPhone, nearby | `App/Screens/NearbyRoom.swift:156-158` set the player inactive. `PlayerRoom.swift:109-118,183-188` closed Bluetooth. The coach also paused in `NearbyCoach.swift:46-47`. |
| Android, internet | `LiveRoom.kt:50-58,323,370-376` kept the socket with the room. `MainActivity.kt:118-121` saved work on stop. Callbacks still ran while the system allowed it. `LiveRoom.kt:408-411` passed only whether the arrows were open. |
| Android, nearby | `NearbyPages.kt:75-77` kept the line active with alerts on. `NearbyModel.kt:31-33,60-77` passed the player's open state or the coach's count. `BluetoothLine.kt:96,124-125` let an existing connection stay up but blocked a fresh start while locked. |

On iPhone, `RoomExtras.swift:49-54,97-99,125-127` offered a Live Activity with no push and marked the last update old.
`DuckWidgets.swift:14-33` displayed it. `WidgetFacts.swift:4-12` had room, count and open messages.
Android used the same three kinds of message in `ExtraRules.kt:54-79`.
`RoomAlerts.kt:67-88,101-106,124-140` used a quiet channel, tracked time away and asked only from the existing button.
Neither phone had a new drawing alert.

## What changed

- The existing room controls opt players in. No new permission, background mode, dependency or push service.
- The room records drawing IDs even on screen. A new ID while away shows "A new round is ready" and "Draw your arrow." No room words or codes go in the alert. Coaches never supply a drawing ID.
- The phone clears the prompt on return, lock, close, reveal or finish. Match alerts also have a system expiry. A reconnect keeps the same record of seen rounds.
- iPhone keeps the player's line open with the Live Activity on. Android uses the existing quiet notification. Both react to room messages without waiting for a screen redraw.
- A tap returns to the current room. After a restart the app tries to restore the saved seat. The room decides which round is still open. A nearby player may need to check the digits again.
- `docs/APP-RELEASE.md` states the limit. A paused app cannot receive a round or learn about an early close until it runs again.

## Checks in this copy

- Tests first. Both copy tests failed on the old files for the missing title. The Swift tests first lacked the new interfaces. With empty alert handling, both DuckKit tests and the nearby test failed for missing alert events. All three then passed. The tap check failed before wiring. The VoiceOver check caught an expired prompt. Both then passed.
- `swift test` with a local module cache and `--disable-sandbox` inside the workspace sandbox passed all 242 DuckKit tests. NearbyKit ran 65 tests with 7 failures. The same 7 failed using the original NearbyKit source. Six stopped at join in `RoomTests.swift:34`. `StorageTests.swift:68` reported no system Keychain access.
- The packages built for the iPhone simulator. Swift type checks passed for the app and widget. Xcode could not write its package cache for a full build.
- All 22 tests in `apps/ios/scripts/*.test.mjs` passed, including both text checks. `git diff --check` passed.
- With Node 24, `pnpm check` stopped when the sandbox blocked the local tsx pipe. Running the word and fact checks directly with `node --import tsx` passed.
- Android tests were written first but never ran. The wrapper could not lock its cache. Offline Gradle with a local cache could not open its lock socket. Approval requests for Gradle, Xcode and the repo check failed.
- No Android compile, browser run, device test or visual check. Delivery while locked, system permission denial, Bluetooth between phones and tap recovery still need real phones.

## After the agent

We ran what the agent could not, and read every line.

- The iPhone app did not build. The agent had removed `@concurrent` from the call that updates the Lock Screen. We put it back.
- When the round alert went away, the Lock Screen always said "Room open." It now returns to the newest line, for example that the arrows are open.
- On Android the alert used the quiet channel, so nobody would notice it. A new round now has its own channel that can make a sound. The offer in the app says so.
- An iPhone that comes back also checks at once whether the line is still alive.
- NearbyKit passed all 65 tests here. The Android unit tests and lint passed. `RoundAlertTest` checks the real notification and a real tap on an emulator. `NearbyRoundTest` passed on it too.
- Two reviewers found that a tap opened the join page, not the room, when the iPhone app had been closed. Only a running room stops the tap now.
- A reviewer found that a second new round could replace the first alert without a sound on Android. The emulator test failed for that and passes now.
- The iPhone tests of nearby rooms passed on two simulators, 3 of 3, before these two fixes. The app was built again after them.

Not checked yet: a locked real phone, and a round that arrives over Bluetooth while the phone is locked, and a tap on the iPhone alert after the app was closed.

Commits: e1e6d45130fd, 410905e4eb68, ef7a6559a69b
