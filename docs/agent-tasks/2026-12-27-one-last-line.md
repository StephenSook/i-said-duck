# One last line on every screen

I worked in Codex outside Air because Stephen assigned this task in this repo copy.

## Request and changes

Match solo's last line in live rooms. Show each player's own line first.

- The web coach, big screen and player use the last reveal. Saved live cards had the same fault, so they use it too.
- Both native apps play live as players only. They keep the reveal until the finish on the same connection.
- A personal line from the room wins. Otherwise, the phone uses the seat's answer and the map's places. The shared line follows under "For everyone". No matching map means no local directions. No matching reveal means keep the room's words.

## Tests first

On the old code, five of six web cases failed. DuckKit reported six failed expectations. Both showed the Herons plan instead of the skip line. Reload passed. Web tests also caught the saved card and directions for another map.

All nine cases in `last-line.json` (madeUp: true) now pass on web and DuckKit. They include an alive habit, an open job, a missing answer and a reconnect.

## Checks and limits

- Node 24. Vitest passed 1,192 and skipped one. DuckKit passed 130. The Swift screen parsed.
- `pnpm check` stopped at a blocked tsx pipe after art passed. Types, lint, build, facts, words, look, scenes, leaks, size and `git diff --check` passed separately.
- Gradle could not lock its cache or open a local socket. Android tests were written first but never ran. The sandbox also blocked the server tests and Playwright on localhost. Approval requests failed.
- No app builds, device runs or browser checks of keyboard, reduced motion or layout at 320, 390, 768 and 1366 px.

## After the agent

- Claude Code read the change and ran the Android and Swift tests that the sandbox blocked. They passed: 130 in DuckKit.
- A website page keeps the right line through a reload. A page whose connection dropped between the reveal and the finish, or a phone app that was closed there, still shows the server's sentence. That needs a change in `server/src/view.ts`.

Commits: e0dbfb89e128
