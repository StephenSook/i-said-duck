# The same walk on iPhone and iPad

Codex worked outside Air because this task used a separate iOS worktree with command-line Swift checks.

The task was to follow [Same answers](../SAME-ANSWERS.md) through the last line. The shared rounds are made up (`madeUp: true`). The app forgets the round on close, so the saved pads, rooms and Android restore cases do not apply.

## What changed

- The reveal, table and last line use one reading. It finds the first touch of the spot, even between the old samples. A missing seat stays empty.
- The coach can mark more than one answer before drawing and when changing the words. The latest marks carry over. Comparisons use the last round that introduced different words.
- The last line follows the written finish rule. A match needs all four fields. Otherwise the coach must choose to leave the job open. This followed a rule that the website had already replaced. The next task put it right, see [Close calls on both phones](2026-12-27-close-call.md).
- After the sixth reveal the coach can compare the rounds or write the last line.

## Checks

The new Swift suite ran against the old code first. It reported 43 issues, including missed crossings, short walks, sentence lengths, repeated words, finishing and rounding.

The final run of `swift test --disable-sandbox --cache-path .build/cache` in `apps/ios/Packages/DuckKit` passed 87 tests in 10 suites. The tests read every shared case except restore. They also split 3,000 seeded walks and compare the readings. Tests check new sentences against the website's source.

I read the screen changes twice. The app and UI test sources passed Swift type checks against the iOS SDK. I did not build the app target or run the UI tests in this sandbox. VoiceOver, large text, touch targets and the full loop still need checks on iPhone and iPad.

Run `xcodegen` in `apps/ios` before the screen tests. The UI test bundle now uses the round limit from `round.json`. The tests cover an open job, marking another answer and the sixth reveal.

Commits: d651e9b, f433b18, f5c595b

## Checked afterwards, by Claude Code

- Read every change. That found the old rule for a close call, and the coach's choices on the first page where the website keeps them behind a button.
- The app builds. All 87 tests passed again outside the sandbox.
- One screen test failed at the largest text size. The page had become longer than the test could scroll, so the test now scrolls further (ac5efed). The button was in reach for a person.
