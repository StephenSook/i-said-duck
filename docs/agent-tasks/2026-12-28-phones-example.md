# Play the example on both phones

I worked outside Air because Stephen assigned this task to Codex in a copy of the repo.

## Asked

Let someone see the website's example before drawing an arrow. Leave their practice round alone.

## Changed

- Put "Play the example" beside "Use my words". The choices stack at large text sizes. Draw stays the only dark button on the first screen.
- Both apps read one file marked `madeUp: true`. Run `node --import tsx scripts/phone_example.ts` to rebuild it from the website story. The test compares both sentences and all ten answers in order.
- Both apps use their own map and result views. Arrows start after 1.5 seconds and take 0.8 seconds each. The first result appears at 5.8 seconds. The words change at 8 seconds. The last result stays from 13.8 seconds.
- Pause, Resume and Play again use a local clock. Leaving the app pauses it. Reduced motion shows both finished maps. Each window has one spoken description with both results.
- Close returns to Play. Try it yourself requests focus on Draw. The example reads the bundled content without creating a room or writing to practice.

## Tests first

The three web checks failed before the file and both build entries existed. Swift failed to compile the new tests without the playback types. Both sets passed after the changes. I wrote Android tests first too. Gradle stopped before running them, so I saw neither a failure nor a pass from those tests.

## Checks

- The generated file matched byte for byte on a second run. All three web checks passed. With Node 24, `pnpm test --maxWorkers=4` passed 1,216 tests with one skipped. Type checks, lint, web build and `git diff --check` passed.
- `pnpm check` passed art, then the sandbox blocked the tsx pipe. Facts, words, look, scenes, leak and size checks passed separately with `node --import tsx`. Facts still lists 19 manual comparisons and 7 pending items.
- `swift test --package-path apps/ios/Packages/DuckKit` could not write the default cache. With a repo-local Clang cache and `--disable-sandbox --build-system native --no-parallel`, all 148 tests passed. Swift 6 type-checked the app and UI tests for the simulator with and without DEBUG. XcodeGen included the example resource and UI tests.

## Not checked

- No Android build, room tests or Compose tests ran. The sandbox denied Gradle's wrapper lock and its local socket with a project cache.
- No iPhone UI tests ran. Xcode lost the simulator service and could not write its package caches. The still UI test uses a debug switch.
- Playwright could not start its preview on port 4391. Requests for wider permissions failed.
- No live check of 320, 390, 768 or 1366 widths, largest text, button sizes, keyboard, rotation, backgrounding, device motion settings, VoiceOver or TalkBack. Android requests Compose focus. Whether TalkBack follows it needs a phone.
- No browser, emulator or simulator opened. No commit.

## After the agent

- Claude Code ran the Android tests on both builds and the iPhone screen tests on a small and a large simulator. All passed.
- Then it looked at pictures. The button stood under the map, behind the bar, so nobody would see it when the app opens. The written task asked for that place, and it was a mistake. The button now stands in the bar beside "Join a room". On Android, "Join a room" moved there too, as on the iPhone. Both apps have a test that the button shows without scrolling.
- The whole example was watched on an Android emulator. It played as on the website.
- On a real Pixel 10 it showed the still pictures. That phone tells apps that animations are off, so the app did what it should. It has not been seen playing on a real phone.
- Not checked: VoiceOver and TalkBack by a person, and turning the phone while it plays.

Commits: 87631478819c, 324da60eb866
