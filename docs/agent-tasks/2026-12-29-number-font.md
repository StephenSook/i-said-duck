# JetBrains Mono in the counting tables

## What we asked

Use a small JetBrains Mono file for the numbers on the habits page, and never on the first page.

## What the agent changed

- It added the font in `web/src/habits/habits.css`, used it for the big counts and the counting tables, and wrote a source test and a browser test.
- It ran 143 habit tests, one browser test, the web build and the size check. The first page did not grow.

## After the agent

- We looked at the page. The big count got thinner, with wide gaps around "of". We kept Nunito there.
- In the tables, commas and points looked too wide. The font now draws digits and the percent sign only. The first row is a sentence with dates, so it stays as it was.
- The browser test loaded the font by itself, so it could not fail when the page did not use it. It now checks that the page fetched the font. We took the font away and saw it fail.
- The agent wrote its line in the log under the wrong tool. We replaced it.

Not checked: Safari and Firefox by eye.

Commits: e2f8b290ee0b, c40595ad4b4c
