# I Said Duck

A coach finds out what her players would really do with her words, and fixes them before the match.

She writes one sentence. Five players each draw where they would go. All five arrows appear at once.

**Work in progress.** The plan is in [TEAM.PLAN.md](TEAM.PLAN.md).

## Run it

You need Node 22.19 or newer and pnpm 10.

    pnpm install && pnpm check
    pnpm dev

The browser tests run the whole loop at three screen sizes:

    pnpm exec playwright install chromium
    pnpm build && pnpm e2e

A clean clone runs on a made-up map with made-up rounds, labelled that way on screen.

## Licence

[MIT](LICENSE) for our code and drawings. [NOTICE.md](NOTICE.md) lists what it does not cover: match data, the two fonts and Riot Games property.
