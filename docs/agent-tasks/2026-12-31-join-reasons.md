# Say why a join failed, and play one room at a time

Tool: Claude Code, outside Air. The session was started from a terminal. Air is not in use on this computer.

Commits: bd4d1e33 ac2aa567 2d7897fc b38d3a44 ba5e606a e298923d 22c27561 65926e34 8f1d400b

Asked, from Pravin: a run of the 20 rooms on the live site finished every room, but 23 of 149 joins failed on the first try and the script did not say why. Record the reason, the step and the times of every failed join. Add an option that plays the same 20 rooms one after another. Test both on a local server first. All rounds are made up (`madeUp: true`).

**What is new in `pnpm rooms:crowd`**
- Every failed join gets its own line: the seat, what the room was doing, the reason, the step, how long that try took, and how long until the seat was in. Then it counts each reason.
- The reasons are: timed out, refused by the room or with an HTTP number, closed with a code, or a network error with its code. `scripts/join_watch.ts` reads them from Node's own reports, because a WebSocket only says "error". It prints fixed words, numbers and codes, never an address or a key.
- `--one-at-a-time` plays each room to its delete before the next one opens. The coach joins first, then the five players 0.05 seconds apart.
- Once a second it also fetches one plain file of the same site on a new connection. `--beside <address>` does the same with another site. Together with the longest time that the script itself stood still, this helps to tell this computer's network from our site.
- A join that the room refuses now ends at once. Before, it waited 10 seconds and looked like silence.

**Local runs on December 31, 2026, on this laptop**
- All at once: 20 of 20 rooms, 0 of 126 joins failed, the slowest join took 0.7 seconds.
- One at a time: 20 of 20 rooms in 66 seconds, 0 of 126 joins failed, the slowest join took 0.3 seconds.
- All at once through a proxy that spoils some joins on purpose: each was named with its reason, and the run failed as it should.

**Two runs on the live site on December 31, 2026**, agreed by Stephen, on build 19e107fbebc7, with made-up rounds only
- One at a time: 20 of 20 rooms in 110 seconds, 0 of 126 joins failed, the slowest join took 0.8 seconds.
- All at once: 20 of 20 rooms in 31 seconds, 7 of 133 joins failed, and up to 94 lines were opening at the same moment. All 7 timed out while reaching the site: the connection was not ready, so the request to join was never sent. Each seat was in after about 12 seconds. 10 more joins worked but took over 5 seconds.
- In the same 31 seconds, one new connection a second to a plain file of our site worked 31 of 31 times, and so did one to another site.
- So our room code did not cause these 7. This laptop sends everything through one VPN. The runs do not show if the VPN, this laptop, or the front door of Cloudflare dropped the connections.
- All 40 rooms were deleted, and the script checked that each was gone.

**What a player sees during a failed join**, read from the real page on a local server, with its first line spoiled:
- A line that is cut: "Joining the room.", then "Trying to join again." for about 1 second, then the seat.
- A line that says nothing: "Joining the room." for 5 seconds, "Trying to join again." for 1 second, then the seat. Twice in a row takes about 13 seconds.
- A room that never answers: after about 55 seconds the page says "The room did not answer. Check the connection, then reload this page."

The script waits 10 seconds for an answer and the page waits 5, so the times in the list are not what a player waits.

**After CI and Greptile's review, the same day**
- CI failed on two of the new tests, and it was a real fault. CI runs Node 22.22.0, as `.node-version` says. The laptop ran Node 24.12.0. On Node 22 a line that fails before it opens says "error" but never closes, so the script waited for its whole time limit. Now it ends at once on both. The tests passed on both versions.
- A comparison site that sends its answer in small pieces for ever could keep the script from deleting its rooms. Now each look has 10 seconds in all, and the rooms are deleted before anybody waits for it. The new test hung without the fix.
- `--beside` with another site needs `--stephen-agreed` too, also when the rooms are on this computer. The new test failed without the fix.
- Local runs on both Node versions, with spoiled joins and a site that never stops sending, finished all 20 rooms. One of these four runs said that 2 rooms were not cleaned up. The server's own log shows 20 deletes and 20 checks that found nothing. The last look at those 2 rooms took longer than its 5 seconds on a busy laptop.
- The push check was refused three times on this laptop, because tests that this work did not touch passed their 15 seconds while everything ran at once. Not always the same ones. With Pravin's yes, `vitest.config.ts` now gives a test and its setup 30 seconds on Windows only. No test checks less, and the limits of CI and of other computers did not change.
- After that, one server test passed its own 15 seconds in the same check. Alone it takes 0.9 seconds. The server tests had no cap, so this laptop could start 13 workers beside the other checks. With 4, set by hand, the push went through. With Pravin's yes, `server/vitest.config.ts` now sets 4 on Windows only, like the main tests. Its 15 seconds stay, and CI did not change. Stephen had merged pull request 158 by then, so this has its own.
- The push with that cap was refused too. All server tests passed, but one test in `scripts/private_push_scan.test.ts` passed 30 seconds. Alone it takes 10. With Pravin's yes, the seven tests there that do not measure speed now get 60 seconds on Windows only. One test each in `scripts/check_words.test.ts`, `scripts/rails.test.ts` and `scripts/doorways.test.ts` takes 11 to 14 seconds with little else running, so they got the same before they could stop a push. The speed test keeps its 15 seconds on Windows and 5 elsewhere. Every limit in CI is as before.

**Not done, and what this does not say**
- The 23 failed joins of the earlier run were not recorded, so we can only suppose that they had the same cause.
- No run was made without the VPN or from another network. Pravin decided to leave it, because one room at a time had no failed join.
- No person has reviewed the code.
