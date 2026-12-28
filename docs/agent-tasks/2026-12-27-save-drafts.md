# Save the coach's draft

I worked outside Air because Stephen assigned this task in Codex.

## Asked and found

I checked each finding before editing. All three were true. Tests use made-up rounds (`madeUp: true`).

1. On iPhone, Start kept the goals in page state. Only the words reached SavedPlay. Android kept both on rotation, but WordStore kept only the words for a fresh launch.
2. SavedPlay kept the original when the backup failed. The next write had no check for that failure. The website also let an edit replace draft text it could not parse.
3. Android called commit on the typing thread. On iPhone the same edit called an atomic file write on the main thread.

## Changes

- Both phones save the first sentence and goals together, even when only a box changes. An old save uses the original default. An empty choice stays empty.
- Each phone writes drafts in order in the background and waits for pending edits when leaving the app. Failed writes use the existing notice. Sending or resetting cannot leave a late draft behind.
- iPhone retries the backup before a write or clear. If it still fails, the original stays and the app says "Saving is off. Keep the app open." The next edit retries. This covers rounds and both kinds of drawing.
- Android stores unreadable draft fields with their replacement in one edit. Live seats already save the backup and replacement in one edit.
- The website already saves the first sentence and marks together. It uses tab storage without a phone-style disk commit. I kept that timing. For broken JSON in word and drawing drafts, a failed backup leaves the original in place. The page warns, keeps edits in memory and retries on the next change.

## Checks

- Tests first. I saw Swift failures for restored choices, typing on the main thread and both backup cases. A further test caught the saving warning behind the read warning. All passed after the fixes.
- Swift's default cache was blocked. With the compiler cache inside DuckKit's .build folder, `swift test --package-path apps/ios/Packages/DuckKit --disable-sandbox` passed 145 tests. The app type-checked with the iOS simulator SDK with and without DEBUG.
- I saw three Android source checks fail before their fixes. All nine checks in `apps/ios/scripts/phone-copy.test.mjs` passed afterward. These check source only.
- Both web backup tests failed first and passed after. `pnpm test` passed 1,210 with one skip. Type checks, lint, build and `git diff --check` passed.
- With Node 24, `pnpm check` passed art, then the sandbox blocked the tsx pipe. Running the scripts with `pnpm exec node --import tsx` passed words, facts, look, leak and size checks. The scene check failed on player.svg. I reproduced the mismatch with the file from HEAD and unchanged art tools. I left those files alone.

## Not checked

- Gradle stopped before compiling `:app:testDebugUnitTest` and `:app:testReleaseUnitTest`. The sandbox blocked the wrapper cache lock and then the lock socket with a repo-local cache. Neither Android suite ran.
- Playwright could not start the preview server on port 4391. No browser tests ran. The new practice test covers keyboard, reduced motion and widths 320, 390, 768 and 1366. Server tests did not run.
- Sandbox approval requests failed. No phone or simulator ran. The iPhone relaunch test and Android behavior tests remain unverified. A sudden process kill can interrupt a queued write before the normal stop callback.

## After the agent

- Claude Code read the change and found one new fault. After OK on "Could not save your changes.", the next letter brought the message back. With full storage nobody could type. Both phones now say it once, and again only after saving has worked in between. A test for each phone failed without the fix.
- One Android test the sandbox could not run waited for a message that the test itself was holding up. It now waits its turn. Then all Android tests ran on the debug and the release build.

Commits: 687d76141149, fc3ed5f61ff8
