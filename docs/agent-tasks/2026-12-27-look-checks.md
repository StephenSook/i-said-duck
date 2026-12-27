# Checks that hold the pages to the look

Tool: Codex wrote the first draft, outside Air, against the older look. Claude Code, also outside Air, brought it to look B in its own copy of the repo.

Asked: read the rules from `docs/DESIGN.md` and fail when the shipped pages break one. Each exception needs a real reason, and each check must be seen failing once.

Raw result: `git show 738d7ae`, `git show dfc3c43`, `git show 1c13c72` and `git show 5827afe` are the four drafts by Codex, moved here unchanged. Its fifth commit put the checks in the old CI file and was written again.

Failed on the way: the draft counted the entry script only. Look B loads the first page as a file of its own, so 31 KB were missing from the count. It is in now, and a browser on a slow line confirms the list of files. The draft also zoomed the page with a style, which is not what a browser does, and it misjudged letters that fade together with their background. Its list of exceptions named line numbers, so any edit above a line broke it. All rewritten.

Found in the pages and fixed: the number of a seat that nobody answered had a contrast of 2.5. The opponent's name was cut off on the first page at 1366 and 360 px. 18 gaps, 2 corners and 2 times were off the scale.

Planted: faults in the real source and pages, in 13 runs, each removed again. 12 runs caught everything they should. In one, a line made too wide was still inside the screen, so nothing was wrong there. On a phone the same line does leave the screen, and that was the 13th run.

Failed on GitHub, though every run on the laptop had passed. All four were made to fail again in a Linux container with the fonts that GitHub has, two of them only with less than one processor:

- The first button came late, and with the fonts held back it never came. The page was wrong. Until our font arrives the browser uses its own, which on GitHub is much wider. The sentence took more lines and pushed the button under the edge of a phone screen. The words now start in a font of the same width. The same look found that the button was under the edge at 360 by 800 and 375 by 812 even with our font, so more phones now get the button before the map.
- Five more files had arrived before the button. They are fetched ahead, and start only after the button is there. They looked early because the button was late. The check now fails when any other file is on the line together with the files we weigh. It also opens the page with every other file and all fonts held back for good.
- Something moved with reduced motion on. On a slow machine the walk measured the page before, or a page that was still changing. Each step now waits for something that only that step shows. One change was real: a line on the card came in late and pushed the buttons down 24 px. It keeps its place now.
- Pale words on the table page. That was the browser's own warning about an empty form, lying over a field. The walk had never opened the table. It fills in the form now, and fails when the table does not open.

Changed after review: the time limit is for the whole first action, until seat 1 is on the screen, and the laptop has its own. Height under 48 px and gaps under 8 px are two rules now. Found by them and fixed: the links in the bar and the seats in the table touched each other. Two rows on the habit page still touch, and the list of exceptions says why.

Planted for the new rules: 13 faults, and 12 were caught. The thirteenth put one old number back, and another rule already covered it, so nothing was wrong. With both numbers back it was caught.

Not done: the checks run in Chromium only, and no real phone was timed. The slow phone is a laptop held back to a quarter of its speed. The laptop time uses a line of 10 Mbit with 40 ms of delay, which is our own choice.

A person changed or refused: nothing yet. No person has reviewed it.

Commits: 738d7ae, dfc3c43, 1c13c72, 5827afe, bfe0612, 56cc135, 9dc03ff, 3ddf4b9, b1dc5a2, d9cebf8, ac58ffd, ff30476, 86708fd, 3949db4
