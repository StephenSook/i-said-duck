# Seat 1 comes sooner on a slow phone

Claude Code did this outside Air.

## Why

GitHub's slow phone check allows 2,500 ms from the address to seat 1. It passed on one push at 2,456 ms and failed on the next at 2,533 ms. The machines there differ by about 75 ms, and we stood too close to the limit. The limit did not change.

## What changed

The drawing step waited for the reveal, the comparison, the new words and the card. Seat 1 needs none of them. They are in `web/src/routes/After.tsx` now and come while the first seat draws.

A new test holds them back for good. All five arrows stay, the page says what happened, and one press brings the reveal. The test with no connection now waits until those screens are here, because a phone that goes offline in that moment gets the same message.

## Checks

On this Mac the check went from about 2,330 ms to 2,226 ms, three tries each. 1,014 page tests and 134 browser tests on a phone and a laptop passed.

**Not checked:** a real slow phone.

Commits: 76aeab4abeb6
