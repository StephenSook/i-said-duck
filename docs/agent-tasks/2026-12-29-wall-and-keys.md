# A wall and the keys in coach text fields

2026-12-29. Made-up examples only. This task ran in the local Junie workspace, not Air. No commit.

## What was wrong

The solo start panel listened to every keydown, even when a text box had focus. Typing into the sentence hid the panel. The browser test failed on `.start.opens` after the keys were typed.

## What changed

- The start panel now ignores keydown events from inputs, textareas, selects, and editable text. Keys elsewhere and pointer dismissal still work.
- `web/src/map/walls.test.ts` checks every marked crossing in `content/made-up/wall-cases.json` against its made-up map. It checks the route, finger-follow path, and curve for wall crossings.
- The room check sends a straight Pondside path through a wall. The room refuses it with "That is behind a wall. Drag from your dot and go around it." The reveal has no answer and no plan from that path.
- `web/e2e/wall-and-keys.spec.ts` types a to z, 0 to 9, a space, and all four arrow keys into the first sentence, rewrite sentence, and last-line fields in solo and room. It checks the text, focus, URL, and heading. In solo, it also checks that the opening panel stays open.
- No server, contracts, core, spec, web/src/net, or reader files changed. The contract wall cases and local reader use showed no hole. No live-server test ran, so no server file and line finding was established.

## Checks

- `pnpm exec vitest run web/src/map/walls.test.ts`: 1 file passed, 6 tests passed.
- Baseline `pnpm build`: passed. Then `E2E_PORT=4481 pnpm exec playwright test -c web/playwright.config.ts --project=laptop --workers=1 --reporter=line web/e2e/wall-and-keys.spec.ts`: failed on the solo panel check because `.start.opens` became `start`; the room test passed.
- After the fix, `pnpm build`: passed, 351 modules transformed. The same one-worker Playwright command passed both tests. `pnpm check:types` passed.
- `pnpm check:test` timed out on 1 to 3 existing CPU-heavy tests under its default parallel load. No limits changed. `pnpm exec vitest run --maxWorkers=4` passed all 154 files, 1980 tests, and 1 skipped test.
- The three files that timed out in full runs passed alone: no-clash 42/42, weak-words 5/5, and shaky-finger 5/5. `node --test "apps/ios/scripts/*.test.mjs"` passed 26 tests.

No live server browser test or physical device test was run.

## After the agent

- It called one thing a fault that is not one. The opening picture on the first page ends at the first key, on purpose. We left its change to that page out and took that check out of the test.
- What stays are the tests: an arrow through a wall is refused with its reason and never counted, and typing in any coach field stays in that field. We ran them on three screen sizes, 6 of 6.
- Both things worked before. Now a test says so.

Commits: 59042511aca7, 7a3ea6ee429b
