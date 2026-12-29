# Opponent sheet and habit map

I worked outside Air because Stephen assigned this local copy to Codex.

## Asked

Give a coach a short plan, a message for the team and rounds to compare. Use the existing season only.

## Changed

- The sheet ranks up to three current habits by the low end of the range. It separates stopped habits. Print includes the notices. Both copy buttons use the same words.
- The phone filters open from one row. Extra detail folds away. A coach can keep a hit and the newest miss open beside a film question.
- Only a clean break between whole matches gets dates and opponents. A return or an unclear date hides the break.
- Totals use their own event and patch when present. Otherwise, "On this map" gives context from dated rounds, without claiming those were the counted matches.
- The shipped season (`madeUp: true`) has eight habits, all on defence. A made-up test checks defenders' answers for an attack habit.

## Checks

I wrote tests first. Four failed on the old page. The sheet and event tests also failed before their fixes. Vitest then passed 1,588 tests with one skipped.

Typecheck, lint, build, art, facts, words, look, scenes, leak scan, size and diff checks passed separately. The sandbox stopped `pnpm check` at the tsx socket. Approval requests failed.

## Screen heights in pixels

| Screen | Before, estimates from brief | After |
| --- | --- | --- |
| Laptop | About 3,300 | Unmeasured |
| Phone | About 6,700, map near 750 | Unmeasured |

The sandbox blocked port 4391 and Chromium. I could not measure either build. Playwright listed 21 cases. I could not check the four widths, keyboard, double presses, clipboard, reduced motion or A4 and Letter printing in a browser.

## After the agent

Claude Code measured the page in a browser and found that the event and the patches were said twice on a card. Only values that differ show now. The layout check used to measure words inside closed sections, and it now measures only what a person can see.

**Not checked:** A person's print of the sheet.

Commits: 522eaddeb31c, d6eaaf982dbb
