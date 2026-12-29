# The judge's solo path

Stephen requested ten solo website fixes.

I used Codex outside Air because Stephen assigned this task to this working copy.

## Changes

- Recorded groups use the room reveal. The yellow "You" marker moves on the same map and clock. Only the five recorded answers count. The recording keeps its words, date, group size and retries.
- After lock five, explain that seat or press Skip once. Partial rounds reveal immediately.
- `/?example=reveal` plays a labelled made-up example. Shared links can restore the reveal, new sentence or last line from a matching recording. Missing answers, a comparison or a finished card need the drawing again.
- Another team goes to a gone habit first. The card links to that habit's counts. The result and card name who cleared when the words named one other seat.
- The website labels made-up counts and shows why rounds were picked. METHOD now describes live corrections.
- Only unclear habits below 10 later rounds say "Too few". Frequent but unclear habits show the comparison with other teams.

## Checks

Tests for the reveal, count wording, seat line, reword link and round text failed before their fixes and passed afterward.

Vitest passed 1,585 and skipped one. Types, lint, build, words, facts, look, size, art, scenes, leak scan and diff checks passed separately. Both recording files remain empty.

The sandbox blocked the tsx pipe in `pnpm check` and local ports for server tests and Playwright. Approval requests failed. Browser tests were listed only. Layout at 320, 390, 768 and 1366, motion, keyboard and live rooms remain unchecked.

## Phone wording left unchanged

- `apps/ios/Packages/DuckKit/Sources/DuckKit/Words.swift:137`
- `apps/ios/Packages/DuckKit/Tests/DuckKitTests/WordsTests.swift:61`
- `apps/android/room/src/main/kotlin/com/stephensookra/isaidduck/room/Words.kt:122`
- `apps/android/room/src/test/kotlin/com/stephensookra/isaidduck/room/WordsTest.kt:55`

## After the agent

Claude Code ran every browser test. A new line about why we drew a made-up round pushed the map on the first page down, so on a phone the round tag covered the number of rounds. The line is gone from made-up rounds and stays for real ones. Three test helpers did not know the new question about the last arrow. One old test had a player act on a word that was not in the sentence, and the page rightly refused it.

**Not checked:** A person who has never seen the page.

Commits: bc1fefc62b5b, ffe37174973c
