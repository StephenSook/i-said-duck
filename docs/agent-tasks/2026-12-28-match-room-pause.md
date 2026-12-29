# Plain pages, a pause for match rooms, and Stephen's review of pull request 81

Tool: Claude Code, outside Air. The session was started from a terminal. Air is not in use on this computer.

Asked, from Pravin: pages must be plain files again, an open match room must pause when the switch does not answer, every other fix from Stephen's review, a separate database step, 30 days instead of 7 for room copies, and the oldest build that is safe to roll back to. Only made-up files were used. Nothing was deployed.

**Why pages ignored the switch, written down before the third try.** The page asks `/solo/now` which season to load, and then adds a loader script. The second try let `main.tsx` hand over the address of that loader. But the build puts that address in the same file as the season module, and `main.tsx` imports that file. So the season module asks and waits before the first line of `main.tsx` runs. The address was still missing, the page asked for a script called `/undefined`, that failed, and a failed loader means the made-up season. A new test in `web/e2e/source.spec.ts` failed for exactly that reason before anything was changed.

**The two script tests that failed were right.** `scripts/doorways.ts` and `scripts/add_recording.ts` read page code in plain Node, without a build. That has nothing to do with the old design. The first try used an import that only the build knows, and it broke both commands.

**Three tries.** 1: load the address later. The build then made two files that wait for each other for ever. 2: hand it over from `main.tsx`, see above. 3: `import.meta.glob` inside the function. The build writes the address into the same file, and plain Node never gets to that line. This one works.

**One full solo visit on this computer.** Before: 29 requests, 1 of them through our server code. After: 33, 1 of them. With match files on: 39 before and 43 after, 10 of them both times. The extra ones are small plain files. A judge's visit finishes with our server code and the database both off, when they refuse and when they never answer.

**The pause.** A room drops its lines with a code that every page and phone treats as a lost line, so they dial again by themselves. In a browser the room went on 1 second after the database was back. Stephen asked for about 1 minute of waiting, Pravin for 2. It is 2. The phone apps were read for this, not run.

**Rooms and deletes.** The review showed that an old room could still save after a delete. Rooms now remember their version, and a version that was deleted or never checked does not open. Rooms from the build of pull request 81 kept no version, so they stay closed.

**The switch, both ways, in Chromium on a local server with the real commands:** off, on, off, on, delete, on. In the same tab, on loaded all nine files and showed the uploaded team, and off showed the built-in team again. After off, an old file answered 404. After the delete, turning it on brought nothing back. The first run called one page bad. That was the script, which counted late events of the page before. It now waits, and the run was repeated.

**Planted faults:** all 57 in `server/plants/list.ts` were planted again on commit 6253ad28cacb, and all 57 were caught: the first thirty, and twenty-seven about match files. The same agent wrote the tests and the faults. The first run stopped, because W1 and W5 had not fitted the room since pull request 81, where only the new ones were run. They leak the same as before.

**A check that failed on this computer.** Both tests in `web/e2e/walk-live.spec.ts` ran out of time at the end of this task. They fail the same way on main here, when both run at once. Run by itself, the walk passed: about 66 seconds on this branch and 63 on main, of 74 allowed. The 3 seconds are the one question per page. The limit did not change, and CI has the last word. The other 15 live and outage tests and all 165 season tests passed.

**The attack file.** `server/http/attack.http` was not run here, and the licence of the command line tool was not accepted. Pravin will run it in WebStorm instead. Until then that check stays open.

**Not done:** nothing is live, and nothing was sent to the live database. No person has reviewed the code. The changes in `web/`, `scripts/push_season.ts` and `docs/DATA-SOURCE.md` are in Stephen's part.

Commits: b39c7330c0f2, c874bbe8d872, 959fa6f6bd38, 417e33078880, 8c95a3715e9f, 44f9befbd20b, 6253ad28cacb, b73bc269fc16
