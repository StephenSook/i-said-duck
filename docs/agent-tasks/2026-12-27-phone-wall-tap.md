# Keep the arrow after a tap behind a wall

Commits: 8e65f645885f

I worked outside Air because the task asked for changes in this local copy.

## Request and change

Keep the drawn arrow, chosen place or "Stay here" when a tap away from the dot hits a wall. Show the existing wall message. DuckKit and Android's room code now keep the path. The next clear tap, drag or choice clears the message. A drag from the dot still starts fresh.

## Checks

- I wrote the tests first. Both failed before the fix. Each got just the dot instead of the three points. DuckKit also refused the short path.
- DuckKit passed 91 tests. The sandbox blocked the default cache and nested sandbox. I used temporary module caches and `swift test --disable-sandbox`. The iPhone app also passed a Swift type check.
- The sandbox blocked the Gradle lock and local socket. I compiled the room sources and tests with cached Kotlin 2.5.0 and ran JUnit directly. All 55 passed.
- I compiled the Android app Kotlin separately with the project's Compose versions. A local check kept the chosen place and locked the same route after a blocked tap. It also kept and locked "Stay here".
- `pnpm check` passed the art check, then stopped because the sandbox blocked the `tsx` pipe. `git diff --check` passed.

## Not checked

Touch gestures on a device or simulator. Claude Code ran the full Gradle check and the DuckKit tests outside the sandbox afterwards, and both passed.
