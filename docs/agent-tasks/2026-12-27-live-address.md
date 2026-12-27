# Walk the site after a deploy

## Asked

Run one signed-out browser check against the deployed site or a local room server. Keep the links and keys private. Use only made-up rounds (`madeUp: true`).

## Changed

Run `pnpm walk:live <address>` with the HTTPS site root or `http://127.0.0.1:<port>`. Give it only the root. pnpm echoes command arguments before the script starts.

- The walk uses fresh Chromium contexts. It plays both solo rounds to the card by touch at 390 px and by keyboard at 1366 px. It repeats touch with the API blocked.
- It opens every path in the robot list. It keeps the coach from that check to avoid opening a second room. Five separate players and the big screen join. One player reloads before locking. All see the last line.
- The coach saves once. A new visitor sees no arrows, locks and sees all five. The coach deletes. The visitor reloads and must get a 404 and the missing session page.
- If the visit fails, the command uses the save reply in memory to delete. If the reply is lost or deletion fails, it cannot confirm cleanup. A later solo failure comes after deletion.
- Each part prints seconds. Only fixed labels and counts go to the report. The command starts no trace, picture or video. It exits 1 on failure or no parts. It stops browser work at 74 seconds and has a separate 86 second limit.

## Requests per run

NOT MEASURED for a full walk. The sandbox stopped the browser and local server. The requests line counts the first address check, browser HTTP requests less blocked API calls, and any backup delete. It lists WebSocket opens separately. It checks for one room POST and one session POST and blocks a second one. These are client counts, not a bill.

## Checks

- Test first. The new Vitest suite failed because the command module was missing. The backup delete test later failed before its helper existed. All four now pass, including planted private text, empty runs and a failed delete.
- MEASURED with Node 24. The wrong address `http://127.0.0.1:4399` returned `live walk failed: unreachable` and exit 1. The HTTP address with localhost was refused with exit 1.
- MEASURED. Typecheck, lint and build passed. The root suite passed 748 tests and skipped one. Art passed. Facts, words, look, scenes, leaks and size passed when run directly with Node and tsx.
- `pnpm check` stopped at the tsx pipe. The sandbox denied local sockets for the server suite and Wrangler. It also blocked Chromium startup. The requests to run outside the sandbox were rejected.
- `E2E_PORT=4391 pnpm e2e:live --list` listed six tests. The two new tests run the command in an empty folder and inspect both output streams. One passes requests to the local server but returns 503 for the visitor lock. It requires one successful delete and exit 1 with only the session failing.
- NOT CHECKED in a browser. The full walk, time, request total, broken server test, private output and deletion still need a run. No public address was supplied.

## After a deploy

Pravin can install Chromium in the deploy job with `pnpm exec playwright install --with-deps chromium`. In the non-dry branch of `scripts/deploy.ts`, after the build check succeeds, add `run('pnpm walk:live ' + site)`. Keep its exit code as a deploy failure. Run once per deploy. For local CI, run `pnpm build` then `E2E_PORT=4391 pnpm e2e:live`. The local suite starts its own worker.

This task came through the Codex workspace. I used the supplied repo copy to keep the changes local and uncommitted.

## After the agent

Claude Code ran what the sandbox had blocked, against the real room server on this computer. All 6 live tests passed, with the walk, the server that is broken on purpose and the wrong address. One walk makes 361 requests, 8 live lines, one room and one saved session, and removes the session.

`pnpm run deploy` runs this walk by itself now. Not checked: a public address, because there is none yet. No person has reviewed it.

Commits: b72ae2594c36
