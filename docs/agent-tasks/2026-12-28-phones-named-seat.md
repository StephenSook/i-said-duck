# When another seat clears it

I used Codex outside Air because this task was assigned in the repo copy here.

## Asked and changed

Match the website on both phones. All examples are made up (`madeUp: true`).

"Seat 3 cleared it." and "The call named Seat 2." appear when a clear met a marked answer and the only named seat did not clear. This includes a clear from a starting spot. The call stays out of uncertain, late and missed results. The rule reads seat labels. It does not guess the coach's intent.

Both apps use the same rule for solo and live results, requests, goals, comparisons, examples and spoken descriptions. Android passes the wording through Shown for solo and example rounds and through LiveShown for live rounds. Printed cards and local live player lines drop "No change for you." for that seat. The coach still picks the next job. A personal line from the server still takes priority.

## Checks

- Test first. On the old Swift code the example and print tests failed. The title said "has the job", speech missed the call and the card said "No change for you." I corrected the example expectation to keep "One more went too." Both tests then passed with the fix.
- All 26 original seat cases are in `content/made-up/called-seat.json`. Run `node scripts/called_seat.ts` to rebuild it. Web and Swift passed all 43 cases. Kotlin tests read the same file.
- The sandbox blocked Swift's default cache and nested sandbox. With `CLANG_MODULE_CACHE_PATH="$PWD/apps/ios/Packages/DuckKit/.build/ModuleCache" swift test --package-path apps/ios/Packages/DuckKit --disable-sandbox`, 152 tests passed. The three SwiftUI files passed syntax parsing. Nine phone source checks passed.
- Node 24.24.0. `pnpm check` stopped at the tsx pipe (EPERM). Art passed. Run separately, types, lint, words, facts, look, scenes, build, leak scan and size passed. I used `node --import tsx` for the scripts. `pnpm test` passed 1,296 with one skipped. `git diff --check` passed.

## Not checked

- Local ports were blocked. Neither the server tests nor Playwright's reveal tests on port 4391 started. Requests to run outside the sandbox failed.
- No Gradle build or Android test run. No Xcode build or screen tests. No real live session, devices, screen readers, keyboard, reduced motion or layout checks at 320, 390, 768 or 1366.
- Left uncommitted.

## After the agent

- Claude Code changed nothing in the code. Swift passed 152 tests. The Android tests, lint and release build passed.
- The screens were not looked at on a phone in this task.

Commits: 5bcb2aef2d60
