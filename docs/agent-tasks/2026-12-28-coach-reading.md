# The coach can correct our reading in a live room

Tool: Claude Code, outside Air. Air is not installed on this computer yet.

Asked, from Stephen in issue 71: solo already lets the coach say who cleared the spot. Do the same in a live room. Pravin added: only the coach, only after the reveal, only a round in this room, never an arrow, and every screen says that she changed it and what our reading was.

**The contract.** One new field on `Shown` and one new coach message, as the issue writes them. The message was more than the one field Pravin had approved, so he was asked first and approved both.

**What changed**
- The room takes `coach-reading` from the coach, for the round that is showing, after the reveal. Only seats that answered, each once. Null takes it away. She can do it until the next round starts or the last line is written.
- The room keeps only her choice, beside our reading. The arrows, our reading, the marked answers and the seal stay as they were.
- The rule for what a round came to moved from `web/src/local/lines.ts` to `contracts/src/lines.ts`, so solo and the room use one rule. "I cannot tell" can only leave the job open.
- A finished screen gets no round from the room, so the last line now starts with what she said and what our reading was. Pravin chose this over a third contract change. The saved session has the same line, and each round keeps her choice.
- The Rust shapes, the example files, and the built copies for the web and Android match.

**Where solo and a live room still differ**
- Solo says the correction under the line. A live room says it in the line.
- Solo's room also checks the wording of the four card fields, and does not leave a job open when the round met an answer. The live room leaves both to the coach's page.
- A practice room refuses the new message. Its own page changes the reading without one.

**Also changed for rounds nobody corrected:** when all five stayed put and the only answer met is "everybody goes around it", the live room now refuses a job, as solo and the coach's page already did.

**Tests.** 14 on real rooms: every other role, another room's coach, a stranger, each phase before the reveal, a round that moved on, a finished room, a seat with no answer, an empty round, undo, disk before screens, a sleeping room, a reload of all seven screens, the compare step, the finish, and the saved session with its first reply.

**Planted faults:** 22, each caught, then removed. One was first caught for the wrong reason and one did not compile, so both were planted again.

**The first page.** The new message first put it 78 bytes over its limit, so the push check stopped it. The parser and one refusal nobody sees got shorter, and the limit stayed. Pull request 68 then made that page much lighter.

**Main moved on the way.** Pull request 68 was merged during this task. It says "Still open: nobody has this job." before the skip line on a dead habit. That rule moved into the shared line, so three tests expect it now.

**Not done:** the button and the words on the live pages, and both phone apps. They are Stephen's, and listed on the issue. The room model in `spec/` has no step for this, because it follows arrows and a correction never touches one. It is not live.

**After Stephen's review, the same day**
- **His:** a round with "one clears" and "ignore it" marked, where all five stay put, could be corrected to Seat 2 and still end with the "Everyone" plan. The room now refuses a plan for the whole team when it is not the one `goalResult` gives. The test failed first. It plays the round without a correction, with one, and after an undo. Three planted faults were caught: the correction left out, any team plan accepted, and every team plan refused.
- **Greptile's:** a finished screen that never got the round drops the correction when the card is a team plan or a coach's pick. It is real, and it is the third page fix on issue 71. That code is Stephen's and nothing changed here. His pull request 75 fixes it in commit ec8903d, tried here with both cards. It must be in before the live button.
- **Still only on the page:** a "Coach's pick" in a round that gives no team plan. The room takes it.

Commits: b46a4740a933, 9d27a1f61b1c, 9f971d83b550, 35eeed287479, bfcbdbeb912d
