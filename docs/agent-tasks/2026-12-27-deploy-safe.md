# Safer deploys

Asked to catch an old page behind a new API, protect the database and put the last working build back after a failed check.

Codex worked in this repo copy because the task required local tests with fake commands. No sign-in, Wrangler call, public request, deploy or commit.

## What changed

- Vite stamps the page with the same build ID as the app. It lists scripts and styles that load later too.
- The check matches the requested ID against every page and health. It checks the title, the home page's noindex header, file types and bodies, the duck SVG and a JSON 404 for an unknown API path.
- Deploy waits up to 60 seconds for late files or a stale build. A missing title stops it at once. When present, `pnpm walk:live` runs after the check, including after recovery.
- After the first deploy, set `LIVE_URL` to the current HTTPS workers.dev address. The script reads the old build there before changing the database. It saves the version ID from the latest deployment and stops on unclear or split traffic.
- The migration check uses local Git copies of main and origin/main where available. It blocks changes to old files, drops and renames. A code rollback leaves database changes in place.
- A failed check returns 1 even after recovery. If recovery fails, the script prints the manual rollback and check commands. On a failed first deploy it prints one takedown command and leaves that decision to a person.
- The dry run stops after local checks and header copying. Child output stays private.

## Good deploy

Example output from fake commands with the walk available (`madeUp: true`).

```text
Local checks passed for abcdef012345.
Saved the version for build feedabcdefff.
Database update passed.
Live check and walk passed.
Live build abcdef012345.
```

## Bad deploy

Example output from a failed check and successful recovery (`madeUp: true`).

```text
Local checks passed for abcdef012345.
Saved the version for build feedabcdefff.
Database update passed.
Live check failed for abcdef012345.
Restored and checked. Live build feedabcdefff. The database kept its changes.
```

## Checks

- Tests came first. The old checker returned 0 for a stale page, HTML in place of a script and a script with the wrong type. The deploy tests could not import the new helper yet.
- The sandbox blocked a listening port. The tests use a local Node HTTP server connected to its client by paired streams. No network is needed. With the built files and a made-up ID in memory, the good case passed both checkers. The new checker requested all 32 scripts and styles and returned 1 for each broken case.
- All 50 focused tests passed. They include a fake token, account ID and email in child output, and a fake clock for the retry limit. The root suite passed 791 tests with one skipped.
- Typecheck, lint, the Vite build and `git diff --check` passed. The built page said `dirty` as expected. The real dry run stopped on uncommitted files. The clean dry run used fake commands.
- `pnpm check` passed the art check and stopped when the sandbox denied the local tsx pipe. The approval request failed. Facts, look, words, scenes, leak scan and size passed separately using Node with `--import tsx`.

## Not checked

No real Cloudflare history, migration, rollback or walk. The walk script is absent here. The separate server suite and browser tests did not run. The Git comparison uses the refs already here. No fetch ran.

## After the agent

Claude Code asked the real account, read only, what it says before the first deploy. The agent had guessed the words, and the guess was wrong, so the first deploy would have stopped. The script looks for code 10007 now.

The dry run had stopped packing the server. It packs it again and still sends nothing. `pnpm check` and the dry run passed.

Not checked: a real deploy, a real step back. Nothing is online. No person has reviewed it.

An automatic review of the pull request found one more hole. A deploy can land although its reply is lost, and then the script stopped without a check. Now it asks the host which version is live, and checks it or puts the old one back. Tests first.

Commits: 4db8f4e97950
