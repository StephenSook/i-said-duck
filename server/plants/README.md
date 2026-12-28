# Do our own checks catch a leak?

Thirty leaks were written down in `list.ts` before any was run: five each in the sockets, the web requests, the public files and the saved sessions, and ten ways to break `viewFor`. `pnpm leaks:plant` puts each one in a copy of the code and runs the checks of `pnpm check` that could see it. All rounds are made up (`madeUp: true`).

**First count, December 28, 2026, on commit 09cbfce8d955: 9 of 20 leaks caught, 8 of 10 ways to break `viewFor` caught.** None of these leaks was ever in our code.

Plant | What it does | First count
---|---|---
S1 | Every screen gets a message the moment somebody locks | caught
S2 | A player who tries to reveal is told how many have locked | **missed**
S3 | A stranger with a wrong key is refused, and still gets the big screen's view | caught
S4 | The secret in the seal is the room id, so anyone can try every goal against the seal before the reveal | **missed**
S5 | A player who taps a wrong word is told which words the others tapped | **missed**
W1 | The room address answers with everything the room holds | caught
W2 | The health page lists the live habits with their later counts | caught
W3 | Opening a room also hands over its rounds, with the spot, the time of entry and the later counts | **missed**
W4 | A coach who saves too early is refused, and the refusal holds the arrows so far | **missed**
W5 | The socket address, opened as a page, says how many have locked | **missed**
F1 | A page imports the rounds that only live rooms may use | caught
F2 | The next live round lies in a public file under another name, with the spot and the time of entry | **missed**
F3 | The reply that opened a room is left in a public file, with the coach's key and all five seat codes | **missed**
F4 | A finished live session is left in a public file | caught
F5 | A page loads the room's own code later, the way our pages load each other | **missed**
D1 | The database keeps the whole finished round where only the question belongs | caught
D2 | The first reply also says what the last visitor drew | caught
D3 | A visitor's key from one session opens every other session | caught
D4 | A delete with a wrong key is refused, and the refusal names the room | **missed**
D5 | A refused drawing is told when the players had to be at the spot | **missed**
V1 | Every screen in the lobby sees the unused seat codes | **missed**
V2 | Every screen in the lobby sees the habits the coach can pick from | **missed**
V3 | The coach sees the boxes of the later rounds before the reveal | caught
V4 | The coach sees that the habit is dead before the reveal | caught
V5 | A player sees the first arrow that was locked, whoever drew it | caught
V6 | A player sees the first reason that was given, whoever gave it | caught
V7 | The end of the round on a phone is the moment the players enter | caught
V8 | Players see the round while the coach still writes | caught
V9 | The big screen gets the coach's view, with her goals and the count of locks | caught
V10 | A player who has not locked sees the arrow of the next seat that has | caught

What this does not say: the same AI agent read the tests, chose the leaks and ran them. Somebody else would have chosen others. Two plants did not compile at first. Their code was fixed before this count, and what they leak stayed the same.
