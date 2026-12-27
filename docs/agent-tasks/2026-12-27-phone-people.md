# The same people in the phone apps

Tool: Claude Code, outside Air, in its own copy of the repo.

Asked: the website draws everybody from one set of drawings, and the Android and iPhone apps still showed an older one, a duck as the coach. Print the phone drawings from the same set, put the people where the phone website has them, make the duck in the header easy to see, keep decoration silent for screen readers, and take the old drawings out.

Raw result: `git show 622ad53` and `git show cfa255d` for the drawings and the check, `git show 01acca6` for Android and `git show 2d2097d` for the iPhone.

How it works: `tools/art/phones.py` takes the drawings the website uses and prints each one twice, as an Android vector drawable and as an SVG in the Xcode asset catalog. Both hold the same numbers. `pnpm art` prints them, and `pnpm check` fails when one does not match. The check was seen to fail on a changed file and on a file nothing prints.

Where they stand: the coach with the five plugs on the first page, a small face beside the seat number, everybody behind the button when five arrows are locked, everybody over the map on the reveal, the coach on the pages where the words change, and the player with the job on the last card. The loose plug is in the iPhone app only, on the page for a round that could not be read. Android has no such page. With very large text the people leave, and on an Android phone that lies down too.

Failed on the way: on a small phone nobody stood behind the button, because the page asked for a few points more than there were. On a tablet the outer arms were cut off in a straight line. The jumper of seat 3 has the colour of the last page, so that page has its own copy. The row on the reveal makes that page longer, so "Finish with these words" now starts below the button on an iPhone 17 with one arrow, and has to be scrolled to.

Still open: two iPhone screen tests fail since this change. `testAFieldShrinksAgainAfterVeryLargeText` fails on an iPhone 17 and `testTheMainButtonStaysWithTheKeyboardOpen` on an iPhone 17 and an iPhone SE. They press something that now lies behind the main button, so the press goes to the button. They passed before. The CI builds these tests and does not run them. The test file was being changed for the table view at the same time, so it was left alone here. In a copy, a helper that first scrolls such a thing clear of the button made every screen test pass on the iPhone 17.

Weak: all five people look over the map even when only one arrow was given, as on the website. The drawings do not move.

Not tested: a real phone, TalkBack and VoiceOver themselves, and the page for a round that could not be read.

A person changed or refused: nothing yet. The task said the drawing style was approved before it started. No person has reviewed these screens.

Commits: 622ad53, cfa255d, 01acca6, 2d2097d, d5d6895
