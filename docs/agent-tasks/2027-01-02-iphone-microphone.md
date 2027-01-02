# The microphone closed the iPhone app

## Request and findings

Stephen plugged in his iPhone to try the microphone for the first time. The app closed on the first press, and again on the second.

The crash report says why. iOS answers the speech permission question on a background thread. Our closure for that answer was written inside a main actor type, so Swift stopped the app. Every iPhone version so far has this. The simulator never showed it.

## What changed

- The question now has its own nonisolated function, the same way the sound input already had one.
- A test reads the app's source and fails if a permission answer is taken inside the main actor again.
- The iPhone app is 0.1.14.

## Checks

- The new test fails on the old code and passes on the new code. The unit tests pass.
- On the same iPhone, the installed 0.1.13 played a whole live room as seat 4: join link, two rounds, app closed, card back.

## Not checked

- The microphone in 0.1.14 on a real iPhone. That needs the TestFlight build and a person who speaks.

Commits: 2aa82141891f, f61a262e2076
