# Speed check record, 2026-12-29

## What was missing

- The first page had a slow-phone button check, but no largest-contentful-paint check.
- The reveal and play back had no frame timing check.
- No product slowdown showed up in these runs. The measured page paint was below its limit, so I did not change product code.

## What changed

- The slow-phone test now records the browser's largest picture or text paint on `/`. It uses the same phone, network delay, download speed and CPU slowdown as the first-button test.
- The table in `docs/DESIGN.md` now holds the LCP limit and all three frame limits. The tests read those values from `scripts/check_size.ts`.
- The laptop-only motion test measures frames while the arrows open and while Play it back runs. It checks three times for each action and needs at least 60 frames each time.
- CI runs the slow-phone LCP check. Motion is a promise for a person's laptop and runs only with `MOTION_CHECK=1`. The test comment explains this choice. No easier CI frame limit was added.

## Numbers from the clean checks

- Slow-phone LCP, limit 2500 ms: 1416, 1412, 1416 ms. All three are below the limit.
- Reveal frames: all three runs counted 162 frames, with 0 over 34 ms and a worst interval of 16.8 ms.
- Play it back frames: all three runs counted 162 frames, with 0 over 34 ms and a worst interval of 16.8 ms.
- The existing slow-phone first-button check also passed. Seat 1 appeared at 1742, 1748 and 1755 ms, below 2500 ms.

## Failure checks

- Motion: I added one temporary 400 ms busy loop inside the frame sample. It counted a 400.0 ms interval, which failed the 200 ms single-frame limit. I removed the loop.
- LCP: one temporary 400 ms busy loop gave 1816, 1852 and 1824 ms, still below 2500 ms, so it did not fail. I did not lower the limit. Three temporary 400 ms loops in a row gave 2600, 2604 and 2600 ms, and the LCP check failed at 2600 ms against the 2500 ms limit. I removed all loops. This shows that one 400 ms pause alone is not enough to fail this page's LCP check.

## Commands and output

- `pnpm exec eslint scripts/check_size.ts web/e2e/look-rules.spec.ts web/e2e/motion.spec.ts` printed nothing and exited 0.
- `pnpm exec playwright test -c web/playwright.look.config.ts --project=phone --workers=1 -g "largest picture or text"` printed `Slow phone LCP in ms: 1416, 1412, 1416 | limit 2500` and passed.
- `MOTION_CHECK=1 pnpm exec playwright test -c web/playwright.config.ts --project=laptop --workers=1 motion.spec.ts -g "laptop frames stay"` printed six samples, each `162 frames, 0 over 34 ms, worst 16.8 ms`, and passed.
- The same LCP command with one temporary busy loop printed `1816, 1852, 1824 | limit 2500` and passed. With three temporary 400 ms loops it printed `2600, 2604, 2600 | limit 2500` and failed as expected.
- The same motion command with one temporary busy loop printed `Reveal 1: 139 frames, 1 over 34 ms, worst 400.0 ms` and failed because the worst interval was over 200 ms.
- `pnpm exec playwright test -c web/playwright.look.config.ts --project=phone --workers=1 -g "press works in time"` passed the phone test and skipped the laptop-only test. It printed seat 1 times of `1742, 1748, 1755 ms` and the `2500` ms limit.
- `git status --short && git diff --check` listed the four intended code and design files before this record was added. `git diff --check` printed nothing.

I did not run the full test suite or a real GitHub CI machine. The laptop frame run was local with one browser worker.

## After the agent

We read the change and ran both checks again on the same laptop. Both passed. But it had shortened a fault message, and the test that plants a slow phone still expected the old one. We missed that, and GitHub stopped it. The message names the seat again.

A reviewer saw that the frame count began after playback had started. It now begins before each press. Three runs on our laptop had no frame over 16.8 ms.

Commits: 759191046810, 78d3a3a4d910, 2e58e9a15257
