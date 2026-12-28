# Three small fixes for the room with no server

Tool: Claude Code, outside Air. Air and RustRover are not installed on this computer yet. The Rust was built in Ubuntu on this Windows computer.

Asked: items 5, 6 and 9 of Stephen's comment on pull request 49, on a branch from `core/nearby`. For each one a failing test, then the fix, then a planted fault. A late signature must not count for another list. A refused arrow must be shown as refused. Ask before `contracts/src/types.ts` or the plan's steps change. Neither changed.

**5. A new round wiped the open one.** The coach's device now refuses a new round until the arrows of the last one are shown, and says what to do. This cannot get stuck: after 30 seconds the coach can close the round and go on, even if every phone is gone.

**6. A third signature that came late went only to its own phone.** Now it goes to every phone, so nobody has to tap. One that is sent again goes only to its own phone. Tried as a cheat on the real phone, with two good signatures and a third that is:
- by seat 3 for another list
- by seat 3 for the same list in another round
- seat 1's own, once more
- seat 3's, shown as seat 4's
- seat 3's lock

None counted, nothing of the refused message was kept, and the right one still opened the phone.

**9. Nothing checked the arrow itself.** `check_draft` from `core/geometry` now runs on each arrow that matches its fingerprint. One that fails is not in `answers`. It is in a new list, `refused`, with the seat and the reason, on the coach's device and on every phone. A changed arrow is still "did not match", never "refused". A refused arrow cannot be swapped for a better one.

The same check runs before a phone locks, so an honest player draws again and is never refused later. Both use the round that was signed, so every screen says the same.

The old test arrow was about 700 metres long. It is about 20 now, and all the older tests still pass.

Checked: each main test failed on the old code first. Two tests passed on the old code: that a round everyone left does not hold up the next, and that a late signature counts only for its own list. They guard the fixes. Sixteen faults were planted one at a time in a fresh copy, and all were caught. All cheat tests, all saved failures and all 14 TLA+ runs were run again. The model did not change.

Failed on the way: the first `pnpm check` failed in the server tests, because `web/dist/index.html` was missing. The site check in the same command builds that folder again, so the two probably ran into each other. Run alone, all 61 server tests passed.

Not done:
- `seats` still says "answered" or "opened late" for a refused arrow, because the contract has no word for it. A screen must show `refused` too.
- `check_draft` does not check that an arrow starts at the player's own dot. The room server does. Here nothing does yet.
- The plan's list of what goes wrong does not name a refused arrow yet.
- Items 7, 8 and 10. Nothing has run on a real phone. No person has reviewed the code.

Commits: b953634, c186f1e, 179ae03, 5283472369a1
