# Fix the reveal

Codex, outside Air. Written task, done in the cloud.

The task was to check six reports against the latest reader and local room, then fix what still happened. The starting branch at f62dde9c6130 already included main at 157ae7a64de5.

## What happened first

The first tests are in 24c64e50abc3. Five browser checks failed. Go, Go, Wait showed pond-1, pond-2 and pond-1 but called the first and last rounds similar. A seat that stayed put got "Covered" at second 18. Two seat names gave two people the job. The drone halfway to Far shed gave an uncertain reading with a positive goal, and the form made a card on its own.

The fifth failure was the missing explanation. Changing the saved habit to retired already brought back the first form. The error loop did not happen. The sixth comparison already said "That was the last round." It offered the last line and no seventh round. No change to the round limit.

## Decisions

Use the actual maps in the comparison. Keep the approved pair in order and say which maps repeat. Both clocks stop calling the spot open or covered ten seconds after entry.

An uncertain drawing gives no score, whichever way the raw goal went. The coach can choose one seat or deliberately leave the job open. Each phone gets its own instruction and the same explanation as the printed card. Only a complete seat label assigns a job. A choice in the form replaces unclear text in the who field. The timing belongs in the when field.

Replace an incompatible history entry with a new practice and explain it once. Saves from before the version field start fresh too.

## Checks and setbacks

The room walk waited for the demonstration while the page was in handoff mode. It now checks handoff before opening the demonstration. No design limits or exceptions changed. Grouping the first page and the next step into separate bundles let the drawing download while the first page rendered. The slow phone timing varied and sometimes exceeded the limit.

The browser download was blocked. Playwright used installed Chromium and a Chromium headless shell. Running browser walks during the repository check caused timeouts, so the final runs were separate.

I looked at the reveal, playback, comparison, finish form, card and fresh start at 1366 by 768, 1440 by 900, 390 by 844 and 360 by 640 with reduced motion. I also checked the laptop layout at 200% using half the viewport dimensions. I moved the seat choice first, shortened its label and checked the form again. The uncertain card fit one page on both A4 and Letter. No physical phone was tested.

Run `pnpm check`, then `pnpm look:pages` and `pnpm e2e reveal.spec.ts --workers=1`. All three passed. The repository check ran with one workspace job at a time. The page audit passed 26 checks with 10 device-specific skips. The median time to the first seat was 575 ms on the laptop and 2387 ms on the slow phone. All 21 reveal checks passed.

No person has reviewed the changes yet.

Commits: 24c64e50abc3, 16cbeac3a559, 4cc42362a531, 410e03fcc06d, 65420c0aa3a3, f0cb503addb4, deeb3c5c82a4, aabbd8303f02, f807209d3685, b110eb60dca1
