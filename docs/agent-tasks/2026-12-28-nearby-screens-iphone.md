# Nearby screens on iPhone and iPad

I worked outside Air because Stephen assigned this repo copy to Codex.

## Asked and changed

Step 2 adds the coach and player screens and a way off a silent line. All examples use madeUp: true.

- The player checks for a fresh signed reply on each new line. See "The six seconds" below.
- One scanner accepts live and nearby codes. Starting or joining a nearby room opens Bluetooth. Saved rooms show their seats. A player can remove a damaged file. Its Keychain key may remain.
- The coach shows one QR code at a time. Both sides check the digits. The screens share drawing, waiting, reasons, maps and the card with live rooms. The coach sees a lock count while waiting. The button to go on appears 30 seconds after closing.
- A verdict needs the full signed scene, notes and time limit to match the local example. Empty seats stay empty. Finish uses the last sentence as the line to read aloud. It stays on the coach's device.
- Updated About, the linked privacy page and docs/NEARBY.md.

## Checks

- Test first. The old code left broken saves listed. The timeout and page tests first failed to compile on missing interfaces. A test with two skipped devices caught a late rescan. These tests now pass. The privacy test failed before the copy changed and now passes.
- NearbyKit ran 29 tests. All 12 new tests and 10 existing tests passed. Seven existing tests failed at Keychain or player setup. The new round tests use DuckCore with keys and the line in memory. The empty round test waits for manual close, checks the button at the 30-second boundary and calls goOn.
- All 190 DuckKit tests passed. XcodeGen ran. Swift 6 compiled simulator and device objects with warnings as errors. The new UI tests typechecked. Four test markers appeared in the debug object and none in the release object.
- pnpm check stopped at a blocked tsx pipe. Typecheck, lint, art, words, facts, look, scenes, web build and size passed separately. Web tests had 1,575 passes and one skip. The repo leak scan hit a pre-existing build directory link under the Swift core.

## Still open

- The last lock can close the round before that player gives a reason.
- The sandbox blocked Keychain, Xcode simulator access and local ports for server tests and Playwright. Approval requests failed. The six-screen UI test did not run. No device or simulator checks of Bluetooth, camera distance, keyboard, VoiceOver, large text, reduced motion or widths 320, 390, 768 and 1366. No app link or install.

## The six seconds

Stephen asked me to keep early players connected and follow the new rules for saved rooms.

- Before the signed seat list, 6 quiet seconds bring up a seat check and "Look again". Only a tap skips the device for 10 seconds. With the list, even after a restart, the phone still skips a silent device for 60 seconds.
- A scan can recover from an interrupted leave or a missing key. Opening from the list explains a lost key. An open room keeps its key. Leaving a damaged room removes its key when the invite still matches. AlreadyJoined points to the saved room.
- The store uses F_FULLFSYNC on the new file before renaming it and on the folder afterward. It removes both files and syncs the folder on clear. File protection and backup exclusion stay in place.

I wrote the tests first. The old code dropped the early player and failed the recovery and error message tests. The button tests first failed to compile. With empty controls in a test copy, they failed at the seat check and the 10-second return. Automatic timeout and failed-save protection already worked. The failed-save test caught a lost key when I deliberately broke that path in the copy.

- All 13 focused tests passed. The 75-second wait used a test clock. The player then finished a round. The tests used memory keys and lines with real room files.
- The local framework lacked forgetRoom. I built the current core offline in NearbyKit's build folder. Of 36 NearbyKit tests, 29 passed. One failed at Keychain and six at player setup. Those six passed with memory keys in a separate copy.
- Swift 6 typechecked the app for the simulator and device with warnings as errors. The sandbox blocked the tsx pipe in pnpm check. Art, types, lint, facts, words, look and scenes passed separately.
- No real Keychain check passed. I did not test a power cut, Bluetooth, keyboard, reduced motion or the four screen widths on a device or simulator.


## After the agent

- The six seconds in the brief were wrong, and the agent built what the brief said. A real coach is quiet until everyone is in. "The six seconds" above is the corrected rule.
- Claude Code built the core again, and then all 36 NearbyKit tests passed with the real Keychain.
- The round with a coach and five players passed on an iPhone SE and an iPhone 17 Pro simulator, with normal and with the largest text. It took four tries. Each failure was the test: it grabbed the dot while scrolling, tapped under the main button, and did not wait for a menu.
- The messages travel in memory there. No real phone has tried Bluetooth.

Commits: 864c2312de95 6ed431a76fb9 5695b414f7d5
