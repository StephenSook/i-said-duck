# One standing spot in the made-up season

madeUp: true

I worked outside Air because Stephen gave this copy of the repo to Codex.

## Request

Give the made-up season one standing spot that a visitor can find on the habit map. Keep both device files unchanged.

## What changed

- The Lanterns defend Courtyard with Sova. They use the recon bolt near the Laundry line in 22 of 48 rounds from Mar 1 to Mar 4, 2031. They do it again in 5 of 12 rounds on Mar 5, 2031.
- Other teams use the bolt elsewhere. They use it here in 0 of 204 rounds from Mar 1 to Mar 4, 2031. The spot is on open floor, away from both starts. The nearest device habit is 10 metres away.
- I ran `made_up_page.py` to rebuild the files. I checked the new plan against the old one. Taking out the 140 added uses left the same plan, including every walk and match.
- On an empty map, choose "Show a standing spot" or press the Recon bolt button on the Lanterns' Courtyard map. The ability menu marks the spot on defence. All habits lists it after the devices.
- The card says "Counted in made-up rounds". The footprints show where Sova stood. We do not know where the bolt lands.

## Device files

I checked both files under `content/made-up/` byte for byte.

| File | SHA-256 before | SHA-256 after |
| --- | --- | --- |
| `habits.json` | `6d484355b0aa39de3659b9521329290d2a7a463430407b1be4603b66af73ca31` | `6d484355b0aa39de3659b9521329290d2a7a463430407b1be4603b66af73ca31` |
| `season/habits.json` | `d57227301a3733c776c3409138000a90a6fa5b992c92282d8f73ec6255a0a7d6` | `d57227301a3733c776c3409138000a90a6fa5b992c92282d8f73ec6255a0a7d6` |

## Checks I ran

- Tests first. The old season failed the Python test with zero spots. The web tests failed on the missing footprints and button. The list test also failed before the fix. All pass now. The device check passed before and after.
- The finder tried 15 standing cases on attack and 4 on defence. Only one passed. Both counters agreed on all 165 saved cases and all 32,906 cases across 200 made-up seasons. I updated the current totals and kept earlier task records as written.
- Ruff and its format check passed. Pytest passed 365 tests with two Pandas warnings. The team limit test checks that the trapwire keeps its place ahead of the standing spot.
- With Node 24, Vitest passed 1,746 tests and skipped one. Types, lint and build passed. Release and art checks passed. I ran the fact, word, look, scene, leak and size checks with `node --import tsx`. They passed. The fact check still lists 19 manual comparisons and 6 missing items.

## Not checked

- The sandbox blocked the local pipe for `tsx` during `pnpm check` and the preview on port 4391. Both approval requests failed. The separate server suite did not run.
- Playwright listed six cases in `stands.spec.ts`, including the planted example. No browser test ran. Keyboard focus, reduced motion, button size and layout at 320, 390, 768 and 1366 pixels remain unchecked in a browser.
- No real data, deployment or commit.

## After the agent

Claude Code read every line of the change and joined it with the newest work.

The pictures showed two faults. The card said "near Laundry line", and the footprints hid that name on the map. The name now moves below the footprints. The long menu text made the filter row jump, so the chosen ability keeps its short name. A test for each size checks that the name can be seen. The standing-spot tests pass at laptop and phone size.

Commits: 03a5907c0928
