# Stephen's review of the room with no server

Tool: Claude Code, outside Air. Air and RustRover are not installed on this computer yet. The Rust was built in Ubuntu on this Windows computer.

Asked: the first four items of Stephen's comment on pull request 49. The new cheat as a working test first, then the fix, then its close cousins. Ask before `contracts/src/types.ts` or the plan's steps change again.

**1. A made-up lock.** The coach's device makes up a fingerprint for someone who is still drawing. The list looks full, so nobody waits the 30 seconds. On the old phone arrows 1 to 3 came out at 5 seconds, and seat 4 could still lock. TLA+ finds it with a third rule, `NobodyStillDrawing`, and the saved failure worked on the real Rust before the fix.

The fix, which Pravin approved before it was built: each lock carries a signature, and the list carries all of them. Every phone checks each one before it signs the list. The signature starts with `duck-lock-1` and covers the room, the five keys, the whole round, the seat and the fingerprint. A place has both a fingerprint and a signature, or neither. A phone signs one lock per round and sends the same one again after a drop.

**Two close cousins, also stopped.** Seats 4 and 5 really lock, but on other words under the same round name. Or their real locks from an earlier round with the same words are shown again. In the first, the signature on the `commit` message is good, so a list with only those messages would have let it through.

**2. A player with no answer who taps late** asks for everything again when their phone opens, and sees the result. The same fix helps a phone that signs only after the reveal.

**3. Warnings stay.** A left-out answer, a key that does not fit and everything else the coach's device did wrong are in a list that nothing clears before the room ends. One goes away: a left-out answer, if the right list comes after all. A message nobody signed clears nothing. A new round over a locked answer is a warning too.

**4. A player who leaves before joining closes** is not in the room any more, and the others get their digits. The coach sees who left, and who has not shown a key.

**Other places the same trick was tried**
- A made-up place in the list of who is in: it needs a key that fits, so it is the fake phone the plan already names.
- Made-up signatures and made-up arrows: refused already.
- A close that one player is not told about, and an arrow called late that was on time: both work, and we cannot stop them. The plan's list names them now.

Checked: the eight new tests for items 2 to 4 failed on the old code first, each for its own reason. Nine faults planted one at a time in the code for those items were all caught, and so were twelve in the code for item 1. The cheat and both cousins work on a phone without the new check, and fail on the real one. All earlier cheat tests and saved failures were run again. TLA+ now has the 30 seconds as one step, so its saved failures were written again. With the check that every lock is real, all three rules hold over 132,636 states.

Failed on the way: a check of each commit by itself reused an old build and gave the same count four times. It was run again with fresh files.

Not done: items 5 to 10. Items 5, 6 and 9 come in a small pull request after this one. The model does not cover the words or the rounds before, so only Rust tests the cousins. Stephen has not approved the new contract fields yet. Nothing has run on a real phone. No person has reviewed the code.

Commits: 79bb9585c3a9, 52a22d5df2f1, 37d6eec063ea, b504bb6b1c57, 7b0771cd1385, de6ff33, df30a6f, e8108c3
