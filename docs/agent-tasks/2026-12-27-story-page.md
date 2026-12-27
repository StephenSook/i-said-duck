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

## 2026-12-27 review fixes

All twelve reports failed in browser tests against the original story build. The tests came first in ae0448b.

| What failed | What changed |
|---|---|
| A late or absent idle callback let two poses show near the start. | Hide the destination from first paint and apply the first pose when the groups move. |
| Sticky cards cut off sentences and questions at 400% zoom. | Below 640 CSS pixels of height, use the plain list and stop the throw timeline. On very short screens show both wire drawings in order too. |
| Links from deep in the story opened other pages partway down. | The shared router starts a link at the top and remembers each history entry for Back. |
| Menu links took focus below the screen. | Limit the sheet to the dynamic viewport and scroll inside it. |
| Pinching over the disc left the scale at 1. | Allow pinch zoom and drop the swipe on a second touch. |
| Sampling occupied 499 and 777 ms on two fresh loads with sixfold CPU throttling. | Print 91 points per wire in both shapes and sizes with pnpm art. The scene check caught a deliberate change to wires.json. Regenerating it restored the file. |
| Three lazy pictures stayed broken after reconnecting. | Keep the description in the picture space and retry failed images when the browser comes online. |
| The opening action was below the fold in landscape and at 200% zoom. | Use a smaller title, tighter gaps and a side by side opening where it fits. |
| Tab from Next put Skip cards off screen. | Cap the focus margin by viewport height and let the bar scroll away at very high zoom. |
| The picture descriptions named a seat outside the crop and omitted the word change and uncertainty. | The descriptions and refresh script now include You, Somebody changing to Seat 2, and Too close to call where visible. |
| Hidden poses kept 26 and 28 animation clocks running. | Disable loops under hidden groups at either end of the tangle. |
| Delaying the fonts by 700 ms moved the title. Laptop layout shift was 0.0289. | Reserve the title space and wait for its font before the entrance, with a time limit if loading stalls. Keep the 0.01 limit. |

Compared opening, hanging letters, wires, disc and cards before and after at 1366x768, 1440x900, 390x844 and 360x640. Also tried reduced motion and browser zoom at 200% and 400%. The bundled browser download was blocked, so the checks used installed Chromium. Phone checks used emulation. No physical phone or screen reader was used.
