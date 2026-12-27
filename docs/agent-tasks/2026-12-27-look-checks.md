# Checks that hold the pages to the look

Tool: Codex wrote the first draft, outside Air, against the older look. Claude Code, also outside Air, brought it to look B in its own copy of the repo.

Asked: read the rules from `docs/DESIGN.md` and fail when the shipped pages break one. Each exception needs a real reason, and each check must be seen failing once.

Raw result: `git show 738d7ae`, `git show dfc3c43`, `git show 1c13c72` and `git show 5827afe` are the four drafts by Codex, moved here unchanged. Its fifth commit put the checks in the old CI file and was written again.

Failed on the way: the draft counted the entry script only. Look B loads the first page as a file of its own, so 31 KB were missing from the count. It is in now, and a browser on a slow line confirms the list of files. The draft also zoomed the page with a style, which is not what a browser does, and it misjudged letters that fade together with their background. Its list of exceptions named line numbers, so any edit above a line broke it. All rewritten.

Found in the pages and fixed: the number of a seat that nobody answered had a contrast of 2.5. The opponent's name was cut off on the first page at 1366 and 360 px. 18 gaps, 2 corners and 2 times were off the scale.

Planted: faults in the real source and pages, in 13 runs, each removed again. 12 runs caught everything they should. In one, a line made too wide was still inside the screen, so nothing was wrong there. On a phone the same line does leave the screen, and that was the 13th run.

Not done: the opponent's name is still cut off at 320 and at 1024 px. The checks run in Chromium only.

A person changed or refused: nothing yet. No person has reviewed it.

Commits: 738d7ae, dfc3c43, 1c13c72, 5827afe, bfe0612, 56cc135, 9dc03ff
