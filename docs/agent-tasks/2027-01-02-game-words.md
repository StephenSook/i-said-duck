# The phones listen for the words of the game

## Request and findings

Stephen asked for the microphone to be tried on his iPhone. A Mac stood beside it and said "Somebody clear the turret before we go in."

- At 45% volume the iPhone wrote nothing, and the page said nothing about that.
- At 80%, said three times, it wrote "Somebody cleared before somebody cleared the rent before we go in".

## What changed

- Both phones now give the recognizer a list of game words, such as turret and trapwire. Android takes the list from version 13 up.
- The iPhone no longer uses the measurement sound mode. Apple says that mode keeps the phone's own sound processing low.
- After six seconds without a word the iPhone says "No words yet. Speak closer to the phone."
- The iPhone asks for punctuation and says the task is dictation.
- The iPhone app is 0.1.15.

## Checks

- A new test fails on the old code and passes on the new code. It also keeps the two lists equal.
- The unit tests, the Swift tests and the Android tests pass.
- The same two voice tests on the same iPhone with 0.1.15, one run each. At 80% it wrote "Somebody before we go in somebody clear the turret before we go in", so the game word is right now. At 45% it wrote words where the old version wrote none, but they were the wrong words.

## Not checked

- A real coach's voice. Both tests used a computer voice.
- The list on a real Android phone. Nobody has allowed the microphone there yet.

Commits: 8399d287e960, ab0264f1289c
