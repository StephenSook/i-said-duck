# The iPhone app calls a room made up only after it showed a made-up round

## Request and findings

I played a live round from the site with the iPhone app in the simulator as seat 4. The website was the coach and three more seats.

- While the player waited for the coach, the page said "Made-up round" in a room with rounds from matches. The app started from that answer before the room had shown anything.
- A finished card that was opened again had the same wrong start.
- Two place names on the map touched each other.

## What changed

- The app knows nothing about the source until the room shows a round, and then it says what that round says. A test checks both.
- Place names on the iPhone and Android maps keep a small gap. A name without room is left out, as before. The list always has all of them.

## Checks

The Swift and Android tests pass. The iPhone app then played the whole round: a drawing by finger, a place and a drone from the lists, two reveals and the card.

Commits: f8b6043df50a
