# Four messages about saving, round numbers and waiting

I worked outside Air because the task ran in Codex in this repo copy.

## Request and changes

I saw tests fail for all four reports before changing the code. The examples use `madeUp: true`.

1. A shared seat copy hid a failed tab save. The page now says to keep it open and keep the original link. That link finds the shared copy.
2. A failed solo save left gaps in the warnings. Every unsaved step now shows one warning above the content, through the finished card. Saved steps leave no gap.
3. With only rounds 2 and 3, the list said 1 and 2. The list and saved results use round IDs. The list names missing rounds.
4. A clock one minute ahead offered an immediate reveal. The coach now counts 30 seconds from seeing drawing start, using elapsed page time. All five locks still allow an earlier reveal.

## What stays uncertain

Reload uses the tab's saved deadline when available. Otherwise it compares the room's reveal time with the device clock. A clock change or missing deadline can skew the wait. Network delay can add time. I read `web/src/net/dial.ts`. Its pings check the connection without giving server time. A time refusal triggers another try after two seconds in the same open round, for up to 30 seconds. I tested this with the local room.

## Checks

- All 10 focused tests passed. Type checks, lint, build and size passed.
- The first full test run had timing failures, a timer list failure and a blocked listener. After updating the timer list, Vitest with two workers excluding `scripts/join_watch.test.ts` passed 2,254 tests with one skipped.
- The sandbox blocked the `tsx` pipe in `pnpm check` and local ports for server tests and Playwright. Automatic approval failed. Playwright listed four scenarios across three profiles. They did not run. Live timing, keyboard use, reduced motion, button sizes and layout at 320, 390, 768 and 1366 remain unchecked.

Commits: ac60ddcefe88
