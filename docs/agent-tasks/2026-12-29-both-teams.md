# Them and us on one habit map

I worked outside Air because Stephen assigned this public copy to Codex.

## Request

Show where two teams repeat a setup near each other on opposite sides. Keep their counts separate.

## What changed

- Both opens on demand. A coral T square marks them. A blue U circle marks us.
- The page numbers pairs on the same map and level. Their centres must be at most 6 metres apart, using `ANSWER_CLOSE` from `rule.ts`.
- The list gives each team's ability, count and dates. Without dates it gives hits only. Without single rounds it uses the season totals.
- Their side sets ours. Ability and agent filter their spots. Round filters apply to both teams. First and Later use the page's sample limits. A spot needs at least two hits in the selected rounds.
- The shipped season has only defence habits. I left it alone. The tests add a made-up attack (`madeUp: true`).

## Checks

- Tests first. All four initial tests failed on the old page. All seven now pass, including exactly 6 metres, just outside, same side and reversed sides.
- `pnpm test` passed 1,698 tests with one skipped. Types, lint and build passed. The build split Both into its own file.
- The sandbox blocked the tsx pipe for `pnpm check` and `pnpm size`. I ran the scripts with `node --import tsx`. Size measured 137,957 of 150,000 bytes before the first button. Words, static look, facts, scenes and the leak scan passed. The facts check still lists 19 manual checks and 6 missing items.

## Not checked

The sandbox blocked port 4391. Approval requests failed. Playwright listed the tests but did not run them. The browser layout, large text, keyboard, reduced motion, double presses and robot walk remain unchecked. I did not run a screen reader or the separate server suite. No commit.
