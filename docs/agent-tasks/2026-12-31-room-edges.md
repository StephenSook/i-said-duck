# Seven live room faults

I worked outside Air because this task ran in Codex.

Check and fix seven client faults. I saw failing tests for all seven on the old client with `madeUp: true` examples.

## Changes

- **1.** Both tabs sent words. Each now repeats the coach `hello` after the writing broadcast. Any refusal of `next` precedes the private `type` refusal and view. Only the winner sends words. A drop, timeout or speed warning stops the automatic send. Check and submit again.
- **2, 5, 6.** Late views and second drops opened the pad. Old offline arrows went out. Keep the lock through one retry. Discard expired arrows and explain why.
- **4.** Lost words and guesses vanished. Warn on missing confirmation. Never replay sent reasons or guesses. Reveal deletes guesses.
- **10.** Rejoining added 30 seconds. Keep the saved or room deadline.
- **11.** Blocked storage recommended a spent invite. Only recommend it with a shared key. Otherwise ask the coach for a new code.

The coach check depends on ordered delivery. There is no request ID. Two fresh reasons can still race. The server keeps the last one.

## Checks

- Passed 144 table cases across 24 event orders. Four races passed through the real room handler with simulated sockets and storage.
- Node 24, Vitest 2,454 passed, one skipped. Excluded `scripts/join_watch.test.ts` for local ports. All 67 iOS script tests passed.
- Types, lint, build, look, words, leak scans and diff passed. Separate size check measured 139,660 bytes before the button, 46,956 for fonts and 19,733 for drawing.
- Sandbox blocked `pnpm check` at the tsx pipe and blocked server tests and Playwright ports. Automatic approval rejected retries without explanation. Browser layout, keyboard, motion and button sizes remain unchecked.

Commits: 2cc5af216a7e
