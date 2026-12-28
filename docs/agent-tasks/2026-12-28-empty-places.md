# Empty places

I worked outside Air because this task ran in Codex.

## Asked

Give saved sessions a full page, shorten the route guide and use the empty space under the habit map.

## Changed

- Saved links use the existing poster and drawings. A missing session has a First page button. A failed read offers Try again and First page. Try again reads the same link again. It does not send an arrow.
- The opening page and seat picker share a card. The hidden seat buttons reserve their space. The heading gets focus once, without a second live announcement. The coach drawing sits beside the similar round form on wide screens.
- Edit the route gives the map size from the top left, both limits of the spot on each axis and its middle. The fields, buttons and screen reader lists of walls and route points remain.
- Empty filters leave out the rounds column. The notes share the existing grid from 1024 px up and stack below that. A result keeps its rounds and notes columns.
- All examples use the repo's made-up data (`madeUp: true`). No phone or server code changed.

## Checks

- Tests first. On the old pages, the saved link and similar round tests found no poster. The route test found the list of corners. The habit test found an empty first column. All four passed after the changes.
- The first full Vitest run timed out in one reveal test. With three workers and the same time limits, 1,407 tests passed and one was skipped.
- I checked the middle of each of the eight made-up spots against its outline, map and walls. All eight were inside and clear of walls.
- Node 24 passed the type checks, lint, build, art, scenes, words, facts, look, size and leak checks separately. I used `node --import tsx` for the scripts. The leak check first flagged a timestamp in my temporary Vitest report. I removed that report and the scan passed.
- The first button needed five files in both builds. I measured 149,551 compressed bytes before and 149,568 after, below 150,000. No first page source or shared style changed.

## Not checked

- The sandbox blocked the tsx pipe in `pnpm check`, the server test workers and the browser preview on port 4391. Approval requests failed.
- Playwright listed 27 cases but none ran. The tests cover 320, 390, 768 and 1366 px, 200% text, keyboard controls and reduced motion. The habit tests also cover 1024 px. I could not inspect the pictures, measure a layout jump or try the buttons in a browser. I did not listen with a screen reader.
- No browser or preview stayed open. No commit.

## After the agent

Claude Code read the change and ran what the sandbox could not. The pictures of all 152 states passed at both sizes. The browser tests of the saved session, the pad and the habit map passed, 205 tests. Looked at the six changed pages at 390 and 1366 wide. Nothing had to change.

Commits: e3f4552a4cc3
