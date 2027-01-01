# Choose rounds in a live room

I worked outside Air because this task ran in Codex in a copy of the public repo.

## Request and changes

- Let the web coach switch between real and made-up rounds before a seat joins. Keep the old room if the switch fails.
- `/coach` still asks for the normal room. The lobby offers "Use made-up rounds" when every habit has a known match map. A successful switch saves the new room ID in this tab for "Use real rounds". A normal reply with made-up rounds ends that offer.
- A switch waits for a live ticket. A failed request or a 429 leaves the old ticket and codes in place. A seat joining during the wait cancels the switch.
- `/coach?made-up` uses the same request. It keeps the saved-room offer and replaces the address with the room address after opening.
- The robot checks the actual lobby before joining. Older pages can ignore the query and still pass with known made-up rounds. An empty list or one unknown habit fails the walk. The robot expects a room and a saved session on every robot run.
- The local browser fixture uses made-up files marked `madeUp: true`. As in the existing test, only the temporary database copy stands in for match files. Its map has a distinct name.
- The double-press rule in `web/e2e/states.spec.ts:87-138` covers enabled buttons seen on its walk. That walk uses practice rooms. Neither switch appears there.

## Phone apps

I read both apps and left them unchanged. Both request the normal room. With one habit, the coach sees the seats and one button under "Pick a round". It shows the team, map, side, ability, early count and dates. The coach taps it to write. Neither app offers the web switch. If the writing page offers "Pick another round", it can show the same single choice.

- **iPhone.** Under `apps/ios/`, see `Packages/DuckKit/Sources/DuckKit/CoachTicket.swift:162-170` and `App/Screens/LiveRoom.swift:508-517,568-580,595-606`. The app compares lobby map names with built-in names in `App/RoomLine.swift:229-230` and DuckKit's `OnlineCoach.swift:76-80` and `LiveSeat.swift:185-188`. See `LiveMaps.swift:90-92` and `App/Look.swift:182` for the header. The map says "From public match data." at `App/Screens/LiveRoom.swift:138-142,605`.
- **Android.** Under `apps/android/app/src/main/kotlin/com/stephensookra/isaidduck/`, see `OnlineCoach.kt:40,59,100-104` and `screens/OnlineCoachPages.kt:82,153-160,243-268`. The map label is in `MapPicture.kt:98-103`. The header is in `Look.kt:248`. The name check is under `apps/android/room/src/main/kotlin/com/stephensookra/isaidduck/room/live/` in `OnlineCoach.kt:143-146` and `LiveSeat.kt:357`.

I found no code that needs a second habit to start. With a distinct match map, both apps hide "Made-up round" in the lobby. If a match map shares a built-in name, both can show that tag in the lobby until the chosen scene identifies the match.

## Checks and limits

- I wrote tests first. The old coach lacked "Use made-up rounds". The old robot accepted an unknown habit without throwing. The new ticket tests initially could not import the missing helper. After the changes all 65 focused tests passed.
- `pnpm check` stopped at a sandbox denial for the local `tsx` pipe. `pnpm test` hit a blocked local socket in `scripts/join_watch.test.ts` and four other files timed out. With three workers and only that socket file excluded, Vitest passed 2,476 tests with one skipped. The 67 iOS script tests passed separately.
- Type checks, lint, build, art and test routes passed. The words, facts, look, scenes, leak and size checks passed with Node's `--import tsx`. The season reader caught a missed map name in the fixture's lookup keys. After the fix it accepted the renamed test season, including the split file parts.
- Playwright listed all three laptop cases. The sandbox blocked the local server before any ran. Requests for permission to run Playwright and the full check failed. I did not verify the four widths, keyboard, reduced motion, seat changes or a full round in a browser. I did not run the live robot, server suite or phone apps. No deployment or commit.

## After the task

- Claude Code read the whole change and ran the three live room tests in a browser. The first run failed one of three in a local switch command, and its reason was not printed. A full second run passed all three.

Commits: cad9a7bc86ea
