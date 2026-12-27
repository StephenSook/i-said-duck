# Pack a season

Asked for one local command that checks the nine season files and puts a complete folder in place.

The command uses the site's reader with a local fetch. It checks the output folder name as the version. It keeps existing folders and puts a new folder in place in one rename after all writes finish. When the reader gives a shared error, the command lists the files it checked together.

Tests came first. Seven of eight failed with the script absent. All eight passed after implementation. They cover the six refusals, an existing output, and a made-up pack loaded through a mocked fetch. The made-up input uses the documented wrapper for places.json.

The pnpm command packed all nine made-up files. Typecheck, lint and git diff --check passed. The main test suite had 644 passes and one skip. In pnpm check, art passed and facts stopped when the sandbox blocked the tsx socket. The approval request for a run outside the sandbox failed.

Browser, live hosting, real data and forced interruption were not checked. A force stop can leave a staging folder.

Outside Air because this task was assigned in Codex. No commit was made.
