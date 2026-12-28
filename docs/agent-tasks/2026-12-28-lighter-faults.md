# Four fixes for the lighter first page

I worked outside Air because Stephen assigned this repo copy to Codex.

## Asked

Test each fault first. Keep the first button under 140,000 bytes. Keep the existing tests and page text, except the retry label.

## What changed

- The first form opens from the saved habit, scene, room id and passing choice. It shares the room checks with later rounds. A bad save still gets the restart notice. Only later rounds need Steps to check answers.
- Words written while the season loads take priority over the link and saved history. An online retry skips the automatic reload while a draft is waiting or only in memory.
- Each step keeps its own save result. Returning to the drawing after a retry keeps the "Not saved" warning.
- "Try again" stays in place with aria-disabled and says "One moment" while waiting.

## Checks

- I saw six new unit cases fail on the old code across all four faults. I added a check for later rounds and extended two cases. All seven passed after the fixes.
- I called the online retry handler with four failed requests. It reloaded before the draft and after clearing it. It kept the tab open for both the season draft and words held only in memory.
- Node 24 passed types, lint and build. Vitest passed 1,463 tests and skipped one. Art, words, look, facts, scenes, leak scan, size and git diff checks passed. Facts still lists 19 manual comparisons and seven gaps.
- I measured 137,447 bytes before the changes and 137,907 after, across five files. The sample uses madeUp: true.

## Not checked

The sandbox blocked the tsx pipe in `pnpm check`, the server test sockets and Playwright on port 4391. Chromium could not start. Approval requests failed. I ran the script checks with `node --import tsx`.

Playwright listed five new cases in three projects. No browser tests ran. Reload, keyboard focus, reduced motion and layout at 320, 390, 768 and 1366 still need a browser check.

## After the agent

Claude Code read every line and kept the four fixes. One new browser test failed when it first ran. It asked for a "Try again" page when the first script itself never comes, and no script can show that page. The site stayed blank there, also before this change. Now the page holds a short message that needs no script. It shows after eight seconds, with a way to open the page again. The test checks that.

Commits: 58264d527209
