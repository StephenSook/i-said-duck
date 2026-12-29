# Live maps on iPhone

I worked outside Air because this task came through Codex in a copy of the repo.

## Asked

Let a player scan a room link and play on a map that the app does not carry. Keep the season in memory only.

## Changed

- Only a live socket can accept the other flag. A matching packed map makes no request. Older made-up rounds without a map still use the first floor.
- For a mismatch, read the checked site's front page and the three versioned files. Check the headers, size and shapes within one eight-second limit.
- Use the floor for drawing, guesses, comparisons, replay and the last line. Rebuild walks when the starting dots differ.
- Show the source under a public map. A failed load keeps the seat and offers retry or the original link in the browser.
- Drop late replies and clear the floors at room end. Skip draft, lock, instruction and widget writes for fetched maps. The existing seat key still supports rejoining.

## Checks

- Test first. On the old code, onlyOnlineCanAskForAnotherSeason failed because the live decoder refused the flipped flag. It passed after the change.
- Used made-up fixtures only (madeUp: true). Tests flip the flag in memory.
- The sandbox blocked Swift's default cache. With both compiler cache variables pointing into DuckKit's .build, swift test --package-path apps/ios/Packages/DuckKit --disable-sandbox -Xswiftc -warnings-as-errors passed 211 tests in 26 suites. SwiftPM warned about its read-only user caches.
- A test store fails on any write. Both flag cases finished without a write or widget line. The packed control saved its draft, lock and card.
- DuckKit compiled for the iPhone simulator SDK. The changed screens and room code passed a separate Swift 6 type check with nearby and join dependencies stubbed.
- pnpm check stopped at check:facts. The sandbox denied the tsx pipe. The facts and words scripts passed separately with node --import tsx. The phone scripts passed 11 of 12 checks. The Android check for game.editGoals( failed.
- git diff --check passed.

## Not checked

The sandbox blocked Xcode package resolution and simulator access. Approval requests failed. No full app run, live site, QR scan, browser handoff, device storage inspection, screen sizes, keyboard or reduced motion checks.

## After the agent

- Claude Code read every line. An app never holds match rounds: it asks the site for the floor and forgets it when the room ends.
- The full rounds then passed on a simulated iPhone 17 Pro, a small iPhone and an iPad on its side, at normal and at the largest text size, and so did 218 logic tests.

**Not checked:** A live room with match rounds on a real iPhone. The switch on the server is off.

Commits: 743fb330b195
