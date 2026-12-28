# Long words get smaller letters before they split

Tool: Junie. Everything on the site is made up, and so are the longer words the tests put in.

**Asked:** At 320 wide with twice the text size, "nanoswarm" split in the middle in the big habit sentence on `/habits`. Fix it, and look for the same fault on `/`, `/habits`, `/how`, `/story`, `/together`, `/us` and the result page, at 320, 360 and 390 wide, with normal and twice the text size. A word may break only when it is longer than the whole line at the smallest letters. Never hide or shorten a name. Keep letters at 14 px or more. No sideways scroll. A browser test first. Then plant a longer made-up word. No new package. No commit.

**Changed**
- New `web/src/ui/fit.ts`, started once in `web/src/main.tsx`. When a word is drawn on two lines, the letters of the element that holds it get smaller, 1 px at a time, until the word is whole, never below 14 px. It starts again from the style sheet's size when the words, the room or the text size change. A line may still end after a hyphen.
- It works on every page, not only the ones named. With big text I also saw smaller letters in headings on `/judges`.
- With big text some letters are now much smaller than before. The big habit sentence at 320 is 45 px for "nanoswarm".
- At normal size it can act too: the "Nanoswarm" filter is 16 px at 360 wide and 14 px at 768 wide.
- Seven new kinds of test in `web/e2e/large-text.spec.ts`. They read the words with a Range and its client rects. They cover the pages above, the drawing page, every made-up habit and weapon view, the open filters, "How this was counted", longer planted words, and one word too long for any line.
- Planted words: "nanoswarmlanterns" in the habit sentence, "Nanoswarmer" in the filter, "Billboardlantern" in the weapon table, "Nanoswarmlanterns" in the story cards. All stayed whole with no sideways scroll.
- `web/src/ui/corner.test.ts` lists every timer and frame call in the site. I added the one new call with a reason.

**Failed first**
- The final test file with the one call to the fix switched off, at laptop size: 7 failed, 18 passed.
- `/habits`: "nanoswarm" at 320 with big text, and "Nanoswarm" in the filter at 360 with normal text.
- Weapon view: "Billboard" at 320 with big text.
- `/story`: "Somebody", "somebody?", "watch", "corner." and "Duck!" with big text.
- Drawing page: "\"Somebody" at 320 with big text.
- The planted words split, and the very long word stayed at 48 px instead of 14 px.
- No split was found on `/`, `/how`, `/together`, `/us` or the result page.
- So there was more than the one fault that `2026-12-28-big-headlines.md` lists.
- While I worked, my first planted word was too long for the filter and the weapon table even at 14 px, so it was right for it to split there. I gave those two places words that fit their line. I also made the test skip column names that are clipped out of sight, and not count the small height differences on the tilted story cards.
- `corner.test.ts` failed once on the new frame call, until it was added to its list.

**Checks**, on a Mac with Node 24, Chromium only, one worker:
- `large-text.spec.ts` at laptop, phone and small phone: 75 passed.
- `habits.spec.ts`, `story.spec.ts`, `access.spec.ts`, `alone.spec.ts`, `own-team.spec.ts`, `us-round.spec.ts`, `first-look.spec.ts` and `reveal.spec.ts` at laptop: 187 passed, 5 skipped.
- `pnpm vitest run web/src`: 64 files, 630 passed.
- `pnpm typecheck`, `pnpm lint` and `pnpm build`: passed.
- `pnpm words`, `pnpm check:facts` and `pnpm leaks`: passed.
- `pnpm size`: passed. 147371 of 150000 bytes before the first button.
- Looked at two pictures after the fix, at 320 with big text: the habit sentence and a story card. "nanoswarm" and "somebody?" were whole.

**Not checked**
- `pnpm check` and the whole browser suite were not run, as asked.
- WebKit, Firefox, a real phone, and the text size setting of a browser. Only the style the other tests add, and only twice the size.
- Words in map drawings, menus of a `select`, fields and text drawn by a style sheet. The fix and the test do not read them.
- The split test runs only at 320, 360 and 390 wide. Wider pages were not tested for splits with the new test.
- How long one pass takes on a slow phone. It runs after each change to the page, also while somebody draws.
- No pictures from before the fix.
- No line in `docs/JETBRAINS-LOG.md` yet, though `AGENTS.md` asks for one, and no `Commits:` line here, because this task allowed no commit.
- No person has reviewed it.

## After the agent

- Claude Code kept all of it.
- The open question was speed, because the fix reads the page after each change. Measured in Chromium with the processor slowed six times: 3 to 9 ms for a usual pass, 20 ms for the slowest one, on the first page. Drawing one line made 37 passes, 3 ms each, 10 ms at worst.
- Not measured on a real slow phone.

Commits: 60a8a57f0024
