# Try to peek, 2026-12-29

I worked outside Air because Stephen gave this task to Codex.

## Request

Let a visitor check what one seat gets before and after a live reveal. Use made-up arrows (`madeUp: true`). Show the replies and hide room keys.

## Changes

- Open one room on request. A script plays the coach and locks four seats. Take seat 5, lock its arrow and send its reason.
- Check each incoming message for other seats' paths before parsing it. Stop on an early path. Keep keys out of the reply details.
- Ask the coach to reveal. Check that the same scan finds all five paths in the reply. Draw the answers the room sent.
- Close the connections on exit, error or reveal. Offer solo practice if the room is unavailable.
- Link from How it works and the judge guide. Add the route, screen states, look checks and double presses.

The page checks normal player actions. It leaves out requests for other players' answers, coach impersonation, invalid codes and room searches.

## Checks

- Test first. Both new unit suites failed on missing modules before implementation. A changed path and a missing reply in the warning also failed before the fixes. All eight focused tests passed afterward.
- The local room test used in-memory connections. A separate run with the server's rules and views found zero other arrows in three steps, then all five at reveal. All connections closed. Both made-up room rounds accepted all five planned drawings in the drawing check.
- `pnpm test` passed 1,699 tests with one skipped. Type checks, lint, build, size, leak scan, words, facts, look, art, releases and scenes passed separately.
- The sandbox blocked the local pipe for `pnpm check` and `pnpm exec tsx scripts/judges.ts --write`. I ran the scripts with `node --import tsx`. The guide has 845 words.
- Playwright listed the new test under the live suite. The sandbox blocked local ports for the preview and Cloudflare tests. Browser layout, keyboard, motion, double presses and live sockets remain unchecked. No deployment or commit.
