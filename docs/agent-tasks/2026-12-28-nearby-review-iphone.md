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

## After the agent

- Claude Code ran what the sandbox could not. NearbyKit passes 46 of 46 with the real Keychain, and DuckKit passed 190 of 190. The build and the round with a coach and five players pass on an iPhone SE and an iPhone 17 Pro simulator, at normal and at the largest text size, twice in a row. The messages travel in memory there.
- The round found two more faults in the app. A scroll that started beside the map was read as a new arrow and wiped "Stay here". And the page was drawn again every second, so an open menu could lose the tap. The second has a test that failed first. The first is covered only by the round.
- A save that cannot be read now shows what came and never waits. That has a test.
- The test itself was also wrong a few times: it swiped on the scroll bar and gave up too early on a long page.
- `apps/ios/scripts/test-room-keys.sh` passes on the new code. The old code fails it on a Mac too, but because macOS deletes one item at a time. So it shows that the fix works, not how the fault looked on an iPhone.
- Greptile and Codex found one more on the pull request: after a stalled line the coach dropped a phone that never noticed. iOS cannot end one line, so the coach's device takes the room off the air for a moment and every phone looks for it again. A security review then said that one phone could use that to disturb everybody. So it now needs a phone that has said something, and happens at most every 30 seconds. No test covers this, because it needs real Bluetooth.
- The simulator build for Intel failed on GitHub, because the Rust core is built for Apple chips only. The project now says so.
- Not checked: VoiceOver, and Bluetooth between real phones.

Commits: 420a60b1e5b8, e602de4a5fbe, 5b0ca1ae7c34, 7f54419b90d8, 2c2428f1d209, 3038b97c5951, cba41462bd6f, f6864a9b76b0
