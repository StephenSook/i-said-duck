# First Android app

Tool: Claude Code, outside Air. It worked in its own copy of the repo, on Stephen's Pixel 10 and on an Android 8 emulator.

Asked: one person plays a whole round alone on a phone with no internet. Draw five arrows, see them together, change the words, play a similar round, compare, make the card. Made-up rounds only.

Raw result: `git show 59f430c4bb` for the app and `git show 446db23fe3` for its rules, as the agent wrote them.

Failed on the way: very fast drags lost points. Time labels covered arrowheads. The test library did not run on Android 17, so a newer one is pinned. The agent planted 22 faults and one got through the tests, so it wrote a test that catches it.

Not tested: the screen reader itself, how the vibrations feel, and turning the release build by hand. An arrow can still cover the name of the place it points at.

A person changed or refused: nothing yet. No person has reviewed it.

Commits: 446db23fe3, 592b52d300, 59f430c4bb, 12b4e4f6d1, f0dbf585d2, b40f481184, 755218a9ab, aeb1ec28e2, 78faf1b4e5, 929b4bcca1, 80c0d6a278
