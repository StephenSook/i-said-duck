# Play a recorded session on both phones

Stephen asked for every try by the same group, including tries that went worse.

I worked outside Air because Stephen assigned this repo copy to Codex.

## What changed

- Both apps use the website's two recording files. Both files are still empty. The start page shows a choice only when there are recordings.
- Pick a group and sentence. Draw and lock an arrow or skip. Only then does the app read the answers. It checks the whole session before showing any round.
- Each map follows the last one. The cards show the group, people, rounds, date, words and result. The visitor's map says "You" and stays outside the five.
- The file has no coach explanation. The apps show the changed words, the result against the marked goals and any reasons players gave. They require the group and goals from the whole-session format.
- The website test and both phone suites share the made-up retry in `content/made-up/recorded-session.json`. It says `madeUp: true` and stays out of the shipping apps.

## Checks

Tests first. The website test failed on the missing fixture. Swift failed to compile without Recording. Gradle stopped before compilation.

- All 161 DuckKit tests passed. A missing seat in round three refused the whole session. XcodeGen and simulator SDK type checks passed for the app and UI tests.
- Node 24. All 18 website recording tests passed. Vitest passed 1,345 and skipped one. Type checks, lint, build, art, words, facts, look, scenes, leaks, size and `git diff --check` passed separately. Facts still lists 19 manual comparisons and seven missing items.
- The sandbox blocked the tsx pipe in `pnpm check`. I ran script checks with `node --import tsx`. I did not verify the separate server suite.
- Gradle could not lock its cache or open a local socket. Android compilation, tests and lint remain unchecked. Xcode could not use CoreSimulator or its package caches. Playwright could not bind port 4391 for `whole-recording.spec.ts`. Approval retries failed.
- I wrote phone screen tests but could not run them. VoiceOver, TalkBack, big text, keyboard, reduced motion, tap sizes and layouts at 320, 390, 768 and 1366 remain unchecked.

## After the agent

Claude Code read the change and ran what the sandbox could not. All five Android tasks passed the first time, debug and release, with lint. The iPhone screen tests run with the whole branch.

Commits: 6ef1e41f1aff
