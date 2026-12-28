# First look, 2026-12-27

I worked in Codex outside Air because this task was assigned here.

## Request

Fix the home page and results after a judge's first three minutes. Keep the drawing, replay and word comparison intact.

## Changes

- Introduced the exercise for VALORANT coaches. Kept heading focus for screen readers and removed the heading outline.
- Used `goalResult` and the marked answers. The result separates clearing the spot from walking in. Five holds get "Nobody moved." and the worried faces.
- Put the plan rule next to the count. Rows show different approaches, stops and ability use. The map labels destinations. Both views use stop times.
- Fixed the second round caption. Suggested an answering seat with an ability first, then the earliest arrival. With neither, suggest timing alone.
- Made the phone lock stick below the map and the laptop retry button stick to the bottom.
- Named the team's habit beside the dated counts. Added I Said Duck to the saved picture.

## Checks

- Test first. I saw 14 focused tests fail on the old code across all 12 points. Further failures caught edge cases. All 16 now pass. Layout tests checked CSS rules only.
- Unit tests passed 1,147 with one skipped. Typecheck, lint, art, build and diff checks passed.
- Direct Node runs passed for words, facts, look, scenes, leaks and size. The facts list has 19 manual checks and seven missing items.
- The sandbox blocked the tsx socket during `pnpm check`, the server tests, preview port 4391 and Chromium startup. Approval requests failed. Playwright listed 15 cases and ran none.
- Screen fit, label overlap, keyboard use, reduced motion, the idle example and saved image appearance remain unchecked in a browser. No browser or server stayed open.

## After the agent

- Claude Code looked at the pages. The coach's wires covered part of the new pitch, "Nobody moved." covered the line above it, and one page gave seat 4 two different times. All fixed, each with a test.
- The result said "Nobody cleared it in time" when all five were in time and none used an ability. It now says what was missing.
- An arrow has one time again: when it reaches the spot, or when it stops if it never does.
- No person has reviewed it.

Commits: 1d4405723d12
