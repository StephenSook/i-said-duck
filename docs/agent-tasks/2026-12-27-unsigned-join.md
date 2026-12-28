# The first message no longer gives a phone's key away

Tool: Claude Code, outside Air. Air and RustRover are not installed on this computer yet. The Rust was built in Ubuntu on this Windows computer.

Asked: the fix for item 1 of 2026-12-27-nearby-three-more.md, which Stephen found. Pravin approved the new sentence in step 1 of the plan first. `contracts/src/types.ts` did not change.

**The fix.** `join` goes out with no signature, the first time and after a drop. Every other message is signed as before, and one without a signature is refused. `cheat_5` now works on a phone that signs its `join`, and fails on the real one.

**Four more things, each with a test**
1. Nothing signed and no key leaves a phone before a list of who is in that has its own fingerprint in its own seat. Tried with every message of the coach's device in the wrong order, every button, twice, after a drop, and with the right list from a stranger or with no signature.
2. A phone takes one such list. Another one is refused, with a warning that stays, and its keys do not fit.
3. A copied `join` after a drop: with it nobody could show a key, lock, sign or open for the seat, and the real phone came back each time. The seat does look present, so the coach may have to press "Go on". That is on the plan's list now. It was so before too, because the signature on `join` was never checked.
4. The key message must be signed with the key inside it, and that key must fit the fingerprint from `join`.

Points 2 and 4 were right already, and so was the guard on the seat in point 3. They had no test of their own.

Checked: `cheat_5` and the test for point 1 failed on the old code first. The tests for 3 and 4 failed too, but only because the old code could not read a message without a signature. Twelve faults were planted one at a time in fresh copies, and all were caught. All cheat tests, saved failures and TLA+ runs were run again. The model does not cover keys, so only Rust tests this.

Not done: the app has to send its answer to a `join` to the phone that sent it, and someone with a copied `join` could get what the phones are sent. That belongs to the bridges. Stephen has not approved the plan's sentence yet. Nothing has run on a real phone. No person has reviewed the code.

Commits: 606e17ac7b3e, b923029116da, 95d0337eda33
