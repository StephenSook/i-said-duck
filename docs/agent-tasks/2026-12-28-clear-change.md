# Who had the job?

I worked outside Air because this task ran in Codex in a copy of the public repo.

## Asked

Say what changed above the maps. Match the story and Example headings. Explain close calls and make the clock, arrows and five plans easier to read.

## Changed

- Compare gives the job once above the maps. It uses the rounds on screen, including a same-words round or a recorded round. It still says we cannot tell if the new words helped.
- The story and Example share the same job sentence. For a clear, passing the spot does not count. An ability can clear it from outside. A coach reading names the coach as its source. An empty seat stays empty.
- The reader gives a yes or no for certainty. I checked how it changes the spot size and shakes paths in `core/geometry/src/read.rs`. The page uses public geometry functions to check the spot edge, arrival time and ability reach. When it cannot pick one arrow, it says what a wobble could change.
- The pill stays near the ring on narrow maps. The time strip starts at 0 s, explains both marks when mixed and says when a seat passes the spot. All five rows show. The map and replay draw all lines before the heads.

## Checks

- Tests first. All 13 initial cases failed on the old code. I added a case for going around after entry. All 14 now pass. The tests use rooms from `web/src/local/room.ts` with `madeUp: true`. They check both strokes for each head and their order.
- I updated `IdleDemo.test.tsx`, `example.test.tsx`, `result.test.tsx` and `no-clash.test.tsx` for the new headings, single comparison, explanations and visible rows. Only the clock import changed in `say.test.ts`.
- The browser checks in `story`, `idle-demo`, `first-look`, `look` and `reveal` follow the new words and rows. The robot and film steps now find the count below the heading.
- `pnpm check` matched 71 art files. The sandbox then blocked the tsx pipe. The approval request failed. I ran the scripts separately with `node --import tsx`.
- `pnpm check:test` passed 1,427 tests in 111 files with one skip. Typecheck, lint, build, words, look, scenes, facts, leak scan, size and `git diff --check` passed separately. The first button took 149,847 of 150,000 bytes. The facts check still lists 19 manual comparisons and 7 pending items.

## Not checked

After the build, `E2E_PORT=4391 pnpm e2e --workers=2 --reporter=line clear-change.spec.ts` could not bind the preview port. The approval request failed. Playwright listed three cases. No browser opened. Keyboard use, reduced motion, pill placement and layout at 320, 390, 768 and 1366 remain unchecked. I did not run the separate server suite, robot or film capture. No deployment or commit.

## After the agent

Claude Code read the change and took the pictures of all 152 states. They showed the coach's face over the new line on a phone. The line now leaves room for it. "So we do not score it" came back beside the reason.

Commits: c71a06765024
