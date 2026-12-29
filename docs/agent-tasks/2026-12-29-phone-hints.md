# One hint on busy phone screens

I worked outside Air because this task ran in the local Codex copy.

## Request and choices

Show one hint on both phones. Keep the same words and screen reader access. Leave the website alone.

- A start dot is empty. A path or Stay here hides the drag hint but keeps its space. VoiceOver uses the map hint. TalkBack keeps the description. The place picker keeps its label and gets the extra help.
- Only waiting pages show the iPhone reminder or Android alert offer. A reason, a pending send and a choice to open early are not waits. VoiceOver gets the reminder on About. TalkBack keeps the alert action on the room message. Room updates still work the same way in code.
- Follow help moved to available seats. I kept the stripe key and timing source as chart facts. Both reason notes, warnings and stop controls stay.

## Checks

Tests first. New Swift tests failed to compile against the old code because the helpers were missing. A source check found all six old hint sites, then passed after the edits.

No old screen assertion needed removal. I extended LoopTests and NearbyRoomTests on iPhone and DragTest, SessionTest, NearbyScreenTest and TableScreenTest on Android.

Swift needed a local module cache and `--disable-sandbox`. DuckKit passed all 231 tests in sequence and on a parallel retry. The first parallel run failed orchardDrags. Limits stayed unchanged.

`pnpm check` stopped at the blocked tsx pipe. Approval failed. Separate words, look, facts and Swift syntax checks passed. `pnpm test` passed 1,814 tests with one skip, plus 16 phone scripts.

Gradle and the simulator cannot run here. Neither app was built. Screen tests, widths, button sizes, keyboard, motion and spoken output remain unchecked.
