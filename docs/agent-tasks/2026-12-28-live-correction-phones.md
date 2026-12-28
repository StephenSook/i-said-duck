# The coach's reading on both phones

I worked outside Air because this task ran in Codex in a copy of the repo.

## Asked

Show changes to the coach's reading in a live room. Keep the player's place and the room's last line.

## Changed

- Both phones read `coachReading` on `now`, `before` and `control`. They reject bad choices. Removing the field restores our reading. Old saves still use the same format.
- The ring, seat list, replay and comparison use the coach's reading. The arrows stay as drawn. Players cannot edit the reading.
- The reveal keeps its scroll and replay state. One announcement covers a change. The room's last line wraps and appears once.
- Added tests with the shared examples, including `view-revealed-corrected.json` (`madeUp: true`).

## Checks

- Tests first. Four DuckKit tests failed on the old code. All 173 passed after the changes. The iOS app and LiveMapTests passed Swift type checking.
- `pnpm check` passed art, then the sandbox blocked the tsx pipe. Typecheck, lint, build, words, facts, look, scenes, leaks and size passed separately. Facts lists 7 pending items. Web tests passed 1,489 with one skip.
- Phone scripts passed 11 checks. One existing check expects `ON_STOP` and `words.flush()` on one line. Neither file changed.

## Not checked

The sandbox blocked Gradle's lock and server test ports. Approval requests failed. Android compilation, lint and tests did not run. I did not run simulator tests, devices or browsers. Check speech, scrolling, replay, largest text, keyboard, touch and reduced motion at widths 320, 390, 768 and 1366.

## After the agent

- We ran the Android tests, its lint and the DuckKit tests. All of them passed.
- We kept all of its work.

Commits: 247ccb80b40b
