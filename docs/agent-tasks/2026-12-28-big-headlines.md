# Big sentences, a tablet table and a tall map

Tool: Junie.

**Asked:** Some words still broke in the middle, or did not fit, with text twice the size. Fix these without changing how the pages look at normal size: the big sentence about a habit and about a weapon at 1024 wide, the "Us" view at 1024 wide, "Close" in "How this was counted" from 640 wide up, and the drawing map that is taller than a 1366 by 768 window. Also, at normal size and 768 wide, the habit's table broke team and weapon names; there only that table may look different, only at that width range. A browser test that fails first for each. Look at screenshots before and after. No new package. No commit.

**Changed**
- Big sentence (`web/src/habits/habits.css`): from 1024 wide it gets smaller when its column is narrow. At 1024 with big text it is about 47 px, not 72 px. That is about 1.3 times the normal 36 px, not twice.
- "Us" view: the two boxes of counts under the map words go to one column when the letters are too big for two.
- "Close": the button keeps its width, and "How this was counted" takes the next line.
- Habit's table: from 736 to 1023 wide, words in its cells stay whole, so the columns share the room differently. It does not slide sideways. I read "that width range" as this: the table has columns there, below the laptop layout.
- Drawing map (`web/src/style.css`): from 1024 wide, when big letters leave the page in one column, the map is at most the window height less 150 px, with the same shape, in the middle of the card. At 1366 by 768 it went from 1222 by 836 px to 903 by 618 px.
- Six new tests in `web/e2e/large-text.spec.ts`. The sentence and "Us" tests read every made-up habit and weapon, not only one. The table test reads every habit.

**Failed first**, all six, on the unchanged pages:
- Habit sentence: split words included "alarmbot", "Chimney.", "nanoswarm" and "Lanterns".
- Weapon sentence: split words included "Operator", "Pondside" and "Courtyard".
- "Us" view: split words included "matches", "patches,", "Depends" and "Positions".
- "Close" was split at 640, 768, 1024, 1366, 1600 and 1920 wide.
- Table: names such as "Phantom" and "Bulldog" were split. That run also hit the 45 s time limit before the last habits, so the test now has three times as long. No assertion was changed for that.
- Map: only 92% of it was in the window.

**Checks**, on an Apple silicon Mac with Node 24.24.0, Chromium only, one worker:
- `large-text.spec.ts` at laptop, phone and small phone: 33 passed.
- `habits.spec.ts`, `own-team.spec.ts`, `us-round.spec.ts`, `one-arrow.spec.ts` and `access.spec.ts` at laptop: 98 passed.
- `pnpm vitest run web/src/habits web/src/draw`: 13 files, 96 passed.
- `pnpm typecheck`: passed, exit 0.
- `pnpm lint`: passed, exit 0.
- `pnpm build`: passed.
- `pnpm words`: passed.
- `pnpm check:facts`: passed.
- Screenshots with big text before and after: the habit sentence, the weapon sentence, "Us", the counting sheet at 640 and the drawing page. At normal size, before and after: the habit's table at 768.
- Screenshots at normal size at 320, 390, 768, 1024, 1366, 1600 and 1920 wide, with the old and new styles: a habit's table, the same page with the table hidden, its boxes, a weapon, "Us", the counting sheet and the drawing page. 48 of 49 were byte for byte the same. The one that differed was the habit's table at 768, and with the table hidden that page was the same.
- One slip: a temporary script of mine first saved screenshots in the folder above this one. I moved them in here and later deleted them.

**Not checked**
- `pnpm check` and the whole browser suite were not run, as asked.
- WebKit, Firefox, a real phone, and the text size setting of a browser. Only the style the other tests add, and only twice the size.
- Still broken: with big text at 320 wide, "nanoswarm" splits in the big sentence. It was not one of the faults asked for.
- Still broken: at normal size at 1100 wide, the habit's table splits "Phantom", "Teapots", "Anchors" and "Lanterns". It is outside the width range, so it is left. None split at 1366, 1600 or 1920.
- A longer name than the made-up ones could still split in the big sentence.
- At 1366 by 768 with big text, the whole map fits, but the slider under it is not on the screen at the same time.
- Drawing on the smaller map was tried with a mouse only, not a finger or pen. The map at `/play` and other drawing pages was not tried with big text.
- No line in `docs/JETBRAINS-LOG.md` yet, though `AGENTS.md` asks for one, and no `Commits:` line here, because this task allowed no commit. `scripts/check_history.sh` will probably refuse this record until it has one.
- No person has reviewed it.

## After the agent

- Claude Code read the change and kept all of it. Junie had written down that names also split at normal size around 1100 wide, and had left it, because the task named other widths. Claude Code let Junie's rule hold there too. The test now reads nine widths up to 1280, and it failed first at 1024, 1100 and 1200.
- After that, the large text, habit map, own team and access tests passed at laptop size, 103 in all.

Commits: a0de73f2d58c, 8db8b07bf253
