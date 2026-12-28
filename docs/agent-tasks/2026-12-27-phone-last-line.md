# Last line on both phones

I worked in Codex outside Air because Stephen assigned this task in this repo copy.

## Request and changes

Match the website's four-part plan in both practice rooms. Leave live sends alone.

- Both rooms check the reveal and open choice first. Then they check the seat, tool and time, then the skip words. They use the website's refusal text and field names.
- The form puts the message by the field and requests focus there. The website reports "who" for a missing tool or time too. The phones point to the first missing field.
- "You see it is not there" still passes because of "it is". The website still suggests it. If that copies the coach's sentence, the phones suggest "their alarm box is gone" using the round's ability.
- The rule checks words. It accepts "I hear their drone" and guesses like "They hope to win". It does not judge what the coach saw.

## Live rooms

The phone live clients join as players and receive the finished card. Neither sends a coach finish. No live code changed.

In server/src/rules.ts, only the coach can finish the current round after reveal. Unless leftOpen is true, at least one goal must match and all four fields must have text after trimming. Any nonblank name and unrelated or copied skip words pass. With leftOpen, even empty fields pass. The parser still limits each field to 140 characters. I ran 16 direct checks against the parser and rules using made-up inputs.

## Checks

- Tests first. The new Swift tests failed on the old code with 21 issues, including blank and copied text. Gradle stopped before running the Android tests.
- Both suites read apps/android/room/src/test/resources/last-line.json (madeUp: true). The website runs the same rows in `scripts/last_line_phones.test.ts`. The website's planFault matched all 60 rows. The test also checks finalLine for all 32 accepted rows and checks the suggestion.
- DuckKit passed all 124 tests. The iOS UI test source passed simulator SDK type checking. The changed Swift screens parsed. The form also type-checked in isolation with stand-ins for the surrounding views and game.
- `pnpm check` stopped on a blocked tsx socket. Art passed. Run separately, type checks, lint, build, facts, words, look, scenes, leaks and size passed. I used `node --import tsx` for the scripts. Vitest passed 1,044 tests and skipped one.

## Not checked

- Gradle could not lock its distribution. Offline Gradle with a local cache could not open a socket. No Android compile or test run.
- The sandbox blocked Swift macros for the full app and local ports for server tests and tomorrow.spec.ts. Approval requests failed. No full app builds, simulator or device runs. Focus, keyboard use, reduced motion and layout at 320, 390, 768 and 1366 remain unverified.
- Saved practice rooms replay the same checks. An older completed card with a now-refused cue may fail to reopen. No migration was tested or added.

## After the agent

- Android did not compile at first. The build stops on warnings, and one test made a new JSON reader on each call. Fixed.
- The website comparison was in a folder that no check runs. It is a normal test now, and it runs on every push.
- Swift passed 124 tests. The Android unit tests passed.
- The whole solo loop ran on two real Android phones. A Pixel 10 passed 10 of 10. A Galaxy A16 passed 9 of 10: once, at double text size, a press on the first page did nothing. The same test then passed three times in a row. The cause is not known.

Not checked: the new messages on an iPhone screen, and an old saved card with skip words that are refused now. No person has reviewed the agent's code.

Commits: 028554b2b22d
