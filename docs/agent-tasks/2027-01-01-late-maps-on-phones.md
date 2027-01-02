# A late map can still fill in the player's card

## Request and findings

Check the four phone findings and fix the ones that hold. Keep the room messages and website unchanged.

I worked in Codex outside Air because Stephen assigned this task here.

- Both phones lost the cutoff on a finished room after a restart. The iPhone already hid "Made-up round" when the source was unknown.
- After two unreadable replies, iPhone kept the drawing and cleared the map. Android kept the matching floor or waited for it, so its rejoin path stayed as it was.
- Both phones dropped the reveal if the coach finished before the map arrived.
- Android treated an empty list of named walks as a list still loading.

## What changed

- A saved seat gets one yes or no after a round appears. Old seats still load. With no answer, a finished card has no made-up label and uses the match cutoff.
- On iPhone, drawing and guessing wait for the floor of that round and scene.
- Both phones show the team line at once. Only a reveal from the same connection can fill in the card. It stays in memory. If the map fails, the team line stays.
- Android offers "Where they set up" under "Go to" even when no named walk works.

## Checks

- I wrote the tests first. On the old Swift code, the reopened card, rejoin and late map tests all failed. They now pass. The tests also cover a failed map and a repeated team line.
- DuckKit passed 324 tests in 32 suites with `CLANG_MODULE_CACHE_PATH="$PWD/.build/clang-cache" swift test --disable-sandbox`. Both changed app files passed the Swift parser.
- All 57 checks in `phone-copy.test.mjs` passed. `git diff --check` passed.

## Checked after Codex, by Claude Code

- All 769 Android tests and the Android lint pass. They include the new ones Codex could not run. I did not run those on the old code.
- I ran the Swift tests again: 324 pass.
- The release build for Android ran on a Pixel and the iPhone build in the simulator. Each played seat 4 in a live round from the site: two reveals and the card.
- On the Pixel I stopped the app before the coach finished, then opened the room again. The card came back with the team line and no "Made-up round".

## Not checked

- A map that arrives after the finish on a real phone. Only the tests cover it.
- The cutoff on a real phone. The tests move the clock.

Commits: 593a33515a8c, efdbbd3c5950
