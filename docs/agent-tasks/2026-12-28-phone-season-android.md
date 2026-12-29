# Android live rooms on another map

I worked outside Air because this task ran in Codex.

## Request

Let a player stay in a live room when the site has a different season. Keep the season in memory. Keep solo play and nearby rooms limited to made-up rounds.

## Changes

- Check the map name and madeUp flag against the packed maps first. Only a mismatch starts a request.
- Read the version from the checked site's front page. Fetch maps, world and places there under one eight-second limit. Check the headers, byte count and floor data before use.
- Show "Getting the map." while waiting. On failure, keep the seat and offer "Try again" and "Open in the browser".
- Use the selected floor for drawing, walks, checks, replay and the last line. Calculate missing walks from the seat starts. Show "From public match data." under maps with a false flag.
- Cancel old requests when the round changes or the room closes. Keep the normal seat receipt. Leave downloaded rounds, drafts and cards out of saves. After a restart, skip saving the card if the receipt alone cannot identify the map.

## Checks

- I wrote the live flag test first. The Gradle wrapper could not lock its distribution file in the sandbox. The Kotlin test never started. A separate source check failed on the old parser's true-only checks and passed after the change.
- I added JVM tests with a made-up Garden map and changed the flag in test code. They cover file checks, walks, the reveal, map changes and late replies.
- I added Android tests for retry, closing during a load, restart and browser selection. The save test compares the seat, practice and widget preferences through drawing and reveal. It checks that finishing removes the seat without saving the card.
- I read the code twice. `git diff --check` passed.
- `pnpm check` passed the release and art checks. The sandbox blocked the tsx pipe at the facts check with EPERM. The facts and words scripts passed separately with `pnpm exec node --import tsx`.
- Automatic approval review rejected both the offline Gradle retry and the full `pnpm check` retry with "approval request failed".

## Open checks

Kotlin compilation, warnings and the JVM and Android tests remain unchecked. I did not run a live room, device, screen size, keyboard, reduced motion or browser test.

The browser receives the same link and no private seat token. If the app already spent the invite code, the browser may need a fresh link.

## After the agent

- Claude Code read every line and made three changes. The link rule in our tests now looks only at doors into our app. The privacy lines say where the maps come from. The shared samples play on a map that the app packs.
- On a simulated Pixel 10, 27 device tests passed and 2 were skipped, because they need a live room code. The unit tests, the release lint and the release build passed.

**Not checked:** A live room with match rounds on a real Android phone. The switch on the server is off.

Commits: 2745811ff745, 8d550bd176f9, 7e91c63c8d74, 0e4d14b94e24
