# Android drawing, 2026-12-27

I worked outside Air because Stephen assigned this task to Codex in a local copy.

## Asked

Make the Galaxy A16 pad smoother. Keep the picture, spoken words and saved points. The targets are a median below 11 ms and a 90th percentile below 16 ms.

## Changes

- Draw the latest arrow between saved map layers. Keep the original dot order. Measure the short arrow's number once.
- Read the line when drawing and locking. Update the time sentence when its words change. Back only needs to know if a drawing started.
- Check a clear step once. Append points and times to the current line and add only the new distance. Earlier lines keep their original length and points.

## Checks

Tests first with made-up rounds (`madeUp: true`). I ran cached Kotlin and Compose compilers directly with existing Android debug resources.

- The old pad failed the 60-move test with 60 extra board builds and 1,029 extra map text measurements. Both fell to zero. Each move drew. Android 8 software rendering replayed layers, so the test counts new recordings separately.
- The wall test failed with 120 checks for 60 clear moves. It passed with 60. All 15 drawing and wall tests passed, including saved points and times.
- Robolectric passed 40 tests each on API 26 and 36. Four temporary checks compared map pixels and accessibility text against 9d4f030 at 320, 390, 768 and 1366 dp. They matched. Enter activated Stay with motion off.
- `git diff --check` passed. `pnpm check` passed art, then the sandbox denied the facts check's tsx pipe. Gradle could not lock its cache. Both approval requests failed.

No release build, Android lint, physical TalkBack or phone timing check. The A16 and Pixel 10 still need release measurements.
