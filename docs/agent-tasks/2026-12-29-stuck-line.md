# A line that stops short

I worked outside Air because this task ran in the local Codex copy.

## Request and change

Tell the player when a drag stops more than 3 metres short. Keep the drawing, the lock rules and the limit on detours.

Web, iPhone and Android now use `stoppedShort` at lift. The same 10 made-up cases cover the distance boundary, a diagonal, lifts off the map, wall faces and the point limit. The Swift test checks that its bundled copy matches the shared file.

The drawing screens reuse "That is behind a wall. Drag from your dot and go around it." The hint has room to wrap. It clears on a new touch, a place choice, staying or clearing the line. The point limit takes priority. A stationary tap keeps its own check because a tap near the dot can leave the line at the dot.

## Tests first

- Before the fix, Vitest could not load the missing helper and three script checks failed on the missing `told` count or flag. Swift failed to compile because Stroke had no `stoppedShort`.
- I wrote the Android checks first too. Gradle could not open its cache lock. A repo cache hit a blocked lock socket. I did not see a Kotlin test fail or pass.
- I wrote the screen tests before changing the screens. The browser could not start. Later I replayed the same pointer events against HEAD and the working copy with simulated React hooks and map coordinates. Both kept the path from (6, 6) to (24, 2) when the finger lifted at (33, 2). HEAD had zero wall status messages. The new pad had one. The replay also checked cancel, a queued move, a blocked tap, place, stay and lock.

## Checks on 2026-12-29

- All inputs were made up (`madeUp: true`). `pnpm exec node --import tsx scripts/shaky_finger.ts` printed the new column. Of 9,360 Pondside tries, 843 stopped short and all 843 would get the hint. Across all maps, 11,430 tries gave 843 stuck and 843 told. This counts decisions only.
- `pnpm exec vitest run web/src/draw web/src/map scripts/shaky_finger.test.ts` passed 114 tests. All 231 DuckKit tests passed in sequence. Swift syntax checks and all 16 phone script tests passed.
- Type checks, lint, words, look, scenes, art, releases and `git diff --check` passed.
- `pnpm check` stopped at the sandbox block on the tsx pipe. Run separately, the facts check found 25 matching log rows against 23 listed. I left the log and facts alone.
- `pnpm test` reported 1,820 passed, four failed and one skipped. One suite also failed to load. The failures, build and Playwright preview all reported "Missing commit for Shaky finger map check".

## Not checked

Playwright listed the new tests but ran none. A separate Chromium launch failed on a macOS permission and the process exited. Requests to run outside the sandbox failed. Neither phone app was built or run. I could not verify the four widths, button sizes, keyboard use, reduced motion, layout stability or one spoken announcement on a device.

## After the agent

- Claude Code joined it with the "one word" step on Android. Both had changed the same lines.
- 622 Android tests and 231 iPhone package tests passed on the branch before that join.

Commits: 413fb1a062f8
