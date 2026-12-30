# Live rooms play the 24 made-up rounds

Tool: Claude Code, outside Air. The session was started from a terminal. Air is not in use in this session.

Asked, from Pravin: rooms play the 24 rounds of `content/made-up/room-rounds.json`, never repeat one, keep early counts only in the lobby, and rooms that are open survive the deploy. Failing test first, then a planted fault for each rule.

**What changed**
- A room draws its first round by chance and then follows the similar rounds. All rounds here are made up (`madeUp: true`).
- A room is refused a round it has already shown.
- The two old rounds are still read, only for rooms that opened before the deploy. Such a room goes back and forth between them, as it did.
- The coach's page offers the habit that is rarely seen later first, so a room still ends on "Skip this check" unless she picks another.
- Server tests that stood on the old rounds stand on the new ones, with the same assertions.

**Checked**
- The new tests failed first: 8 of 9. All 24 rounds pass the round check.
- Planted and caught: a repeat, the same round again, a round of another habit, always the first round, a room that never draws, an old room left without rounds, the old habit offered again, another habit offered first, later counts in the lobby, goals sent to players, a dot inside a wall, one gap for all, a round not marked made up, a round standing as a solo round does, a round that is not whole.
- All 24 rounds were played to the end on a local server, one room for each habit.
- The thirty leaks of `server/plants/list.ts` were planted again on the 24 rounds: 30 of 30 caught. Fault S4 was refitted first, because its line had moved.
- Browser tests on a local server: the broken visitor lock walk fails here and on main.

**Not checked:** no person has reviewed the code, and nothing was deployed.

Commits: bf5584673d3f, 7305ae3ea349
