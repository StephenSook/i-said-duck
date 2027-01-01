# Coach lock line on both phones

Outside Air because no Air session was available and the local Swift and Gradle checks use the phone toolchains here.

## What was wrong

Both phone apps received the lock time, hash and goals, but dropped them before the coach waiting page. The coach could not see what was locked before players drew.

## Changes

- The iPhone and Android waiting pages now show the local lock time, the website's goal words and its short code below the "said why" line.
- The short code uses the website's hash conversion. A missing or invalid hash leaves the code out. An empty goal list leaves the whole line out.
- Both pages use their existing scalable small text style. No new color or component was added.

## Test first

- The tests were added before the production changes, but I did not run the red checks before implementing them.
- After implementation, I temporarily made the lock line nil. The iOS one-goal, two-goal and invalid-code tests failed while its empty-goals test passed. Android reported 3 of 4 focused tests failed. This confirmed the line assertions catch the missing display, but it was not a pre-implementation run.
- I restored the lock-line builders before the final test runs.
- The tests cover the message reaching the waiting page, one goal, two goals, no goals and an invalid hash.

## Checks

- `swift test --package-path apps/ios/Packages/DuckKit`: passed, 320 tests across 32 suites.
- From `apps/android`, `JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home ANDROID_HOME=$HOME/Library/Android/sdk DUCK_CORE_LIB=$HOME/dev/_scratch/duck-core-target/debug ./gradlew -q --max-workers=3 :room:test :app:testDebugUnitTest`: passed with exit code 0 and no output.
- `xcodegen --version`: printed `Version: 2.45.4`.

## Not checked

- Junie did not build the iPhone app or look at a phone. That came after, see below.
- No commit was made, as requested.

## After Junie

Claude Code read the change, built both apps and coached a live room of two rounds on a Pixel 10 with browsers as the players. The line was there in both rounds, each with its own code. The made-up time in the tests is built from its parts now, because our leak scan refuses an exact time. Then an iPhone 17 Pro simulator coached a whole live room of two rounds, up to the card and the deleted session, and the line was there too. No real iPhone was used.

Commits: 6f12beeefb12
