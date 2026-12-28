# Another team on both phones

I worked outside Air because this task ran in Codex.

## Request

Match the website's "Another team" button on iPhone and Android. Keep each solo practice separate and return to the same step after closing the app.

## Changes

- The finished card offers "Another team" when a second example passes the checks. The Geese on Pondside and Kettles on Rooftops take turns. "Start again" stays on the current map.
- Each switch clears the answers, drafts and coach's reading. Old saves without a map open on Pondside. Live rooms and "Play the example" keep their original content.
- Both apps check the extra rounds, places and counts before offering Rooftops. A broken extra example leaves Pondside available.
- The map fits its own shape. The setup label moves or shrinks to avoid players and stay inside the map. Both apps supply the team and map to the screen reader.
- Both phone suites and the website test read `content/made-up/practices.json` with `madeUp: true`. They compare the order, rounds, opening words and dated counts. Only the test changed on the website.

## Checks

- I wrote the save tests first. On the old Swift code, `saveNamesMapAndOldSaveStillOpens` failed because the map was missing. The large label test also failed on the old placement. Both passed after the changes.
- All 167 DuckKit tests passed. The placement tests modeled large text at widths of 320, 390, 768 and 1366.
- XcodeGen ran. Swift type checks passed for the app in debug and release and for the UI test sources.
- Website type checks, lint and build passed. The website suite passed 1,402 tests, including the comparison, and skipped one.
- The art, words, facts, look, scene, leak and size checks passed separately. I used Node with the tsx loader for the scripts that needed it.

## Limits

- The sandbox denied a local pipe for `pnpm check`. The server checks and Playwright's more-maps test could not start local servers.
- Gradle could not open its cache lock or local socket. Android compilation, tests and lint remain unchecked, including the new Android tests.
- Xcode could not resolve the packages and lost its simulator connection. The iOS build and UI tests remain unchecked.
- Automatic approval review rejected retries of Gradle, Xcode, `pnpm check` and Playwright without giving a reason.
- I did not run either app on a device or simulator. Screen layout at the requested widths, large text, keyboard use, reduced motion, VoiceOver and TalkBack still need a device check.

## After the agent

Claude Code read the change and ran what the sandbox could not.

- All Android tasks passed the first time, debug and release, with lint.
- Played both maps on an Android emulator. The app was closed on the first page and on seat 3 of the second map. Both times it came back to the same place.
- Android now keeps every practice round, not only a corrected one. The privacy page said less, so it changed.

Commits: fa459fc3c796
