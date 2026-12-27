# Close calls on both phones

Codex worked outside Air because Stephen assigned this change in the local iPhone branch with a fixed list of files.

## What changed

- Used the website's [result and shared line](../../web/src/local/lines.ts), [finish check](../../web/src/local/room.ts) and [coach form](../../web/src/ui/CoachForms.tsx).
- Both phones keep one result per reveal. Android reads the arrows and replays saved rooms off the main thread.
- A close call leaves the choice to the coach. The card and the share sheet use the same words. See [Same answers](../SAME-ANSWERS.md).
- Moved the iPhone goal choices under "Use my words". Android already did this. Both show a refusal when closed.
- Updated both screen walks. Added a check for Android reopening an uncertain round with the coach's open choice intact.

## Checks

- Wrote the finish tests first. Both suites failed on the old rules. The shared finish case only covers a miss, so both suites use the existing pond-2 table exercise (`madeUp: true`) for uncertainty.
- DuckKit passed 90 tests with a local Clang cache. Read the Swift screens twice and parsed them. The UI test source passed type checking against the simulator SDK. The sandbox blocked the app's Swift macro service.
- The sandbox blocked Gradle's distribution lock. Ran the room sources and tests directly with the cached Kotlin compiler and JUnit. All 54 tests passed. Compiled the Android app and test sources separately with cached libraries and the Android SDK.
- No app builds or UI runs. Screen readers, large text, touch sizes, rotation and frame timing still need a device check.

The website and shared cases stayed unchanged.

Commits: 35917459e41b, 48ce81e, 11b2820, a26a5d8

## Checked afterwards, by Claude Code

- Read every change. The whole Android check passed outside the sandbox.
- All 12 Android screen tests passed on a real Pixel 10.
- The iPhone and iPad screen tests ran on three simulator sizes. Three failed at first. One looked up a card by a name that is too long for the tool. Two times the audit called dark ink on a plain page too faint. The tests now measure that themselves and still catch faint text (736a2715a45e). The failed ones passed on a second run.
