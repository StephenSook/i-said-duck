# How we built this with AI agents

An agent wrote the first draft of this page from our records. The records are in [docs/agent-tasks](docs/agent-tasks) and in [the log](docs/JETBRAINS-LOG.md).

## The bug that hid behind the last digit

We count how often a team puts a device in the same spot. A spot has a radius of 3 metres, and a use exactly on the edge counts.

We wanted a second opinion on the counts. So Codex got our written method, not our code, and wrote its own counting program. Then it compared the two on made-up seasons. They did not agree.

Its first version was wrong in four places. It said so in its report. But one fault was ours. A device placed 1.8 metres one way and 2.4 metres the other is exactly 3 metres off. Our program had worked it out as 3.0000000000000013 metres and thrown the use away.

One lost use can move a whole spot. In one made-up season it made the wrong spot win.

The method was right, the code looked right, and our own second count in SQL had the same fault. A program by an agent that had never seen the code found it. We fixed it in `459ffc41e4`, with a test. Now the two agree on all 29,200 cases of 200 made-up seasons. The hand checks are in [FINDINGS.md](data-build/second/FINDINGS.md).

## What people did and what agents did

We are two people, Stephen Sookra and Pravin Ireri. Agents wrote much of the code. We decided what to build and chose between versions.

What the records show a person deciding:

- Stephen picked one of two looks for the site, and the main example round.
- Stephen asked an agent to mark the test cases. Our plan had said a person would do it.
- Stephen approved new fields in the contract, the shared list of what the parts send each other.
- Pravin chose to put a small fix to Stephen's part in the same pull request.
- Pravin chose an older version of Vitest for the server.

What they also show: 20 of the 24 records from Dec 26, 2026 hold the line "No person has reviewed it". The line stays in until somebody has.

## What each agent got

| Agent | How it worked | What it was given |
|---|---|---|
| Claude Code | On our own computers, often in its own copy of the repo | The website, the live room, the counting, both phone apps, the room rules |
| Junie | From the command line, in its own copy of the repo | The small words that say where a fact came from |
| Codex in JetBrains Air | From the command line, in a sandbox | The counts on "How it works" |
| Codex Cloud | On its own computer, from a written task, with made-up data only | The second counter, the marking page, the robot, the 3D table, the moving parts, the doorway test |

The log has 30 rows for Dec 26, 2026. 24 rows name Claude Code and 6 rows name Codex. A row is one task, not a measure of size.

Match files stay on Stephen's computer. Cloud agents never get them. A [scan](scripts/leak_scan.ts) stops ids and exact times before they reach this repo.

## How we split the work

- Pravin has the server, the contract and the room rules. Stephen has the site, the counting, the reader and the apps.
- The contract came first. Each side could then build against made-up rounds.
- Each task had its own branch, and big ones had their own copy of the repo.
- Each task leaves a record: what we asked, the untouched result, what failed, and what a person changed.

## How we checked the work

We do not take an agent's word that the tests passed. We run them again.

- **Plant a fault first.** The live room got seven planted faults, and each one was caught by the test meant for it. On Android the agent planted 22 faults and one got through, so it wrote a test for that.
- **Use an agent that has not seen the code.** That is how we found the lost edge.
- **Write the rules as maths.** The room rules are in TLA+. A checker walks every order of events in a small model. We also break the rules on purpose, and the saved failures run again on the real room.
- **Press at random.** A robot opens each page, follows the links, then does random things: presses, reloads, a lost signal, lines drawn outside the map.
- **Count the checks.** A job on GitHub fails if another job did not run at all.

## What broke

- **A test that could not fail.** A test with random orders was never waited for, so it was green whatever it found. It happened again in a second place. Now a [lint rule](eslint.config.js) stops it.
- **A yes that changed hands.** An agent had approved some pairs of rounds. An automatic review found that one press on our page could turn its yes into a person's yes. Fixed, with a test.
- **An arrow that pointed too far.** We drew the arrowhead past the end of the path. Somebody who stopped outside the ring looked inside it. We found it by marking the test cases, then found it again in the Android and iPhone apps.
- **A coach inside the coach's card.** A class name was used twice, so she was drawn again where she did not belong. The first fix silently did nothing.
- **A walk nobody could finish.** The iPhone app let a player walk further than the time allowed. Our tests missed it. Outside reviews found it. After the fix, the app and the website gave the same answer for 40,000 made-up drawings.
- **A failure that looked like noise.** Our robot is a script that presses the buttons and looks for faults. It failed on GitHub, and the same page passed on our laptop. It looked like a slow machine confusing the script, and partly it was. We made the script stricter instead of running it again, and then it found the real fault: on a very slow phone a double tap took two steps, so Back seemed to do nothing the first time. Fixed, with a test that slows the browser down 10 times.
- **A card no phone could hold on to.** Our first printed map card scored 0 out of 100 in the image checker. We drew it again and it scores 100. No real phone has tried it yet.

## The test we did not pass

The part that reads the arrows says who gets to the spot in time, and how many plans there are. An agent drew 40 made-up cases and marked each one from the picture. Ten were for tuning. The other thirty were sealed.

**It agreed in 24 of 30. Our bar was 26, so it missed.** The cases were drawn, marked and scored on Dec 26, 2026.

Giving the most common practice answer every time gets 6 of 30. Picking one at random gets 2.1 of 30 on average.

The marker was an AI agent, not a person. That makes the test weaker, because the same agent drew the cases and marked them. No person has checked the marks. We did not change the reader between the drawing and the score. [All of it is written down](docs/METHOD.md), with the first answers too.

The next test needs new drawings, made and marked by people.

## Tried and cut

- The first model of the room rules. It was too slow to finish, and was replaced the same hour.
- One of two looks for the site.
- Four of the marker's answers. We had added words to two questions that the page does not have, so we asked again. The old answers are still in the repo.
- A line in the Android app that said a player stays near a named place. The nearest place can be far away.

## What we did in JetBrains tools

This is still the thinnest part of our entry, so here it is without polish.

**The log shows 15 tasks in JetBrains tools, all from Dec 27, 2026.** None of the 30 rows for Dec 26, 2026 is one.

Each row leads from what we asked to a test you can run. The commit is the agent's own version, before anybody changed it.

| What we asked for | Tool | Its own version | Where you see it | Code | Test |
|---|---|---|---|---|---|
| Small words that say if a fact was counted, drawn or answered | Junie | [`6eca7d7`](https://github.com/StephenSook/i-said-duck/commit/6eca7d7) | Under the counts on `/habits` | `web/src/ui/source.ts` | `web/src/ui/source.test.tsx` |
| How many made-up habits still held later | JetBrains Air | [`4e118dd`](https://github.com/StephenSook/i-said-duck/commit/4e118dd) | `/how`, "Is this habit real?" | `web/src/habits/held.ts` | `web/src/habits/held.test.ts` |
| How often the reader agreed, and how many screens we check for early peeks | JetBrains Air | [`7ea6d35`](https://github.com/StephenSook/i-said-duck/commit/7ea6d35) | `/how`, the other counts | `web/src/routes/More.tsx` | `web/src/local/peek-screens.test.ts` |
| Example rounds, so a coach can see where a habit happened | JetBrains Air | [`764a4858613d`](https://github.com/StephenSook/i-said-duck/commit/764a4858613d) | `/habits`, "See it yourself" | `web/src/habits/say.ts` | `web/src/habits/examples.test.ts` |
| Count arrows, not people, because one person may have drawn them all | JetBrains Air | [`0cd8b03197e1`](https://github.com/StephenSook/i-said-duck/commit/0cd8b03197e1) | The reveal, the timeline and the printed card | `web/src/reveal/say.ts` | `web/src/reveal/say.test.ts` |
| The page says which code it was built from, and the editor gets run buttons | JetBrains Air | [`da8bb51d0bac`](https://github.com/StephenSook/i-said-duck/commit/da8bb51d0bac) | `/how`, the last line | `web/build-id.ts` | `web/build-id.test.ts` |
| One command that checks a season of matches and packs it for the site | JetBrains Air | [`78c4722b3fc2`](https://github.com/StephenSook/i-said-duck/commit/78c4722b3fc2) | In a terminal, `pnpm season:pack` | `scripts/pack_season.ts` | `scripts/pack_season.test.ts` |
| One screen says one thing about a count, and a tie has no winner | JetBrains Air | [`04347901bac1`](https://github.com/StephenSook/i-said-duck/commit/04347901bac1) | `/habits`, "What attackers did about it", and the timeline | `web/src/reveal/say.ts` | `web/src/reveal/say.test.ts` |
| The coach, the phones and the big screen join a live room | JetBrains Air | [`15ccccda2c0b`](https://github.com/StephenSook/i-said-duck/commit/15ccccda2c0b) | `/coach`, with the room server running | `web/src/local/liveTicket.ts` | `web/e2e/live.spec.ts` |
| Save a finished round for someone new, who draws before they see any other arrow | JetBrains Air | [`4d877b4bffbc`](https://github.com/StephenSook/i-said-duck/commit/4d877b4bffbc) | `/saved`, from a link on the coach's last page | `web/src/routes/Saved.tsx` | `web/e2e/live.spec.ts` |
| Beside our weakest result, what a plain guess would get | JetBrains Air | [`d1ece72a8066`](https://github.com/StephenSook/i-said-duck/commit/d1ece72a8066) | `/how`, "Who reaches the spot?" | `scripts/count_reader.ts` | `web/e2e/how.spec.ts` |
| Say what the site keeps, and give shared links a picture | JetBrains Air | [`208bd6fedf8b`](https://github.com/StephenSook/i-said-duck/commit/208bd6fedf8b) | `/privacy` | `web/src/routes/Privacy.tsx` | `web/e2e/public-page.spec.ts` |
| The Android app for somebody with no coach, no room and no help | JetBrains Air | [`b109478b8500`](https://github.com/StephenSook/i-said-duck/commit/b109478b8500) | In the app, About and the second try | `apps/android/app/src/main/kotlin/com/stephensookra/isaidduck/screens/LivePages.kt` | `apps/android/app/src/test/kotlin/com/stephensookra/isaidduck/JoinTest.kt` |
| Look inside the packed phone apps for anything private before they are shared | Junie | [`0c00feec90df`](https://github.com/StephenSook/i-said-duck/commit/0c00feec90df) | In a terminal, before an app is shared | `scripts/leak_scan.ts` | `scripts/leak_scan_packed.test.ts` |
| A test file that starts `pnpm` can also run by itself | Junie | [`1a5689cc0101`](https://github.com/StephenSook/i-said-duck/commit/1a5689cc0101) | In a terminal, when a developer runs one test file | `scripts/pnpm.ts` | `web/src/habits/how.test.tsx` |

- **Junie** told us itself what failed on the way. We changed how the words look and took them off one map.
- **JetBrains Air**, started from the command line, ran Codex for 12 of them. In one it put the counts on "How it works", each with the command that repeats it. 2 of the 8 browser tests failed when we ran them. The tests were wrong and the page was right.

The rest was done in Claude Code and Codex, outside JetBrains Air. The reasons are in [the log](docs/JETBRAINS-LOG.md), one for each task. Most often the work needed a real browser open the whole time, or it opened match files, and those may not go through Air.

## What we learned

- An agent that has not seen your code is worth more than another look by the one that wrote it.
- A green test means little until you have seen it red.
- Write down who said yes. "Approved" is not enough when agents can approve too.
- Ask what was not done. The "Not done" and "Not tested" lines in our records are often the most useful part.

## Feedback for JetBrains

It comes from those tasks and nothing else.

- **Air's sandbox stops local servers.** The agent could write a browser test but not run it. It said so honestly, and another agent had to run the tests afterwards. A switch that allows this computer only would keep the whole job in one place.
- **An agent does not know that Air started it.** It wrote "Outside Air" in our log about its own work in Air. We had to correct the row.
- **Junie says what went wrong.** It reported its own failed tests and unsaved edits before we asked. Please keep that.
