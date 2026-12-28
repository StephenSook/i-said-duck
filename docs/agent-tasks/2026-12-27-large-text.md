# Three faults with text twice the size

Tool: Junie.

**Asked:** Three faults show when the text is twice its size. On /play at 320 wide the example code in the join form is cut off. In the tables on the habit map and How it works, words break in the middle, such as "Oppone nt". On the drawing page at 1366 wide, "Set when" sits alone under the map, away from its slider. Fix them without changing how the pages look at normal size. Double the text the way the other browser tests do. Write a test for each that fails first. No new package. No commit.

**Changed**
- Join form (`web/src/ui/Join.tsx`, `web/src/style.css`): the code box sets its letters from its own width, and never above the 1.5rem it had. At 320 wide with big text they are about 36 px, not 48 px. That is one and a half times the normal size, not twice.
- Habit map filters (`web/src/habits/habits.css`): this is where "Oppone nt" was. With big text the boxes go to one or two in a row. The boxes under "Check an old note" do the same.
- Habit map tables: on a narrow page with big text, each label sits above its value. On a wide page with big text, where the table has columns, words stay whole and the table may scroll sideways inside itself. At the widths tried it did not need to.
- Drawing page (`web/src/style.css`): two columns now start at 53.75rem, not 860px. That is the same at normal size. With big text at 1366 the page is one column, so the slider comes right after "Set when".
- How it works: not changed. There is no table on it in this build, and no split word was found.
- New `web/e2e/large-text.spec.ts`. It doubles the text with `html { font-size: 200% }`, as `one-arrow.spec.ts` and `reveal.spec.ts` do.

**Failed first**, on the unchanged pages:
- Join form: the example was 53 px wider than the room for it.
- A habit's table and filters: split words included "Opponent", "Round", "Against" and "Weapon", and team and weapon names at 1600 wide.
- A weapon's table and filters: split words included "Opponent" and "Weapon". The split words were in the filters.
- "Set when": the slider was 195 px below the words, in the other column. The test allows 150 px.
- How it works: its test passed before any change.
- My first join test was wrong. It took the padding off the box twice, so it failed on the fixed page too. I corrected it, took the fix out, and saw it fail again with the 53 px above.

**Looked at**
- Screenshots of the four pages with big text before and after. How it works came out byte for byte the same.
- At normal size, 42 screenshots (join, a habit's table, a weapon's table, the habit map, How it works and the drawing page, each at 320, 390, 768, 1024, 1366, 1600 and 1920 wide) were byte for byte the same before and after.

**Checks**, on an Apple silicon Mac with Node 24.24.0, Chromium only, one worker:
- `large-text.spec.ts` at laptop, phone and small phone: 15 passed.
- `habits.spec.ts`, `how.spec.ts`, `reveal.spec.ts`, `one-arrow.spec.ts` and `access.spec.ts` at laptop: 105 passed.
- `reading.spec.ts`, the four "double text" tests at laptop: 4 passed.
- `pnpm vitest run web/src/ui web/src/habits web/src/draw`: 20 files, 142 passed.
- `pnpm typecheck`: passed, exit 0.
- `pnpm lint`: passed, exit 0.
- `pnpm build`: passed, exit 0.
- `pnpm check:facts`: passed, "facts ok, 104 on the list".

**Not checked**
- `pnpm check` and the whole browser suite were not run, as asked.
- WebKit, Firefox, a real phone, and the text size setting of a browser. Only the style the other tests add.
- With big text, some words that are not in a table or filter still break on the habit map, and this change leaves them: the big sentence at 1024 wide (a habit and a weapon), words on the "Us" view at 1024 wide, and "Close" in "How this was counted" from 640 wide up. The page did not scroll sideways there.
- At normal size, the habit's table at 768 wide already breaks team and weapon names in the middle. It is left as it was.
- With big text at 1366 by 768, the map is now as wide as the card and taller than the window. "Set when" and the slider are together, but the whole map does not fit on the screen with them.
- A code typed into the join box, other than the example. A code with wide letters may still need to slide.
- No line in `docs/JETBRAINS-LOG.md` yet, though `AGENTS.md` asks for one, and no `Commits:` line here, because this task allowed no commit. `scripts/check_history.sh` will refuse this record until it has one.
- No person has reviewed it.

## After the agent

- Claude Code read the change and kept all of it. No person has reviewed it.

Commits: c3997e6e34f8
