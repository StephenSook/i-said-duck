# Lost save retry for both phone apps

Date: 2026-12-30

## What was wrong

When a room was saved, the phone kept its coach ticket only in memory. If the server saved the room but the reply did not reach the phone, closing the app could lose the key needed to delete that saved room.

## What changed

- Both phones write one waiting ticket to their protected saved-session storage before sending the save request.
- On startup, a ticket younger than 24 hours is shown as "One room may be saved. Try again." and the phone sends the same save again. An older ticket is removed.
- A newer ticket replaces the old one. A saved reply is written before the waiting ticket is removed. A JSON 4xx reply also removes it. No reply, a timeout, a server error, or an unreadable reply keeps it.
- Ticket values are not used in descriptions or debug descriptions. The retry sentence is the same on both phones.

## Checks run

- Test-first control: with the JSON 4xx clear rule temporarily disabled, the focused DuckKit and `:room` tests failed because a retry request was still available after JSON 403. The rule was restored before final checks.
- `swift test --package-path apps/ios/Packages/DuckKit` returned exit code 0. All 272 tests passed.
- `cd ../ios && xcodegen generate -q && xcodebuild build -quiet -project ISaidDuck.xcodeproj -scheme ISaidDuck -destination 'generic/platform=iOS Simulator' -derivedDataPath /private/tmp/duck-retry-dd` returned exit code 0. Xcode printed a warning that the generic simulator placeholder had no OS version.
- `cd apps/android && JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home ANDROID_HOME=$HOME/Library/Android/sdk DUCK_CORE_LIB=$HOME/dev/_scratch/duck-core-target/debug ./gradlew -q --max-workers=2 :room:test :app:testDebugUnitTest :app:lintRelease` returned exit code 0 and printed nothing.
- `cd ../ios && node --test scripts/phone-copy.test.mjs` returned exit code 0. All 27 tests passed.
- `git diff --check` returned exit code 0 and printed nothing.
- One DuckKit rerun was first started from `apps/android` with the project-root path. It printed a path error without running tests. The command was rerun from the project root and passed.

## Not checked

- No simulator or emulator was started. The app was not run on a real phone, and live server behavior was not tested.
- The protected storage behavior was tested by code review and Android app unit tests, not on physical devices.
## After the agent

- "Wait and try again" answers, 408 and 429, also threw the ticket away, because our own request said "any 4xx". Now they keep it. Both phones have a test for it.
- "Forget rooms" on the iPhone left the waiting ticket behind. A security check found it. Now it goes with the other room keys, and `apps/ios/scripts/test-room-keys.sh` failed before the fix. The Android app has no such button.
- We built the iPhone app again and ran both test sets again.

Commits: 453c63da1748, 583423e041ca
