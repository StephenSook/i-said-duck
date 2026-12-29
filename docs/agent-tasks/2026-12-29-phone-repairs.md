# Four repairs in the phone apps, 2026-12-29

Claude Code did this outside Air, while it joined the phone work.

## What was wrong

- An iPhone that was opened again said the last line twice.
- In a room with no internet, the reason why a button said no stood under the fold at the largest text size. It stands beside the button now.
- The play button under the replay became another button when the text grew. Apple's own check found it. It stays the same button now.
- On Android, a new test said that the word "Sure" did not fit. The word needs 167 pixels and has 588. The test measured the wrong thing, so the test changed and the app did not.

## After one more review

Codex read the joined branch and named eight things. Claude Code checked each one in the code. Four were real and are fixed:

- "Show room on the Lock Screen" took itself away when the phone locked. An earlier repair did that. The last update stays now and says to open the app. A new test leaves the app and looks for it.
- "Start again" on iPhone could bring back words typed for another opening.
- When a map does not load, both apps said to ask for a new code. The seat is taken, so no new code would work. They say to ask for a new room.
- On the website, an old page of the same seat could replace the answer the room already had.

The tests in `apps/ios/scripts` ran in no check, and one had gone out of date. `pnpm test` runs them now.

Then three reviewers on GitHub read the pull request. Four more fixes:

- On iPhone, a new line kept the level of a saved arrow. On Android, it always got the ground. Both take the level of the player now, as on the website.
- On iPhone, an older round whose map was gone hid the arrows of this round. Now only the comparison is missing.
- Both phones refused a season file with a place on level 10, which the website allows.
- Qodana stopped the pull request for one old-style line in `Season.kt`. We changed a line in `Recording.kt` first, by a guess that was wrong.

Not changed: a page left open from before this version cannot read a round with the new field, and needs a reload. A choice that was tapped but not sent is lost on a reload.

## Checks

The full rounds passed on a simulated iPhone 17 Pro, a small iPhone and an iPad on its side, at normal and at the largest text size. On a simulated Pixel 10, 27 device tests passed and 2 were skipped, because they need a live room code. Nine had failed first: a pretend television from an earlier try was still on.

One exception was added to Apple's check: names inside the map on the first page. The map's own label reads them out.

**Not checked:** Real phones have not run this version yet.

Commits: 5e0ed7bcaa75, 7ec6765cf99d, 54aaddf10468, 6bdaf557a5d2, 7b7dc7a0d3ed, c2e5c8952cd3, 32254feaaf39, f01f96204712, 8ba5ec812502, a26cfc625aad, 2abe449c3861, 0d036760660a, 29377b3a2492
