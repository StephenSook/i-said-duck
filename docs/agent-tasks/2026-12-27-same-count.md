# Same count

Tool: JetBrains Air, from the command line (`air agents run codex`). Agent: Codex. It only saw made-up rounds. The faults came from a check that another Codex run made of our own site.

## Asked

Reproduce four disagreements in the habit map, the reveal timeline and the judge guide before fixing them. Look for two more while checking the other filters and the own-team view.

## Changed

- Patch 0.1 shows 14 of 25 on the main map. The answer map names its full sample beside the map: 30 of 50 rounds, Jan 10 to Apr 10, 2030, 4 matches. These are made-up rounds.
- A No box for Buy phase says the ability was used at another time and gives that time.
- The timeline names all seats tied for first. A real gap under one second is shown as "less than 1 s", including a gap to the entry.
- The counts section and judge guide explain that Operator and Odin have totals. The facts list links that claim to the page.
- Fifth finding: the certainty note kept the full sample under extra filters. It now says which matches it uses.
- Sixth finding: switching to the later map still showed a first-match count on the answer map without a label. The same first-match line covers this case.

## Checks

- Before the fixes, seven habit and guide assertions and three timeline assertions failed on the old output. After the fixes, all 25 tests across those files passed.
- The wider habit, timeline and facts run passed 109 tests. The root unit run passed 662 tests with one skip.
- Typecheck, lint, build, art, scenes, leak scan and size checks passed. Facts, words and look passed using the Node tsx import.
- `pnpm check` stopped at a sandbox denial for the tsx CLI socket. Playwright on port 4391 and the server suite also hit sandbox listen denials. No browser tests ran. Layout at 320, 390, 768 and 1366 px, keyboard interaction, touch targets and reduced motion are unverified.
- Checked agent-to-ability selection, weapon-in-hand and line-up round selection, later-match switching, and own-team selection and later counts in source and tests. Agent and own-team checks did not reproduce another disagreement. Weapon-in-hand and line-up share the same scope labels as Patch.

The changes were left in the working tree. The agent wrote here that it ran outside Air. That was wrong: an agent does not know that Air started it.

## After the agent

- Raw result: `git show 04347901bac1`, exactly as the agent left it.
- Claude Code ran the browser tests after: all passed in Chromium and WebKit.
- Changed by Claude Code: arrivals less than 0.05 s apart are a tie as well. Nobody can draw more exactly than that.
- No person has reviewed it.

Commits: 04347901bac1
