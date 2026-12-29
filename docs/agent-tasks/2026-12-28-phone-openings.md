# Phone practice openings

I worked outside Air because this task ran in Codex in a copy of the public repo.

## Asked

Give both phone apps the web page's six practice pairs, including the second round without internet. Keep old saves working.

## Changed

- Both apps bundle the same `content/made-up/openings.json` (`madeUp: true`) through their existing build steps. Each pair supplies the coach's sentence, marked answer and reason.
- Pondside uses "Opponent". Rooftops and Courtyard show "Way in" when two pairs are available. The existing menus have screen reader labels and a minimum height of 48 points or dp.
- Solo and offline rooms select the partner by round ID. Older saves keep their original starting round. New saves remember the chosen pair.

## Checks

- Test first. The new Swift test failed on the old code with nine issues. After the changes, all 199 DuckKit tests passed with local module caches and SwiftPM's `--disable-sandbox`.
- Web and phone tests use the same file for all twelve rounds. Vitest passed 1,648 tests and skipped one. The web build, root TypeScript check, changed test lint and diff check passed.
- `pnpm check` stopped when the sandbox denied a tsx pipe. The facts, words, look, scenes, leak and size checks passed separately. Playwright could not bind port 4391. Requests to rerun outside the sandbox failed.

## Not checked

I could not run Gradle, Xcode or simulators. Swift syntax checks passed. Android compilation and warnings, NearbyKit, phone UI tests, real offline play, screen readers, largest text, keyboard, reduced motion and requested screen widths remain unverified.

## After the agent

- Claude Code read every line and changed nothing in it.
- The full rounds then passed on a simulated iPhone 17 Pro, a small iPhone and an iPad on its side, at normal and at the largest text size, and so did 218 logic tests.
- On a simulated Pixel 10, 27 device tests passed and 2 were skipped, because they need a live room code. The unit tests, the release lint and the release build passed.

**Not checked:** Real phones. A person who plays all twelve rounds.

Commits: 5b6a98de2b51
