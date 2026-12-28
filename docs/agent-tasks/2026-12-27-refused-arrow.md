# A refused arrow says refused, and an arrow starts at its own dot

Tool: Claude Code, outside Air. Air and RustRover are not installed on this computer yet. The Rust was built in Ubuntu on this Windows computer.

Asked: finish pull request 56 after 49 and 51 were merged. Point it at main and merge main in. Add `refused` to `SeatState` as its own commit. Check that an arrow starts at its player's own dot, and that staying put keeps the level, by the room server's rules. Correct the notes about Stephen's yes. This answers three "not done" lines in 2026-12-27-nearby-small-fixes.md.

**The contract.** `SeatState` has one more word, `refused`: the arrow matched, but it cannot be used, on time or late. Both parsers read it. The new example is `view-revealed-nearby.json`. Stephen approved it by name on pull request 56.

**The screens.** Nothing stopped working, but three places call every seat that is not "answered" "no answer", which would be untrue for a refused arrow. They now say "arrow refused": `web/src/reveal/Reveal.tsx`, `web/src/reveal/Compare.tsx` and `web/src/routes/Saved.tsx`. Neither phone app reads the state of a seat, so neither changed.

**The dot.** The rules and their order are those of `drawingFault` in `server/src/rules.ts`. They run before a phone locks, and again on each arrow that is opened. The words are a little different, because the other players read them too.

Checked: each new test failed on the old code first. Nine new faults were planted one at a time in fresh copies, and the sixteen from before again. One got through at first: a start at the dot of a seat that comes earlier in the round. The test only tried a later seat. It tries both now, and the fault is caught. The screen fix was undone in each of the three files, and the test caught each one.

Failed on the way: one planted fault did not compile and was written again.

Not done:
- The same three screens still say "no answer" for the other nearby words, such as "opened late". No nearby room reaches them yet.
- Nothing has run on a real phone. No person has reviewed the code.

Commits: fc9ebf092aec, f107c4e02935, fe2dc0ad21fb, 361cc2715456, c12b0a8c8db2, 377b9760d138
