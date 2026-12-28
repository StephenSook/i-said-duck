# Stephen's three later findings on the room with no server

Tool: Claude Code, outside Air. Air and RustRover are not installed on this computer yet. The Rust was built in Ubuntu on this Windows computer.

Asked: the three things in Stephen's comment on pull request 49 of December 27, 23:46 UTC, in pull request 56. For each a failing test, the fix, then a planted fault. Ask before the plan's steps or `contracts/src/types.ts` change. None of the three was covered by the work before.

**1. The first message gives the key away. NOT FIXED YET.** `join` is signed with the phone's own key, and anyone can work that key out from a signature. So the coach's device knows the key before it sends the list of who is in, and can search for keys that give the same six digits. It works on today's code, on the real phone: the digits match and arrow 1 comes out. The test is `cheat_5_the_first_message_gives_the_key_away`. `join` is the only message a phone sends before that list, also after a drop or when it is asked in the wrong order.

The fix changes step 1 of the plan, which says "Every message is signed with its sender's key", so it waits for Pravin. Proposed: `join` goes out with no signature. The coach's device never checks that signature today, so nothing is lost. `types.ts` does not change.

**2. A late arrow could say "answered". Fixed.** A wrong arrow took the seat's place, and then the right one did not look late. Now anything that comes after the others were shown is late. Its cousin, a wrong arrow that comes together with the others, is stopped by the same line. It was `cheat_6` on the code before.

**3. One odd lock stopped the round for everyone. Fixed.** The coach's device now takes only a lock that is a fingerprint, with the very check the phones use. A refused lock does not use up the seat. Looked for the same gap in the other messages: keys, list signatures and arrows already go through the phones' own checks. A player who joins and never shows a key that fits can still hold up the digits, and the coach sees who. The plan names that already.

Seen, not changed: a phone that opens after everyone else was not there for the reveal, so the coach's device can tell it that a late arrow was on time. Nothing signed says when an arrow came.

Checked: the tests for 2 and 3 failed on the old code first. Eight faults were planted one at a time in fresh copies, and all were caught. All cheat tests, saved failures and TLA+ runs were run again. The model does not cover keys or late arrows, so only Rust tests these.

Not done: item 1. Until it is fixed, matching digits do not prove that nobody is in the middle. Nothing has run on a real phone. No person has reviewed the code.

Commits: 8e664b168a43, ee5d714bd89e, f600c7508b78
