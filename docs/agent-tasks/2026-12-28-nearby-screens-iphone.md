# Nearby screens on iPhone and iPad

I worked outside Air because Stephen assigned this repo copy to Codex.

## Asked and changed

Step 2 adds the coach and player screens and a way off a silent line. All examples use madeUp: true.

- The player looks for a fresh reply the core accepted. After 6 seconds without one, it drops the device and skips it for 60 seconds. Saved digits do not stop the timer.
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

- The core first replies when the coach taps "Everyone is in". The first phones can time out while others scan. A signed reply at join needs a core change. The test connects all five together. The last lock can also close the round before that player gives a reason.
- The sandbox blocked Keychain, Xcode simulator access and local ports for server tests and Playwright. Approval requests failed. The six-screen UI test did not run. No device or simulator checks of Bluetooth, camera distance, keyboard, VoiceOver, large text, reduced motion or widths 320, 390, 768 and 1366. No app link or install.

Commits:
