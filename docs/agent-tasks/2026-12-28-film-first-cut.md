# Film takes that hold until the words are done

I worked outside Air. Claude Code did this one alone, while putting the first cut of the film together.

## Why

The first takes ran well and still did not work next to the voice. The five arrows cut away before the headline came. The side by side page hid the note that says we cannot tell if the new words helped. The page for a full team showed an arrow being drawn and never showed it locked.

## What changed

- The takes now wait for the headline, end on that note, and show the coach's page at "1 of 5 locked" with no arrow on it.
- One new part films the task list on the page for judges.
- The habit part ends on the later matches, because another part already shows the round.
- On the page for judges, a title that a link jumps to now has room above it. The film showed it cut off at the top edge.

## Checks

- The film unit tests, `pnpm check`, and the browser tests for the film and the page for judges.
- Every take was looked at, picture by picture.

## Not checked

- The phone-size take of the full team page failed its own clock check once. The film does not use it.
- The film is not finished. Two shots, the music and the sound effects are missing.

Commits: a06d7f9e1684, 8c3ca88ebe00, 72e1cad962ca
