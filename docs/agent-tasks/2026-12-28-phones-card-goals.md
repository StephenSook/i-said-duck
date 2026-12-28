# Match the last card to the coach's answer on both phones

I worked outside Air because this task was assigned to Codex in this repo copy.

## Request and changes

Match the website in live rooms and solo rounds. Keep older cards readable.

- Both apps build the team plan and each seat's line from the card and round. After a reconnect without a matching round, they show only the plan.
- When ignore or go around matches and no clear matches, the form asks when and what would change the plan. A coach can still name one seat. The card says who chose it.
- The screen, spoken text, copy, print and shared picture use the same plan. Older cards keep their wording.
- Web, Swift and Kotlin tests read `content/made-up/card-goals.json` (`madeUp: true`).

## Checks

I wrote the tests first. The old Swift code failed the live and solo cases. The print tests also failed before the print change. A later test caught a long field on a coach's pick. All passed after the fixes.

- DuckKit passed all 156 tests with a local module cache and `--disable-sandbox`. Tests checked PDF text and bounds and PNG dimensions. The iOS app passed a simulator SDK type check.
- Web tests passed 1,311 with one skip. Types, lint, art, words, facts, look, scenes, build, leak scan and size passed separately.
- The sandbox blocked `pnpm check` at the tsx pipe. Server tests and Playwright could not open local ports.

I did not run Gradle, Kotlin tests or Xcode screens. I did not check a real room, device layouts, keyboard, reduced motion, screen readers or the copy, print and share controls on devices.

## After the agent

- Claude Code read every line and kept the code. The shared picture sits in a private folder, can only be read, and goes away after a day.
- Both apps also got the website's new speed warning, "That takes more than the usual top speed."
- The Android, Swift and iPhone screen tests run on the joined version.

Commits: 646eb7b90ef2
