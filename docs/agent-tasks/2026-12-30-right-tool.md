# Only a drone clears a device

I worked outside Air because this task ran in Codex.

## Request

Keep the reader's record of every ability. Count only a drone that reaches the device in time. Keep the coach's correction.

## Changes

- The shared rule checks each marked seat against its answer. "One" needs exactly one drone. "Any" needs at least one. With no answer list, the reading still decides.
- Smoke and flash still break both team goals. When they leave a clear job open, the reason names the seats and the device.
- The website and phone apps use the filtered seats for the reveal, new words and the card. A walk can still cover the spot in playback. A smoke alone cannot.
- I found consumers of `phone-rounds.json` but no generator for it in this copy. I ran a one-off Python script to regenerate the shared examples (`madeUp: true`). It updated the flash example and added six cases. The finish example with no visits now says there are too few answers.
- Added three sentences to `docs/METHOD.md`. Left the reader, its figures and the other builder's files alone.

## Tests first

- On the old code, the focused contract and web run had 14 failures. They included smoke, flash, mixed tools, the reveal and the refusal to assign the job. Some controls already passed.
- DuckKit failed the shared words, the coach correction and the live smoke checks before the fixes. A later test caught a smoke called late on the map. Both map expectations failed before the fix.
- I could not see an Android or browser assertion run.

## Checks

- All 97 focused Vitest checks passed. Full Vitest had 2,028 passes, one skip and one failure. The retry test in `web/src/local/recorded.test.ts` replaces "five" in a sentence without "five". Both alternatives still match the original. I left that test alone.
- `pnpm check` stopped when the sandbox denied the tsx pipe. Type checks, lint, build, art and test routing passed separately. The release check found zero released rounds.
- Ran the words, facts, look, scenes, leak and size scripts with `node --import tsx`. All passed. The facts check lists 19 human comparisons and six missing items.
- All 25 phone copy tests passed. All 31 iOS script tests passed together. The default Swift cache was blocked. All 272 DuckKit tests passed with a local module cache and SwiftPM's `--disable-sandbox` flag.
- Gradle could not lock the wrapper file. With a local cache it could not resolve the download host. Android room tests, app tests and release lint did not run.
- The sandbox blocked local ports for the server tests and Playwright on port 4391. I saw no server assertion run. The new keyboard and reduced motion test covers widths 320, 390, 768 and 1366. Layout and button size remain unchecked in a browser.
- Requests to run outside the sandbox returned "approval request failed". I started no simulator or emulator. I made no commit.

## After the agent

- We ran what the sandbox blocked: 196 server tests, all Android tests and the release check, and the browser test for a smoke.
- The Android time strip had a second copy of the rule. It broke a test that was right, so we put the strip back. The rule already sits in the visit it reads.
- One Android test took the drone away but still said that the seat cleared the spot. That cannot happen, so the test now has a drone.
- We looked at the page after a smoke at two widths.

Commits: 6e5ade20e7eb, 9e5f150437b5
