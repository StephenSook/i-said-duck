# A practice round on a phone has a way out

Tool: Claude Code, outside Air. The session was started from a terminal.

Asked: run the whole coach test on the real Pixel after live rooms got more rounds.

**What was wrong**
- The test could not start. The Pixel still held a practice round that an earlier test had left half done.
- Both phone apps keep such a round, so closing the app brings it back. No button on the page led to the first page, where a coach opens a room. The only ways out were to finish the round or to ask for a new one from the app's icon.

**What changed**
- Every page of a practice round that has begun ends with "Start over", like the website's shared round. It asks first, with the question the apps already had. The first page, the card and every room stay as they were.

- In a live room all four made-up teams said "30 of 50 rounds", so a coach had nothing to choose by. Each team now has its own count. How often it came back later did not change.

**Checked**
- A new test on each phone starts a round, keeps playing, then starts over during the drawing and after the arrows. On Android the first page and the kept seat are checked too.
- All Android tests with lint. On an iPhone simulator, the new test and the whole round at normal and largest text.

**Not checked:** a real phone has not run this yet. No person has reviewed the code.

Commits: 92e3cb6d97d6, fe19d9bff09e
