# Both phones say what could not be saved or read

I worked outside Air because Stephen assigned this task to Codex in a repo copy.

## Asked

Warn once when saving or reading fails. Help people get back into a room. Keep "Use my words" across launches. Match the website's word limit.

## Changed

- Both apps show one notice at a time. Tap OK to clear it. A damaged round or drawing stays in place until then. A replacement waiting for OK can be lost if the app closes first.
- A seat warning says you can type the seat code again. The join field still takes the whole player link, which contains that code.
- I chose two unreadable updates before "Could not read the room." and "Join again". A valid view or refusal resets the count. A pong or an unknown message type does neither. Retry keeps the seat key in memory.
- Both phones keep an unsent first sentence. Android's previous save covered activity recreation. A private preference now covers a fresh launch too.
- Both check the words used for the live word buttons. The print tests still use a 200-character sentence, split into legal words.

## Test first

- Before the app edits, two Swift tests failed. Both overlong examples got through and the broken file disappeared. All four source wording checks failed too. A later test caught an unconfirmed live drawing disappearing when the room moved on. These checks now pass.
- I wrote Android tests but could not observe them fail or pass.

## Checks

- DuckKit passed 136 tests in 18 suites with warnings as errors. I used a repo-local module cache and Swift Package Manager's native build with its nested sandbox off.
- Swift 6 type-checked DuckKit, the debug app and UI tests against the iOS simulator SDK with warnings as errors. I used the compiler's local cache and turned off its nested macro sandbox.
- Node 24 passed all four checks in `apps/ios/scripts/phone-copy.test.mjs`. They compare source text. They do not run either screen.
- `pnpm check` passed art and stopped when the sandbox blocked the tsx socket. The request to rerun with more permissions failed. Running the facts and words scripts with `node --import tsx` passed.
- `pnpm lint`, `pnpm typecheck` and `git diff --check` passed. `pnpm test` passed 1,183 tests and skipped one.

## Not checked

Xcode and Gradle were not run. Kotlin compilation, Android tests, device storage failures and live connections remain unchecked. I did not run UI or browser tests, or check widths 320, 390, 768 and 1366, keyboard use or reduced motion. No browser, simulator or emulator was opened. No commit.

## Repair after review

I worked outside Air because Stephen asked Codex to repair this copy.

The reviewer asked about eight faults in the last commit. I traced all eight in the phone code. The old warning above about losing a replacement before OK no longer applies.

- Android saves the current game beside the damaged text. Turning the phone keeps new locks and the notice. Tapping behind a wall keeps Stay without adding a walk.
- Android writes the new seat before it sends the receipt for the one-use code. A bad sketch can be set aside without losing the seat.
- Both phones keep damaged data under separate keys. Good saves go straight to their usual keys. OK clears the damaged copies, even if Join opened again. A temporary Keychain read error leaves the original alone.
- Closing a room on Android no longer reports a lost drawing. A pending Lock or an answer for the same round and seat prevents a false warning. Both phones still warn if the reveal costs you an unsent guess.
- iPhone removes live drafts older than 24 hours quietly. Android says "Disconnected" after a failed connection with a seat. For sentences over 200 letters, it uses the fix from the website.

### Test first and results

- Before the fixes, Swift tests failed on lost replacements, pending and answered locks, and expired drafts. A later test caught two cleanups after opening Join twice. All 139 DuckKit tests passed in 18 suites with warnings as errors.
- I ran the Swift seat code with an in-memory stand-in for Keychain. A broken link, broken key and missing key each warned again after OK before the fix. All three passed afterward. A new seat survived OK in both runs.
- I wrote the Android tests first. The sandbox blocked Gradle's cache lock and then its socket with a local cache. Both approval requests failed. I could not run Kotlin tests before or after. Eight separate source checks failed on the old code and passed on the edits. They do not run Android.
- Three new or extended checks in `phone-copy.test.mjs` failed first. All six source checks passed after the fixes. Swift 6 type-checked DuckKit and both app configurations against the simulator SDK.
- With Node 24, `pnpm check` passed art and stopped at the blocked tsx socket. The approval request failed. Facts, words, look, scenes, leak scan and size passed with `node --import tsx`. Lint, typecheck, web build and `git diff --check` passed. `pnpm test` passed 1,183 tests and skipped one.

I did not test real Keychain or phone storage, live connections, app kills, UI widths, keyboard use or reduced motion. I opened no simulator, emulator or browser. No commit.

## After the agent

- A second reviewer read the first version and traced faults: arrows lost on rotation, a sound drawing called damaged, a seat key that could be lost, and warnings with no cause. The agent repaired them, with a failing test for each.
- Claude Code joined this with the shared last line and ran all the Android and Swift tests that the sandbox blocked. One Android test failed: a whole link to another site was called damaged. It is no longer.
- GitHub also tests the release build, and there four tests failed: a link to a room on home Wi-Fi was still called damaged. Only the shape of the link counts now. Claude Code had run the debug build alone.
- On a real Pixel 10 a script played a whole live round with a lost line. An arrow stayed when the phone was turned, and after Android closed the app. No person played.

Commits: 95a779f5e563, a1bdddd6c421, 19e04bb747ae
