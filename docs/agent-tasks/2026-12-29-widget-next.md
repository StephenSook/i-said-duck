# Start a round from the home screen

## Request

The widget with your last line should also have one button that starts the next round alone, on both phones. It must never throw away a drawing or a room.

## What changed

- Both widgets have a "Start a practice round" button below the last line. A tap anywhere else still opens the app.
- If a drawing is open, the app asks before it starts over. If a room is open, it says "Leave this room first."
- On Android each tap has its own secret key, so another app cannot start a round.
- With too little room for the button, the widget looks the same as before.

## Why this was done outside Air

Junie worked from the command line in its own copy of the repo.

## After the agent

- We stopped Junie. Its Android test run had hung for half an hour. It had not written a record, so this one is ours.
- One new line caused the hang: `setIntent(intent)` in `MainActivity`. The test runner finds a screen by its first intent, so it waited for ever. With the line back, one test class ran past 100 seconds. Without it, the class passes.
- The iPhone widget had the button but not the action behind it. The app and the widget now share one file.
- On Android the button worked once. The second tap only opened the app. A new test taps twice. It failed on the old code first.
- An online room run by a coach on the phone did not count as an open room. It does now.
- A test that only compared a word with itself is gone.
- We took back a third, smaller widget size on iPhone. Nobody had asked for it.

Not checked: the button on a real home screen.

Commits: c6fa91d18c94, 1b440a6804c3
