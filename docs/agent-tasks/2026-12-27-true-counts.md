# True counts

Codex worked in the assigned copy with made-up examples (`madeUp: true`). It ran in a plain Codex session, outside Air.

## Asked

Keep the habit counts and their dates together. Check the weakest score everywhere, run each command on /how and catch banned claims. Read the habit page as a new player.

## Changed

- The first and later counts each name their dates, matches, events and game versions. Misses count too. The combined check uses both sets. Later counts stay closed until opened.
- The map returns to the first rounds if a filter removes every later round. The table, boxes and notes use the same round details. The answer map and estimate still name their full samples.
- Weapon, other-team and response totals have dates but no round list. We cannot assign them another count's events or patches.
- The reader matched 24 of 30 on Dec 26, 2026. It missed the target of 26. The guesses scored 6 of 30 and 2.1 of 30 on average. The same AI agent drew and marked the cases. No person checked the marks.
- The build checks each paper and the facts against the reader command. Vite calls the check through the allowed habit helper, so the habit command also checks the papers. No Vite edit.
- The word guard checks JSX, strings and template text, including messages in code. It also covers the entry HTML, public files, site metadata and content. Comments and identifiers such as the callback named heard are code. Test fixtures can quote banned words. There are no file exceptions for product copy. It flags any standalone wrong in copy because a player's name may come from a variable.

## Words that needed help

Agent, ability, patch, line-up, match versus round, Operator and Odin now have short explanations in the existing counting sheet or filters. Buy phase, recon, smokes, stall, flashes, thin and true rate now use everyday words. Specific device names stay in the lists so players can find them.

## Checks

- Test first. The old page lacked the round details and filter explanations. The old README lacked the guesses. The old word guard let through heard and several ways to blame a player. The old habit command printed extra lines. The new tests failed before the fixes.
- The Vite configuration first accepted all five changed scores. It now stops on each. Tests changed copies in memory, leaving the papers on disk alone. The facts guard caught 25 differences across README, JUDGES, AI_SHOWCASE, METHOD and facts.json. Each file got a changed score, target, date and each guess separately.
- A clean test repo passed. The guard then caught heard, landed, proved, scouting tool, wasted and wrong on separate lines in an untracked file. It also caught the phrase split across HTML lines.
- The rendered /how results matched the output of all three printed pnpm commands. The mixed example covered four patches, including one found only on misses. Patch 0.1 left 14 of 25 rounds from Jan 10 to Feb 10, 2030, and no later rounds.
- Root tests passed 868 with one skipped. Type checks, lint, build, art and git diff checks passed. Facts, words, look, scenes, leak and size checks passed separately using Node with the tsx import.

## Not checked

The sandbox blocked the tsx socket in `pnpm check` and the preview server on port 4391. Requests to run outside the sandbox failed. The separate server suite did not run. Playwright tests for habits, own-team and how did not start. The layout at 320, 390, 768 and 1366 px, keyboard use, button sizes and reduced motion remain unverified. No deployment or commit.

## After the agent

Claude Code ran what the sandbox could not. The first full browser run had 9 failures: three tests at three sizes still looked for the old name of the game version menu. The tests were wrong, not the page. They use the new name now.

Commits: 81d8760715e9
