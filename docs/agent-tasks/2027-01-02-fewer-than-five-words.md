# Words that stay true with fewer than five players

## Request and findings

The site and both apps said "Getting the five answers" while a round was open. A round can be shown with fewer than five, so the line could be wrong.

A habit split by date said "0 of 0 rounds before" when no round was that old. That reads like a habit that never happened.

## What changed

- The line now says "Getting the answers" on the site, the iPhone app and the Android app.
- The date split now says "No rounds to count before" and the date.

## Checks

- Unit tests, the three screen sizes, the live room tests, the Swift tests and the Android app tests pass.
- The first live run had one failure. The file match-rooms.spec.ts turns the match switch of the whole test server on and off, and it was running beside the other files. It closed a room that another test was using. Run alone, as the file asks, all of them pass.

## Not checked

- The new words in an installed phone app. They come with the next build.

Commits: 654e015efd60, 05a132dece31
