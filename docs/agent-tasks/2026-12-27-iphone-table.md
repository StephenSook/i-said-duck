# The table view in the iPhone and iPad app

Tool: Claude Code, outside Air. It worked in its own copy of the repo, with the Xcode command line tools and simulators.

Asked: show the same table view as the website and the Android app, drawn with the phone's own drawing tools, with no camera and no new library. The same numbers and the same sentences. It may open only after the reveal. Every fact also in words. Fill the screen better than the Android one. Later the same day: say in the row of a seat when an ability covers the spot.

Raw result: the commits on branch app/ios-table, as the agent wrote them.

How it was checked:

- Every made-up round, every place on it, five seats and five moments: each seat is where the flat map has it, at that second.
- How long the spot stays open, when each seat gets there, and "Too close to call." were compared with the website's reader on 2,500 rounds of random drawings. All 2,500 gave the same answer. That comparison was run once and is not in the repo. Nine answers of the same reader are in the tests.
- Four faults were planted in a copy. A mirrored turn was caught by the test of the floor's shape. Time drawn too high, paths at twice the speed and a forgotten wait were caught by the test against the flat map.
- The screen tests open the table, move the time, turn it, and follow a seat from its path and from its row. They ran on simulators of a small iPhone, an iPhone 17 Pro and an iPad, upright and on the side, also with the largest text.

Failed on the way:

- "Too close to call." took ten seconds to work out in a test build. It now looks for the exact edge only when the edge decides the answer, and takes a quarter of a second there.
- The first screen test pressed a row that was half under the main button. The test now scrolls first.
- The new button on the arrows page pushed "Finish with these words" under the main button. Two older screen tests found it. Both now share one line.
- With very large text on an iPhone on its side, the two turn buttons took half the height of the picture. They moved to the words.
- "Open table" lay behind the main button on the arrows page, and the test's tap went to that button. The tests now scroll until it is clear.
- With very large text on the side, a row broke the word "Waiting" in the middle. The eye now sits under the words there.

An iPhone may now turn sideways, only on this page. Every other page stays upright, because of the keyboard fault in the first iPhone task.

Screen tests with the new people in the app, 17 on each device:

- iPad: 17 passed.
- iPhone 17 Pro: 15 passed, 1 failed, 1 is for iPads only. The contrast check of the draw page failed. The colours there measure about 11 to 1. The same test passed when it ran again.
- Small iPhone: 14 passed, 2 failed, 1 is for iPads only. One test did not get past its first tap, and passed when it ran again. The other is still red: the contrast check on the About page measures the notice while only its first few points are on the screen. The app before this task fails there too.

The row with the eye was changed after these runs. After that, only the two table tests with the largest text ran again on all three devices, and the whole loop on the iPhone 17 Pro.

Weak:

- The Android app does not say "Too close to call." yet, and the website does.
- The rule for how long the spot stays open is now written a third time. It should go when the shared reader is here.
- When paths lie on top of each other, a tap on them picks the lower seat number. The rows always work.

Not done: it has not run on a real iPhone or iPad. The tests read what the screen reader is told, but nobody has listened to it.

A person changed or refused: nothing yet. No person has reviewed it.

Later, on the code joined with main: the small iPhone's failure was the check, not the page. The bottom of the screen cut a line of the legal text in half, and the check measured the missing half. The first look now leaves a cut line out, and a second look at the end of the page checks the same text whole. On the small iPhone the whole loop and two of the four table tests passed again after that. The full set was not run again on the other two.

Commits: 0839d37, 3db1902, 55bcbe3, ae51c38, 8c84e4c
