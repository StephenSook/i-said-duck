# Phone recordings, TV and match rooms

I worked outside Air because this task ran in Codex.

## Asked and changed

The request was to fix playback and TV privacy, then trace offline expiry. Both gaps were present. Both apps now pack the website's `released.json` and append its scenes, habits and walks for playback. Missing or damaged releases leave other recordings at their original answer positions. Tests use `madeUp: true`. The shipped list is empty.

The TV says "Getting the five answers. Waiting for the others." The coach keeps the count (`Screen.tsx:57`, `contracts/src/types.ts:55`).

## Match rooms, read only

I found no automatic save of downloaded match maps, rounds or counts to disk or widgets. Both keep rejoin details. Live Activities and notifications get only room or reveal status.

- iOS uses memory and skips drawing and card saves (`SeasonHTTP.swift:14-16,41-45`, `LiveMaps.swift:58-63,77-107`, `RoomLine.swift:197-206`, `LiveRoom.swift:44`, `Extras.swift:126-133`).
- Android skips round saves (`SeasonSite.kt:11-15`, `Season.kt:27-56`, `LiveMaps.kt:49-64`, `LiveRoom.kt:403-416,432-446`, `LivePages.kt:199-202`, `ExtraRules.kt:68-77`, `LastPages.kt:129`, `NearbyPages.kt:268`). A player can share the final confidence count (`LivePages.kt:294-303`, `Messages.kt:144-148`). Bundled made-up rooms can save drawings on both phones.

At the stated cutoff of 11 pm UTC on February 3, 2027, an offline player can see the last loaded drawing or reveal indefinitely. Neither app checks the date. They retry until they receive closure (4004), leave or exit (`LiveSeat.swift:282-319`, `LiveRoom.swift:15-37,64-89`, `LiveSeat.kt:137-140,191-202`, `LivePages.kt:94-101,207-244,293`).

## Checks

Two new Swift checks failed first, then passed. DuckKit passed 237. Swift syntax passed. NearbyKit lacked DuckCoreFFI. Android tests written but not run. The sandbox blocked Gradle, server sockets and the `pnpm check` pipe. After one timeout, four Vitest workers passed 1,898 with one skipped. Phone scripts passed 19. Build, lint, types, words, facts, look, scenes, leaks and size passed separately. No device, TV, browser or live cutoff test.

## After the agent

- Android: all room and app tests passed, and the release check found nothing.
- iPhone: 237 tests of the shared code and 60 of the nearby code passed. Ten screen tests passed on the smallest iPhone.
- An offline phone can still show the last loaded round after February 3, 2027. That is not fixed yet.

Commits: d05c639a2a06
