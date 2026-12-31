# The first Android screens and a screen reader

Junie ran this from the command line. Claude Code wrote the request.

## What we asked for

Nobody had checked the first Android screens for somebody who uses a screen reader. Walk them in a test, fix each real fault, and never make one up.

## What Junie changed

One new test in `apps/android/app/src/test/kotlin/com/stephensookra/isaidduck/NamedTest.kt`. It opens Start, the map choices, the opponent choices, About and the first drawing page. It checks that every control has a name and is big enough, that there is a heading, that no picture is without words, and that the map says what it shows. It fails when it visits fewer than five screens.

## What it found

No fault, so the app did not change.

## What Junie ran

- It took the name off the About button. The test failed with "Start screen: control 15 has no spoken words". Then it put the name back.
- The Android tests and lint: exit 0.

## After Junie

A review by Greptile saw that any words beginning with "Map of" were enough. Claude Code made the test ask for the words that matter: where the opponent sets up on the first page, and the seat, the place, the opponent and the way to draw without the map on the drawing page. With the opponent taken out of the app, the test failed. Then the words went back.

## Not checked

Nobody has listened to these screens with TalkBack on a real phone. While a list of choices is open, the heading can be the one of the page under it.

No person has reviewed this.

Commits: 3d388e4e6bb6
