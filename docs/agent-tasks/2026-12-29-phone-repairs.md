# Four repairs in the phone apps, 2026-12-29

Claude Code did this outside Air, while it joined the phone work.

## What was wrong

- An iPhone that was opened again said the last line twice.
- In a room with no internet, the reason why a button said no stood under the fold at the largest text size. It stands beside the button now.
- The play button under the replay became another button when the text grew. Apple's own check found it. It stays the same button now.
- On Android, a new test said that the word "Sure" did not fit. The word needs 167 pixels and has 588. The test measured the wrong thing, so the test changed and the app did not.

## Checks

The full rounds passed on a simulated iPhone 17 Pro, a small iPhone and an iPad on its side, at normal and at the largest text size. On a simulated Pixel 10, 27 device tests passed and 2 were skipped, because they need a live room code. Nine had failed first: a pretend television from an earlier try was still on.

One exception was added to Apple's check: names inside the map on the first page. The map's own label reads them out.

**Not checked:** Real phones have not run this version yet.

Commits: 5e0ed7bcaa75, 7ec6765cf99d, 54aaddf10468, 6bdaf557a5d2, 7b7dc7a0d3ed, c2e5c8952cd3
