# Phones follow the website

I worked outside Air because Stephen gave Codex this task in a copy of the repo.

## Asked

Make both phones use the website's words and decisions. Test the same made-up rounds on all three. Keep the phone layouts and bottom buttons. Leave the work uncommitted.

## Changed

- The first page explains the app. The estimate sits with its early count and dates.
- The new sentence starts with a seat picked from the round. The coach can change that seat. If nobody qualifies, the suggestion gives a time. Custom words stay as written.
- The result says what the coach asked for and what happened. A seat that stayed put or did not answer keeps its own label.
- The table groups seats by plan. Live rooms supply the groups and seat order. Solo play checks the paths on the phone. "There at" uses arrival time for a path ending in the spot and stop time elsewhere. Replay still runs to the end.
- The card, printout and shared text name the team and habit beside both dated counts.
- Web, DuckKit and Android room tests read 17 rounds and expected results from `content/made-up/phone-rounds.json` (`madeUp: true`). The web test renders the actual form. No edits to `web/src`.

## Test first

I wrote the tests before changing the phones. The web cases failed before I filled in the expected results from the website. The new Swift comparison found 43 mismatches on the old code. The expanded test also needed missing plan fields. The print test failed on Letter and A4. A separate live test caught seats being sorted inside a plan. All those Swift checks now pass. I could not observe the Android or phone UI tests fail or pass.

## Checks

- `swift test --package-path apps/ios/Packages/DuckKit` hit a cache permission error. With a repo-local Clang module cache and `--disable-sandbox --build-system native --no-parallel`, 129 tests passed in 17 suites, including `ourSentencesMatchTheWebsite`.
- Swift 6 type-checked the app and UI tests for the iOS 26 simulator.
- With Node 24, `pnpm test` passed 1,183 tests, with one skipped. All 18 web parity checks passed. Type checking, lint, web build, the direct words check and `git diff --check` passed.
- `pnpm check` passed the art check, then the sandbox blocked the tsx socket at `check:facts`. Running `pnpm exec node --import tsx scripts/check_facts.ts` separately failed. The rooms-used check expects a direct call to dialRoom. The unchanged `web/src/local/liveRoom.ts` wraps the callback in nameLastRound.

## Not checked

- Gradle could not lock its wrapper cache. An offline run with a local cache could not open the lock socket. Android did not build. Neither `:room:test` nor `:app:testDebugUnitTest` ran.
- Xcode could not write its package caches. No full iOS build or simulator tests. Playwright could not bind port 4391 for first-look and reveal. Requests for wider permissions failed.
- I did not check 320, 390, 768 or 1366 widths, button sizes, keyboard, large text, reduced motion, VoiceOver or TalkBack on a running screen. No browser, emulator or simulator opened.

## After the agent

- Claude Code read the changes and ran what the sandbox could not: the Android build with :room:test and :app:testDebugUnitTest, and DuckKit's 129 tests. All passed.
- The agent's copy started before one fix: on a close call the coach picks the seat. The joined branch keeps that fix in all three places.
- No person has reviewed it.

Commits: e7d48a5bdc3e
