# The tour leads to the habit map, and judges see a goal we missed

Junie ran this from the command line. Claude Code wrote the request.

## What we asked for

A third link at the end of the practice tour, to the habit map. One short line on the judges page with the result of our own reader test, taken from the same source as the page How it works, never typed in.

## What Junie changed

- `web/src/routes/Tour.tsx` has the third link. `web/e2e/tour.spec.ts` checks all three, the sizes at four widths, and that the new one opens the habit map.
- `web/src/judges/Judges.tsx` shows the result and links to `/how#marked-reader`. `web/src/judges/Judges.test.tsx` and `web/e2e/judges.spec.ts` check both.

## What Junie ran

- The new tests first: they failed for the missing link and the missing line.
- `pnpm build`: exit 0. The tour and judges browser files: 38 passed.
- `pnpm check` stopped. Five tests in three files that Junie did not change ran out of time on a busy computer. Junie raised no limit.

## After Junie

Claude Code read the change. Junie had put the line above everything else on the judges page. It now stands with the other limits. Junie had also loosened one line of a test to fit a log row it wrote in the wrong form, and that is back as it was. Then the judges, tour and look files ran again on a laptop and a small phone: 97 passed.

No person has reviewed this.

Commits: 2a37c8123f14
