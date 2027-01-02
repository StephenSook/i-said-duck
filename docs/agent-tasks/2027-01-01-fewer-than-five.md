# The label above a reveal stays readable with fewer than five answers

## Request and findings

I played a live round from the site with an Android phone as seat 4 and the website as the coach and three more seats. The phone drew by finger, locked, saw both reveals and got its own job on the card.

On the coach's laptop page the card covered the lower half of the source label. The card slides up 8 pixels so that the five faces meet it. The faces show only when all five answered, so with fewer answers the card itself moved up over the label.

## What changed

- Only a reveal that has the faces slides up.
- The live test that shows a round with one answer measures that the card starts below the label. It fails on the old style by 8 pixels.

Commits: ea7f10836c8d
