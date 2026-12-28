# One test file can start pnpm by itself

Tool: Junie.

**Asked:** `web/src/habits/how.test.tsx` passed inside `pnpm check` and failed under `pnpm vitest run web/src/habits/how.test.tsx`, because `npm_execpath` is not set there and it started `node undefined`. `web/e2e/how.spec.ts` read the same variable. Make them start pnpm in one small shared helper that works with and without it, on Mac and Linux. Keep the check as strict. No new package. Find other tests with the same weakness. No commit.

**Changed**
- New `scripts/pnpm.ts`. If `npm_execpath` names pnpm's own script (`pnpm.cjs`, `pnpm.mjs` or `pnpm.js`), Node runs it, as before. Otherwise it starts the `pnpm` found on PATH. So an `npm_execpath` that names npm, or a pnpm that is one packed program, is not handed to Node.
- `web/src/habits/how.test.tsx` and `web/e2e/how.spec.ts` use it.
- `web/e2e/how-tests.spec.ts` had the same line. A search for `npm_execpath` found it, and it uses the helper too.
- Only the way pnpm starts changed. No assertion changed.

**Failed first**
- Before any change, the one file run directly: 1 failed, 5 passed. `Cannot find module '.../i-said-duck-us/undefined'`.
- The two browser specs were not run before the change.

**Checks**, on an Apple silicon Mac with Node 24.24.0 and pnpm 10.33.0 from Homebrew:
- `pnpm vitest run web/src/habits/how.test.tsx`: 6 passed.
- `pnpm vitest run web/src/habits`: 11 files, 91 passed.
- `pnpm typecheck`: passed, exit 0.
- `pnpm lint`: passed, exit 0.
- `pnpm check`: passed, exit 0. Tests: 1183 passed, 1 skipped. Server tests: 61 passed. The server run printed an "uncaught exception" for `Error: storage`, thrown from a line in `server/test/sessions.test.ts`, and still passed.
- The one file with `npm_execpath` set to a made-up path ending in `npm-cli.js`: 6 passed.
- `how.spec.ts` and `how-tests.spec.ts` in Chromium at three sizes: 21 passed under `pnpm exec playwright test` (no `npm_execpath`), and 21 passed under `pnpm e2e` (with it).

**Not checked**
- Linux. Nothing was run there.
- Windows. Without `npm_execpath`, a pnpm installed as `pnpm.cmd` will probably not start this way.
- A pnpm installed by corepack or as one packed program, and pnpm 11.
- A real `npx` run. Only the made-up path above.
- WebKit and Firefox.
- No result was changed on purpose to watch these three tests fail.
- No test of the helper on its own.
- No line in `docs/JETBRAINS-LOG.md` yet, though `AGENTS.md` asks for one. `scripts/judges.ts` refuses a Junie line with no commit (tried: "Missing commit"), and this task allowed no commit. Whoever commits this needs to add the log line, a `Commits:` line here and a row in `AI_SHOWCASE.md`, then run `node --experimental-strip-types scripts/judges.ts --write`.

## After the agent

- Claude Code read the change and kept all of it. No person has reviewed it.

Commits: 1a5689cc0101
