# Habit map extras

I worked outside Air because Stephen assigned this copy to Codex.

The request was to add six answers to the habit map and keep the main view quiet. All examples use made-up season data (`madeUp: true`).

## What changed

- Us opens the same "If not here, then where?" counts as Them.
- Open the rounds under the headline to compare all first matches with other teams. Both bars use 0 to 100 percent. The counts and dates stay in text. Screen readers skip the bars.
- A gone habit gets one dashed line on the full later map only when the season lists a new spot for that team, map, side and ability. A second spot alone does not qualify. See the two rules in `docs/METHOD.md`.
- When the two first spots differ by at most two hits in the same rounds, a line names both places and counts. It stays off filtered samples. The habit list and counting rule did not change.
- Check an old note checks the first 40 nonblank lines in order and warns about extra lines. Each line needs a team, map, side and ability. A place is optional. Unknown or mixed names get "Could not match this line." The single-note menus still work. The page keeps the text in memory.
- An empty result offers the fewest filter changes that open a habit for that team. Ties keep the ability first, then follow the usual habit order. The button names the changes. There is no suggestion if the team has no habits.
- No new page or dependency. The extra details open on a tap.

## Checks

- Tests first. I saw all six new cases fail on the old code, then pass. Two more failures caught a valid patch being cleared and a second spot being treated as new. Both fixes passed.
- All 140 habit tests passed. The in-memory form test checked mixed verdicts, blank lines and the 40-note limit. The full Vitest run passed 1,732 tests in 132 files with one skipped.
- Type checks, lint, build and `git diff --check` passed.
- `pnpm check` passed releases and art, then the sandbox blocked the local pipe for `tsx` during facts. I ran the facts, words, look, scenes, leak and size scripts separately with `node --import tsx`. They passed. The facts script still lists 19 manual comparisons and 6 missing items.

## Not checked

- The sandbox denied local ports. No server worker tests or browser cases ran. Approval requests for the full check, server tests and browser run failed.
- Playwright listed six cases for `web/e2e/habit-extras.spec.ts`. The preview could not listen on port 4391. Layout at 320, 390, 768 and 1366 pixels, button sizes, keyboard use, reduced motion, screen readers and browser network privacy remain unverified. The robot walk did not run.
- The bundled season has no matching gone and new pair or near tie. Tests use made-up examples for those cases. No live site or real data was used. No commit.

## After the agent

Claude Code read every changed line and put two things back. A team with no habit at all had lost its button to another team's habit. And one pasted note got "could not match" while the menus beside it showed a whole choice. A test covers each now. In real browsers at three sizes, 137 tests passed on a laptop and 136 at each phone size.

**Not checked:** No coach has pasted a real note sheet.

Commits: f532e2bff06a, 7432ff78366e
