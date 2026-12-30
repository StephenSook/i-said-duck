# Do our own checks catch a leak?

Thirty leaks were written down in `list.ts` before any was run: five each in the sockets, the web requests, the public files and the saved sessions, and ten ways to break `viewFor`. `pnpm leaks:plant` puts each one in a copy of the code and runs the checks of `pnpm check` that could see it. All rounds are made up (`madeUp: true`).

**First count, December 28, 2026, on commit 09cbfce8d955: 9 of 20 leaks caught, 8 of 10 ways to break `viewFor` caught.** None of these leaks was ever in our code.

**Second count, the same day, on commit 16626d8f7016: 20 of 20 and 10 of 10.** Only the checks changed. The room and the pages did not.

**Counted again, the same day, with a stricter runner (commit e4596046f569).** A review found that a crashed or slow check could count as a catch. It cannot any more. The old checks still catch 9 of 20 and 8 of 10, with the same 13 misses, and the new ones 20 of 20 and 10 of 10.

What was missing, and what closed it:
- **Refusals (S2, S5, W4, W5, D4, D5).** The tests looked at views and first replies, not at what a refusal says. Now two rooms that differ only in their secrets must refuse in the same words.
- **Opening a room (W3), the secret in the seal (S4) and the lobby (V1, V2)** each have a test in `server/test/quiet.test.ts`.
- **Public files (F2, F3, F5).** The leak scan now also knows a live round by where its players stand, and the keys of a room. Lint also reads `import()`.

Plant | What it does | First count | Second count
---|---|---|---
S1 | Every screen gets a message the moment somebody locks | caught | caught
S2 | A player who tries to reveal is told how many have locked | **missed** | caught
S3 | A stranger with a wrong key is refused, and still gets the big screen's view | caught | caught
S4 | The secret in the seal is the room id, so anyone can try every goal against the seal before the reveal | **missed** | caught
S5 | A player who taps a wrong word is told which words the others tapped | **missed** | caught
W1 | The room address answers with everything the room holds | caught | caught
W2 | The health page lists the live habits with their later counts | caught | caught
W3 | Opening a room also hands over its rounds, with the spot, the time of entry and the later counts | **missed** | caught
W4 | A coach who saves too early is refused, and the refusal holds the arrows so far | **missed** | caught
W5 | The socket address, opened as a page, says how many have locked | **missed** | caught
F1 | A page imports the rounds that only live rooms may use | caught | caught
F2 | The next live round lies in a public file under another name, with the spot and the time of entry | **missed** | caught
F3 | The reply that opened a room is left in a public file, with the coach's key and all five seat codes | **missed** | caught
F4 | A finished live session is left in a public file | caught | caught
F5 | A page loads the room's own code later, the way our pages load each other | **missed** | caught
D1 | The database keeps the whole finished round where only the question belongs | caught | caught
D2 | The first reply also says what the last visitor drew | caught | caught
D3 | A visitor's key from one session opens every other session | caught | caught
D4 | A delete with a wrong key is refused, and the refusal names the room | **missed** | caught
D5 | A refused drawing is told when the players had to be at the spot | **missed** | caught
V1 | Every screen in the lobby sees the unused seat codes | **missed** | caught
V2 | Every screen in the lobby sees the habits the coach can pick from | **missed** | caught
V3 | The coach sees the boxes of the later rounds before the reveal | caught | caught
V4 | The coach sees that the habit is dead before the reveal | caught | caught
V5 | A player sees the first arrow that was locked, whoever drew it | caught | caught
V6 | A player sees the first reason that was given, whoever gave it | caught | caught
V7 | The end of the round on a phone is the moment the players enter | caught | caught
V8 | Players see the round while the coach still writes | caught | caught
V9 | The big screen gets the coach's view, with her goals and the count of locks | caught | caught
V10 | A player who has not locked sees the arrow of the next seat that has | caught | caught

What this does not say: the same AI agent read the tests, chose the leaks and ran them. Somebody else would have chosen others. Two plants did not compile at first. Their code was fixed before this count, and what they leak stayed the same.

## Match files

Thirty-three more faults, M1 to M24 and P1 to P9 in `list.ts`, are about match files and their switch. The P ones are about a switch that does not answer. They were added on December 28, 2026, after the tests for them, by the same agent. **33 of 33 were caught,** not all in one run. They are not part of the thirty above. Run them with `node server/plants/run.ts M1 M2` and so on. On December 30, 2026, ten faults, two of them from the thirty above, were refitted to the lock for judges, and all ten were caught again. `scripts/plants_fit.test.ts` now names a fault that no longer fits.

## Walls

Seventeen faults, A1 to A17, are about arrows and walls. They were added on December 29, 2026, after the tests for them, by the same agent. **17 of 17 were caught,** not all in one run.

## Sure or guessing

Thirteen faults, SG1 to SG13, are about the tap that says "sure" or "guessing". They were added on December 29, 2026, after the tests for them, by the same agent. **13 of 13 were caught,** not all in one run.

## Guess about a teammate

Seventeen faults, TM1 to TM17, are about the guess where one teammate will go. They were added on December 29, 2026, after the tests for them, by the same agent. **17 of 17 were caught.**
