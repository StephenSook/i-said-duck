# A phone that notices a silent line

Tool: Claude Code, outside Air. Started from a terminal, because Air is not installed on this computer yet.

Asked: in a live test one player's connection hung on joining and nothing tried again. Close a join with no answer in 5 seconds and try again with a growing wait. Come back with the saved key. Never use up a seat code or make a second answer.

Found: `web/src/local/link.ts` already keeps the key and tells the screen where it stands. Only the socket itself was missing. The server also had a gap: when the welcome was lost and the old line looked open, the same code was told that the seat is taken.

Raw result: `web/src/net/dial.ts` is the socket. The page now uses its key once, the moment it gets it, which spends the seat code. The server lets the same code in again only when no key was used and the old line has been silent for 4 seconds.

Checked: five planted faults were caught, then removed. They were a silence nobody notices, a wait that does not grow, an old line that still counts, a silent seat that stays taken and a spent code that still opens. Then a script played one round with five players and the coach on a local copy of the room, through a line that swallowed everything. The silent join came back with the same code, everyone came back after a drop, and a second lock did not count.

Failed on the way: the first try may have reached an older local server that was already running on the same port, so it was done again on its own port, with a build name that showed which code answered. Cleaning up after the first try also broke that older server by mistake.

Found in review: Greptile saw that the answer to a ping stopped the 5 second wait of a join, so a phone could still hang. A test showed it first, then it was fixed.

Not done: no screen uses this yet, and it was not tried on the live link or on a real phone.

A person changed or refused: nothing yet. No person has reviewed it.

Commits: 5a5e6de, df17dc4, f90a0c5, 41a40a9
