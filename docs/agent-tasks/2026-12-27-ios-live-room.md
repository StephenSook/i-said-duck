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
