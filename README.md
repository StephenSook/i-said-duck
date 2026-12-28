# I Said Duck

**A VALORANT coach sees how her team would act on a call, and rewrites it before the match.**

1. She writes the call and marks the answers she would accept **before she sees any drawing**.
2. In the room, each player draws a path in private and taps the word they acted on.
3. The coach reveals the arrows together. If nobody covers the spot, she can rewrite the call and try a similar round.

![The coach asks somebody to clear the alarm box before the team goes in. The map shows five players and one enemy.](docs/pictures/first-screen.png)

## From match data to practice

On the habit map, find where the other team keeps putting its alarm box.
Write a call that tells your team who should clear it.
Five players draw their moves so you can see whether the same words lead to the same plan.

The picture and this copy of I Said Duck use only made-up teams, maps and rounds (`madeUp: true`).

## Run it

You need Node 22.19 or newer and pnpm 10.

    pnpm install
    pnpm dev

Open the address it prints. You can play a whole round alone.
All five arrows are yours if you answer for every seat. An empty seat shows "no answer".

[Follow the judge's walk](JUDGES.md#start-here) or open `/together` to see the coach and player screens on one device.

I Said Duck is our VALORANT entry for the Cloud9 x JetBrains: Sky's The Limit Hackathon 2026, Category 1.

[How we built it with AI agents](AI_SHOWCASE.md) shows what broke and who fixed it. The agents were Claude Code, Codex and Junie.
[The task log](docs/JETBRAINS-LOG.md) lists the work inside and outside JetBrains Air.

The shared run configurations are Site, All checks, Browser tests and Habit count.

## Check it

    pnpm check

The browser tests run the whole loop at three screen sizes.

    pnpm exec playwright install chromium
    pnpm build && pnpm e2e

## How well the arrow reader does

The same AI agent drew and marked the made-up cases. No person has checked the marks. The cases were drawn, marked and scored on Dec 26, 2026.

We compared the reader with those marks. **It agreed in 24 of 30. Our bar was 26, so it missed.**

Giving the most common practice answer every time gets 6 of 30. Picking one at random gets 2.1 of 30 on average.

    pnpm -s reader:count

## What is here

| Folder | What it holds |
|---|---|
| `web` | The practice round, the habit map and the coach's room |
| `server` | Live rooms and saved sessions. Saved sessions work on a local server only |
| `reader` | Turns five arrows into plans, and says who gets there in time |
| `contracts` | What the parts send each other |
| `data-build` | Counts habits. [How we count](docs/METHOD.md) |
| `spec` | The rules of the room in TLA+ |
| `apps` | An Android app and an iPhone and iPad app. Each plays a round alone, or takes a seat in a live room on a local server |

This is work in progress. The plan is in [TEAM.PLAN.md](TEAM.PLAN.md).

## Licence

[MIT](LICENSE) for our code and drawings. The licence excludes match data, the fonts and Riot Games property. See [NOTICE.md](NOTICE.md).
