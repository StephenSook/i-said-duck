# Say why a join failed, and play one room at a time

Tool: Claude Code, outside Air. The session was started from a terminal. Air is not in use on this computer.

Commits: bd4d1e33

Asked, from Pravin: a run of the 20 rooms on the live site finished every room, but 23 of 149 joins failed on the first try and the script did not say why. Record the reason, the step and the times of every failed join. Add an option that plays the same 20 rooms one after another. Test both on a local server first. All rounds are made up (`madeUp: true`).

**What is new in `pnpm rooms:crowd`**
- Every failed join gets its own line: the seat, what the room was doing, the reason, the step, how long that try took, and how long until the seat was in. Then it counts each reason.
- The reasons are: timed out, refused by the room or with an HTTP number, closed with a code, or a network error with its code. `scripts/join_watch.ts` reads them from Node's own reports, because a WebSocket only says "error". It prints fixed words, numbers and codes, never an address or a key.
- `--one-at-a-time` plays each room to its delete before the next one opens. The coach joins first, then the five players 0.05 seconds apart.
- Once a second it also fetches one plain file of the same site on a new connection. `--beside <address>` does the same with another site. Together with the longest time that the script itself stood still, this helps to tell this computer's network from our site.
- A join that the room refuses now ends at once. Before, it waited 10 seconds and looked like silence.

**Local runs on December 31, 2026, on this laptop**
- All at once: 20 of 20 rooms, 0 of 126 joins failed, the slowest join took 0.7 seconds.
- One at a time: 20 of 20 rooms in 66 seconds, 0 of 126 joins failed, the slowest join took 0.3 seconds.
- All at once through a proxy that spoils some joins on purpose: each was named with its reason, and the run failed as it should.

**What a player sees during a failed join**, read from the real page on a local server, with its first line spoiled:
- A line that is cut: "Joining the room.", then "Trying to join again." for about 1 second, then the seat.
- A line that says nothing: "Joining the room." for 5 seconds, "Trying to join again." for 1 second, then the seat. Twice in a row takes about 13 seconds.
- A room that never answers: after about 55 seconds the page says "The room did not answer. Check the connection, then reload this page."

The script waits 10 seconds for an answer and the page waits 5, so the times in the list are not what a player waits.

**Not done, and what this does not say**
- Nothing here ran on the live site yet. That waits for Stephen's yes. So the cause of the 23 failed joins is not known yet.
- No person has reviewed the code.
