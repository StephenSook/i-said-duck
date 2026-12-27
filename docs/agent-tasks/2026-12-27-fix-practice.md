# Fix practice

Tool: Codex, outside Air. Written task, done in the cloud.

Asked: reproduce eight faults in a made-up practice before fixing them. Keep each practice separate, keep the coach's answers and the last player's arrow out of the handoff, and let people finish even when the clock changes or the sentence has no spaces.

Raw result: `git show aa314eb` for the first browser tests. All eight failed on main at `4fe58de`. Run `pnpm build` and `pnpm e2e practice.spec` for the browser checks. The test that lifts a second finger runs at 390 pixels.

Decisions: a new visit starts a new practice. Reload and Back keep the words and marks together. An older text draft can still be read. A broken drawing starts empty. The agreed answer takes precedence over an old tick to leave the job open.

One laptop starts in handoff mode. Choose the side by side demonstration before sending the words. A handoff protects what is on the screen. It cannot keep a person who controls the browser out of its storage.

The countdown uses elapsed time in the page. After a reload, a clock that went forward can end the wait. A clock that went back can leave at most the original delay. The coach can fix a word over 140 characters before sending. The same word boundaries serve the form, the player and the underline.

Failed on the way: the first touch test lifted the drawing finger. The event log caught it. With the second finger lifted instead, the old page still stopped at 9.498 instead of 12.995. A fresh visit to the same address also kept the old history entry in Chromium. There is a separate check for that now.

Looked at: the coach and player in handoff mode at 1366 by 768, 1440 by 900, 390 by 844 and 360 by 640, with reduced motion and a separate check at 200% zoom. Sending the words used to leave the next person halfway down the page. The next turn now starts at the top. The browser download was blocked, so Playwright used the installed Chromium. No physical phone was tested.

A person changed or refused: nothing yet. No person has reviewed the fixes.

Commits: `git log --oneline 4fe58de..codex/fix-practice`
