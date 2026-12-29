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

**Planted faults:** all 57 in `server/plants/list.ts` were planted again on commit 6253ad28cacb, and all 57 were caught: the first thirty, and twenty-seven about match files. After main was merged in, 38 were planted again and caught, the first thirty among them. Pravin then asked for only the ones a change touches: a page that waits for ever was planted again after the last change, and the outage walk failed. The same agent wrote the tests and the faults. The first run stopped, because W1 and W5 had not fitted the room since pull request 81, where only the new ones were run. They leak the same as before.

**A check that failed on this computer.** Both tests in `web/e2e/walk-live.spec.ts` ran out of time at the end of this task. They fail the same way on main here, when both run at once. Run by itself, the walk passed: about 66 seconds on this branch and 63 on main, of 74 allowed. The 3 seconds are the one question per page. The limit did not change, and CI has the last word. The other 15 live and outage tests and all 165 season tests passed.

**What GitHub's checks found on the first push.** The shared round test expected no request at all, and the first load test tried to weigh the answer to `/solo/now` as a file. Both now allow exactly that one question. The third was a real slowdown: on a slow phone the first round came after 2.6 seconds, and the limit is 2.5. The page asked only after the scripts were there, and the build had made a script of 42 bytes that was asked for last. Both now go out at the start. The limit did not change. On this computer main and this branch now take the same time, and both are over the limit here, so GitHub's number counts.

**A server that takes 10 seconds to answer.** The page opens the made-up round after about 2.5 to 3.2 seconds and stays on it, also when the late answer names a season.

**Greptile's two notes on pull request 92, December 29. Both were real.**
- **A delete in the middle of something.** A save asked for the version and wrote a moment later, so delete-everything could fall in between. An upload that was still sending put up to 16 parts of files back, or opened its deleted version again. The save now asks in the same step that writes. The delete marks every version first, and after that no line of an upload writes anything. The tests run the real delete before, after and between the lines of a save and of an upload. The upload tests use a real SQLite database, not Cloudflare's.
- **Points off the map.** Every point of an upload is now held against the size of its own map. The public files already refused anything beyond the largest map. The rooms file let players and counted cells through.
- Each test failed first. Eleven faults that touch this were planted: M15 to M24 and D1. All were caught. M20 did not compile at first.

**The attack file.** `server/http/attack.http` was not run here, and the licence of the command line tool was not accepted. Pravin will run it in WebStorm instead. Until then that check stays open.

**Not done:** nothing is live, and nothing was sent to the live database. No person has reviewed the code. The changes in `web/`, `scripts/push_season.ts` and `docs/DATA-SOURCE.md` are in Stephen's part.

Commits: b39c7330c0f2, c874bbe8d872, 959fa6f6bd38, 417e33078880, 8c95a3715e9f, 44f9befbd20b, 6253ad28cacb, b73bc269fc16, 85981deb3aa3, 20b35d1d8a35, 7f1150c111af, 90c1832b2ca4, 6d9480ec837d, 4e0677c19599, 78f7382d46a2
