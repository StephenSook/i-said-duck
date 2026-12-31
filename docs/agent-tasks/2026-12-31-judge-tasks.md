# Five tasks first on the judges page

Junie ran this from the command line. Claude Code wrote the request.

## What we asked for

All Air and Junie tasks stood open in one long list, and a judge has a few minutes. Show five first, fold the others, keep every record on the page once, and fail a test when one of the five is not in the log.

## What Junie changed

- `web/src/judges/Judges.tsx` picks the five by their commit and takes all words from the log. The number of folded tasks is counted.
- `web/src/judges/Judges.test.tsx` and `web/e2e/judges.spec.ts` check the order, every link, the keyboard, the height and a screen 320 pixels wide.

## What Junie ran

- `pnpm exec vitest run web/src/judges`: 10 tests passed.
- `pnpm check` and `pnpm build`: exit 0.
- The judges browser file on a laptop and a small phone: 18 passed.

## After Junie

Claude Code read the change and looked at both sizes. The fold touched the card above it, and it had an empty row under its one line. Both are fixed in `web/src/judges/judges.css`. Junie had also added a loose note to the log, and that became a normal line.

No person has reviewed this.

Commits: b185cbb50244
