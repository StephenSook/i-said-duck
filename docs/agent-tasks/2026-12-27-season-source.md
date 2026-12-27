# One season for the whole website

Tool: Codex Cloud, outside Air. Written task, done in the cloud. Only made-up files were available.

Asked: keep the sample ready on a clean clone. Let the host point the same build at counted files. Refuse the whole set on a bad file and give the coach the choice to use the sample.

Raw result: `git show bced798` and `git show 60b1ae5` for the checks, `git show 4320f3e` for the switch, `git show 8616d9c` for the browser tests. The host instructions are in `docs/DATA-SOURCE.md`.

How it works: the host gives the configured page one versioned address. A coach can write while nine files load. Each file says whether it is made up. The table of walks gets a wrapper for that flag. The browser checks all nine before it opens a round. Nobody has supplied recordings, so the person practising alone still draws all five.

Failed on the way: waiting inside a shared import added too many bytes. The configured page now starts separately. A desktop picker clipped the map name and a heading wrapped poorly on phones. The heading was shortened. Main then fixed the picker, so the separate style here came out. Two server tests ran out of time with the checks running together.

Size: compared with a clean build of 157ae7a, the first button went from 126,631 to 127,217 gzip bytes of HTML, CSS and scripts. Playwright held back the drawing step and its extra files. The button still appeared. The separate entry for a configured season includes its own copy of the page library and costs more over the whole visit.

Looked at: the first page and the choice after a failed load at 1366 x 768, 1440 x 900, 390 x 844 and 360 x 640. Also reduced motion and a 720 x 450 viewport at double density for the layout at 200% zoom.

Weak: two existing pages contain fixed sample labels. A footer hook corrects the exact words on the table and explanation pages. If the copy moves, check the browser test and move the conditions into those components when they can be edited.

Checked: pnpm check with one worker at a time. The suite ran 530 tests with one skip, plus 33 server tests. Playwright ran 75 cases with system Chromium because the browser download was blocked.

Not tested: a real phone, another browser, a deployed host or match data. The browser tests build the counted case in memory.

A person changed or refused: no review recorded yet.

Commits: bced798, 60b1ae5, 4320f3e, 8616d9c, the retry test, 386ae0e

Then changed by Claude Code: the made-up labels on two pages were corrected from outside after the page was drawn. Each page now asks the map file itself. A page only loads again after Back when it used match files.
