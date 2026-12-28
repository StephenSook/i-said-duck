# Nearby review on iPhone

I worked outside Air because Stephen assigned this repo copy to Codex.

## Asked and changed

Fix A-F and 1-5 on iPhone only. All examples use madeUp: true.

- Ask before locking. Save the reason before sending the lock. Players can skip or return to the drawing.
- Show checked digits again, name missing seats and warn once about a reused code. Wait for a connected phone's key before starting.
- Drop only the stalled line after 10 seconds or over four full messages, including space for their length headers.
- Forget only live accounts. Reopen failed saves. Remove bad invites by checked file ID. Keep files on storage or key errors.
- Use the core's saved shown flag for empty answers. Explain unopened goals. Ask to share only a locked arrow.

## Test first

Old code failed A, D, E, F overflow and 2-4. For B, C, F timeout and 5, missing interfaces blocked compilation. Temporary controls matching the old behavior made the assertions fail. For 1, the old deletion lost the nearby key in memory. All these checks now pass.

## Checks and limits

- NearbyKit passed 37 of 44. One Keychain check and six player setups failed. All six passed separately with memory keys. Seat 5 gave "somebody" and "I chose this". Line tests used a test clock.
- DuckKit passed 190 of 190. App and UI test typechecked for device and simulator.
- pnpm check stopped at a blocked tsx pipe. Approval failed. Art, types, lint, facts, words, look and scenes passed separately.
- No real Keychain, simulator UI, Bluetooth, keyboard, reduced motion or width checks at 320, 390, 768 or 1366. Run `bash apps/ios/scripts/test-room-keys.sh` on Mac.
