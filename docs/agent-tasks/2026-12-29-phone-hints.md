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

## After the agent

- Claude Code read every changed line. No sentence changed, and nothing the first website run cut was cut here.
- Android: 732 checks passed, and both the test and the release app build. The agent could not run them.
- The agent removed the line that kept the table's seats in place, so on iPhone they moved down when a seat was followed. Android did this before today, by 70 pixels in the test. Both apps now keep room for two lines, and a test fails when the seats move.
- With the iPhone on its side, one table test failed. Two helpers in the test took a button next to the picture for one on top of it, and scrolled away from the slider. Claude Code fixed one, saw the test fail again, and then found the other. The app was right.
- iPhone: all 31 screen tests passed on simulators, spread over an iPhone SE, an iPhone 17 Pro and an iPad. The table and sideways tests ran again after the last fix. Some others ran on the version before the table fix.
- Not checked on a real phone, and nobody has listened to it with VoiceOver or TalkBack.

Commits: 1f4d1424a3ab, 4e78294c2a71, a22a7a3af537
