# Correct a live reading from either phone

I worked outside Air because this task ran in Codex.

## Request and changes

Let a coach correct or undo the current result from iPhone or Android after the reveal.

- Both live screens reuse the practice form and the website's words. Only seats that answered appear. With no answers the button stays hidden.
- The phone checks the round and the seats before sending `coach-reading`. It uses the existing wait and refusal handling. Undo sends an explicit null.
- The room supplies the result on reply and on rejoin. Nothing new goes to disk. A changed reading resets the last-line draft to the website's suggestion. It names a seat only when one seat clears and the goal is met for that seat.
- The form requests focus on its question and returns it to the button on close. The controls use the apps' existing sizes.
- The lobby and CoachTicket stayed out of scope. No new permission or dependency.

## Tests first

I added both sets of room tests and the copy checks before changing either app. The room tests use existing fixtures marked `madeUp: true`.

- Both new copy tests failed on the old live screens. All 22 tests then passed with `pnpm exec node --test apps/ios/scripts/phone-copy.test.mjs`.
- DuckKit first failed to compile the new tests because the action was missing. With the implementation, all 266 tests passed. The default Swift cache was blocked. I used a module cache under the package's .build folder and SwiftPM's `--disable-sandbox` inside the workspace sandbox.
- The tests cover exact JSON for one seat, two seats, nobody, unsure and undo. They check the current reveal, another round, the wait before reveal and a missing seat. A double tap sends once. The suggestion stays on Seat 1 until the room returns Seat 2. Undo waits for the room too.
- Gradle could not lock its wrapper cache. A repo-local cache could not reach the Gradle download service. Android tests did not reach compilation on either version. I did not see a failing or passing Android room test. App unit tests and release lint also remain unchecked.

## Other checks

- XcodeGen succeeded. The generic iOS build stopped during package resolution. The sandbox blocked cache writes and then nested sandbox setup with local caches. As a separate check, SwiftPM built NearbyKit and its dependencies for the simulator SDK. Swift 6 type checking passed for the app and shared sources. This did not link the app.
- `pnpm check` stopped when the sandbox denied the tsx pipe. Separate runs passed for `pnpm test`, lint, TypeScript, art, test routes, facts, words, look, scenes, web build, leak scan and size. I ran the tsx scripts with `node --import tsx`. The facts check still lists items for human review.
- The server suite and Playwright's `coach-reads.spec.ts` could not start their local servers. The sandbox denied listening on localhost. Requests to run the blocked commands outside the sandbox failed at approval.
- `git diff --check` passed. I started no simulator or emulator. I left the changes uncommitted.

## Still to check on real devices

1. Join a live room as coach on each phone. Check that players have no correction button. Try zero answers, one answer and several answers with a seat missing.
2. Check the disabled choices, change choices, cancel and try all four readings. Double-tap during a slow reply. Check the room's own refusal and retry.
3. Compare both readings on another screen. Check the suggested seat, reopen the app, undo and change rounds. Check that the old choice cannot carry over.
4. Use VoiceOver and TalkBack. Check focus on the question and then back on the button after cancel and save. Try a keyboard and reduced motion.
5. At the largest text size check wrapping, scrolling and touch targets. Check layouts at widths 320, 390, 768 and 1366 where available.

## After the agent

We read every changed line and changed none.

Tried on a real Pixel 10 and on an iPhone simulator, with a big screen open. The big screen showed the correction, and then our own reading again. On a real iPhone we only saw the form.

Commits: 80e90b497efe
