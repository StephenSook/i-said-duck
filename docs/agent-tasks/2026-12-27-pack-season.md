# Pack a season

Tool: JetBrains Air, from the command line (`air agents run codex`). Agent: Codex. It only saw made-up files. It did not know that Air had started it, and wrote "Outside Air" here. Corrected.

Asked for one local command that checks the nine season files and puts a complete folder in place.

The command uses the site's reader with a local fetch. It checks the output folder name as the version. It keeps existing folders and puts a new folder in place in one rename after all writes finish. When the reader gave a shared error, the command listed all nine files.

Tests came first. Seven of eight failed with the script absent. All eight passed after implementation. They cover the six refusals, an existing output, and a made-up pack loaded through a mocked fetch. The made-up input uses the documented wrapper for places.json.

The pnpm command packed all nine made-up files. Typecheck, lint and git diff --check passed. The main test suite had 644 passes and one skip. In pnpm check, art passed and facts stopped when the sandbox blocked the tsx socket. The approval request for a run outside the sandbox failed.

Browser, live hosting, real data and forced interruption were not checked. A force stop can leave a staging folder.

Raw result: `git show 78c4722b3fc2`, exactly as the agent left it.

Checked again by another agent (Claude Code), outside that sandbox: `pnpm check` passed.

Changed by Claude Code: a first try with a wrong places.json was refused, but the message named all nine files. It now names the file with the wrong shape or the wrong madeUp flag. When the files only disagree with each other, it says so and names none.

A person changed or refused: nothing yet. No person has reviewed it.

Commits: 78c4722b3fc2
