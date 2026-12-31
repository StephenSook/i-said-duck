# Check every Android control for a name and room to press

Junie wrote the check outside JetBrains Air and stopped before its record. We wrote this record from its code and from our own runs.

## What was wrong

- The iPhone app had an automatic check of its controls. The Android app checked its buttons only in one long test, and not its sliders or double names.
- The new check found two time sliders, on the reveal and on the table. A finger had 44 dp of height there, under the 48 dp we ask for.
- With no Bluetooth, "Play with no internet" could stay on a page with no button at all.

## What changed

- `Named.kt` reads every control on a page. It reports one with no words, one under 48 dp, and two with the same words.
- `NamedTest.kt` opens the pages of a whole practice, twice: at normal text size and at double size. It fails if a page has no control, or if the whole run saw fewer than 60.
- Both sliders are 48 dp high. The waiting page has a "Back" button.

## After the agent

- Junie's own slider change did not work: its test still failed with 44 dp. The size sat on a layer that the slider did not share. We joined the two layers.
- Codex read the change. A filled field could pass with no label, and two controls with one name could hide behind different values. The check now reads the name alone.
- Greptile asked for a test of the check itself. Four planted faults are in it now. The first run missed a button of 40 dp, because Android stretches the touch area it reports. The check now reads the button's own size.
- Junie also made a Bluetooth room start in a second place. The app did not need it, so we took it out.

## Checks

- We took the words off the reveal slider. The check failed with "control 559 has no spoken words". We put them back.
- With Junie's slider the check failed with "399.0 by 44.0 dp touch area, under 48 dp". With ours it passed.
- All Android tests passed: 340 cases in the app, plus the room tests, the nearby tests and the release lint.

## Not checked

- The check walks the pages of one practice. It does not open a joined room, the page that compares two rounds, or a card made with other choices. It counts a button again on every page.
- It cannot see a control that tells the phone nothing about itself.
- We did not listen to TalkBack on a real phone for this change.
- "Coach a room online" is not opened here, because this build has no server.

Commits: e2bc726ff61b, d7535f6bd92a, ebeea9513ce4, 7ee681dc239e
