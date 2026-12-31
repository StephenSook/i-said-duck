# A new code for a seat, and who is in on the writing page (the room's part)

Tool: Claude Code, outside Air. The session was started from a terminal. Air is not in use in this session.

Asked, from Pravin: items 1 and 2 of issue 134. The coach can make one new code for one seat. It works once, and the old code, key and line stop straight away. A locked answer stays. The code goes only to the coach's own line. The writing page says who is in, by seat number. Failing test first, then a planted fault for each rule, and the leak tests again.

**What changed**
- `contracts/`: the coach can send `new-code` with a seat, and the room answers with `new-code`, the seat and the code. The coach's writing view has `seats`, and `habits` until a round has been shown. Pravin approved this change, and two small edits in `web/src/local/room.ts` and `web/src/local/peekRoom.ts` that it needs to compile.
- `server/`: one save makes the new code and ends the old code and key. The code is kept with the room's keys, which no view is ever given.
- A line that is closed loses its seat first, so a message that was already on its way from the old phone does not count.
- The coach's writing page follows late joins without a reload. `seats` means who has used their code, not who is online now.
- The examples of the new messages are in `contracts/fixtures/new-code/`. The iPhone tests count the files in the other two folders, and those tests are Stephen's.

**Checked**
- The new tests failed first: 8 of the contract's, then 18 of 19 of the room's. The one that passed holds for today's room too: players and the big screen get one bare waiting page.
- They cover a dropped line, a room that slept, a reload, and a switch in the middle of drawing, after the lock and during the reveal. They also cover both phones connecting at the same moment, in both orders.
- The leak tests change two phones in the middle of the attack and look for the new codes in every message, view, web reply, log line and saved session.
- Twenty faults were planted, one for each rule, and all twenty were caught: NC1 to NC20 in `server/plants/list.ts`. Four older faults in the lines that changed (S3, V1, V2, V8) were planted again and caught. The other older faults still fit the code. They were not planted again.
- The runs of faults stopped three times before that. Once the tests of an unchanged copy ran out of time, once NC10 did not compile and was fixed, and once the computer was low on memory.

- The first push was refused: the drawing page was 19833 bytes, and our own limit is 19800. The practice room now shares its answer for `new-code`, and a wrapper in `parse.ts` that did nothing is gone. The page is 19798 bytes, and the limit did not move.

**What an app or page from before this change does**
- Player, on the web or either phone app: nothing breaks. The replaced phone says that the seat is open elsewhere, and its key and code are refused after that.
- Coach in an installed phone app: the writing page still works, without the new list. There is no button for a new code. If another page of the same coach makes one in the lobby, the app cannot read the lobby while that seat is empty. It tries once more, then says "Could not read the room. Join again."
- Coach on a web page that was open during the deploy: it cannot read the new writing page, so picking a habit or going to the next round leaves it reconnecting until it is reloaded.
- How we know: the Android code and the web page's code were run on the new messages in a scratch copy of main. The iPhone code was only read, because it does not build on Windows.

**Not checked:** no real phone was used, no person has reviewed the code, and nothing was deployed. The Rust copy of the contract in `core/` does not know the new messages. No app or page uses it for a live room.

Commits: 93bc09436d34, 296c7b0d961a, 22f2cf5ff471, c321c9a2d109, fc3be1f9047c
