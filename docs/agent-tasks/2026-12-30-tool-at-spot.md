# A drone sent to a site now reaches the device

Tool: Claude Code, outside Air. The session was started from a terminal.

Asked: play a live room on the public site from start to end as a judge would, and look into anything that reads wrong.

**What was wrong**
- On a real map the name of a site can be several metres from the marked spot. A player who chose the site from the list and picked a drone used it at the end of the path, out of reach. The page then said that nobody used an ability there.
- Somebody who cannot draw had no way to go to the spot itself.
- The time of the first attacker is a whole second in match rounds, and often our estimate. The strip, the replay and the 3D table showed it as if it were exact.

**What changed**
- Until the player moves it, a tool is used where the path comes closest to the marked spot, when that is in reach. A path that never comes in reach keeps the end of the path.
- The list of places also has "Where they set up" when no name is on the spot. The walk is found when it is chosen, so the page opens as fast as before.
- Match rounds say "about" before the first attacker's time. Made-up rounds do not, because we chose those times.

**Checked**
- The judge room test now moves the spot off the name. One phone chooses the spot from the list with a drone, and the coach's screen says that this seat has the job. It failed on the first tries because of the test's own words, not the page.
- `pnpm check`, and the drawing tests at laptop and phone size.
- The size guard and the test that keeps walk finding out of the opening page both refused the first version.

**Not checked:** the two phone apps still use the end of the path. That is the next task. No person has reviewed the code.

Commits: 40127fbcb834, 25fdda979107
