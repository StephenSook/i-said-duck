# Match the table to flat playback

I worked outside Air because this task was assigned in Codex.

## Request

Match empty rounds and drawing speed without changing the reading or growing the first page.

## Changes

- "Nobody answered." replaces the open time and red window throughout playback. Five stay-put answers still count with empty paths.
- Dots and saved positions use `shareAt` with each seat's arrival. Tracks share that clock. Missing or mismatched stroke times keep constant speed.
- Each track allows 600 drawing points plus one crossing. Pauses go straight up. The projection adds two waiting ends.
- Table styles load separately. Story and Untangle use unrelated GSAP timelines.

## Checks

- Test first. Four failures on old code included 10 s open without answers, a missing pause, crossing drift and mismatched generated walks.
- All seven model tests passed with made-up rounds (`madeUp: true`). They check rendered fallback markup, scene drawing calls, a pause from 3 to 11 s and 41 times per generated walk.
- Build, types, lint, art, routes, facts, words, look, scenes and leak checks passed separately. The size script measured 139,572 compressed bytes before and 139,533 after.
- Three timeouts in `pnpm test` passed with four workers and unchanged limits. Excluding `scripts/join_watch.test.ts`, Vitest passed 2,266 tests and skipped one. All 64 phone script tests passed.

## Not checked

The sandbox blocked the `pnpm check` pipe, join watcher, server workers and preview port 4391. Approval requests failed. Playwright listed 18 table cases but ran none. Real WebGL, keyboard use, reduced motion and widths 320, 390, 768 and 1366 remain unchecked in a browser.

Commits: 5f8d12fd7b45
