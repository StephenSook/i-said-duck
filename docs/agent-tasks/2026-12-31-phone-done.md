# When is the job done?

I worked outside Air because this task ran in Codex.

## Request and result

Put the website's "Done means" line under the last line on both phones. DuckKit and room use the same goal words and place names as the rest of each app. The line goes on the card, in shared text and on the page used for print and pictures.

The card names the goal the round met. Otherwise it joins all the goals with "or". No goals means no extra line. A missing place list gives "the spot". Our turret gets "Done means, for the attackers:".

The apps work out the line from the round. The saved format stays the same. A card with only the old text still shows that text. Nearby phones use the answers open on that phone. I did not check what happens if an answer opens late.

## Private inputs

None. The 12 cases in `web/src/reveal/doneMeans.cases.json` use samples marked `madeUp: true`. I took the expected lines from the web function. The web, Swift and Kotlin tests read this one file.

## Checks

I wrote the print and share tests first. On the old code, the Swift test reported six failures across print, sharing and reopening the card. It passed after the change. The sandbox stopped Android before any test ran.

- All 321 DuckKit tests passed, including the shared cases and print checks. The sandbox blocked the default Swift cache and the permission request failed. I used a cache inside the package and disabled SwiftPM's inner sandbox. The edited Swift screens, NearbyExample and UI test passed a syntax check.
- Gradle could not open its wrapper lock. The permission request failed. Offline Gradle also could not open a socket. I could not compile Android or run the room and app tests.
- The sandbox blocked the tsx pipe in `pnpm check`. The permission request failed. Types, lint, build, size, facts, words, look, scenes, test routes, the print art check and the leak scan passed separately. Vitest passed 2,225 tests and skipped one. All 64 mobile script tests passed. I did not run the separate server suite.
- Playwright could not start the server on port 4391. The permission request failed. I did not check keyboard use, reduced motion or the browser at widths of 320, 390, 768 and 1366.
- I added checks for the line's position at the largest iOS text size and for wrapping at double text size on Android at 320 dp. Neither UI test ran. I did not build the full iOS app or check a phone, screen reader or physical printer.

## Second pass

Both phones now follow the website. If the round met a goal, check only that goal against the card. Otherwise check all goals. A team plan keeps its own goal. A seat or coach's pick keeps only a clear with an ability. No match means no line. Open cards, unnamed cards and our turret keep the old rule.

Solo and online rooms use the finished card. Without internet, both coaches have the plan when they make the card. Players get text and personal instructions. They show the line only for known open wording or one goal that matches the fixed start of the card. Other wording stays blank.

I added 11 cases from the web function, bringing the shared file to 23. I saw the new Swift checks fail on the old code for cards, print and online rooms. All 321 DuckKit tests then passed. NearbyExample passed a syntax check. I read the Kotlin twice. I could not run Gradle.

Vitest passed 2,226 tests and skipped one. All 64 mobile script tests passed. The sandbox blocked the tsx pipe in `pnpm check` and Playwright on port 4391. Both permission requests failed. The build and other checks passed separately except the separate server suite, which I did not run. I did not check full apps, devices, late answers, browser widths, keyboard use or reduced motion.

## After the task

Commits: 327b3664d90c, e88d18c988d0

Claude Code read both passes and ran what the sandbox could not. Android passed 368 cases and the website passed the shared cases. The seven card tests passed on a large and a small iPhone simulator. Real phones and screen readers were not checked.
