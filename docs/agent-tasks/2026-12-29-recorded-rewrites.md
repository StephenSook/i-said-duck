# Recorded rewrites

I worked outside Air because this task was assigned to Codex in a local copy of the repo.

## Request

Offer the same group's recorded retries on "Change the words". Let the visitor draw one arrow or skip. Keep the comparison, the recording's goals and the private drawing step through reloads and shared links.

## Findings

- The index named only the first try. The drawing step checked the scene and words without checking the group or kind.
- The first result needs the whole session for "They tried again". The next drawing step kept that whole session too.
- The released index and answer files are empty. There are no released scenes. I used `content/made-up/recorded-session.json` unchanged and with an extra made-up try in memory. The sample repeats its original scene.

## Changes

- Keep one index entry per session. Add the later scenes, exact words, kinds, dates and repeat flags. Keep goals and answers out. Rebuild old session headers on append. Old arrow files still use the practice goal.
- Offer exact retries from the same group. Prefer the next try in that session. If the group repeated the original scene, open it before drawing. Other wording keeps the usual similar scene.
- Keep the gallery on the first result. Carry only opened tries into the next pad. Use the selected try's goals and reading for comparison, the last line and the card. Keep only totals for sure and guessing.
- Links identify the public tries in order. A shared drawing link waits for a lock or skip. A shared card link opens the recorded result. The visitor's arrow and card edits stay local.
- In `CoachForms.tsx`, recorded choices add "They tried this." The form says "Draw one arrow or skip." or "Nobody has answered this yet." When a choice repeats the scene, the button says "Try these words". No sentence changed in `Steps.tsx`, `Practice.tsx` or `DrawPad.tsx`.

## Checks

I wrote the tests first. I saw the old code miss later rounds, accept another group's words and carry a later reason into the pad. Further tests failed on shared links and the unchanged sample's repeated scene before I fixed those paths.

- MEASURED. All 56 focused tests passed. `pnpm check:test` passed 1,847 Vitest tests with one skipped. All 19 phone script tests passed.
- `pnpm typecheck`, `pnpm lint`, `pnpm build` and `git diff --check` passed. Release and art checks passed.
- I ran the facts, words, look, scenes, leak and size scripts with `node --import tsx`. They passed. The facts check still lists items for human review.

## Not checked

- `pnpm check` stopped because the sandbox blocked the local pipe for `tsx`. The separate server check could not start its workers on localhost.
- I added tests to `web/e2e/whole-recording.spec.ts`. Playwright listed them. No browser tests ran. The preview server could not listen on port 4391. Approval requests to retry outside the sandbox failed.
- NOT VERIFIED in a browser. Back, reload, shared links, keyboard use, reduced motion, button position and layout at 320, 390, 768 and 1366 px.
- No real recording was available. I left the released files unchanged.

## After the agent

- Claude Code ran the browser tests: 30 passed on a laptop, a phone and a small phone.
- One of the new tests was wrong. After Back, the pad still shows one arrow. It is the visitor's own drawing, which we keep on purpose. The test now checks that nothing from the group is in the pad.

Commits: f76acac2c703, 0f87b3c63945
