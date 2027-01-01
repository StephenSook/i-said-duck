# Two questions before a match

I worked outside Air because Stephen assigned this check to Codex in a repo copy.

## Request and changes

On `/habits`, show which device spots a team used in the same round and its newest counted five. All examples use `madeUp: true`.

- "What else was there?" starts closed. It lists up to three devices by joint hits in the first matches. Later results wait for the reveal.
- Each part needs ten shared rounds. The count and the single-round links use the same match checks. Unclear matches, duplicate rounds and missing agents do not count.
- Each comparison has its own dates and match count. Below ten rounds with or without the first spot, the page warns against comparing. Links list joint hits, or all counted rounds if none had both.
- After the reveal, the card checks both sides on the team and map. It skips incomplete fives and conflicting fives on one date. A newer match without a five gets a dated warning.
- The files support both answers. No new fields, buttons or dependencies.

## Checks

- Test first. Six of seven tests failed on the old page. All ten now pass, including an independent recount and a hand-built season.
- The older made-up season loaded without `lastMatch`. All 311 habits and source tests passed.
- Typecheck, lint, build, size, words, look, facts, scenes, test routes and leak scan passed separately. I ran the TypeScript checks with `node --import tsx`.
- Measured gzip bytes before the first button fell from 139,552 to 139,550. Including fonts, 186,508 fell to 186,506.
- `pnpm check` stopped at a blocked tsx pipe. The full test run caught a link label flagged by the count rule. I fixed it. With `scripts/join_watch.test.ts` excluded, Vitest passed 2,262 tests and skipped one. All 64 iOS script tests passed.
- The sandbox blocked local listeners for the join watcher, server tests and Playwright on port 4391. The browser test did not run. Keyboard focus, reduced motion and overflow at 320, 390, 768 and 1366 px remain unchecked.

Commits: 8124a17b6ea9
