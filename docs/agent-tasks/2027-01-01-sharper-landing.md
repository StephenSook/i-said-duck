# Sharper throw estimates

I worked in Claude Code outside Air because the task was started from a terminal.

All examples here are made up (`madeUp: true`).

## Request and changes

The old estimate used twelve aim groups and knew nothing about the map. A throw at a wall and a throw over open ground got the same distance.

- One pair of boosted trees now learns how far along the aim a throw comes down and how far to the side. It sees the place, the height, the aim, the ability, the map and where the walked floor ends ahead.
- The check did not change. The model learns from the oldest three fifths of the matches, the next fifth sets the ring, and the newest fifth is the test. The shuffled aims still have to lose clearly.
- The pass rule was written before the new model was fitted. The choices came from the oldest matches only.
- scikit-learn is new. It runs when the season is built, never on the site or in the apps.
- The build now stops early when its score is missing or belongs to other matches. A map without a walked floor no longer shifts the split.
- /how says that the estimate uses the aim and the floor ahead.

## Checks

- New tests with made-up throws: the model sees the floor ahead, learns an edge and a drift to the left, and loses when the edge is hidden from it.
- The sample was made again with `uv run --quiet python made_up_page.py`. Its Nanoswarm ring is 6 metres and held 194 of 241 newer throws on Mar 14 to Mar 15, 2031. Before, it was 7 metres and held 188.
- All Python tests passed, in four parts.

## Not checked

- A ring is checked only with throws that hurt somebody.
- Time in the round was not tried as something the model can see.

## After the first try

Codex read the two commits and found six faults. Each fix has a test, or is one line.

- An ability with no newer hits stopped the build.
- The shuffled check swapped whole steps, so what the place tells could look like aim. Now only the aims change hands.
- Newer walks shaped the floor the model learns from. Now only the oldest three fifths of the matches do. A map they never played has no ring.
- A square next to a walked one could count as walked.
- A missing score was accepted when dates are hidden.
- The page read the score file twice. Now it reads it once.

Codex read the fixes too and found four smaller faults. Three are fixed, each with a test or one line.

- A newer walk on one map could push another map out. Now the split never moves, and a map without an early floor only loses its own throws.
- A point inside a drawn wall could round to open floor.
- An empty score file was taken for no score.
- Left as it is: a person who swaps the score file during a count and puts it back can still mix two results. Nobody but the builder can do that.

GitHub and two review bots found two more faults in the pull request.

- A Linux computer made a slightly different sample from the same code. The last digits of an angle differ between computers, and the sample is full of ties. Now the numbers are rounded to a millionth of a metre before and after the model. A Linux container (x86_64) and the Mac make the same bytes.
- A ring centre could round into a wall. Now the whole-metre centre itself is checked.

Each has a test that fails on the code before it.

Commits: 693aec5bc2d8, a61130be7e36, ab074899f807, a21008db6e75, 44ffba7e25e2, 2f2aa42ec178
