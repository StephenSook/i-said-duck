# Six questions on the habit map

I worked outside Air because this task was assigned to Codex in the public repo copy.

The sample season is marked `madeUp: true`.

## What the coach asked for and what changed

- Which rounds make up the count? The word "rounds" links to the focusable "Every round" heading. It stays plain when individual rounds are unavailable. The link has a 48 px target within the existing layout.
- How many should I watch first? The list shows its length and the number of rounds it chose from.
- Do they still use it anywhere? For a gone habit, the later answer gives a dated count once those matches open. In `data-build/habits.py`, `box_rows` takes the first use in the spot, then falls back to the first use anywhere in that round. `stood` records the position at that use. A hit or a position counts once. The answer needs dates, permission and a full set of later boxes.
- Which rounds missed? "Only the misses" filters open boxes and table rows. It keeps the original totals and resets on a different habit.
- Can I get back to the evidence? Habit and opponent copies end with one address on the current site. A closed habit copy leaves later matches closed. The opponent link opens the sheet for that team and map.
- What will we change? Us shows the question once. Copy includes the selected habit's dated counts and a blank line for the answer.

## Checks

- Test first. Four new checks failed on the old map. Two more failed for the missing copy link and Us question. All six passed after the changes.
- 191 tests passed across the habit tests and `scripts/ide_rule_plain.test.ts`. TypeScript, lint, the production build, leak scan, size and `git diff --check` passed.
- `pnpm check` stopped at the facts check. The sandbox denied the local pipe for `tsx`. The facts, words, look and scene checks passed directly with `node --import tsx`. Test route checks and 64 iOS script tests passed.
- `pnpm test` timed out in seven files. With three workers, three files timed out. A serial run of those files passed two. Three cases in `web/src/reveal/no-clash.test.tsx` still exceeded 20 seconds. No limits changed.
- Playwright listed 21 cases for the changed browser tests. None ran. The sandbox blocked the preview server on port 4391 and approval requests failed. Keyboard focus, touch, double presses, clipboard behavior, reduced motion and layout at 320, 390, 768 and 1366 px remain unchecked in a browser. The first-screen and 25 px checks are unchanged.

After Codex, Claude Code built the site and ran every habit browser file on a laptop and a small phone: 161 passed.

Commits: 1e4b41e6b877
