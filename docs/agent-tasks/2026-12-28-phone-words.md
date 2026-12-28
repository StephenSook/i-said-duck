# The same words on both phones

I worked outside Air because this task ran in Codex in a copy of the repo.

## Asked

Give iPhone and Android the site's words and order. Use one set of made-up cases. Keep room messages and saves as they are.

## Changed

- Draw comes first, then Play the example and Use my words. The ring names the ability and shows the count. The dates stay with the note. Neither phone had a menu for a single team.
- "Drag where you go" sits above the map. "Stay here" sits with the places. Each reason button includes the short line a screen reader should read with it.
- Compare says who had the job before and after. It includes the same words tried again when available. A close call says what could change and ends with "So we do not score it."
- The apps already showed all plan rows. The tests now check all five without opening the explanation. Maps and printed cards draw paths before arrowheads.
- The button and page say "Finish with these words" when there is no job to give. Otherwise they say "Write the last line".
- An open card says the job is open once. Seat lines keep the move or say who did not draw. Old notes keep their warning. The screen, print and picture use the same seat lines, count heading and reminder. Copy for team chat is the main button.
- The lock time stays in memory. After a saved round opens, the card says the answers were locked before anyone drew. The save has no time to show.
- Removed the web test exceptions for open cards. The three test suites read the same 10 comparisons and 10 close calls in `content/made-up/phone-change.json`. The sample says `madeUp: true`.

## Checks

- Tests first. Without the exceptions, 5 web cases failed on the old samples. All 57 focused cases passed after the changes. The new comparison tests also caught a path too close to the edge. All 11 passed after I fixed the sample.
- `pnpm test --maxWorkers=4 --reporter=dot` passed 1,443 tests in 112 files with one skip. Typecheck, web lint, art, build and `git diff --check` passed.
- `pnpm check` stopped when the sandbox blocked the tsx pipe. Words, facts, look, scenes, leaks and size passed separately with `node --import tsx`. Facts lists 19 manual checks and 7 pending items.
- Swift parsed the app and test files. A temporary Swift executable ran selected checks from the tests with plain assertions. They passed for shared examples, close calls, coach readings, live seat lines, reopening rounds, Letter and A4 PDFs and the shared picture size. It left out SavedPlay.swift and did not run the app.

## Not checked

The sandbox blocked `swift test` and the server test workers' local ports. Approval requests failed. I did not run Xcode, Gradle, Android lint, Android debug or release tests, phone UI tests or a browser. Layout at 320, 390, 768 and 1366 wide, large text, screen readers, keyboard, touch and reduced motion still need device checks. No commit.

## After the agent

Claude Code read the change and ran both phone test sets. They found that the shared card no longer said its counts are made up. The phones and the site say so now. The changing message had moved above the map on both phones, so a warning would have moved the map under a finger. One fixed line sits there now, and the message is below the map again. The site had the same fault, and the browser tests found it. All Android tasks and 168 Swift tests passed after that.

Commits: b22ef65179a1
