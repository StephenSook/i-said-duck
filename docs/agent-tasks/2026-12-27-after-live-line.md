# Words and lost locks in live rooms

The task asked for the same word buttons on all three clients, a check before the coach seals a sentence, and one retry for a lost lock.

I used Codex outside Air because the task came through this workspace. The shared sample has `madeUp: true`.

## Changes

- The phones send "go-around" for "Go-around,". They keep combining marks in sentence comparisons. Japanese, Chinese and Thai use each platform's word splitter.
- A repeated key gets one button. The limit is 140 UTF-16 units, as counted by the room. Short keys still work beside a long one. Both web coach forms and practice use the same check for at least one usable key.
- The web link remembers a lock that went out. Both phone apps already held one pending action. All three check the first view after reconnecting. They retry once for the same seat and round if it is still drawing and the seat has no answer. A refusal or ordinary reply cancels the retry. A newer waiting lock wins.

## Tests first

- On the old web code, 10 tests failed. A lost lock went out only once. Invalid sentences left the coach page. Both rendered forms showed three buttons where one belonged. Practice accepted a lone mark and rejected a usable word beside a long one.
- The old Swift and Kotlin choices failed the shared sample. Kotlin returned "go" and "around". Swift retried after the round changed. Both retried twice and kept the older lock over a new one. Kotlin also retried after an ordinary reply.
- Some checks already passed, including no second send after a saved lock on the phones. A later sample caught Swift splitting at a zero-width space. All these checks now pass.

## Checks

- Regenerate with `pnpm exec node --import tsx scripts/reason_words.ts`. A second run gave identical bytes.
- Node 24. Type checks and lint passed. Vitest passed 744 tests. It skipped the doorway summary layout test.
- DuckKit passed 108 tests on macOS with temporary Swift caches. The Android room passed 81 JVM tests. Gradle could not lock its cache, so I used the cached Kotlin compiler and JUnit directly.
- Art, facts, look, words, scenes, build, leaks, size and `git diff --check` passed separately. I ran the TypeScript scripts with `pnpm exec node --import tsx`.

## Not checked

- The sandbox blocked the local pipe for `pnpm check` and the sockets for the server suite and Playwright. Approval requests failed. Playwright listed the updated live test. It did not run.
- No browser or device checks of layout at 320, 390, 768 or 1366 px, keyboard use, reduced motion or real connection drops. Retry tests use simulated lines. They cover reconnects within a session, not a killed app.

## After the agent

Pravin's change got one more commit while this was built. With it, the room refuses any word over 140 characters, even beside a short one. This version let such a sentence through, so the live test failed. The page now follows the room.

Claude Code committed the Codex version, joined it with the live rooms on both phones, and ran what the sandbox could not. The server tests, the live room tests, the browser tests at three sizes, the look checks, DuckKit and the full Gradle check passed.

A script also played a round in the app on a real iPhone, before the room had its last commit. The coach's words began with "Go-around". The app sent it as one word and the room took it.

Not checked: a real Android phone, a word in Japanese, Chinese or Thai on a phone, or a line that drops at the moment of a lock outside a test. No person has reviewed the agent's code.

Commits: 23bbcf2867c6, e2e848959fdf
