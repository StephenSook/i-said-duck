# Result words

Codex worked outside Air. No commit. The examples use made-up scenes with `madeUp: true`.

## Request and changes

Make each result clear to a new player. Keep empty seats empty, explain the map, show tapped words and give one main next step.

- Each map or card describes one round. The reveal, comparison, saved group and card use the same caption. It also goes into print, chat and the picture. One person can draw three or all five arrows. Shared play counts seats because the room cannot tell how many people shared them. A browser repeat tells us only what that browser showed. Saved answers cannot tell us who saw the round before.
- The map and sentence use one decision. No answers give no outline. A clear miss shows a faint outline and "Nobody took this job." A late arrival, a late ability and an uncertain reading each get their own words without that outline. An ability can cover the spot even when the arrow stops short. Every seat that covers it lights up.
- "Players said" marks tapped words with an underline and leaves the rest grey. Without taps the sentence stays plain. The table shows up to three rows. A keyboard can open the remaining plans. Other actions stay available with less emphasis.

## New wording

- "Seat 1 reaches the spot after the first attacker goes in." This names who goes first. Seat numbers come from the answers.
- "A white circle shows when a path stops outside the spot." This explains the clock symbol and what its time means.
- "You can see if the plans changed. We cannot tell if the new words helped." This separates the visible change from its possible cause.

## Other owners

- `web/src/routes/Saved.tsx` line 114 still assumes five players. Suggest "Draw what you would do. Then see the saved answers." At lines 146 and 159 use "You and the first group" and "The first group". Pass the session history to the caption if the page should also identify repeated maps.
- `web/src/routes/Coach.tsx` line 178 skips Reveal on small screens. Include `groupLine(now, false, sawBefore(now, seen))` there.
- Android keeps its own map and late lines in `apps/android/room/src/main/kotlin/com/stephensookra/isaidduck/room/Words.kt` lines 102 and 112. The caution is in `apps/android/app/src/main/kotlin/com/stephensookra/isaidduck/screens/Reveal.kt` line 237. `LiveRoundTest.kt` lines 50-51 expect the old wording.
- iPhone keeps all three map, late and caution strings in `apps/ios/Packages/DuckKit/Sources/DuckKit/Words.swift` lines 159, 166 and 30. `apps/ios/App/Screens/Compare.swift` line 16 uses the caution. `LiveRoundTests.swift` line 111 and `WordsTests.swift` line 92 check the old text against the web source. Expect those checks to need updates.
- I found no copy of "Hollow numbers stop somewhere else." in either app. I left the routes and both apps unchanged.

## Checks

- Test first. On the original code 17 of 25 focused tests failed. These included a figure for an empty round and a drone that covered the spot despite stopping short. Further tests caught late ability wording, five faces for three answers and a solo empty round called live. The final focused run passed 29 of 29.
- `pnpm test` passed 869 with one skipped. Typecheck, lint and build passed. The direct Node runs of the facts, look, words, scenes, leak and size checks passed. The facts check lists 19 manual comparisons and seven missing items. `git diff --check` passed.
- `pnpm check` passed the art check, then stopped at `check:facts`. The sandbox denied the tsx socket. The Playwright preview could not listen on port 4391. Requests to run outside the sandbox failed. Playwright listed 27 reveal cases. No browser opened. Layout at 320, 390, 768 and 1366 pixels with 200% text, keyboard, reduced motion, print and image output remain unchecked in a browser. I did not run phone tests.

## After the agent

This task was sent to Air first. The AI credits had run out and Air gave back an empty report, so the same written task ran in a plain Codex session. Claude Code ran the browser tests after the branches were joined.

Commits: e52ab15854ac
