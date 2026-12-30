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

**After a second reading.** Codex read the change and found eight faults. All were fixed.
- The place of the tool jumped by up to 27 metres as a path grew, because we looked at 21 points only. We now find the nearest point on each piece of the path.
- A walk that loaded slowly could replace a newer drawing.
- A drawing kept from before this change still used the tool at the end.
- A tool was placed on a spot on another level, and a failed download said that there was a wall.
- Two lines still showed our estimate as exact, a screen reader did not hear the time, and a gap under a second was claimed against an estimate.
- Saved answers compared how far along the path a tool was used, not where.

**After a third reading.** Codex read the fixes. Three of the eight were only partly fixed, and it found more. All were fixed.
- A spot with corners could be in reach while the point nearest its middle was not. Then the tool went to the end.
- Choosing an ability while a walk was loading stopped the walk without a word.
- A chosen place for a tool was lost when the ability was taken off and the page was loaded again.
- The slider showed the nearest step, and not the place that is sent.
- Two saved answers under half a metre apart counted as the same point.
- Our first fix of the slider broke the first key press. The browser tests on GitHub found it.
- A review bot found that a tool in a corner could land just outside its reach, which our own test had allowed. It also found that a chosen end was lost after a reload.

One look test expected this walk to miss the spot. The drone reaches it now, so the test takes either button.

**Not checked:** no test holds a walk back while somebody draws or picks an ability. No person has reviewed the code.

Commits: 40127fbcb834, 25fdda979107, 318659a73367, 0d8c7b4c9e97, 691d7cb6f84b, a445e35cffda
