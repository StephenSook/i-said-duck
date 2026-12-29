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

The first version checked normal player actions only. It left out requests for other players' answers, coach impersonation, invalid codes and room searches.

## Checks

- Test first. Both new unit suites failed on missing modules before implementation. A changed path and a missing reply in the warning also failed before the fixes. All eight focused tests passed afterward.
- The local room test used in-memory connections. A separate run with the server's rules and views found zero other arrows in three steps, then all five at reveal. All connections closed. Both made-up room rounds accepted all five planned drawings in the drawing check.
- `pnpm test` passed 1,699 tests with one skipped. Type checks, lint, build, size, leak scan, words, facts, look, art, releases and scenes passed separately.
- The sandbox blocked the local pipe for `pnpm check` and `pnpm exec tsx scripts/judges.ts --write`. I ran the scripts with `node --import tsx`. The guide has 845 words.
- Playwright listed the new test under the live suite. The sandbox blocked local ports for the preview and Cloudflare tests. Browser layout, keyboard, motion, double presses and live sockets remain unchecked. No deployment or commit.

## After the agent

Claude Code read every changed line. Codex left out the attempts that the page was asked for and said so. Claude Code wrote them:

- Six buttons now send real requests from a player's seat or from outside: say that you are the coach, ask for seat 3's arrow, guess the coach's key, open the room's address, list every room, and save the round without the key. Each shows what the server answered.
- Each answer goes through the same scan, also the ones that our own page would throw away. Tests plant an arrow in a welcome, in a refusal, in the answer to a wrong key and in a web page. All are caught.
- A script takes your seat and draws your arrow too. You only try to see the others.
- The live test ran in a real browser against the room server. Six attempts, no arrow. Then the coach's reveal, and the same scan found all five.

- A review bot found that a slow room could be dropped while it still answered. Now every step of the setup has its own time limit. The new test failed first.
- The live test once failed on GitHub, because the answer came between two quick presses. Now it counts every message and request that leaves the page.

**Not checked:** Six attempts are not every attempt. The answers are for one room, on one computer. No person has tried the page.

Commits: f3c914e39f52, c43aea24445f, e951088afcbf
