# I Said Duck

**[Open it now](https://i-said-duck.stephensookra.workers.dev)** · **[Habit map](https://i-said-duck.stephensookra.workers.dev/habits)**. No account. The map and the rounds you play alone come from real pro matches, without player names. In a live room the coach picks real or made-up rounds. Alone, both apps play made-up ones.

**I Said Duck lets a VALORANT coach test a call before the match.** She writes one sentence. Five players draw their paths in private and tap the word they acted on. She sees their arrows together, rewrites the call and tries a similar round.

The coach picks the goal before anyone draws. Here, one player must clear the alarm box before entry.

All teams, maps and rounds in this repo are made up (`madeUp: true`).

![Two maps, each with five arrows. In the first, nobody clears the box. In the second, Seat 2 clears it.](docs/pictures/both-rounds.png)

**Five plans both times.** Nobody clears the box in the first round. **Seat 2 clears it in the second.**

Different paths can make a good team plan when the job gets done. We changed the call and gave Seat 2 a new path and a drone.

## What it finds

The habit map shows where a team's players stand when they set traps, in how many rounds, and if they still did it in later matches. An old habit can fade. Then the map crosses out the old count, gives the new one and says where they went. **Practise this** turns a habit into a round to draw.

## What works online

On Dec 28, 2026 a script played a round alone, a live room with five seats and a saved session at the address above. No person has played there yet. Scripts also ran the coach's side there from a real iPhone 17 Pro and a real Pixel 10, with five web players.

The iPhone app opens through TestFlight. The Android app is a download under **Releases** on this page. Both links are in `JUDGES.md`.

## Run it

Use pnpm 10 with Node 22.x (22.22 or later), 24.x or 26 and up.

    pnpm install
    pnpm dev

Open the address it prints. Choose **Play the example**. You can play a whole round alone.
All five arrows are yours if you fill every seat. An empty seat shows **no answer**.
Open `/together` to see coach and player on one device.

[Try the full round](JUDGES.md#start-here) · [What the agents built and missed](AI_SHOWCASE.md)

## The arrow reader missed its goal

The reader groups five arrows into plans and checks who arrives in time.
The same AI agent drew and marked the made-up cases. No person has checked the marks. The cases were drawn, marked and scored on Dec 26, 2026.

**It agreed in 24 of 30. Our bar was 26, so it missed.**

Giving the most common practice answer every time gets 6 of 30. Picking one at random gets 2.1 of 30 on average.

    pnpm -s reader:count

<details>
<summary>First screen, project files and checks</summary>

![The first screen. A coach holds up tangled cables beside the words "Same words. Five ways."](docs/pictures/first-screen.png)

See `/story` for the round in pictures.

| Folder | Contents |
|---|---|
| `web` | Practice, habit map and coach's room |
| `server` | Live rooms and saved sessions |
| `reader` | Arrow reader |
| `contracts` | What the parts send each other |
| `data-build` | Habit counts |
| `spec` | Room rules in TLA+ |
| `apps` | Phone and tablet apps |

Install `gitleaks` and turn on the push hook once per clone.

    git config core.hooksPath .githooks

Before a push, the hook checks added lines and commit messages for private names and home folder paths.
Set `duck.privateNames` to a file outside this repo, with one name on each line. The optional `duck.allowedWords` file has one normal word or phrase per line.
If `duck.privateNames` is not set, the hook skips both the name and path checks.

The shared run configurations are Site, All checks, Browser tests, Live rooms, Habit count and WebStorm rule.

`pnpm check` needs `python3`.

Install Chromium first. The browser tests run the whole loop at three screen sizes.

    pnpm exec playwright install chromium
    pnpm build && pnpm e2e

</details>

Work in progress for the Cloud9 x JetBrains: Sky's The Limit Hackathon 2026, Category 1.
See `TEAM.PLAN.md` and `docs/JETBRAINS-LOG.md`.

Our code and drawings use the MIT licence (`LICENSE`). It excludes match data, fonts and Riot Games property. See `NOTICE.md`.
