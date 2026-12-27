# Android live, 2026-12-27

I worked outside Air because this task came through a separate Codex working copy.

## Request and changes

- Follow a finger around walls. The pad now finds short walks through doors, snaps moving fingers to nearby wall faces and keeps time at each bend. Taps need a clear end. Hand drawings send their times. A place chosen from the list keeps its stored walk.
- Move crowded numbers and draw a short line back to each start. The start and the answer stay put.
- Open the coach's player link on a cold or running app. The HTTPS host comes from `roomSite`. Both no-site builds remove the link activity. A short-lived task takes the link and starts the game with a clean intent. A pending link stays in memory. A bad site or shape gets a plain message. The player can stay in the current room or drawing.
- Play the live result. The short opening animation respects the phone setting. Play runs at twice normal speed. The slider uses the table clock. Open has stripes. Covered has a soft tick during playback if touch feedback is enabled. Missing seats get no walk or guess. Back closes the table first. Rotation keeps the time and pauses play. After process loss, the player can return through Join. A pending invite is discarded.

## Checks

All samples are invented (`madeUp: true`). I wrote tests first. Six source checks failed before the changes and passed afterward. They checked calls and manifest text. I could not see a Kotlin test fail or pass.

- Offline Gradle stopped before compilation on the wrapper cache lock, before and after edits. Automatic approval rejected the requests for normal cache access.
- `pnpm check` passed the art check for 71 files. The sandbox denied the tsx pipe at the facts step. Automatic approval rejected the retry. Running `node --import tsx scripts/check_facts.ts` separately passed.
- Source XML checks passed for the link filter and both removal overlays. The six shared inputs matched the expected shape and map names. Wording and whitespace checks passed for 97 Android files. `git diff --check` passed.
- Website reference tests passed, 9 for drawing and 13 for placement and replay. No website files changed.

## Website measurements only

I ran `pnpm test web/src/map/follow.test.ts --silent=false`. The following times are from the website rule on this machine. Android timings remain unmeasured.

| Maximum error in pixels | Drags | Misses | Wall crossings | Moves | 95th percentile in ms |
|---|---|---|---|---|---|
| 0 | 220 | 0 | 0 | 6163 | 0.0045 |
| 4 | 220 | 0 | 0 | 6163 | 0.0074 |
| 8 | 220 | 0 | 0 | 6163 | 0.0718 |
| 12 | 220 | 6 | 0 | 6163 | 0.1292 |

## Still to run

From the repo root, run the following checks. The first room test command prints the Android module's table with seed 27122026. It measures the Kotlin rule on the JVM, excluding screen drawing.

```sh
export PATH=/opt/homebrew/opt/node@24/bin:$PATH
pnpm check
cd apps/android
./gradlew --offline :room:test --tests '*FollowTest' --tests '*AndroidLiveTest' --info --rerun-tasks
./gradlew --offline -ProomSite= :room:test :app:testDebugUnitTest :app:testReleaseUnitTest :app:lintDebug :app:lintRelease :app:assembleRelease
./gradlew --offline -ProomSite=https://duck.example/ :app:testDebugUnitTest :app:testReleaseUnitTest :app:lintDebug :app:lintRelease :app:assembleRelease
```

The new Robolectric classes are `AndroidMapTest` and `AndroidLiveScreenTest`. Both app suites must run them on API 26 and 36. The app tasks also check the merged manifests. No Android compilation, lint, APK, Robolectric, browser or device run succeeded here. No commit.

On a signed build with the real site and its assetlinks.json, check verified routing cold and warm. Check Recents, Back, rotation and an actual process kill. The tests simulate process loss by clearing the view models before recreation. Check the slider by keyboard, motion off and touch feedback off. Check the map at 320, 390, 768 and 1366 dp. No emulator, browser or server was started.

## After the agent

A line may now start right at the face of a wall, as on the website. What two real phones did with it is in `2026-12-27-android-live-room.md`.

Commits: 73a372641ac3
