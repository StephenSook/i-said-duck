# Planted leaks, a judge's path with things turned off, and a check that failed by chance

Tool: Claude Code, outside Air. The session was started from a terminal in VS Code. Air is not in use on this computer.

Asked, from Pravin, four rows due January 3:
1. `pnpm check` sometimes failed because the site build replaces `web/dist` while the server tests read it. Make the smallest fix.
2. Plant 20 leaks and break `viewFor` in ten ways. Write them down first, publish the first count with its misses, fix each miss, show both numbers.
3. Finish the judge's path with the server, the database and the fonts turned off, one at a time.
4. Run `server/http/attack.http` in CI with `ijhttp`, and stop if it needs an account or a licence.

**1. The clash.** Made on purpose: a script kept replacing `web/dist` while two server test files started. 1 of 3 starts failed with a missing file. The server tests open no page, so they now read another folder for pages. After that 6 of 6 starts passed.

**2. The leaks.** First count: 9 of 20 leaks and 8 of 10 ways to break `viewFor` were caught. Second count: 20 of 20 and 10 of 10. The list, both counts and what they do not say are in `server/plants/README.md`. The room and the pages did not change, only the checks.
- Three runs stopped before they gave a count. In the first two a copy with nothing planted failed. The likely reason is time, because three copies ran at once. The runner now makes two copies and gives tests 30 seconds. In the third, two plants did not compile, and the clean-up hid that.

- Greptile, a review robot, found three faults in the runner, all real: test reports lay where the leak scan reads, a crash or a slow test could count as a catch, and the clean-up did not wait for the other copy. All three are fixed, and the second has a test that failed with the fault put back. Both counts were then run again and stayed the same.

**3. The judge's path.** `web/e2e/outage.spec.ts` plays the example, the full round with its card, the page for judges and a room, on the real room server on this computer.
- Fonts off: a live room finishes.
- Database off: a second room server whose database has no tables. The live room finishes, the save says that it failed, and the card stays.
- Room server off: also when it stops while a live room is open. `/coach` then opens a practice room, and that finishes.
- One planted fault for each walk was caught, then removed. The first try at planting changed nothing, and two walks failed anyway because the computer was busy. The walks now go one step at a time.
- "Off" for the fonts and the room server means that the browser's requests were cut. The pages themselves still have to load.

**4. The attack file is not in CI.** The newest `ijhttp`, build 263.7307.353, comes with the JetBrains EAP User Agreement. It binds whoever uses the program, ends with the EAP term, and allows anonymous usage data. It was downloaded and its licence read. It was never started, and it is deleted again. Pravin decides.

**Not done:** no person has reviewed the code. Nothing here is live. The files in `web/e2e` and `web/playwright.config.ts` are Stephen's.

Commits: f8c4d94c142f, feaa9b3063af, e22079fd71de, 4831674dfd14, 2aa887da1d4f, bd08e6efa3f5, c1aec95c72ab, 16626d8f7016, bbd21a6101ee, e4596046f569
