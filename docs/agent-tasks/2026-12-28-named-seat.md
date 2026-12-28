# The result says when another seat did it

Tool: Junie.

**Asked:** A coach can write "Seat 2, clear the alarm box before we go in." If Seat 3 clears it alone, the marked answer "one player clears it" is met and the page said "Seat 3 has the job." with no word about Seat 2. Keep the reader and the contract. Fix the words on the website. Add one small function that finds the seat a call names, use it where the result says who has the job, keep the comparison, big screen, card and player lines in agreement, teach `no-clash.test.tsx` the new fact, add a browser test at 320, 390 and 1366, and say what the phone apps would need. No commit.

All rooms here are made up (`madeUp: true`).

**Which forms count**
- Our own pages write a seat as "Seat 2" (the example call, the story, result titles) or "seat 2" (map labels, "Only seat 1 gets there in time."). So only those two count, with numbers 1 to 5.
- No "seat two", "SEAT 2" or "Player 2" was found in the text of `web/src/story`, `web/src/local` or the coach's helper texts, so they name nobody.
- A call that names two seats names nobody: "Seat 2 and seat 3", "Seats 2 and 3", "Seat 2 or 3", "Seat 1, 2 and 4".
- A number with a distance or time after it is not a seat: "Seat 2 meters back", "Seat 2.5".

**Changed**
- `web/src/local/lines.ts`: `calledSeat` finds the one seat. `calledNotClearing` says when a clear met a marked answer and that seat was not among those who cleared. It is the only condition for the new words.
- Title: "Seat 3 cleared it." and a line "The call named Seat 2." I used "cleared it" instead of the suggested "did it" because the site already says "clears it" and "One cleared it."
- `web/src/reveal/say.ts`: the line is also in `requestLine`, `goalLine`, `resultLines` and `summary`. So it reaches the map label and the list of rounds.
- `Reveal.tsx` (phone, coach and big screen) and `ResultSummary` in `Picture.tsx` (comparison, saved and recorded results) show the line.
- A round where every seat stayed put and one cleared from there now gets the same title and line. It said only "Nobody moved." or "2 stayed put."
- The card says who has the job next, which is the coach's choice. That did not change. One player line did: when the coach gives the job to a different seat, the seat the call named no longer reads "No change for you."
- When the named seat cleared, when the reading is not settled, when the clear is late or nobody cleared, and when the call names no seat or two, every sentence is as before.
- Tests: `no-clash.test.tsx` has named rooms, a planted clash for the new line, and calls that name a seat in the 700-room sweeps. Also `lines.test.ts`, `say.test.ts` and `e2e/reveal.spec.ts`.

**Failed first**
- The three unit test files on the old code: 36 failed, 47 passed. Among them: no `calledSeat`; "Seat 3 has the job." where "Seat 3 cleared it." was expected; "2 stayed put." in the all-seats-stay case; "No change for you." to the named seat; all three sweeps.
- The browser test against the site build made before the change: 3 failed, each with "Seat 1 has the job."
- Mistakes in my own new tests, fixed before the final runs: three cases tried to give a job in a missed round; a sweep prefix shared the word "back" with "Stay back." and moved the word comparison; a shared call turned a whole new sentence into "One thing changed.", so the comparisons that swap the sentence name nobody; the all-seats-stay case first stood too near the edge and then expected the wrong plan count.

**Checks**, on an Apple silicon Mac with Node 24.24.0 and pnpm 10.33.0, tests with one worker:
- `pnpm vitest run web/src/reveal web/src/local web/src/story web/src/ui web/src/routes web/phones.test.tsx`: 41 files, 469 passed.
- Sweeps: 858 rounds for each habit state. Another seat than the call named cleared it in 75 (alive), 86 (dead) and 73 (unclear) of them. 2,459 different result screens.
- The computer was very busy (load average above 300). In two earlier runs one sweep each passed its 20 s limit (22.5 s, then 21.4 s) and failed. The limit was not changed.
- `pnpm build`, then `reveal.spec.ts` in Chromium at laptop, phone and small phone: 33 passed. The new test sets 320, 390 and 1366 wide itself and checks the title, the line, the card's player lines and that nothing overflows.
- `pnpm typecheck`: passed. `eslint` on the eight changed files: passed. `scripts/check_words.ts`: "words ok, 721 files read". `git diff --check`: passed.

**What the phone apps would need** (not changed)
- Both: the same seat finder and the same condition; "cleared it" titles, also when every seat stayed put; the call line beside the count, in the request and goal lines and in spoken text; no "No change for you." to the named seat on the printed card.
- iOS: `Words.swift` (`jobTitle`, `headline`, `requestLine`, `goalLine`, `spoken`), `PrintCard.swift`, and the views that show the title. `RevealFacts` already holds the round, so the words are at hand.
- Android: `Words.kt` (`jobTitle`, `headline`, `requestLine`, `goalLine`, `spoken`), `PrintCard.kt`, and the result screens. `RevealDetails` does not receive the wording, so `Room.kt` and the live room code must pass it in.
- Both apps have tests that expect "has the job." They need cases like the ones here.

**Not checked**
- `pnpm check`, the server tests, the rest of the browser suite, the look and size checks.
- WebKit, Firefox, a real phone, a screen reader and a live room.
- Nobody looked at the new screen by eye, and no person has read the new words in a real session.
- The function reads seat numbers, not sentences. "Seat 2, stay back. Somebody else clear it." still gets "The call named Seat 2." That is true, but it does not say what the coach wanted.
- "Seat 2 and 1 drone" counts as two seats, so nothing changes there.
- The Swift and Kotlin files were read in part, not built or run.
- No line in `docs/JETBRAINS-LOG.md` yet, though `AGENTS.md` asks for one. It needs a commit, and this task allowed none.

## After the agent

- Claude Code read the change and kept all of it.
- The phone apps get the same rule in a task of their own.

Commits: c03854191ff9
