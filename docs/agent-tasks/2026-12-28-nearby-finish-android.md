# Finish nearby rooms on Android

I worked outside Air because Stephen assigned this copy to Codex.

## Asked and changed

Bring rooms with no internet closer to live rooms. The examples are made up (`madeUp: true`).

- A single screen owner keeps live and nearby rooms awake while active. Back asks before ending a room with players. The coach still keeps the room in memory.
- Choose a habit with an unused round. Prefer the paired round next. Stop when every scene has been used. The old third round repeated the first.
- Small rooms explain why each player must open their arrow. I kept the confirmation. Complete automatic reveals count down locally for 1.8 seconds. Tap to skip. Reduced motion skips it.
- Use the live replay, ticks and table for opened arrows. Keep the signed scene check. Empty seats keep their status.
- Print, copy or share the final sentence with made-up counts and dates. The card uses the selected habit and sentence. It leaves out the room record and player drawings.

## Checks

I wrote Kotlin tests first. Ten source checks failed before the changes and passed after. A separate check for pasted room details failed first and passed after. A separate walk through the made-up data found six possible paths. Each used all four scenes once. I read the Kotlin twice.

The sandbox blocked the tsx pipe in `pnpm check` and localhost in `pnpm check:server`. Both approval requests failed. Server tests did not start. Art passed. Separate checks passed for types, lint, words, facts, look, scenes, web build, leaks and size. Root Vitest passed 1,581 tests and skipped one.

Gradle cannot run here. Kotlin compilation, Android lint and Android tests, including the two-player round, remain unchecked. No device, Bluetooth, screen size, accessibility, haptic or printer checks ran. No commit.

## After the agent

Claude Code read every changed line and kept all of it. Gradle ran here: 623 unit tests in both build types with no failure, lint, the release build and the debug build. On an emulator one test played a whole round through the screens with stand-in phones, and one printed the card. Both passed.

**Not checked:** real Bluetooth between phones, a real printer, and TalkBack on the new pages.

Commits: 33fdb49ba8c5
