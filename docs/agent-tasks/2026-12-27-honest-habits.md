# Show what each habit count covers

I worked outside Air because this task ran in the local Codex copy.

All season examples are made up (`madeUp: true`).

## Request

Explain which rounds count and when the habit last appeared. Keep later results closed until requested. Separate the team's habit from pooled answers. Check the order of rounds, own-team ranking and estimates. Keep the random guess numbers.

## Changes

- Each habit names the side and agent. Late setups show the minimum round length when known. Open the line to see exclusions by period and reason. Filters count separately.
- The page uses the last matching round in the selected boxes. It says when there were no later hits. The detailed table starts with the newest round.
- Current own-team habits come first. Only the strongest early habit can get that label when it fades. The page gives its last sighting and later dates. A count cannot tell us the exact day a team changed its plan.
- Later answers, notes and later-only filter choices stay closed. Answer rows distinguish all eligible teams from teams that used the ability. They show their own dates and warn that rows can share a round.
- The range describes the first matches in the past. Missing arrivals use matches before both the round's match and the later period. With no earlier arrival, the builder skips that estimate.
- The review page labels each estimated time. The habit page uses the builder's marker in `pickedBecause` because scenes have no estimate field.
- I ran `made_up_page.write_page()`. Only `web/src/habits/recounts.json` changed among the generated files. Older files work without the extra fields. README claims still fit, so I left it unchanged.

## Checks

- I wrote tests first and saw six initial habit tests and five Python tests fail before the fixes. I also saw the added edge cases fail before fixing them. The browser tests could not start.
- Vitest passed 1,103 tests with one skipped. All 90 habit tests passed. Python passed 301 tests. Ruff checks and format checks passed.
- Type check, lint, production build, art and `git diff --check` passed. I ran the words, facts, look, scenes, leak and size checks directly with `node --import tsx`. All passed. The facts check still lists 19 manual comparisons and seven missing items.

## Limits

- The sandbox denied the local socket for `pnpm check` and the Playwright server on port 4391. Chromium also failed to launch. Approval requests failed. The full combined check is unverified.
- Playwright listed six cases in `web/e2e/honest-habits.spec.ts`. None ran. Widths of 320, 390, 768 and 1366 pixels, keyboard use, target sizes and reduced motion still need browser checks.
- Some existing cases in `web/e2e/habits.spec.ts` expect answers or notes before opening later matches, or the old row order. Only new browser tests were in scope.
- Pondside answer and comparison totals lack individual hit dates and a list of teams. The page labels the group and shows the available count and dates. It cannot recover those missing details from the selected team's boxes. Older files without exclusion totals say so.

## After the agent

- Claude Code ran the habit pages in a real browser: 13 of 171 cases failed. The agent had hidden "What attackers did about it", the check of an old note and the team's own note until the later matches were open. Those are what a coach comes for, so they are back in view. Each row still says which teams and dates it covers.
- "Last date unknown" is gone from rows with no date. The list says "surest first", because it is sorted by the low end of the range.
- The card no longer grows when the later matches open.
- Claude Code looked at two habits at 1440 wide. No person has reviewed it.

Commits: 7b9db97bcf5f
