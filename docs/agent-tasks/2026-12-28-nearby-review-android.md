# Android room review

I worked outside Air because Stephen assigned this repo copy to Codex.

## Asked and changed

Fix the six offline room faults and three Android faults. Test data is made up (`madeUp: true`).

- Players can give a reason before locking, skip it or return to their drawing. One room step locks first and adds the reason only on acceptance. The screen follows the core if the round closes.
- Coaches can check the digits again without losing their words. The count uses the room size. The core's missing seats appear during joining and while waiting for keys.
- A start with no connection keeps the sentence. A reused code gives one warning per room.
- Each line allows 1,048,576 pending UTF-8 message bytes, excluding length headers. Overflow or a piece stalled for 10 seconds drops just that line.
- A refused scan offers the saved room or Back. Leaving needs confirmation by seat. An unreadable seat gets a damaged-room prompt. The app checks an unopened save again before deletion.
- The shared invite field keeps typed text and masks it as "Code pasted". Live and solo locking stayed unchanged.

## Checks

I wrote Kotlin tests for each fault first, including a memory line and test clock. I ran 12 source checks covering all nine faults. All failed before the fixes and passed after. I read the Kotlin twice.

The sandbox blocked the tsx pipe in `pnpm check` and localhost in `pnpm check:server`. Both approval requests failed. No server tests ran.

Art passed. Separate checks passed for types, lint, words, facts, look, scenes, web build, leaks and size. Root Vitest passed 1,578 tests with one skipped. `git diff --check` passed.

Gradle cannot run here. Kotlin compilation, Android lint and all Android tests remain unchecked. No device, Bluetooth, TalkBack, keyboard, reduced motion or screen width checks ran. No commit.

## After the agent

- Claude Code read every changed line and kept all of it.
- Run on a Mac after that: 588 unit tests, lint and the release build passed. The round with a coach and five players passed on an Android 17 emulator, and all five players gave a reason. The messages travel in memory there.
- Not checked: TalkBack, and Bluetooth between real phones.

- Greptile found one more on the pull request: a player who had not locked could keep drawing after the coach closed the round. Now the phone says "Round closed", also after a restart. Two tests failed first.
- Codex found another on the pull request: a phone that had opened its arrow showed "No arrows yet" while the coach still waited for another phone. Now it keeps saying "Waiting for the others." A test on the real core failed first.

Commits: 71966616e4ae, 6bc44a5ee84b, 59930badfea1
