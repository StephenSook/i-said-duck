# The coach reads the arrows on both phones

I worked outside Air because Stephen assigned this public repo copy to Codex.

The task was to bring the website's coach reading to solo and practice rounds on iOS and Android. All examples are made up and use `madeUp: true`.

## What changed

- "I read it differently" asks who clears the spot. Choose one seat, two or more seats, nobody, or "I cannot tell". Only seats that answered appear.
- Cancel drops the draft. "Use my reading" credits the coach and shows our reading in one line. "Use our reading" restores the original result.
- The result, map label, spoken descriptions, comparison and last line follow the choice. The card carries it into team chat, pictures and print.
- "Nobody" still needs evidence for a team plan. "I cannot tell" leaves the job open. A correction gives no clear time. The table keeps the path times and drops the old coverage claim.
- The apps save the choice with one round. The answers, arrows, goals and seal stay as they were. Old saves can omit the choice. Undo keeps the count of saved readings.
- Android keeps the session on disk after the first correction. Start again clears it. iOS uses its existing save. Live rooms and the played example have no editor.
- `scripts/coach_reads.ts` writes six cases to `content/made-up/coach-reads.json`. The web, Swift and Kotlin tests all read that file.

## Checks I ran

- Tests first. The new Swift tests failed to compile on the old code because Room lacked readRound. The website passed the six reference cases. Gradle stopped before compilation, so I could not see the Android tests fail or pass.
- After the changes, `swift test` passed all 158 DuckKit tests in 22 suites. This includes undo, an uncertain drawing, saved rounds and print layout. Swift type checking passed for the app and UI tests against the simulator SDK.
- `pnpm check` passed the art check, then stopped when the sandbox denied the tsx pipe for the facts check.
- Run separately, `pnpm typecheck`, `pnpm lint`, `pnpm build` and `git diff --check` passed. Vitest passed 1,345 tests in 106 files and skipped one.
- The facts, look, words, scene, leak and size checks passed with `node --import tsx`. The facts report lists 19 comparisons for a person and seven missing items.

## What I could not check

- Xcode could not use CoreSimulator or the package cache. The Gradle wrapper could not lock its cache. Gradle with a local cache could not open a socket. Android compilation, tests and lint did not run.
- After the build, `E2E_PORT=4391 pnpm e2e --workers=2 --reporter=line coach-reads.spec.ts` stopped before any browser tests. The sandbox denied the local server a listening port. Approval retries for the blocked checks returned "approval request failed".
- I added phone screen tests for the full path and checks that live rooms and the example hide the button. I could not run them. Device restart, touch sizes, large text, keyboard, reduced motion, VoiceOver, TalkBack, picture pixels and physical printing remain unchecked. I could not check the layouts at 320, 390, 768 or 1366 pixels.

## After the agent

- Claude Code read every line and kept the code. Swift passed 158 tests. The Android tests, lint and release build passed on the first run.
- After a correction, Android keeps that round on the phone until "Start again". Phone backups stay off. The privacy page says so now.
- No coach has used it yet.

Commits: d749c2d2118f 762e279bb640
