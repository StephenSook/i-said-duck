# Mark the arrows

From the repository root run `pnpm --filter web exec vite ../tools/marks`.
Use the same browser and port to resume. The page saves locally. Export a backup to move devices.
Import replaces the current session after confirmation.

Draw only the seats the situation needs. Choose a place with the keyboard or drag on the map.
Lock each path, then choose another seat above the map to add to the drawing.
Stay put records only the starting point. A blank seat contributes nothing.
Mark what you see, including a best estimate when unsure. The situation list lets you revisit a skip.

Run `pnpm exec tsx scripts/seal_marks.ts duck-marks.json` on a complete export.
The format and numbered prompts are in `reader/cases/format.ts`. Keep their order fixed.
The split uses the lowest ten SHA-256 values of `duck-marks-v1:` followed by the zero-based decimal prompt ID.
The other thirty are sealed. Keep the dated fingerprint with the files.
The first set was marked by an AI agent and is opened. `pnpm vitest run reader/cases` checks that `docs/METHOD.md` tells its real score.
A new set needs its own seed and its own files. Seal it before anybody compares it.

## Checks

- `pnpm exec tsc -p tools/marks`
- `pnpm --filter web exec vite build ../tools/marks`
- `pnpm exec playwright test -c tools/marks/playwright.config.ts` (optionally set `CHROMIUM_PATH` to a system Chromium executable)

The Vite adapter adds draft persistence only to this tool. Check it when DrawPad changes.
