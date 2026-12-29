# Sure or guessing? Android

I worked outside Air because Stephen assigned this task to Codex in a repo copy.

## Asked

Match the web question and reveal. Keep the choice optional and private until reveal. Leave it out of nearby rooms.

## Changed

- On the live word screen, both buttons start off. Tap once to choose and again to clear. A check mark shows the choice. TalkBack gets the state. The two buttons can wrap onto separate lines.
- The word and reason still work without another tap. Saved reasons keep known choices. Missing or unknown choices count as unsaid. The waiting view drops the choice.
- One switch in `ReasonRoom.Nearby` hides the question and leaves the field out of the reason sent to Rust.
- The reveal counts only seats with arrows. Each comparison and recorded round uses its own answers. The spoken paths say what each seat reported when any seat gave a choice. A guess adds the extra sentence only when the goal was met.
- The shared card includes the same summary. On a live finish, the app keeps the summary in memory and shares the team line without the private instruction. A finish without the reveal has no summary. The saved last line stays separate.
- Tests use made-up fixtures marked `madeUp: true`. The device test uses 320 dp and double text size.

## Checks

- I wrote the Kotlin tests first. All eight source checks failed on the old code and passed after the edits. They check for the field, nearby switch, question, choices, reveal, spoken text, sharing and recorded results. I checked Kotlin types and callers by reading.
- `pnpm check` passed the release and art steps. The sandbox blocked the local pipe for `tsx`. The separate server check could not bind localhost. Both approval requests failed.
- `pnpm test` passed 1,694 tests in 128 files and skipped one. TypeScript, lint and the web build passed. The fact, word, look, scene and size checks passed with `node --import tsx`. The facts check lists 19 items for human comparison and 6 absent items.
- The leak scan flagged two seven-digit IDs in the unchanged `docs/agent-tasks/2026-12-28-phone-store.md`, lines 39 and 41. I left it untouched.

## Not checked

I could not run Gradle. I did not compile Android or see the Kotlin tests fail or pass. I could not verify phone layouts, keyboard use, reduced motion, TalkBack, the share sheet or a live room on a device. No browser tests ran.

## After the agent

Claude Code read every changed line and kept it. It compiled with warnings as errors.

One older test failed. It compared a practice round with a live example, and the example now has reasons. The test gives both the same reasons now. The app did not change. Then the room, nearby and app tests passed, and so did the release lint.

**Not checked:** The device test first failed, because it measured the wrong thing. It passes now. No live room with a second phone has used the tap. The Rust room refuses the field, so rooms with no internet do not ask.

Commits: 44fe18fd4213, 8c812068ed2d
