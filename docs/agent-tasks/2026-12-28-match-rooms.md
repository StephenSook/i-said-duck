# Live rooms and saved rounds on other maps

I worked outside JetBrains Air because this task ran in Codex.

## Asked

Draw each live or saved round on its own floor. Show where the counts came from. Clear the round when the server switches it off. Keep the first button under 140,000 bytes.

## Changed

- The site checks Pondside, then the page's season, then the other packed floors. Both the name and the madeUp flag must match. The extra floors load on demand. Missing floors keep the existing messages.
- The coach, seats, big screen, table, comparisons, card and saved link use the chosen floor. Walks start at the seat in the round. A seat that starts at a place no longer hides that choice from other seats.
- Each round supplies its own count label. In the lobby, the coach sees the source for each habit. Habits with the same source share a label. Players wait for a scene.
- A permanent close clears the view on a page with a selected season or after a floor other than the sample. A lost connection keeps the view during retries. The server uses the same close code for other closures. The ordinary bundled Pondside room keeps its existing result on close.
- The browser test uses a second season with a renamed rooftop place and different seat starts. The room file in this checkout only has Pondside. The test builds its pair from the packed rooftop examples. All files use made-up data (`madeUp: true`). Only unit tests change the flag in memory.

## Checks

- Tests first. All five initial tests failed on the old code. The room rejected rooftops and the mixed lobby showed one label. A later test caught the missing place when another seat started there. All eight new unit tests pass. No existing tests changed.
- Node 24 ran `pnpm test`. 1,688 passed and one was skipped across 127 files. The tests include rendered match screens, a saved result, and a connection that drops and then closes.
- Type checks, lint, build, art and release checks passed. The facts, look, scenes, words, leak and size scripts passed with `node --import tsx`. The release check saw zero released rounds and two room rounds.
- The size script measured 137,850 bytes in five files before the first button. Vite's import list kept the room and floor code and extra maps off that path.
- The upload dry run accepted nine season files and the room file. I checked the five walks to Sky door. Playwright listed the new test.

## Not checked

`pnpm check` stopped at the facts script. The sandbox refused the local pipe used by the tsx launcher. It also blocked `pnpm size` through that launcher. Wrangler and the server test workers could not listen on localhost. Requests to run outside the sandbox failed at approval.

The server suite and browser test did not run. I did not verify the database upload, seven live screens, saved link, switch-off or layout in a browser. The test covers keyboard input, reduced motion and widths of 320, 390, 768 and 1366 px.

Run this file alone because the local switch affects every room in that database.

```sh
pnpm build
LIVE=1 E2E_PORT=4391 pnpm e2e --workers=2 --reporter=line --project=laptop match-rooms.spec.ts
```
