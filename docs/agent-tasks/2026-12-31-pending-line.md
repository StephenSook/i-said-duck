# Keep waiting answers visible

I worked outside Air because this review runs in a local Codex workspace.

## Request

Keep the form in step with the answer waiting for the line. Tell the player if another tab sent the arrow or a word missed the reveal. Check the other forms, keyboard focus and repeated presses in practice and live rooms.

## Tests first

I saw all four failures on the old code before changing it. I used rendered form tests for the first two and link tests for the other two.

1. After Stay here and a lock, the ability picker could still change to Drone.
2. After Make the card, When still accepted typing and Go back was available.
3. A waiting Drone arrow disappeared during guessing. The tab got no notice then or at reveal.
4. A waiting word disappeared at reveal with no notice.

All four regression tests now pass. The browser versions could not run here.

## Changes

- Each tab keeps one unsent request. A second press cannot replace it. The line message says what will happen when the connection returns.
- Edit my arrow takes back an unsent lock. A refusal also returns the controls with the draft intact.
- The drawing, habit, sentence, rewrite, why and sure choices stay still while waiting. Both card forms keep their fields and Go back still. An unrelated room update cannot release a waiting card.
- Send buttons use aria-disabled and guard the action so they can keep focus. The guessing screen has one alert for the other tab. The reveal checks the actual arrow. A late word gets one line saying it was not counted.
- Added lost-line browser cases and double presses for Edit my arrow by Enter, touch and mouse.

## Checks I ran

- Used Node 24. The full suite caught an extra animation frame. I removed it. Five files then timed out at the default worker count.
- With unchanged time limits, `pnpm exec vitest run --maxWorkers=4` passed 2,251 tests, with one skipped. All 64 iOS script tests passed.
- Type checks, lint, build, look and size passed. The drawing was 19,779 compressed bytes against a limit of 19,800.
- The words check, repository and build leak scans, and `git diff --check` passed.
- `pnpm check` stopped at the facts check. The sandbox denied the tsx process a local pipe. Art and release checks completed. The facts, test route and scene scripts passed separately with Node importing tsx. The facts report still lists five missing items and 19 human checks.
- Playwright listed 62 laptop tests across the room, live and states files. That includes the existing double-press walks and the new button cases.

## Still unchecked

The sandbox blocked the local ports for the server tests and both browser runs. Automatic approval rejected retries of those commands and `pnpm check` without a reason. I could not verify every double press, keyboard focus or screen reader speech in a browser. I did not measure button heights or check reduced motion and layout at 320, 390, 768 and 1366 pixels.

Commits: c6c2cec3d2ec
