# The room with no server

Tool: Claude Code, outside Air. Air and RustRover are not installed on this computer yet. The Rust was built in Ubuntu on this Windows computer.

Asked: the rest of Task 25, except the "Try to cheat" page and the phone bridges. `spec/Nearby.tla` with two rules and two planted bugs, `core/nearby` by the plan's recipe, every named test, and both failures replayed. Stop if the plan leaves a way to cheat that it does not list.

Stopped first: the plan's steps left three ways for a dishonest coach's device to cheat. Two were tried with a throwaway script, `cheat.mjs`, with real P-256 keys and signatures. The script is not in the repo. What it found:

- Fake dropouts. Phone 1 was told that seats 2 to 5 had dropped, and it opened on its own signature. Seats 2 to 5 were told that phone 1 had dropped, and they opened on another list.
- Matching digits. Phone 1 was shown four made-up keys. After about 1,428,000 tries, 60.4 seconds on 6 cores of a laptop, they gave the same six digits as the honest keys, 816760. Phone 1 then opened with nobody marked as dropped. So "one in a million" was false as the plan was written.
- A changed arrow. Found by reading and not run then: `opened` had no secrets, so a phone could not check an arrow that was passed on. It is run now, as `cheat_3_an_arrow_changed_on_the_way`.

Raw result: `core/nearby` holds `Phone` and `Coach`. Each is told what happened and says what to send. Hashing and signing come in through the `Tools` trait. `tests/cheats.rs` plays all three cheats on the old steps, where they work, and on the new ones, where they fail. The old steps are the same phone with one check taken out. `tests/replay.rs` plays every failure TLA+ saved. `tests/rules.rs` has the named tests and the other rules.

Found by TLA+: with a coach's device that lies, both rules hold over 35,342 states. Each planted bug was found by the rule meant for it, and so was the first version of the plan. The checker also finds the two cheats we cannot stop, a fake phone and a tap with fewer than three signatures. Both work on the real Rust too, as the plan's list says.

Added beyond what Pravin asked, for a person to check:

- New digits always mean a new room with new keys. If phones kept their keys, the coach's device could search for the same digits again.
- Every message is signed with its sender's key. Step 1 says a fake coach cannot copy the coach's key, but no step used it.
- What a phone signs covers the whole round, the coach's seal and the five keys, not only the five places.
- A phone waits out the 30 seconds on its own clock.
- Two more lines on the plan's list: the coach's device may never open her marked answers, and a reason is not covered by the fingerprint.

Checked: 26 faults were planted one at a time in a copy of the code. 25 were caught and removed. The one that was missed was a check on a second set of keys. Another check already made it impossible, so it was taken out. The test for a missing phone did not catch its own fault at first, and does now.

Failed on the way: the test for a copied fingerprint first signed another list than the one on the phones. The model first let phones open that had locked nothing. The first two searches for the same digits were too slow to finish.

Not done: the "Try to cheat" page, the Swift and Kotlin bridges, Bluetooth, and keeping a phone's key when the app is closed. The model does not cover the digits, the keys or the 30 seconds, only the Rust tests do. If a phone drops after joining and before it shows its key, the room has to be started again. Nothing has run on a real phone. No security expert has looked at it.

A person changed or refused: Pravin approved the three fixes and added rules to each: one list per round, a phone refuses a list without its own fingerprint, the fingerprint of a key covers the room and seat, empty seats count in the digits, and late arrows are checked. Stephen has not approved the plan steps or the contract yet. No person has reviewed the code.

Commits: 70c034d, e8a99fa, 2ab4340, bdb0858, c5b4bcb
