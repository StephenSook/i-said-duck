# Offline end for match rounds

I worked outside Air because this task ran in Codex.

## Asked

Clear match rounds at 11 pm UTC on February 3, 2027, even offline. Keep made-up rounds and settings. Keep the first page within 150 extra gzip bytes.

## Changed

- Each client checks its clock before showing a match. Short timers and wake checks cover sleep. A closed room stays closed if the clock moves back.
- The website drops the round, maps and drawings. It checks again on focus, visibility changes and return from browser history. Live invitations and saved links use their own maps. Match drafts have a source marker because a live drawing key can end in sample.
- The phone apps clear the live seat and cancel map work. Both already keep match drawings out of permanent storage. The notice offers made-up rounds.
- The web test reads the server cutoff and compares all three clients. The test inputs come from made-up examples with madeUp: true. Tests change the flag in memory to exercise the cutoff.

## Checks

- Tests first. Web tests kept the old view or draft, including after leaving the room. The saved results still showed the map. Swift kept a closed view and a late match. I saw these failures before the fixes and passes after. Moving Android's cutoff by one millisecond failed the cross-check. I restored the file and saw it pass.
- Vitest passed 1,920 with one skipped. DuckKit passed 239. The two Swift app files passed a syntax check. All 19 phone script tests passed.
- Build, types, lint, facts, look, words, scenes, leak scan, size and git diff checks passed separately. The first page went from 139,996 to 139,990 gzip bytes. Drawing took 19,796.
- pnpm check passed releases and art, then the sandbox blocked the tsx pipe. The separate server tests could not open sockets. Gradle could not open its wrapper lock. The browser preview could not listen on port 4391. Requests to run outside the sandbox failed at approval.

## Not checked

- Android tests were written but did not run. No device, TV, full app build or live server check.
- Playwright listed four cases but did not run them. With the built preview on port 4391, run `pnpm exec playwright test -c web/src/source matchEnd.spec.ts`. They cover 320, 390, 768 and 1366 pixels, keyboard use and reduced motion.
- Offline checks depend on the device clock. An early switch-off cannot reach a disconnected screen. A final card received alone has no scene flag. Clients use the source they saw earlier in the room.

## After the agent

- A match room that closes early said "These match rounds are over" on the site and in both apps. It now says that the room has closed. The other words come only after the end.
- One failed map download ended the match for that player. The page now goes on and asks again at the next view, as before.
- An invited phone skipped every season file, so a room from a second made-up season had no map. The live room test found it. It now skips only a file of real matches, whose rooms bring their own map.
- The browser test was in a folder that our browser runner never reads. It moved to `web/e2e/match-ends.spec.ts`. All four sizes passed, with 32 other browser tests.
- Merged with the fix for late map downloads. The first page is 139,511 gzip bytes, the drawing step 19,599.
- `pnpm check` passed. DuckKit passed 239. The Android room and app tests and its release check passed.
- Not checked: a real phone that sleeps through the end, and a TV.
- Two reviewers found saved match cards that outlived the end: on a made-up page they stayed in storage, and on the coach page they stayed on the screen. Two new browser tests failed first, then passed.
- With storage switched off, drawings of a left match room stayed in the memory of the page. They are now cleared too.
- Known and left: a person who typed the code of a made-up room by hand, during match weeks, sees the end page at that one moment. A reload brings the room back.

Commits: fc93fa0b2eae, 0037e3b23950, 9ee5045e7f7f, d03390b1cdc7, c357106315a5
