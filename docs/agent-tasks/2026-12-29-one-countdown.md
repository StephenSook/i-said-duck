# One countdown for online rounds

I worked outside Air because this task ran in Codex in a copy of the public repo.

## Request

Give the online coach and players the same short count on iPhone and Android. Open the arrows at once for someone who comes back after the reveal. Keep room messages and the way out available.

## What the phones share

- In `contracts/src/types.ts` and `server/src/view.ts`, everyone gets a `view` with phase `revealed`. The round ID moves from `round.id` to `now.id`. The result also carries `before` and `control`. There is no shared reveal time.
- Only the waiting coach gets `revealFrom`. In `server/src/rules.ts` it lets the coach reveal with empty seats after 30 seconds. The coach can reveal earlier if all five lock. `entryAt` belongs to the scene.
- In `web/src/routes/Play.tsx`, the player sees "Look up" and can tap "Show it on this phone". The coach opens the result directly. `web/src/local/clock.ts` times the coach button. `web/src/reveal/Reveal.tsx` draws the arrows. Neither online page counts down.

## Changes

- Both apps reuse the nearby prompt "Pick up your phones". Each shows 3, 2, 1 for 600 ms each, using the Android nearby pace. All available paths then appear without another drawing delay. Nearby timing stays as it was.
- Each phone starts when it receives the reveal. Network delay can still put phones apart. The apps make no clock correction or timing promise.
- DuckKit and the Kotlin room module each keep the count in `LiveSeat` for both roles. A phone must first see this round on the current connection. A first view that already contains the result opens at once. A correction keeps the original timing. A new round can count again.
- A refusal or lost connection stops the count. The match cutoff and finish still take effect. Back or Leave room stays available. The digits change in place. The count has one polite announcement, with the changing digits hidden from screen readers.
- No dependency or permission changed. The examples come from contract fixtures marked `madeUp: true`.

## Checks

- I wrote the first five Swift tests before changing the app. All five failed on the old code. The next wake was a network ping at 15 seconds instead of the first beat at 0.6 seconds. The late join and reconnect paths already skipped the count. Each test also checked a live transition.
- A sixth Swift test failed when a reveal cleared a coach refusal for the same round. The count showed 3 over the missing warning. I fixed that transition. All six passed.
- `swift test --package-path apps/ios/Packages/DuckKit --disable-sandbox -Xswiftc -warnings-as-errors` passed all 263 tests in 30 suites with a local compiler cache.
- Swift 6 type checks passed with and without `DEBUG`, complete concurrency checks and warnings as errors. I used the arm64 iOS simulator SDK 27.2 targeting iOS 26. The compiler needed `-Xfrontend -disable-sandbox` for its macro process inside the workspace sandbox. I did not link or launch the app.
- I wrote Kotlin room tests first. The wrapper could not lock its cache. Offline Gradle with a project cache could not open its lock socket. I could not compile Kotlin or run the room or screen tests, so I saw neither a failure nor a pass for those tests.
- With Node 24, `pnpm check` passed releases and art, then stopped at the blocked `tsx` pipe in `check:facts`. Approval requests for the blocked commands failed. Facts and words passed separately with `node --import tsx`. Facts leaves 19 comparisons for a person and lists six missing items.
- TypeScript, lint, test routes, look, scenes and `git diff --check` passed separately. `pnpm check:test` passed with 1,971 Vitest tests passed, one skipped and 26 script tests passed.
- I did not run the separate server suite, site build, browser tests, a live room, a simulator or physical devices.

## Check on real phones

Use made-up rounds. Swap the coach and player roles between iPhone and Android.

1. Reveal with all seats locked. Check for one count, then all paths at once. Repeat with an empty seat. Check that it stays empty.
2. Slow one connection. Compare the start of each count with the arrival of its message. Check that a correction does not restart it.
3. Join after reveal. Reload and reconnect while the result is open. Check that the paths appear at once.
4. Rotate during the count. Lock the phone and return after the count. Check that 3 does not start again.
5. Change the words and reveal the next round. Check for one new count.
6. Send a late answer. Drop the line during another count. Check the warning and use Back or Leave room during a count.
7. In a test build, cross the match cutoff during the count. Check that the end message replaces the round immediately.
8. Try VoiceOver and TalkBack. Listen for one count. Enable reduced motion and check for still digits. Try a keyboard and large text at widths 320, 390, 768 and 1366. Check the leave button and its 48-point or 48-dp target.

## After the agent

- We built both apps and ran every Android room and app test and 263 iPhone tests. All passed.
- It had also taken away the short moment where the arrows draw themselves in. That moment is the point of the reveal, so it is back on both phones.

Not checked: the count on a real phone, VoiceOver and TalkBack.

Commits: 19239d1ecf59, 36e386ef00c6
