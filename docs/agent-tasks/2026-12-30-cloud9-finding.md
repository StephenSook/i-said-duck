# The habit map opens on what a team should know first

Tool: Claude Code, outside Air. The session was started from a terminal.

Asked: put the finding for our own team where a judge sees it.

**What was wrong**
- The note about an old habit stood at the bottom of the habit map. Nobody scrolled that far.
- It gave two numbers but not what they counted, so only a person who plays could read it.
- "What attackers used nearby" listed every row. A full season has more than 26 for one habit, so the letters ran on into brackets, and rare uses came first.

**What changed**
- With real matches the map opens on the first old habit, with its later matches open. The made-up season still opens on a habit to guess. A link to a habit still opens that habit.
- The page for judges says the same finding in words: the habit, both counts, where they went later and the dates. One press shows it on the map.
- It names a new spot only when that spot is busier than the old one and has at least a third of the later rounds.
- The list shows the eight most common uses. "Show all" gives the rest. After Z come AA and AB. The events wait behind a press.

**What went wrong on the way**
- The first try was a card above the map. The browser tests caught it: the map, the count and the main button no longer fit on the first screen. We took the card off that page.
- We built the site in the folder that a browser test was reading. Two tests failed for that reason alone. They passed on a clean run.

**Checked**
- `pnpm check`, with six new tests. The browser tests of the habit map, the match files and the page for judges, at laptop and phone size.
- By eye at laptop and phone size, with this build and the match season that judges get.

**Not checked:** a real phone, a screen reader, and a person who coaches. No person has reviewed the code.

Commits: 92ae94e156e0, ebaf6eea7c73
