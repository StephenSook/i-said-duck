# I Said Duck

A coach finds out what her players would really do with her words, and fixes them before the match.

She writes one sentence. Five players each draw where they would go. All five arrows appear at once. If they show different plans, she changes the words and tries again.

![The first page. The coach says: Somebody clear the alarm box before we go in. Beside it is a map with five players and one enemy.](docs/pictures/first-screen.png)

The team, the map and the rounds in the picture are made up. So is everything else in a clean copy of this repo.

Our entry for the Cloud9 x JetBrains: Sky's The Limit Hackathon 2026, Category 1, VALORANT.

**[For the judges](JUDGES.md)** says what works, what does not, and how to check it. **[How we built it with AI agents](AI_SHOWCASE.md)** says who did what, and what broke. **[The JetBrains log](docs/JETBRAINS-LOG.md)** lists every code task, in JetBrains Air or outside it.

## Run it

You need Node 22.19 or newer and pnpm 10.

    pnpm install
    pnpm dev

Open the address it prints. You can play a whole round alone.

The shared run configurations are Site, All checks, Browser tests and Habit count.

## Check it

    pnpm check

The browser tests run the whole loop at three screen sizes:

    pnpm exec playwright install chromium
    pnpm build && pnpm e2e

## Where the arrow reader fell short

The same AI agent drew and marked the made-up cases. No person has checked the marks. The cases were drawn, marked and scored on Dec 26, 2026.

We compared the reader with those marks. **It agreed in 24 of 30. Our bar was 26, so it missed.**

Giving the most common practice answer every time gets 6 of 30. Picking one at random gets 2.1 of 30 on average.

    pnpm -s reader:count

## What is here

| Folder | What it holds |
|---|---|
| `web` | The site: the round, the habit map and the coach's room |
| `server` | Live rooms and saved sessions. Saved sessions work on a local server only |
| `reader` | Turns five arrows into plans, and says who gets there in time |
| `contracts` | What the parts send each other |
| `data-build` | Counts habits. [How we count](docs/METHOD.md) |
| `spec` | The rules of the room in TLA+ |
| `apps` | An Android app and an iPhone and iPad app. Each plays a round alone, or takes a seat in a live room on a local server |

This is work in progress. The plan is in [TEAM.PLAN.md](TEAM.PLAN.md).

## Licence

[MIT](LICENSE) for our code and drawings. [NOTICE.md](NOTICE.md) lists what it does not cover: match data, the fonts and Riot Games property.
