# Honest answers

I worked outside Air because this task came directly to Codex.

## Request

Fix the reviewer's eight findings about what the site can say. Give both phones the same answer rules and words.

## Changes

- Each client uses one goal check. Both group answers need five seats. A short round says how many answered and why it is uncertain. The coach gets no suggested seat. Five stays cannot count as going around. One clear still counts if the coach marked it.
- The web carries the reason through the reveal, coach form, card, saved page and big screen. Saved arrows say "Saved answers". The download message says what the browser was asked to do.
- How it works reads the shake limit and cutoff from the constants. On the Dec 26, 2026 made-up drawings, repeating one practice answer scored from 0 to 6 of 30. Run `pnpm reader:count --write-range` to refresh the page text. A test compares it with a fresh count.
- `docs/METHOD.md` says the marker drew the cases and shared some answers in its first report. It does not say a reader builder saw how the cases were made. I kept the page to the documented facts.
- The tick stays with saved sentences across visits and covers future sentences too. Unticking or pressing "Delete all sentences" clears both copies. Ending a visit clears unsaved sentences.
- Back keeps the current step. A normal save writes the step and its list before pruning. A full store gets one retry with an older step set aside. A failed retry restores that step.
- I corrected the chance-line record. That task ran through Air's command line. Its agent could not see what started it.

## Checks I ran

- I wrote the tests first. The old web code had 14 failures in the first set and 3 in the wording tests. These included false matches, missing warnings and missing functions. I also saw failures for a full step list and a conflicting map summary before fixing them. The old chance-line record failed a text check for Air's command line. The corrected line passed.
- The shared Swift test failed on the old result and suggested seat. Swift Package Manager could not start in the sandbox. I compiled DuckKit and ran five suites with `swiftc` and Swift Testing. All 42 tests passed. Web and Swift ran the same nine made-up cases. Android reads the same file.
- Two tests timed out on a full web run. With the same timeout, `pnpm test --maxWorkers=4` passed 1,109 tests and skipped one. Type checks and the production build passed.
- Art, scenes, facts, words, look, leaks and size passed separately. I used `node --import tsx` for the TypeScript checks. ESLint passed excluding `web/backup`. Full lint reported 3,380 errors in that folder's bundled scripts.

## Limits

- `pnpm check` stopped at the blocked `tsx` socket. The sandbox also blocked the server workers, the browser preview on port 4391 and the Gradle lock. Approval requests failed.
- Android and browser tests were written but did not run. I could not check the layout at 320, 390, 768 or 1366 pixels, keyboard use, reduced motion or button sizes. I did not run either phone app on a device.
- A live screen that first joins after the reveal can lack the answers. It can only show the supplied line. I left the server and message format alone.
- No commit or deployment.

## After the agent

- Claude Code ran what the sandbox blocked. All browser tests passed: 1,032 passed and 126 skipped, because each of those is for another screen size. The iPhone code passed 123 tests, and the Android tests passed.
- Lint now skips the finished backup copy in `web/backup`.
- After joining this with the last-line rule in the phone apps, one test in each app failed. With one arrow the suggested line now names nobody, so the test picks a seat, as the coach does.
- No person has reviewed it.

Commits: 65f53ebb60fb
