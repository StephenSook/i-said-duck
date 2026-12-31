# Join a room from practice

I worked outside JetBrains Air because this task ran through the repository agent interface.

## What was wrong

- During an unfinished practice, only "Start over" was available. A coach had to replace the round before joining a room.

## What changed

- Each phone's existing page callback now carries JoinRoom or StartOver. Join uses the same flags as the first page. Start over still opens its existing confirmation.
- The quiet "Join a room" button sits directly above "Start over" with the same colour. Both use the existing 48 dp or 48 pt touch area.
- The tests open the join screen and return to the same seat and one-of-five reveal.

## Checks

- I added the Android regression before the fix. It failed because "Join a room" was missing from the kept seat. After the fix, the focused test passed and checked the reveal before and after Back.
- `./gradlew -q --max-workers=3 :app:testDebugUnitTest :app:lintRelease` passed. The focused `TableScreenTest.aStartedRoundHasAWayBackToTheFirstPage` also passed after the final test assertions.
- `swift test --package-path ../ios/Packages/DuckKit` passed 302 tests. `xcodegen` and the requested quiet `xcodebuild build-for-testing` command completed with exit code 0 and compiled the iPhone UI tests.
- `pnpm check` completed with exit code 0. It logged a storage error from `server/test/sessions.test.ts`, but the server test suite reported 217 passed and no failure. Vitest reported 2,140 passed and 1 skipped. The iOS script tests reported 56 passed.
- `git diff --check` passed.

## Not checked

- I did not run the iPhone UI test or test either app on a physical phone.

## After the agent

- We read the whole change and kept it as it was.
- Codex read the change and found one fault. On Android the join page took the place of the practice, so "Back" lost a word that was chosen but not sent. The practice now waits underneath until a room is joined. The new test failed on the old code and passes now.
- Greptile found that an Android replay went on behind the join page and could keep the phone buzzing. It stops now and keeps its place, on both phones. The test on each phone failed without the fix.
- Codex found the same for dictation: a coach who opened the join page while speaking left the microphone on behind it. It stops now, on both phones. The Android test failed without the fix. The iPhone simulator has no dictation, so that part is read, not run.
- The tests open the join page and come back. They do not join a room from a practice.
- The iPhone tests on a simulator found one old test beside it. It still asked for a time on a round that is too close to call. The app has given no time there since an earlier change, so we fixed the test.

Commits: d38a45f6798d, 3e4854f04cb4, ebeea9513ce4, a0ff67be3843, 7ee681dc239e, 5908bd9d2aa6
