# No lost tests

A test only helps when a test runner reads it.

## What was wrong

`web/src/ui/corner.spec.ts` was a Playwright browser test, but `web/playwright.config.ts` only reads tests from `web/e2e`. No runner took the file.

## What changed

- Added `scripts/check_test_routes.ts`. It lists files from `git ls-files --cached --others --exclude-standard` and reads the Vitest, Playwright, Node, pytest, Swift, Xcode, and Gradle config files to name their runners.
- The check prints a path and one sentence with a folder to use when no runner takes a test. It fails if fewer than 100 test files are found.
- Added `check:test-routes` to the root `pnpm check` steps and a rails test for that step. The regression test injects `web/src/injected.spec.ts` and checks the no-runner message.
- Moved `web/src/ui/corner.spec.ts` to `web/e2e/corner.spec.ts`. The browser test also found that the story header moved at 768 pixels, so the wide navigation now starts at 1024 pixels, like the rest of the wide page layout.

## Checks

- `pnpm check:test-routes` found 366 test files, named `web/e2e/corner.spec.ts` as a Playwright test, and took 0.268 seconds.
- `pnpm e2e corner.spec.ts --workers=1` passed 18 tests.
- `pnpm e2e coach-loop.spec.ts look.spec.ts --workers=1` passed 98 tests and skipped 1.
- `pnpm check` exited 0. The main suite passed 1,935 tests and skipped 1, server tests passed 195, and iOS script tests passed 19.

## Not checked

- Live Playwright tests and platform-native Swift and Gradle test runs were not run.
- The server test output included `Error: storage` from `server/test/sessions.test.ts`; Vitest still reported all 195 server tests passed.

## After the agent

- A reviewer saw that it took a Python file in the browser folder for a browser test. We fixed that and added three cases.
- One story test still expected the wide menu on a sideways phone. We changed it.
- It found one real case: a browser test that had never run.
- That test then found a real fault: at 768 pixels the first page part moved when the header changed size.

Commits: 75ce81c6f5e7, 28e1d0405f15, e6a9de279539
