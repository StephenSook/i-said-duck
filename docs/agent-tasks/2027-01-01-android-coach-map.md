# The Android coach sees the map as soon as it arrives

## What went wrong

A coach opened a room on an Android phone, all five seats joined, and the coach picked a round from real matches. The page then said "Joining" and stayed there.

The map had arrived. The made-up maps are inside the app, but a map from the site comes a moment later. The page kept the empty map that it read first, and nothing told it to look again. The player page was not affected.

## What changed

- `OnlineCoach` keeps the map as state that the screen watches.
- A test opens a coach page, picks a round on a map that is not in the app, and lets the map arrive late. Without the fix it fails on the word "Joining". With the fix the coach can write.

## How it was found

A room on a Pixel 10 with a round from real matches and five browser seats. Rooms with made-up rounds had passed on the same phone.

Commits: 7f309ecba148, d7a2aef9984c
