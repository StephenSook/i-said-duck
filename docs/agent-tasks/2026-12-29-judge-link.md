# Real matches open only from one private link

Claude Code built this outside Air. Codex then attacked it, read only. All rounds in the tests are made up.

## Request

Judges should see real matches. Everybody else, our testers too, should see made-up rounds. One command must turn it off.

## Changed

- The server has three words for the switch: made up, judges, everyone. With "judges" it needs a cookie, which only the private link sets. Scripts cannot read that cookie. The database holds only a fingerprint of the code.
- Without the link, every answer is the same as when the switch is off.
- A phone that a judge lets into a room gets the maps of that room and nothing else. A saved session works the same way.
- The website and both apps ask with the id of their room.
- `pnpm data:switch` makes the link, turns it on and off, and checks the live site from outside. It never prints the link.

## What the attack found

It found 16 points and no way in. It said itself that it did not search for one in every way. We repaired these:

- A phone that loaded again after the last line lost its last screen.
- A saved session took the maps of the newest upload. Now it keeps the maps of its own.
- The check of the live site also passed when the site was open to everybody. Now it needs the state that it should find.
- "Try to peek" stopped for a judge, because it needs a made-up room. Now it asks for one.
- A failed download of the maps was never tried again.

## Not checked

No real match was used. The link is not on yet. Both apps passed their unit tests, but no phone app has played a room behind the lock.

Commits: 61173d42eb29, 35a134921072, 3f600b6916ff, 603023945f48
