# I Said Duck

**A VALORANT coach sees how her team would act on a call, and rewrites it before the match.**

1. She writes the call and sets a goal **before anyone draws**. Here, one player must clear the alarm box before entry.
2. Five players draw their paths in private and tap the word they acted on.
3. She shows all the arrows, rewrites the call and tries a similar round.

| Somebody clear the alarm box before we go in. | Seat 2, clear the alarm box before we go in. |
|---|---|
| <img src="web/src/story/shots/together.webp" width="300" alt="Seat 2 heads to Top stairs. The map shows five arrows and five plans."> | See the second map under **Said again** on `/story`. <!-- Insert the final reveal from Play the example here. --> |
| Five plans. **Nobody clears the box.** | Five plans. **Seat 2 clears it with a drone.** |

Different paths can make a good team plan. We changed the call and gave Seat 2 a new path and a drone.

All teams, maps and rounds here are made up (`madeUp: true`).

## Run it

You need Node 22.19 or newer and pnpm 10.

    pnpm install
    pnpm dev

Open the address it prints. You can play a whole round alone.
All five arrows are yours if you fill every seat. An empty seat shows **no answer**.

[Follow the judge's walk](JUDGES.md#start-here) or open `/together` to see the coach and player screens on one device.

Built for the Cloud9 x JetBrains: Sky's The Limit Hackathon 2026, Category 1.

[What the agents built and fixed](AI_SHOWCASE.md) and [the task log](docs/JETBRAINS-LOG.md).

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
