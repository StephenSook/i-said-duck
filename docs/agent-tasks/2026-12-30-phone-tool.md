# Using a tool at the marked spot on both phones

I worked outside Air because Stephen asked Codex to finish the changes in this copy.

## Match the website on both phones

Tools use the closest reachable point to the middle across path pieces. Safe ends, unreachable spots and other levels keep the end. Screen readers get the actual position.

Both apps find walks off the main thread. "Where they set up" needs a walk and no name on that spot and level.

Estimated first attacker times say "about". Gaps under a second say "around when". Made-up times stay exact. Neither big screen nor widget has a separate time.

## Saves

Keep 5% picks separate from exact positions, including in nearby room files. Picks survive redraws and restarts. Old drawings without tools stay automatic. iPhone keeps old moving stamps. Android reads old `useAt` and saves `chosenAt`. Older Android saves sometimes omitted the end. I treated missing values as automatic.

## Checks

- Shared paths, exact saves, menus, accessible labels, estimates and blocked walks failed then passed. Some inherited tests already passed. Web and DuckKit agree on 14 paths.
- DuckKit passed 292 with a local Clang cache and `--disable-sandbox`. NearbyKit restarted with in-memory keys. Another test failed at join.
- Web build, types, lint and 35 phone copy checks passed. `pnpm check:test` passed 2,078 Vitest and 41 Node tests. One skipped.
- Sandbox restrictions blocked Xcode after generation, Gradle before tests and lint, the `pnpm check` pipe, server tests and Playwright ports. Approval requests failed.
- On real phones check speech, drone placement, redraws, restarts, routes and timing. No simulator or emulator ran.
