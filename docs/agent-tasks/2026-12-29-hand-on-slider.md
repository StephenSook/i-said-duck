# The coach's hand lay on the round clock

Junie did this from the command line with its free model, Junie Lite. It used 51 calls and cost nothing.

## What we asked, word for word

> On the page that puts two rounds side by side, a drawing of a hand lies on top of the round time slider on a small phone. A person cannot see or grab that part of the slider.
>
> The test that finds it: `pnpm build`, then
> E2E_PORT=4571 pnpm exec playwright test -c web/playwright.config.ts --project=phone --workers=1 --reporter=line look.spec.ts -g "on every step alone"
> It fails with: side by side at 360 by 640: hand "" is over INPUT "".
>
> The slider bar is SharedClock in web/src/reveal/Compare.tsx. The drawing is Peek, just inside it. The bar is new; the drawing was there before. The drawing should stay on wide screens and must never cover a word or a control at any size the test tries. The bar must stay at the top while the maps scroll. Fix it so that the whole test passes with --project=phone and with --project=laptop, and also `pnpm exec vitest run web/src/reveal`.
>
> Rules:
> - Work only in this folder. Read AGENTS.md first. Never touch server, contracts, core, spec, web/src/net or reader.
> - Test first. See the test fail for the right reason, then fix the cause, not the test. Never raise a limit or loosen a check.
> - Keep it small. Reuse the classes and helpers that are there. No new dependency. Plain English a ten-year-old can read. No em dashes, en dashes or curly quotes.
> - Do not commit. Do not start more than one browser worker.
> - Never say that something passed if you did not see it pass. End with: what was wrong, what you changed, which commands you ran and what they printed, and what you did not check.

## What Junie did

It saw the test fail: the hand covered the slider at 360 by 640. It moved the coach into an empty band of 96 pixels above the clock. The browser test passed on a phone and a laptop, and so did 227 tests of the result pages.

## After the agent

The test was happy and the page was not. Her hand held nothing, and the maps moved down by 96 pixels. Claude Code put her back on the edge of the clock and made the slider end before her hand. 96 browser tests then passed on a phone and a laptop.

**Not checked:** a real phone.

Commits: 38364f8fb4a0, e03a6e381e04
