# Small fixes from the page pictures

I worked outside Air because this task ran in Codex.

## Asked

Keep the Story pictures in frame. Make the seat choices clear. Match the existing button styles and mark the chosen way to play. Say who compared the rounds and why.

## Changed

- Story lives in `web/src/story/`. The tilted map frames have room for their corners. The still cards fit their column and the heading scrolls away with reduced motion. The last clouds drift above "Your words". The five faces now fit the width on phones so the hand on the right stays in the picture. The opening and the two wire scenes are unchanged.
- I inspected the original drawings and both map images. I could not see the pages running. As an estimate from the image size, tilt and CSS, the middle backing at 390 px went about 5 px past the edge. It now has about 19 px to spare. I also checked the width calculation at 320, 768 and 1366.
- On Together, a free button says "Take seat 2". A used seat says "Seat 2 taken", has a line through it and cannot be pressed. This works after a reload too. The current seat is underlined. The three ways to play share the outlined style in a group called "How to play". The two choices on this page use `aria-pressed`. "Open separate tabs" stays a link because it goes to the coach page.
- Open table already has the paths. I used "Follow 2" there. Pressing it again shows all paths. An empty seat still says "No answer" and has no button. I kept the destination and time lists.
- The shared line now says "An AI agent judged these rounds alike enough to compare. No person has checked them." It covers the old reason field too. I left the person and coach lines alone.
- The double press walk covers both modes, taking a seat, opening the table and following each seat. The picture walk and robot know the new labels.

## Button list

I counted links styled as buttons too. Repeated labels appear once per role. N stands for the displayed number. All examples are made up (`madeUp: true`).

| Area | Main, `button` | Second, `toggle` | Quiet, `button quiet` |
| --- | --- | --- | --- |
| Start, example and Story | Draw what you would do (One moment while waiting), Try it yourself, Play a round, Say it better, Tangle it again | Play the example, Use my words, Close, Play again, Pause, Resume | |
| Getting in and recovery | Open a room, Take my seat, Start a practice, Use the room season, See the round, Try again, Try again now, First page, Back to the first page | Open a new room, Open (seat or big screen), Play it alone, Try another code in a new tab, First page beside retry, Use my words, Close | Use the made-up season |
| Together and coach | I'm seat N, I'm the coach, Write the sentence, Lock the words and send them, Show all five, Show it in N s, Show it with N of 5 | Pass the laptop, Show all screens side by side, Open separate tabs, Take seat N, Seat N, Seat N taken, Give it to the coach, Back to seat N, Start over, Use an example | |
| Drawing and guessing | Lock my arrow, Keep my guess, I took it this way, I chose this | Stay here, They stay, Add point, Undo point, Skip, Skip drawing, show the five, Show it with N of 5 while drawing, Yes, use it, No | |
| Results and next round | Change the words, Put both side by side, Try it on a similar round, Use my reading, Write the last line, Finish with these words, Make the card | Change the words again, Write the last line or Finish with these words before comparison, Go back, Another team, I read it differently, Use our reading, Cancel, Show it on this phone | |
| Playback and table | Open table, Turn left, Turn right, Play it back or Show all arrows when replay is the main action | Follow N, Table view, Play it back, Show all arrows, Where the player stood, Where our defender stood, Play, Pause, Play again, Sound on or off | Change paths |
| Saved work and card | Save for someone new, Copy the link, Yes, delete it, Try a similar round, Draw what you would do, Show it with N of 5, Copy for team chat | Seat N, Back to saved arrows, Delete this session, Keep it, Delete line, Delete all sentences, Print it, Save as picture | |
| Habits | Practise this, Play as the attackers, Clear the extra filters, Show their strongest habit, Show the strongest habit, Show all N habits or matches, Check this note | Open the later match or matches, Show as a table, Show as boxes, Show it on the map, round examples, other habits by ability and map, Close | More filters, Fewer filters, How this was counted |
| Judges | See the tasks, Play a round, Try coaching, Try the table, See the story | | |

I made Try again the main button in saved sentences and season loading. The coach's reveal button on Together is also main.

I used the second style for Open a new room, Use my words during season loading and Close in the menu and count sheet. I also used it for the mode buttons, seats, Follow, habit views and round examples. I removed the extra yellow button style and the square table button rule.

Use the made-up season now stays quiet on failure.

The menu trigger, motion controls, word picks, map marks and habit pickers keep their own controls. Replay keeps the main style on the shared screen when it is the next step.

## Pictures

I left `docs/pictures` alone. I expect neither `first-screen.png` nor `both-rounds.png` to change. They show the default opening and the example pair. The menu is closed in both.

For the page sheets, check Story 1 to 4, Navigation, Together (including handoff, reload and side by side), Open table, Follow seat, Courtyard and its table, Our habits, the habit map and its other views, How counted, Missing room and any saved retry with agent credit. Also check the season error and sentence retry buttons if captured.

## Checks

- Tests first. Seven failed on the old code and 84 passed. The failures covered the old credit, habit button classes and missing Follow labels. All 91 then passed.
- The first full test run caught a missing main action on the shared screen. I put the original replay choice back. Final `pnpm test` passed 1,445 tests in 112 files with one skipped.
- Node 24 ran the build, type check, lint and art check. All passed. The size check measured 149,870 of 150,000 bytes before the first button. I kept the limit.
- The words, facts, scenes, look, size and leak scripts passed with `node --import tsx`. The facts script still lists 19 items for a person to compare and seven missing items. I checked five seat button states in isolated React markup. `git diff --check` passed.

## Not checked

- The sandbox blocked the `tsx` pipe in `pnpm check` and the server test workers could not bind to localhost. No server test result.
- Playwright listed the new tests. The sandbox blocked the preview on port 4391 and Chromium startup. Approval requests failed. No browser tests ran. Layout at 320, 390, 768 and 1366, keyboard use, double presses, reduced motion and screen reader output still need a browser check.
- No pictures retaken, no preview or browser left running, no commit.

## After the agent

Claude Code put four buttons back to the main style. Three are the only way forward on their page ("Open a new room"). One is the main button on the habit map until "Practise this" shows. On a phone the seat table shows only the number, so the button stays on one line.

Commits: 59950ec06a40
