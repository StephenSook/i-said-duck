# The story page

Tool: Claude Code, outside Air, in its own copy of the repo.

Asked: a page that tells a stranger in under a minute what the product does, with one big joke, moving parts that can be stopped, and one clear button into a round. Put each big drawing in its own file, so a better one drops in with no code change.

Raw result: `git show 4873e07` for the drawings, `git show 707e6fb` for the page and `git show e8d3d4f` for the links and the tests.

How the drawings are made: a Python program with one set of rules for heads, hands and wires prints each SVG. Another AI agent wrote it. `pnpm art` prints them and names the layers. No picture was traced or copied. The program was kept outside this repo at first. It is in `tools/art` now, the same kit that prints the people, and a check fails when a file differs from it.

How the big moment works: the tangle and the straight wires are two drawings with the same part names. Each wire is measured at 91 points in both, and redrawn between them while the page scrolls. A press does the same. With less motion on, both pictures stand still, one after the other.

Failed on the way:

- The turning disc had no width at first, and the coach's hand covered the words on very wide screens.
- The duck waited out of sight above the page and swallowed presses on the first button. The keyboard test found it.
- The straight wires showed through the tangle, because a way to hide them did nothing on that kind of element. Seen by eye. A test now counts one of each person and one of each wire at seven points along the way.
- The sun behind the crowd was a square with round corners.
- Getting the wires ready held the page up for about 150 ms on a slowed computer. It is done now while nothing else goes on.
- A wide picture of the doorway hung in the air beside the disc, so the tall one is used on every screen.

Not done: nobody has tried it on a real phone or with a screen reader. No stranger has read it yet.

A person changed or refused: Stephen picked the drawing style and the tangle as the main joke before this was built. No person has reviewed the finished page.

Commits: 4873e07, 8bf62a9, 707e6fb, e8d3d4f
