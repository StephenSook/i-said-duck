# Fix main after the "Try to cheat" page

Tool: Claude Code, outside Air. Stephen saw the merge and asked for a look.

## What was wrong

- Pull request 126 went into main with two red browser jobs. Its page was not in the list of the reading tests.
- It met another change there. Each fitted the size limit of the first page alone. Together they were 71 bytes over: 140,071 of 140,000 in GitHub's build.
- If you pressed a cheat and left while the game still loaded, the round still ran and could freeze the next page.
- The slow phone test used a tool that only Chromium has.

## What changed

- `/cheat` is in the page lists of the reading and look tests.
- "Try to peek" and "Try to cheat" come in one file, and "Privacy" comes with "How it works". The first page names two files less. We did not raise the limit.
- Closing the page drops a round that still waits. A new test holds the game back, leaves the page, lets the game in and checks that no round ran.
- The slow phone test skips other browsers.
- The page has a drawing before the first press, as every other page has.
- The page for judges has a "Try to cheat" button, with the cheat that we cannot stop.
- Our first fix for that did not work. The page was only hidden while the next one loaded, and the round ran in that gap. The new test showed it.

## Checks

- The new test failed without the fix, failed with our first fix, and passed 15 of 15 times with the last one.
- On the slow phone the look rules imitate, the first button came in about 1.8 seconds, three times.

## Not checked

- We did not try the page on a real phone.

Commits: a84800d080b4, 521b5f409d31, 60a25b4d69a4
