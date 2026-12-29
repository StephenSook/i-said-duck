# Guess where a teammate will go, in the live room

Tool: Claude Code, outside Air. The session was started from a terminal. Air is not in use on this computer.

Asked, from Pravin: open the guess row of TEAM.PLAN.md in live rooms, the way solo does it. This is point 4 of issue 83. `types.ts` did not change, because the messages and the page were already in it.

This is not the "sure or guessing" tap. In the code that one is `feel` and this one is `mateGuesses`.

**What the room does**
- The guess page opens once a player has locked and said why. It is always about the next seat round the table, and seat 5 guesses about seat 1, as in solo. So it is never their own seat.
- One guess in a round, or a skip. The first one stays, whatever comes after it.
- The room takes and refuses the same guesses as solo: it must start at the teammate's dot. Walls and speed are not checked, because solo does not check them for a guess.
- Only the player who guessed gets a message. The others are not told that a guess was made, and the coach's counts do not move.
- At the reveal the room throws all guesses away. They are in no reading, goal, card or saved session. The page of the player keeps their own guess to draw it beside the real arrow. A reload after the reveal loses it, as in solo.
- The reveal needs five locks or 30 seconds, and nothing else.
- A room that was open before this build takes a guess too.

**The live walk had to change.** `web/e2e/walk.ts` plays a round on a real room, and the command that checks a deploy uses it. It did not know the guess page, so it would have failed a good deploy. It now skips the guess, and checks that the page holds only its own four fields, the right seat and no arrow.

**Checked**
- The new tests failed on the old room first. They are in `server/test/teammate.test.ts`: a reload, a sleeping room, a dropped line, a late guess, a room of the older build, an empty seat, and a saved session. `guess_never_changes_reading` plays the same round with a guess that clears the spot, with a skip and with neither. The leak tests and the refusal tests make guesses too.
- All 170 server tests, and 20 live browser tests at laptop size on a local server.
- Planted faults TM1 to TM17, and S1, V5, V6, V7, V10, SG1, SG2 and SG5, whose code moved. All 25 were caught.

**Not checked:** nobody drew a guess in a browser on a live room, the browser tests only skip it. No phone app was run on a live room with the guess open. `match-rooms.spec.ts` does not start on Windows, so only CI runs it. No person has reviewed the code, and it is not live.

Commits: d52d564e, ffa90f85, b72ceece, b98202f8
