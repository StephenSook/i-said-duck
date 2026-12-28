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

## After the agent

I built the release app before and after this change and ran both on a real Galaxy A16 (90 Hz), twice each, in turn. Eight strokes of 0.3 seconds.

| | Middle frame | 90th percentile | 99th percentile |
|---|---:|---:|---:|
| Before | 14 ms, 14 ms | 16, 17 | 18, 19 |
| After | 12 ms, 12 ms | 15, 14 | 17, 18 |
| The phone's own Settings list, same strokes | 21 ms | 27 | 42 |

On a Pixel 10, slow strokes went from 11 ms to 8 ms.

**My first measurement was misleading.** The 22 ms that started this task came from very slow strokes. They draw about 15 frames a second, and the phone's processor rests in between. This change did not move that number (24 ms). I also tried to keep the map as a finished picture. It changed nothing, so I took it out.

The target in the request, under 11 ms for a middle frame, is not met. 12 ms is close, and better than the phone's own list.

Not checked: how it feels under a real finger.

Commits: cd26b96
