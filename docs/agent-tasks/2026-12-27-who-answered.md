# Who answered

Tool: JetBrains Air, from the command line (`air agents run codex`). Agent: Codex. It only saw made-up rounds. It did not know that Air had started it, and wrote "outside Air" here. Corrected.

Asked: use words that fit what the practice room knows. Keep the solo label, count seats or arrows in shared play, and use the same source wording on screen, in copied text, in the PNG and in print.

Changed: the source tag reads "Answers from seats" in shared play and "Answered by you" in solo play. Reveal and compare count arrows. A full solo run still says "All five are you." Empty seats stay empty. A run with zero answers says "Nobody answered", including on the card. A shared run makes no claim about who has seen the round before.

Checks: before the code change, the wording test failed four assertions with the old person counts and team label. After the change, `pnpm test` passed (627 passed, 1 skipped). `pnpm typecheck`, `pnpm lint`, `pnpm build` and `git diff --check` passed.

Still to check: `pnpm check` stopped at `check:facts` because the sandbox denied the tsx socket. The Playwright preview server could not bind port 4391, so browser checks for solo, shared tabs, passing a device, empty seats, copy, PNG, print, keyboard, reduced motion and the four widths did not run. The sandbox also stopped `pnpm shots`. The story captions use arrows, but the two story screenshots and their fingerprints still need regeneration. No browser opened.

Raw result: `git show 0cd8b03197e1`, exactly as the agent left it.

Checked again by another agent (Claude Code), outside that sandbox: 775 browser tests passed and 53 were skipped, in Chromium only. The story pictures were made again.

Changed by Claude Code: a shared run says again if this browser has shown the round before. The agent had taken that out.

A person changed or refused: nothing yet. No person has reviewed it.

Commits: 0cd8b03197e1
