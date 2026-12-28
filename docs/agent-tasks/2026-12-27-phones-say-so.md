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
